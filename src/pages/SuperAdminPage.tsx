import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { superAdminList, superAdminCreateCompany, superAdminSuspend, seedPgc, regenerateCode } from '@/lib/api';
import { Company, TeamMember } from '@/lib/types';
import { PERFIL_LABELS } from '@/lib/pgcBase';
import { formatDate } from '@/lib/format';
import {
  Building2, Users, ScrollText, Plus, Ban, CheckCircle2, Copy, Check,
  Search, ShieldAlert, AlertTriangle, KeyRound, XCircle,
  BookCheck, Loader2, Link2, MessageCircle, Eye, RefreshCw, ExternalLink, Mail,
} from 'lucide-react';

type SuperTab = 'empresas' | 'codigos' | 'logs';

interface CompanyWithMembers extends Company {
  membros: { total: number; active: number; perfis: Record<string, number> };
  pgc_count: number;
  slug: string | null;
  ultimo_acesso: string | null;
}

interface AccessLogEntry {
  id: string;
  company_id: string;
  member_id: string | null;
  perfil: string;
  success: boolean;
  ip_address: string | null;
  created_at: string;
  member_name: string | null;
}

function getBaseUrl(): string {
  return window.location.origin;
}

function buildLoginLink(slug: string | null): string {
  if (!slug) return '';
  return `${getBaseUrl()}/login?empresa=${slug}`;
}

