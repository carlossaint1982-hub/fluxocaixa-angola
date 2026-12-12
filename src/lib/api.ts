import { supabase } from './supabase';
import { TeamMember } from './types';

const functionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;

export interface LoginWithCodeResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user_id: string;
  perfil: string;
  member_id: string;
  member_nome: string;
  company: {
    id: string;
    nif: string;
    nome: string;
    logotipo_url: string | null;
    endereco: string | null;
    telefone: string | null;
    email: string | null;
    suspenso: boolean;
    created_at: string;
  };
}

export interface SuperAdminLoginResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user_id: string;
  email: string;
  perfil: string;
  must_change_password: boolean;
}

export interface CreateCompanyResponse {
  company: { id: string; nome: string; nif: string; slug: string };
  responsavel_code: string;
  responsavel_nome: string;
}

export async function loginWithCode(code: string): Promise<{ data: LoginWithCodeResponse | SuperAdminLoginResponse | null; error: string | null }> {
  const response = await fetch(`${functionUrl}/login-with-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Código inválido' };
  }

  const result = await response.json();

  // The company login function also accepts Super Admin codes and returns a
  // session for them — handle that directly so the main screen routes to the panel.
  if (result.perfil === 'super_admin' && result.access_token) {
    const { error: saSessionErr } = await supabase.auth.setSession({
      access_token: result.access_token,
      refresh_token: result.refresh_token,
    });
    if (saSessionErr) {
      return { data: null, error: 'Não foi possível estabelecer a sessão.' };
    }
    return { data: result as SuperAdminLoginResponse, error: null };
  }

  const { error: sessionErr } = await supabase.auth.setSession({
    access_token: result.access_token,
    refresh_token: result.refresh_token,
  });

  if (sessionErr) {
    return { data: null, error: 'Não foi possível estabelecer a sessão.' };
  }

  return { data: result as LoginWithCodeResponse, error: null };
}

export async function superAdminLogin(code: string): Promise<{ data: SuperAdminLoginResponse | null; error: string | null }> {
  const response = await fetch(`${functionUrl}/super-admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Credenciais inválidas' };
  }

  const result = await response.json();

  const { error: sessionErr } = await supabase.auth.setSession({
    access_token: result.access_token,
    refresh_token: result.refresh_token,
  });

  if (sessionErr) {
    return { data: null, error: 'Não foi possível estabelecer a sessão.' };
  }

  return { data: result as SuperAdminLoginResponse, error: null };
}

async function getAuthHeadersAsync(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sem sessão ativa');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${session.access_token}`,
  };
}

export async function superAdminCreateCompany(data: {
  nif: string;
  nome: string;
  endereco?: string;
  telefone?: string;
  email?: string;
  responsavel_nome: string;
  responsavel_telefone?: string;
}): Promise<{ data: CreateCompanyResponse | null; error: string | null }> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/super-admin-create-company`, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Erro ao criar empresa' };
  }

  const result = await response.json();
  return { data: result as CreateCompanyResponse, error: null };
}

export async function superAdminSuspend(company_id: string, suspenso: boolean): Promise<{ error: string | null }> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/super-admin-suspend`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ company_id, suspenso }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { error: err.error || 'Erro ao suspender empresa' };
  }

  return { error: null };
}

export async function superAdminList(): Promise<{
  companies: (import('./types').Company & { membros: { total: number; active: number; perfis: Record<string, number> }; pgc_count: number; slug: string | null; ultimo_acesso: string | null })[];
  logs: { id: string; company_id: string; member_id: string | null; perfil: string; success: boolean; ip_address: string | null; created_at: string; member_name: string | null }[];
  members: TeamMember[];
} | null> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/super-admin-list`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });

  if (!response.ok) return null;
  return await response.json();
}

export async function teamManage(company_id: string, action: string, extra?: Record<string, unknown>): Promise<{ data: any | null; error: string | null }> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/team-manage`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ company_id, action, ...extra }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Erro na operação' };
  }

  const result = await response.json();
  return { data: result, error: null };
}

export async function viewCode(member_id: string, company_id: string): Promise<{ data: { code: string; nome: string; perfil: string } | null; error: string | null }> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/view-code`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ member_id, company_id }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Erro ao ver código' };
  }

  const result = await response.json();
  return { data: result, error: null };
}

export async function seedPgc(company_id: string): Promise<{ data: { inserted: number; total: number; message: string } | null; error: string | null }> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/seed-pgc`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ company_id }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Erro ao carregar PGC' };
  }

  const result = await response.json();
  return { data: result, error: null };
}

export async function regenerateCode(member_id: string): Promise<{ data: { member_id: string; new_code: string; company_slug: string | null; company_nome: string | null; message: string } | null; error: string | null }> {
  const headers = await getAuthHeadersAsync();
  const response = await fetch(`${functionUrl}/regenerate-code`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ member_id }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Erro de rede' }));
    return { data: null, error: err.error || 'Erro ao regenerar código' };
  }

  const result = await response.json();
  return { data: result, error: null };
}

export async function insertAuditLog(
  company_id: string,
  tabela: string,
  registo_id: string | null,
  operacao: 'criar' | 'editar' | 'anular',
  valor_anterior: Record<string, unknown> | null,
  valor_novo: Record<string, unknown> | null,
  descricao: string | null = null
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  await supabase.from('audit_log').insert({
    company_id,
    user_id: user?.id ?? null,
    tabela,
    registo_id,
    operacao,
    valor_anterior: valor_anterior as never,
    valor_novo: valor_novo as never,
    descricao,
  });
}
