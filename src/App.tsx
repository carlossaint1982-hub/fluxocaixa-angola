import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AuthPage } from '@/components/AuthPage';
import { SuperAdminLoginPage } from '@/components/SuperAdminLoginPage';
import { Layout, PageId } from '@/components/Layout';
import { DashboardPage } from '@/pages/DashboardPage';
import { PlanoContasPage } from '@/pages/PlanoContasPage';
import { OrcamentoPage } from '@/pages/OrcamentoPage';
import { DiarioPage } from '@/pages/DiarioPage';
import { DfcPage } from '@/pages/DfcPage';
import { BalancetePage } from '@/pages/BalancetePage';
import { ComparativoPage } from '@/pages/ComparativoPage';
import { AuditoriaPage } from '@/pages/AuditoriaPage';
import { EquipaPage } from '@/pages/EquipaPage';
import { TerceirosPage } from '@/pages/TerceirosPage';
import { SuperAdminPage } from '@/pages/SuperAdminPage';

// Returns the current "door": '/admin' or '/login' (default).
function getPath(): 'admin' | 'login' {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (p === '/admin') return 'admin';
  return 'login';
}

// Navigate to a door by replacing the URL (no history noise on first load).
function goToPath(path: 'admin' | 'login') {
  const target = path === 'admin' ? '/admin' : '/login';
  if (window.location.pathname !== target) {
    window.history.replaceState(null, '', target);
  }
}

function AppContent() {
  const { user, session, loading } = useAuth();
  const [currentPage, setCurrentPage] = useState<PageId>('diario');
  const [path, setPath] = useState<'admin' | 'login'>(getPath());

  // Keep path in sync on browser back/forward.
  useEffect(() => {
    const onPop = () => setPath(getPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-3 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-500 text-sm">A carregar...</p>
        </div>
      </div>
    );
  }

  const isAdminPath = path === 'admin';
  const isSuperAdmin = user?.perfil === 'super_admin';

  // 1. Super Admin logged in must live on /admin.
  if (isSuperAdmin) {
    if (!isAdminPath) {
      goToPath('admin');
      setPath('admin');
    }
    return <SuperAdminPage />;
  }

  // 2. On /admin door.
  if (isAdminPath) {
    // Already logged in as a company user → restricted screen (handled in component).
    if (session?.user && user) {
      // Company user hitting /admin: SuperAdminLoginPage shows "Acesso Restrito".
      return <SuperAdminLoginPage />;
    }
    // Not logged in → show the secret Super Admin login.
    return <SuperAdminLoginPage />;
  }

  // 3. On /login (public) door.
  // Not logged in → public company login.
  if (!session?.user || !user?.company_id) {
    return <AuthPage />;
  }

  // Company user logged in → app.
  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard': return <DashboardPage />;
      case 'plano-contas': return <PlanoContasPage />;
      case 'orcamento': return <OrcamentoPage />;
      case 'diario': return <DiarioPage />;
      case 'terceiros': return <TerceirosPage />;
      case 'dfc': return <DfcPage />;
      case 'balancete': return <BalancetePage />;
      case 'comparativo': return <ComparativoPage />;
      case 'auditoria': return <AuditoriaPage />;
      case 'equipa': return <EquipaPage />;
      default: return <DiarioPage />;
    }
  };

  return (
    <Layout currentPage={currentPage} onNavigate={setCurrentPage}>
      {renderPage()}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