export function SuperAdminPage() {
  const { signOut } = useAuth();
  const [tab, setTab] = useState<SuperTab>('empresas');
  const [companies, setCompanies] = useState<CompanyWithMembers[]>([]);
  const [logs, setLogs] = useState<AccessLogEntry[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Create company modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    nif: '', nome: '', endereco: '', telefone: '', email: '',
    responsavel_nome: '', responsavel_telefone: '',
  });
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{ responsavel_code: string; nome: string; slug: string } | null>(null);

  // Copy feedback
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // PGC seeding per company
  const [seedingCompanyId, setSeedingCompanyId] = useState<string | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);

  // Ver Detalhes modal
  const [detailsCompany, setDetailsCompany] = useState<CompanyWithMembers | null>(null);
  const [detailsMember, setDetailsMember] = useState<TeamMember | null>(null);

  // Regenerar código
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [regenerateError, setRegenerateError] = useState<string | null>(null);

  // Test code
  const [testCode, setTestCode] = useState('');
  const [testResult, setTestResult] = useState<{ status: 'idle' | 'checking' | 'ok' | 'invalid' | 'locked'; info?: string; nome?: string; empresa?: string }>({ status: 'idle' });

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await superAdminList();
    if (data) {
      setCompanies(data.companies as CompanyWithMembers[]);
      setLogs(data.logs as AccessLogEntry[]);
      setMembers(data.members as TeamMember[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!createForm.nif || !createForm.nome || !createForm.responsavel_nome) {
      setCreateError('NIF, nome da empresa e nome do Responsável são obrigatórios.');
      return;
    }
    setCreateLoading(true);
    const { data, error } = await superAdminCreateCompany({
      nif: createForm.nif,
      nome: createForm.nome,
      endereco: createForm.endereco || undefined,
      telefone: createForm.telefone || undefined,
      email: createForm.email || undefined,
      responsavel_nome: createForm.responsavel_nome,
      responsavel_telefone: createForm.responsavel_telefone || undefined,
    });
    setCreateLoading(false);
    if (error || !data) {
      setCreateError(error ?? 'Erro ao criar empresa.');
      return;
    }
    setCreatedResult({ responsavel_code: data.responsavel_code, nome: data.company.nome, slug: data.company.slug });
    loadData();
  };

  const handleSuspend = async (companyId: string, currentlySuspended: boolean) => {
    const { error } = await superAdminSuspend(companyId, !currentlySuspended);
    if (!error) loadData();
  };

  const handleSeedPgc = async (companyId: string) => {
    setSeedingCompanyId(companyId);
    setSeedError(null);
    const { error } = await seedPgc(companyId);
    setSeedingCompanyId(null);
    if (error) {
      setSeedError(error);
      return;
    }
    loadData();
  };

  const handleRegenerate = async (memberId: string) => {
    if (!confirm('Confirma a regeneração do código? O link de acesso mantém-se o mesmo, só o código muda.')) return;
    setRegeneratingId(memberId);
    setRegenerateError(null);
    const { data, error } = await regenerateCode(memberId);
    setRegeneratingId(null);
    if (error || !data) {
      setRegenerateError(error ?? 'Erro ao regenerar código.');
      return;
    }
    loadData();
    if (detailsCompany) {
      const updated = members.find((m) => m.id === memberId);
      if (updated) setDetailsMember({ ...updated, code: data.new_code });
    }
  };

  const copyToClipboard = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleTestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = testCode.trim();
    if (!/^\d{6}$/.test(c)) {
      setTestResult({ status: 'invalid', info: 'Introduza um código de 6 dígitos.' });
      return;
    }
    setTestResult({ status: 'checking' });

    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/login-with-code`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: c, test_only: true }),
        }
      );
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.company) {
        setTestResult({
          status: 'ok',
          info: body.member_nome ? `Responsável: ${body.member_nome}` : 'Código válido.',
          nome: body.member_nome,
          empresa: body.company.nome,
        });
      } else if (response.status === 429) {
        setTestResult({ status: 'locked', info: body.error || 'Muitas tentativas. Bloqueado temporariamente.' });
      } else {
        setTestResult({ status: 'invalid', info: body.error || 'Código inválido.' });
      }
    } catch {
      setTestResult({ status: 'invalid', info: 'Não foi possível verificar o código.' });
    }
  };

  const filteredCompanies = companies.filter(c =>
    c.nome.toLowerCase().includes(search.toLowerCase()) ||
    c.nif.includes(search)
  );

  const filteredMembers = members.filter(m =>
    m.nome.toLowerCase().includes(search.toLowerCase()) ||
    m.company_name?.toLowerCase().includes(search.toLowerCase())
  );

  // Build a map of company_id -> company for quick lookup in Códigos tab
  const companyMap = new Map(companies.map(c => [c.id, c]));

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Header */}
      <header className="bg-slate-900 text-white px-4 lg:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-red-600 rounded-lg flex items-center justify-center">
            <ShieldAlert className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold">Painel Super Admin</h1>
            <p className="text-slate-400 text-xs">FluxoCaixa Angola PRO · Administração da Plataforma</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={signOut} className="text-slate-300 hover:text-white hover:bg-slate-800">
          Terminar Sessão
        </Button>
      </header>

      {/* Tabs */}
      <div className="bg-white border-b border-slate-200 px-4 lg:px-8">
        <div className="flex gap-1">
          {[
            { id: 'empresas' as const, label: 'Empresas', icon: Building2 },
            { id: 'codigos' as const, label: 'Códigos', icon: Users },
            { id: 'logs' as const, label: 'Logs', icon: ScrollText },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                tab === id
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      <main className="flex-1 p-4 lg:p-8">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-10 h-10 border-3 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {/* EMPRESAS TAB */}
            {tab === 'empresas' && (
              <div>
                <div className="flex flex-col sm:flex-row gap-3 mb-6">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Pesquisar por nome ou NIF..."
                      className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
                    />
                  </div>
                  <Button onClick={() => { setShowCreate(true); setCreatedResult(null); setCreateError(null); }}>
                    <Plus className="w-4 h-4" /> Criar Empresa
                  </Button>
                </div>

                {/* Testar Código */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
                  <div className="flex items-center gap-2 mb-3">
                    <KeyRound className="w-4 h-4 text-blue-600" />
                    <h3 className="font-semibold text-slate-900 text-sm">Testar Código</h3>
                    <span className="text-xs text-slate-400">Verifica se um código existe e está ativo</span>
                  </div>
                  <form onSubmit={handleTestCode} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                    <input
                      value={testCode}
                      onChange={(e) => { setTestCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setTestResult({ status: 'idle' }); }}
                      placeholder="000000"
                      inputMode="numeric"
                      className="w-32 px-3 py-2.5 text-center text-lg font-bold font-mono tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white text-slate-900"
                    />
                    <Button type="submit" size="sm" loading={testResult.status === 'checking'} className="shrink-0">
                      Verificar
                    </Button>
                    <div className="flex-1 min-h-[40px] flex items-center">
                      {testResult.status === 'ok' && (
                        <div className="flex items-start gap-2 text-sm text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                          <span>
                            Código válido — <strong>{testResult.empresa}</strong>{testResult.nome ? ` · ${testResult.nome}` : ''}
                          </span>
                        </div>
                      )}
                      {testResult.status === 'invalid' && (
                        <div className="flex items-center gap-2 text-sm text-red-700">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>{testResult.info}</span>
                        </div>
                      )}
                      {testResult.status === 'locked' && (
                        <div className="flex items-center gap-2 text-sm text-amber-700">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{testResult.info}</span>
                        </div>
                      )}
                    </div>
                  </form>
                </div>

                <div className="grid gap-3">
                  {filteredCompanies.length === 0 ? (
                    <div className="text-center py-16 text-slate-400">
                      <Building2 className="w-12 h-12 mx-auto mb-3 opacity-40" />
                      <p className="text-sm">Nenhuma empresa encontrada.</p>
                    </div>
                  ) : (
                    filteredCompanies.map(c => (
                      <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-4">
                          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                            c.suspenso ? 'bg-red-100' : 'bg-blue-100'
                          }`}>
                            <Building2 className={`w-5 h-5 ${c.suspenso ? 'text-red-600' : 'text-blue-600'}`} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-semibold text-slate-900">{c.nome}</h3>
                              {c.suspenso && (
                                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-medium rounded-full">
                                  Suspensa
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-slate-500 mt-0.5">NIF: {c.nif}</div>
                            <div className="text-xs text-slate-400 mt-1 flex items-center gap-3 flex-wrap">
                              <span>{c.membros.total} membro(s) · {c.membros.active} ativo(s)</span>
                              <span>PGC: {c.pgc_count ?? 0} conta(s)</span>
                              {c.ultimo_acesso && <span>Último acesso: {formatDate(c.ultimo_acesso)}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 shrink-0">
                          {(c.pgc_count ?? 0) === 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleSeedPgc(c.id)}
                              disabled={seedingCompanyId === c.id}
                              className="text-blue-600 hover:bg-blue-50 border-blue-200"
                            >
                              {seedingCompanyId === c.id ? (
                                <><Loader2 className="w-4 h-4 animate-spin" /> A carregar...</>
                              ) : (
                                <><BookCheck className="w-4 h-4" /> Carregar PGC</>
                              )}
                            </Button>
                          )}
                          {seedError && seedingCompanyId === c.id && (
                            <span className="text-xs text-red-600">{seedError}</span>
                          )}
                          {c.suspenso ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleSuspend(c.id, true)}
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Reativar
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleSuspend(c.id, false)}
                              className="text-red-600 hover:bg-red-50 border-red-200"
                            >
                              <Ban className="w-4 h-4" /> Suspender
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* CÓDIGOS TAB — rebuilt with Empresa | Código | Link | Ações */}
            {tab === 'codigos' && (
              <div>
                <div className="relative mb-6 max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Pesquisar por nome ou empresa..."
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
                  />
                </div>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Membro</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Empresa</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Código de Acesso</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Link de Acesso</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredMembers.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="text-center py-12 text-slate-400">
                              Nenhum membro encontrado.
                            </td>
                          </tr>
                        ) : (
                          filteredMembers.map(m => {
                            const company = companyMap.get(m.company_id);
                            const slug = company?.slug;
                            const link = slug ? buildLoginLink(slug) : null;
                            return (
                              <tr key={m.id} className="hover:bg-slate-50">
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-900">{m.nome}</div>
                                  {m.telefone && <div className="text-xs text-slate-400">{m.telefone}</div>}
                                  <span className="inline-block mt-1 px-2 py-0.5 bg-slate-100 text-slate-700 text-xs rounded-full">
                                    {PERFIL_LABELS[m.perfil] || m.perfil}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-slate-600">{m.company_name}</td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold tracking-widest text-slate-900 text-base">{m.code}</span>
                                    <button
                                      onClick={() => copyToClipboard(m.code, `code-${m.id}`)}
                                      className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                      title="Copiar Código"
                                    >
                                      {copiedField === `code-${m.id}` ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                    </button>
                                  </div>
                                  {m.is_active ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-medium mt-1">
                                      <CheckCircle2 className="w-3 h-3" /> Ativo
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-red-600 text-xs font-medium mt-1">
                                      <Ban className="w-3 h-3" /> Inativo
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  {link ? (
                                    <div className="space-y-1.5">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-slate-500 font-mono truncate max-w-[180px] block">{link}</span>
                                        <button
                                          onClick={() => copyToClipboard(link, `link-${m.id}`)}
                                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors shrink-0"
                                          title="Copiar Link"
                                        >
                                          {copiedField === `link-${m.id}` ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                                        </button>
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          onClick={() => {
                                            const msg = `Olá, aqui está o seu acesso ao sistema ${m.company_name}:%0A%0ALink: ${link}%0ACódigo: ${m.code}`;
                                            window.open(`https://wa.me/?text=${msg}`, '_blank');
                                          }}
                                          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                                        >
                                          <MessageCircle className="w-3 h-3" /> WhatsApp
                                        </button>
                                        <button
                                          onClick={() => window.open(link, '_blank')}
                                          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                                        >
                                          <ExternalLink className="w-3 h-3" /> Testar
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-xs text-slate-400">Sem slug</span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-col gap-1.5">
                                    <button
                                      onClick={() => {
                                        setDetailsCompany(company ?? null);
                                        setDetailsMember(m);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                                    >
                                      <Eye className="w-3.5 h-3.5" /> Ver Detalhes
                                    </button>
                                    <button
                                      onClick={() => handleRegenerate(m.id)}
                                      disabled={regeneratingId === m.id}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors disabled:opacity-50"
                                    >
                                      {regeneratingId === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                                      Regenerar Código
                                    </button>
                                    {regenerateError && regeneratingId === m.id && (
                                      <span className="text-xs text-red-600">{regenerateError}</span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* LOGS TAB */}
            {tab === 'logs' && (
              <div>
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Data/Hora</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Membro</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Perfil</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">Resultado</th>
                          <th className="text-left px-4 py-3 font-medium text-slate-600">IP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {logs.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="text-center py-12 text-slate-400">
                              Nenhum registo de acesso.
                            </td>
                          </tr>
                        ) : (
                          logs.map(l => (
                            <tr key={l.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3 text-slate-600 text-xs whitespace-nowrap">
                                {formatDate(l.created_at)}
                              </td>
                              <td className="px-4 py-3 text-slate-700">
                                {l.member_name || 'Desconhecido'}
                              </td>
                              <td className="px-4 py-3">
                                <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-xs rounded-full">
                                  {PERFIL_LABELS[l.perfil] || l.perfil}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                {l.success ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Sucesso
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-red-600 text-xs font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Falha
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-slate-400 text-xs font-mono">
                                {l.ip_address || '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Create Company Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Criar Nova Empresa" size="lg">
        {createdResult ? (
          <div className="text-center py-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-1">Empresa Criada!</h3>
            <p className="text-slate-500 text-sm mb-6">
              <strong>{createdResult.nome}</strong> foi criada. Código do Responsável:
            </p>
            <div className="flex items-center justify-center gap-3 mb-4">
              <div className="px-6 py-3 bg-blue-50 border-2 border-blue-200 rounded-xl">
                <span className="text-2xl font-bold font-mono tracking-widest text-blue-700">
                  {createdResult.responsavel_code}
                </span>
              </div>
              <button
                onClick={() => copyToClipboard(createdResult.responsavel_code, 'create-code')}
                className="p-3 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Copiar"
              >
                {copiedField === 'create-code' ? <Check className="w-5 h-5 text-emerald-600" /> : <Copy className="w-5 h-5" />}
              </button>
            </div>
            {createdResult.slug && (
              <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg text-left">
                <p className="text-xs text-slate-500 mb-1">Link de acesso permanente:</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={buildLoginLink(createdResult.slug)}
                    className="flex-1 px-2 py-1.5 text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded cursor-text"
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                  />
                  <button
                    onClick={() => copyToClipboard(buildLoginLink(createdResult.slug), 'create-link')}
                    className="p-2 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors shrink-0"
                    title="Copiar Link"
                  >
                    {copiedField === 'create-link' ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-slate-400 mt-2">Este link também está sempre disponível na aba Códigos.</p>
              </div>
            )}
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 text-left mb-4">
              Entregue o link e o código ao Responsável da empresa. O link não expira — pode ser usado a qualquer momento. O Responsável pode iniciar sessão e gerir os códigos da restante equipa.
            </div>
            <Button className="w-full" onClick={() => { setShowCreate(false); setCreatedResult(null); }}>
              Fechar
            </Button>
          </div>
        ) : (
          <form onSubmit={handleCreateCompany} className="space-y-4">
            <div className="space-y-3 p-4 bg-blue-50/50 border border-blue-100 rounded-xl">
              <div className="flex items-center gap-2 text-blue-800 text-sm font-medium">
                <Building2 className="w-4 h-4" /> Dados da Empresa
              </div>
              <Input label="NIF *" name="nif" value={createForm.nif} onChange={(e) => setCreateForm({ ...createForm, nif: e.target.value })} placeholder="5000000000" required />
              <Input label="Nome da Empresa *" name="nome" value={createForm.nome} onChange={(e) => setCreateForm({ ...createForm, nome: e.target.value })} placeholder="Ex: Minha Empresa, Lda." required />
              <Input label="Endereço" name="endereco" value={createForm.endereco} onChange={(e) => setCreateForm({ ...createForm, endereco: e.target.value })} placeholder="Rua, Bairro, Município" />
              <Input label="Telefone" name="telefone" value={createForm.telefone} onChange={(e) => setCreateForm({ ...createForm, telefone: e.target.value })} placeholder="+244 9XX XXX XXX" />
              <Input label="Email" name="email" type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="geral@empresa.ao" />
            </div>

            <div className="space-y-3 p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl">
              <div className="flex items-center gap-2 text-emerald-800 text-sm font-medium">
                <Users className="w-4 h-4" /> Responsável (Admin da Empresa)
              </div>
              <Input label="Nome do Responsável *" name="responsavel_nome" value={createForm.responsavel_nome} onChange={(e) => setCreateForm({ ...createForm, responsavel_nome: e.target.value })} placeholder="Nome completo" required />
              <Input label="Telefone do Responsável" name="responsavel_telefone" value={createForm.responsavel_telefone} onChange={(e) => setCreateForm({ ...createForm, responsavel_telefone: e.target.value })} placeholder="+244 9XX XXX XXX" />
            </div>

            {createError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {createError}
              </div>
            )}

            <Button type="submit" size="lg" loading={createLoading} className="w-full">
              Criar Empresa e Gerar Código
            </Button>
          </form>
        )}
      </Modal>

      {/* Ver Detalhes Modal */}
      <Modal
        open={!!detailsCompany}
        onClose={() => { setDetailsCompany(null); setDetailsMember(null); }}
        title="Detalhes de Acesso"
        size="lg"
      >
        {detailsCompany && detailsMember && (
          <div className="space-y-5">
            {/* Empresa */}
            <div className="flex items-center gap-3 p-4 bg-slate-50 rounded-xl">
              <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">{detailsCompany.nome}</h3>
                <p className="text-xs text-slate-500">NIF: {detailsCompany.nif}</p>
              </div>
            </div>

            {/* Membro */}
            <div className="flex items-center gap-3 p-4 bg-slate-50 rounded-xl">
              <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">{detailsMember.nome}</h3>
                <p className="text-xs text-slate-500">
                  {PERFIL_LABELS[detailsMember.perfil] || detailsMember.perfil}
                  {detailsMember.telefone && ` · ${detailsMember.telefone}`}
                </p>
              </div>
            </div>

            {/* Código de Acesso */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Código de Acesso</label>
              <div className="flex items-center gap-3">
                <div className="flex-1 px-4 py-3 bg-blue-50 border-2 border-blue-200 rounded-xl text-center">
                  <span className="text-2xl font-bold font-mono tracking-widest text-blue-700">{detailsMember.code}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(detailsMember.code, 'details-code')}
                  className="p-3 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                  title="Copiar Código"
                >
                  {copiedField === 'details-code' ? <Check className="w-5 h-5 text-emerald-600" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Link de Acesso */}
            {detailsCompany.slug && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Link de Acesso</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={detailsCompany.slug ? buildLoginLink(detailsCompany.slug) : ''}
                    className="flex-1 px-3 py-2.5 text-sm font-mono text-slate-700 bg-white border border-slate-300 rounded-lg cursor-text"
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                  />
                  <button
                    onClick={() => detailsCompany.slug && copyToClipboard(buildLoginLink(detailsCompany.slug), 'details-link')}
                    className="p-2.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors shrink-0"
                    title="Copiar Link"
                  >
                    {copiedField === 'details-link' ? <Check className="w-5 h-5 text-emerald-600" /> : <Link2 className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            )}

            {/* Aviso */}
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
              Este link e código podem ser usados a qualquer momento. Não expiram até regenerar o código.
            </div>

            {/* Botões de envio */}
            <div className="grid grid-cols-2 gap-3">
              {detailsCompany.slug && (
                <button
                  onClick={() => {
                    const link = buildLoginLink(detailsCompany.slug ?? '');
                    const msg = `Olá, aqui está o seu acesso ao sistema ${detailsCompany.nome}:%0A%0ALink: ${link}%0ACódigo: ${detailsMember.code}`;
                    window.open(`https://wa.me/?text=${msg}`, '_blank');
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                >
                  <MessageCircle className="w-4 h-4" /> Enviar por WhatsApp
                </button>
              )}
              {detailsCompany.slug && detailsCompany.email && (
                <button
                  onClick={() => {
                    const link = buildLoginLink(detailsCompany.slug ?? '');
                    const subject = `Acesso ao FluxoCaixa Angola PRO — ${detailsCompany.nome}`;
                    const body = `Olá,%0A%0AAqui está o seu acesso ao sistema FluxoCaixa Angola PRO:%0A%0ALink: ${link}%0ACódigo: ${detailsMember.code}%0A%0AEste link e código podem ser usados a qualquer momento.%0A%0ACumprimentos`;
                    window.location.href = `mailto:${detailsCompany.email}?subject=${encodeURIComponent(subject)}&body=${body}`;
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                >
                  <Mail className="w-4 h-4" /> Enviar por Email
                </button>
              )}
              <button
                onClick={() => handleRegenerate(detailsMember.id)}
                disabled={regeneratingId === detailsMember.id}
                className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors disabled:opacity-50"
              >
                {regeneratingId === detailsMember.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Regenerar Código
              </button>
              {detailsCompany.slug && (
                <button
                  onClick={() => detailsCompany.slug && window.open(buildLoginLink(detailsCompany.slug), '_blank')}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <ExternalLink className="w-4 h-4" /> Testar Link
                </button>
              )}
            </div>

            {regenerateError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{regenerateError}</div>
            )}

            <div className="flex justify-end pt-2">
              <Button variant="outline" onClick={() => { setDetailsCompany(null); setDetailsMember(null); }}>Fechar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
