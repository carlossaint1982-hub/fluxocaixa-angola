import { ReactNode, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  LayoutDashboard, FileText, BookOpen, CalendarClock, Receipt,
  Scale, GitCompareArrows, ScrollText, LogOut,
  Wallet, Menu, X, Building2, Users, Contact,
} from 'lucide-react';

export type PageId =
  | 'dashboard' | 'plano-contas' | 'orcamento' | 'diario' | 'dfc'
  | 'balancete' | 'comparativo' | 'auditoria' | 'equipa' | 'terceiros';

interface LayoutProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  children: ReactNode;
}

const NAV_ITEMS: { id: PageId; label: string; icon: typeof LayoutDashboard; group: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Visão Geral' },
  { id: 'plano-contas', label: 'Plano de Contas', icon: BookOpen, group: 'Configuração' },
  { id: 'orcamento', label: 'Orçamento / Fluxo Planificado', icon: CalendarClock, group: 'Gestão' },
  { id: 'diario', label: 'Diário de Caixa', icon: Receipt, group: 'Gestão' },
  { id: 'terceiros', label: 'Terceiros', icon: Contact, group: 'Gestão' },
  { id: 'dfc', label: 'Demonstração de Fluxos de Caixa', icon: FileText, group: 'Relatórios' },
  { id: 'balancete', label: 'Balancete de Fluxos de Caixa', icon: Scale, group: 'Relatórios' },
  { id: 'comparativo', label: 'Real vs. Orçamentado', icon: GitCompareArrows, group: 'Relatórios' },
  { id: 'auditoria', label: 'Log de Auditoria', icon: ScrollText, group: 'Administração' },
  { id: 'equipa', label: 'Equipa e Códigos', icon: Users, group: 'Administração' },
];

export function Layout({ currentPage, onNavigate, children }: LayoutProps) {
  const { user, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const groups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));
  const currentLabel = NAV_ITEMS.find((i) => i.id === currentPage)?.label ?? '';

  const handleSignOut = async () => {
    await signOut();
  };

  const canEdit = user?.perfil === 'admin_empresa' || user?.perfil === 'contabilista';
  const isCaixa = user?.perfil === 'caixa';
  const isAdmin = user?.perfil === 'admin_empresa';

  const perfilInitials = (perfil: string | undefined): string => {
    if (perfil === 'admin_empresa') return 'AD';
    if (perfil === 'contabilista') return 'CO';
    if (perfil === 'caixa') return 'CA';
    if (perfil === 'visualizador') return 'VI';
    return '??';
  };

  const perfilLabel = (perfil: string | undefined): string => {
    if (perfil === 'admin_empresa') return 'Responsável';
    if (perfil === 'contabilista') return 'Contabilista';
    if (perfil === 'caixa') return 'Caixa';
    if (perfil === 'visualizador') return 'Visualizador';
    return perfil ?? '';
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 bg-slate-900 text-slate-300 flex flex-col transition-transform duration-300 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="px-5 py-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center">
              <Wallet className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-white font-bold text-sm">FluxoCaixa</div>
              <div className="text-blue-400 text-xs">Angola PRO</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groups.map((group) => (
            <div key={group}>
              <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group}</div>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = currentPage === item.id;

                  // Caixa can only access diario
                  const isCaixaRestricted = isCaixa && item.id !== 'diario' && item.id !== 'dashboard';
                  // Visualizador cannot edit
                  const isEditOnly = (item.id === 'orcamento' || item.id === 'diario' || item.id === 'plano-contas') && !canEdit && !isCaixa;
                  // Terceiros: caixa e visualizador só consultam (página visível, sem edição)
                  const isTerceirosDisabled = item.id === 'terceiros' && !canEdit && !isCaixa;
                  // Equipa only for admin_empresa
                  const isEquipaRestricted = item.id === 'equipa' && !isAdmin;
                  // Auditoria only for admin and contabilista
                  const isAuditoriaRestricted = item.id === 'auditoria' && !isAdmin;

                  const isDisabled = isCaixaRestricted || isEditOnly || isEquipaRestricted || isAuditoriaRestricted || isTerceirosDisabled;

                  // Hide equipa from non-admin entirely
                  if (item.id === 'equipa' && !isAdmin) return null;

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onNavigate(item.id);
                        setSidebarOpen(false);
                      }}
                      disabled={isDisabled}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                        active
                          ? 'bg-blue-600 text-white font-medium'
                          : isDisabled
                          ? 'text-slate-600 cursor-not-allowed'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5 shrink-0" />
                      <span className="truncate text-left">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-3 py-4 border-t border-slate-800">
          <div className="px-3 py-2 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-white text-xs font-semibold shrink-0">
              {perfilInitials(user?.perfil)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-white text-xs font-medium truncate">
                {perfilLabel(user?.perfil)}
              </div>
              <div className="text-slate-500 text-[11px] truncate">{user?.company?.nome}</div>
            </div>
          </div>
          <button onClick={handleSignOut} className="w-full mt-2 flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition-colors">
            <LogOut className="w-4 h-4" /> Terminar Sessão
          </button>
        </div>
      </aside>

      {/* Overlay mobile */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Conteúdo */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Cabeçalho */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 lg:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-slate-600 hover:text-slate-900">
              <Menu className="w-6 h-6" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-slate-900 truncate">{currentLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user?.company && (
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-100 rounded-lg">
                <Building2 className="w-4 h-4 text-slate-500" />
                <span className="text-sm text-slate-700 font-medium truncate max-w-[200px]">{user.company.nome}</span>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
