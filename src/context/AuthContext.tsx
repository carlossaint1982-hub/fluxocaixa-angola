import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { AppUser, Company, Perfil } from '@/lib/types';
import {
  loginWithCode as apiLoginWithCode,
  superAdminLogin as apiSuperAdminLogin,
  LoginWithCodeResponse,
  SuperAdminLoginResponse,
} from '@/lib/api';

const USER_CACHE_KEY = 'fluxocaixa_user';

interface AuthContextValue {
  user: AppUser | null;
  session: Session | null;
  loading: boolean;
  loginWithCode: (code: string) => Promise<{ error: string | null }>;
  superAdminLogin: (code: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function cacheUser(u: AppUser | null) {
  if (u) {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
  } else {
    localStorage.removeItem(USER_CACHE_KEY);
  }
}

function readCachedUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppUser;
  } catch {
    return null;
  }
}

// Fallback DB query — only used on reload when the cache is missing/mismatched.
// Runs with a fully-propagated token so RLS resolves correctly.
async function loadUserFromSession(s: Session): Promise<AppUser | null> {
  const userId = s.user.id;

  const { data: superAdmin } = await supabase
    .from('super_admins')
    .select('id, email, must_change_password')
    .eq('user_id', userId)
    .maybeSingle();

  if (superAdmin) {
    const u: AppUser = {
      id: userId,
      email: superAdmin.email,
      perfil: 'super_admin',
      company_id: null,
      company: null,
      must_change_password: superAdmin.must_change_password,
    };
    cacheUser(u);
    return u;
  }

  const { data: member } = await supabase
    .from('company_members')
    .select('perfil, is_active, company:companies(*)')
    .eq('user_id', userId)
    .maybeSingle();

  if (member && member.company) {
    const company = member.company as unknown as Company;
    const u: AppUser = {
      id: userId,
      email: s.user.email ?? '',
      perfil: member.perfil as Perfil,
      company_id: company.id,
      company,
    };
    cacheUser(u);
    return u;
  }

  return null;
}

// Build the user object directly from the edge function response — no second DB query.
function buildCompanyUser(data: LoginWithCodeResponse): AppUser {
  const company: Company = {
    id: data.company.id,
    nif: data.company.nif,
    nome: data.company.nome,
    logotipo_url: data.company.logotipo_url ?? null,
    endereco: data.company.endereco ?? null,
    telefone: data.company.telefone ?? null,
    email: data.company.email ?? null,
    suspenso: data.company.suspenso,
    created_at: data.company.created_at,
  };
  return {
    id: data.user_id,
    email: '',
    perfil: data.perfil as Perfil,
    company_id: company.id,
    company,
    member_id: data.member_id,
    member_nome: data.member_nome,
  };
}

function buildSuperAdminUser(data: SuperAdminLoginResponse): AppUser {
  return {
    id: data.user_id,
    email: data.email,
    perfil: 'super_admin',
    company_id: null,
    company: null,
    must_change_password: data.must_change_password,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s) {
        // Try the local cache first (instant, no DB query, immune to RLS).
        const cached = readCachedUser();
        if (cached && cached.id === s.user.id) {
          setUser(cached);
          setLoading(false);
        } else {
          // Cache miss — fall back to a DB query with the propagated token.
          (async () => {
            await loadUserFromSession(s);
            setUser(readCachedUser());
            setLoading(false);
          })();
        }
      } else {
        cacheUser(null);
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) {
        // Signed out (token revoked, expiry, etc.) — clear everything.
        cacheUser(null);
        setUser(null);
      }
      // When a session exists we already set the user from login or cache.
      // No redundant DB query here.
      setLoading(false);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const loginWithCode = async (code: string) => {
    const { data, error } = await apiLoginWithCode(code);

    // The company login function also accepts Super Admin codes and returns a
    // session with perfil "super_admin" — build that user directly so App.tsx
    // routes to the admin panel from the same screen.
    if (data && 'perfil' in data && (data as unknown as SuperAdminLoginResponse).perfil === 'super_admin') {
      const u = buildSuperAdminUser(data as unknown as SuperAdminLoginResponse);
      cacheUser(u);
      setUser(u);
      const { data: { session: newSession } } = await supabase.auth.getSession();
      if (newSession) setSession(newSession);
      return { error: null };
    }

    if (error || !data) {
      const sa = await superAdminLogin(code);
      if (!sa.error) return { error: null };
      return { error: error ?? sa.error };
    }

    // Build the user directly from the edge function response — no second DB query.
    const u = buildCompanyUser(data as LoginWithCodeResponse);
    cacheUser(u);
    setUser(u);

    // Ensure session state is current so App.tsx routes into the dashboard.
    const { data: { session: newSession } } = await supabase.auth.getSession();
    if (newSession) setSession(newSession);

    return { error: null };
  };

  const superAdminLogin = async (code: string) => {
    const { data, error } = await apiSuperAdminLogin(code);
    if (error) return { error };
    if (!data) return { error: 'Resposta inválida do servidor.' };

    const u = buildSuperAdminUser(data);
    cacheUser(u);
    setUser(u);

    const { data: { session: newSession } } = await supabase.auth.getSession();
    if (newSession) setSession(newSession);

    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    cacheUser(null);
    setUser(null);
    setSession(null);
  };

  const refreshUser = useCallback(async () => {
    if (session) {
      const u = await loadUserFromSession(session);
      if (u) setUser(u);
    }
  }, [session]);

  return (
    <AuthContext.Provider value={{ user, session, loading, loginWithCode, superAdminLogin, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
