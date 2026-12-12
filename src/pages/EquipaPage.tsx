import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { teamManage, viewCode } from '@/lib/api';
import { TeamMember, Perfil } from '@/lib/types';
import { PERFIL_LABELS, PERFIL_DESCRIPTIONS } from '@/lib/pgcBase';
import { formatDate } from '@/lib/format';
import {
  Users, Plus, KeyRound, Eye, EyeOff, Copy, Check, Ban, CheckCircle2,
  Trash2, RefreshCw, Phone, MessageCircle, AlertTriangle,
} from 'lucide-react';

const PERFIL_OPTIONS: Perfil[] = ['contabilista', 'caixa', 'visualizador'];

export function EquipaPage() {
  const { user } = useAuth();
  const companyId = user?.company_id ?? '';
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ nome: '', perfil: 'contabilista' as Perfil, telefone: '', email: '', observacoes: '' });
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<{ code: string; nome: string; perfil: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // View code modal
  const [viewResult, setViewResult] = useState<{ code: string; nome: string; perfil: string } | null>(null);
  const [viewLoading, setViewLoading] = useState(false);

  // Regenerate modal
  const [regenMember, setRegenMember] = useState<TeamMember | null>(null);
  const [regenLoading, setRegenLoading] = useState(false);
  const [regenResult, setRegenResult] = useState<{ code: string; nome: string } | null>(null);

  // Delete confirmation
  const [deleteMember, setDeleteMember] = useState<TeamMember | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error } = await teamManage(companyId, 'list');
    if (error) {
      setError(error);
    } else {
      setMembers(data?.members || []);
    }
    setLoading(false);
  }, [companyId]);

  useEffect(() => {
    if (companyId) loadMembers();
  }, [companyId, loadMembers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!createForm.nome) {
      setCreateError('Nome é obrigatório.');
      return;
    }
    setCreateLoading(true);
    const { data, error } = await teamManage(companyId, 'create', {
      nome: createForm.nome,
      perfil: createForm.perfil,
      telefone: createForm.telefone || undefined,
      email: createForm.email || undefined,
      observacoes: createForm.observacoes || undefined,
    });
    setCreateLoading(false);
    if (error || !data) {
      setCreateError(error ?? 'Erro ao criar membro.');
      return;
    }
    setCreatedCode({ code: data.code, nome: data.member.nome, perfil: data.member.perfil });
    setCreateForm({ nome: '', perfil: 'contabilista', telefone: '', email: '', observacoes: '' });
    loadMembers();
  };

  const handleViewCode = async (member: TeamMember) => {
    setViewLoading(true);
    const { data, error } = await viewCode(member.id, companyId);
    setViewLoading(false);
    if (error || !data) {
      setError(error ?? 'Erro ao ver código');
      return;
    }
    setViewResult(data);
  };

  const handleRegenerate = async () => {
    if (!regenMember) return;
    setRegenLoading(true);
    const { data, error } = await teamManage(companyId, 'regenerate', { member_id: regenMember.id });
    setRegenLoading(false);
    if (error || !data) {
      setError(error ?? 'Erro ao regenerar código');
      return;
    }
    setRegenResult({ code: data.code, nome: regenMember.nome });
    loadMembers();
  };

  const handleToggle = async (member: TeamMember) => {
    const { error } = await teamManage(companyId, 'toggle', { member_id: member.id });
    if (error) {
      setError(error);
      return;
    }
    loadMembers();
  };

  const handleDelete = async () => {
    if (!deleteMember) return;
    setDeleteLoading(true);
    const { error } = await teamManage(companyId, 'delete', { member_id: deleteMember.id });
    setDeleteLoading(false);
    if (error) {
      setError(error);
      setDeleteMember(null);
      return;
    }
    setDeleteMember(null);
    loadMembers();
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareWhatsApp = (code: string, nome: string, perfil: string) => {
    const perfilLabel = PERFIL_LABELS[perfil] || perfil;
    const companyName = user?.company?.nome || '';
    const msg = `Olá ${nome}, aqui está o seu código de acesso ao FluxoCaixa Angola PRO para a empresa ${companyName}.%0A%0A*Código de acesso:* ${code}%0A*Perfil:* ${perfilLabel}%0A%0AAceda em: https://fluxocaixa.ao%0AO código é pessoal e intransmissível.`;
    window.open(`https://wa.me/?text=${msg}`, '_blank');
  };

  if (user?.perfil !== 'admin_empresa') {
    return (
      <div className="flex items-center justify-center py-20 text-center">
        <div>
          <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-3" />
          <p className="text-slate-600 font-medium">Apenas o Responsável pode gerir a equipa.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" /> Equipa e Códigos
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Gira os códigos de acesso da sua equipa. Cada membro tem o seu próprio código de 6 dígitos.
          </p>
        </div>
        <Button onClick={() => { setShowCreate(true); setCreatedCode(null); setCreateError(null); }}>
          <Plus className="w-4 h-4" /> Adicionar Membro
        </Button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 border-3 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
        </div>
      ) : members.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p className="text-sm">Ainda não há membros na equipa.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {members.map(m => {
            const isYou = m.perfil === 'admin_empresa';
            return (
              <div key={m.id} className={`bg-white rounded-xl border p-5 ${m.anulado_em ? 'border-slate-200 opacity-60' : 'border-slate-200'}`}>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      m.perfil === 'admin_empresa' ? 'bg-blue-100' :
                      m.perfil === 'contabilista' ? 'bg-amber-100' :
                      m.perfil === 'caixa' ? 'bg-emerald-100' : 'bg-slate-100'
                    }`}>
                      <Users className={`w-5 h-5 ${
                        m.perfil === 'admin_empresa' ? 'text-blue-600' :
                        m.perfil === 'contabilista' ? 'text-amber-600' :
                        m.perfil === 'caixa' ? 'text-emerald-600' : 'text-slate-600'
                      }`} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-900">{m.nome}</h3>
                        {isYou && <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs font-medium rounded-full">Você</span>}
                        <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                          m.perfil === 'admin_empresa' ? 'bg-blue-50 text-blue-700' :
                          m.perfil === 'contabilista' ? 'bg-amber-50 text-amber-700' :
                          m.perfil === 'caixa' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {PERFIL_LABELS[m.perfil] || m.perfil}
                        </span>
                        {!m.is_active && !m.anulado_em && (
                          <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-medium rounded-full">Desativado</span>
                        )}
                        {m.anulado_em && (
                          <span className="px-2 py-0.5 bg-slate-200 text-slate-600 text-xs font-medium rounded-full">Eliminado</span>
                        )}
                      </div>
                      <div className="text-sm text-slate-500 mt-0.5">{PERFIL_DESCRIPTIONS[m.perfil] || ''}</div>
                      <div className="text-xs text-slate-400 mt-1 flex items-center gap-3 flex-wrap">
                        {m.telefone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {m.telefone}</span>}
                        {m.last_access && <span>Último acesso: {formatDate(m.last_access)}</span>}
                      </div>
                    </div>
                  </div>

                  {!m.anulado_em && (
                    <div className="flex gap-2 flex-wrap shrink-0">
                      <Button variant="outline" size="sm" onClick={() => handleViewCode(m)} loading={viewLoading && viewResult?.nome === m.nome}>
                        <Eye className="w-4 h-4" /> Ver Código
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => { setRegenMember(m); setRegenResult(null); }}>
                        <RefreshCw className="w-4 h-4" /> Regenerar
                      </Button>
                      {!isYou && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggle(m)}
                            className={m.is_active ? 'text-amber-600 hover:bg-amber-50 border-amber-200' : 'text-emerald-600 hover:bg-emerald-50 border-emerald-200'}
                          >
                            {m.is_active ? <><Ban className="w-4 h-4" /> Desativar</> : <><CheckCircle2 className="w-4 h-4" /> Ativar</>}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDeleteMember(m)}
                            className="text-red-600 hover:bg-red-50 border-red-200"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Member Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Adicionar Membro da Equipa" size="md">
        {createdCode ? (
          <div className="text-center py-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-1">Membro Adicionado!</h3>
            <p className="text-slate-500 text-sm mb-6">
              Código de acesso para <strong>{createdCode.nome}</strong> ({PERFIL_LABELS[createdCode.perfil]}):
            </p>
            <div className="flex items-center justify-center gap-3 mb-4">
              <div className="px-6 py-3 bg-blue-50 border-2 border-blue-200 rounded-xl">
                <span className="text-2xl font-bold font-mono tracking-widest text-blue-700">
                  {createdCode.code}
                </span>
              </div>
              <button
                onClick={() => copyText(createdCode.code)}
                className="p-3 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Copiar"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-600" /> : <Copy className="w-5 h-5" />}
              </button>
            </div>
            <button
              onClick={() => shareWhatsApp(createdCode.code, createdCode.nome, createdCode.perfil)}
              className="inline-flex items-center gap-2 text-emerald-600 hover:text-emerald-700 text-sm font-medium mb-6"
            >
              <MessageCircle className="w-4 h-4" /> Partilhar via WhatsApp
            </button>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 text-left mb-4">
              Guarde este código em local seguro. Entregue-o ao membro da equipa. O código é pessoal e intransmissível.
            </div>
            <Button className="w-full" onClick={() => { setShowCreate(false); setCreatedCode(null); }}>
              Fechar
            </Button>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            <Input label="Nome *" name="nome" value={createForm.nome} onChange={(e) => setCreateForm({ ...createForm, nome: e.target.value })} placeholder="Nome completo" required />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Perfil</label>
              <select
                value={createForm.perfil}
                onChange={(e) => setCreateForm({ ...createForm, perfil: e.target.value as Perfil })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
              >
                {PERFIL_OPTIONS.map(p => (
                  <option key={p} value={p}>{PERFIL_LABELS[p]} — {PERFIL_DESCRIPTIONS[p]}</option>
                ))}
              </select>
            </div>
            <Input label="Telefone" name="telefone" value={createForm.telefone} onChange={(e) => setCreateForm({ ...createForm, telefone: e.target.value })} placeholder="+244 9XX XXX XXX" />
            <Input label="Email" name="email" type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="email@exemplo.ao" />
            <Input label="Observações" name="observacoes" value={createForm.observacoes} onChange={(e) => setCreateForm({ ...createForm, observacoes: e.target.value })} placeholder="Notas internas (opcional)" />

            {createError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {createError}
              </div>
            )}

            <Button type="submit" size="lg" loading={createLoading} className="w-full">
              Criar Membro e Gerar Código
            </Button>
          </form>
        )}
      </Modal>

      {/* View Code Modal */}
      <Modal open={!!viewResult} onClose={() => setViewResult(null)} title="Código de Acesso" size="sm">
        {viewResult && (
          <div className="text-center py-2">
            <p className="text-slate-500 text-sm mb-2">
              {viewResult.nome} · {PERFIL_LABELS[viewResult.perfil] || viewResult.perfil}
            </p>
            <div className="flex items-center justify-center gap-3 mb-4">
              <div className="px-6 py-3 bg-blue-50 border-2 border-blue-200 rounded-xl">
                <span className="text-2xl font-bold font-mono tracking-widest text-blue-700">
                  {viewResult.code}
                </span>
              </div>
              <button
                onClick={() => copyText(viewResult.code)}
                className="p-3 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Copiar"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-600" /> : <Copy className="w-5 h-5" />}
              </button>
            </div>
            <button
              onClick={() => shareWhatsApp(viewResult.code, viewResult.nome, viewResult.perfil)}
              className="inline-flex items-center gap-2 text-emerald-600 hover:text-emerald-700 text-sm font-medium"
            >
              <MessageCircle className="w-4 h-4" /> Partilhar via WhatsApp
            </button>
          </div>
        )}
      </Modal>

      {/* Regenerate Code Modal */}
      <Modal open={!!regenMember} onClose={() => { setRegenMember(null); setRegenResult(null); }} title="Regenerar Código" size="sm">
        {regenMember && (
          regenResult ? (
            <div className="text-center py-2">
              <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-600" />
              </div>
              <h3 className="font-bold text-slate-900 mb-1">Código Regenerado!</h3>
              <p className="text-slate-500 text-sm mb-4">Novo código para {regenResult.nome}:</p>
              <div className="flex items-center justify-center gap-3 mb-4">
                <div className="px-6 py-3 bg-blue-50 border-2 border-blue-200 rounded-xl">
                  <span className="text-2xl font-bold font-mono tracking-widest text-blue-700">
                    {regenResult.code}
                  </span>
                </div>
                <button
                  onClick={() => copyText(regenResult.code)}
                  className="p-3 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  {copied ? <Check className="w-5 h-5 text-emerald-600" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 text-left mb-4">
                O código anterior deixou de funcionar. Entregue o novo código ao membro.
              </div>
              <Button className="w-full" onClick={() => { setRegenMember(null); setRegenResult(null); }}>
                Fechar
              </Button>
            </div>
          ) : (
            <div className="text-center py-2">
              <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                <AlertTriangle className="w-7 h-7 text-amber-600" />
              </div>
              <h3 className="font-bold text-slate-900 mb-1">Confirmar Regeneração</h3>
              <p className="text-slate-500 text-sm mb-5">
                Vai gerar um novo código para <strong>{regenMember.nome}</strong>.
                O código atual deixará de funcionar imediatamente.
              </p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setRegenMember(null)}>
                  Cancelar
                </Button>
                <Button className="flex-1" loading={regenLoading} onClick={handleRegenerate}>
                  Regenerar
                </Button>
              </div>
            </div>
          )
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal open={!!deleteMember} onClose={() => setDeleteMember(null)} title="Eliminar Membro" size="sm">
        {deleteMember && (
          <div className="text-center py-2">
            <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-7 h-7 text-red-600" />
            </div>
            <h3 className="font-bold text-slate-900 mb-1">Confirmar Eliminação</h3>
            <p className="text-slate-500 text-sm mb-5">
              Vai eliminar <strong>{deleteMember.nome}</strong> da equipa.
              O código de acesso deixará de funcionar. Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setDeleteMember(null)}>
                Cancelar
              </Button>
              <Button variant="danger" className="flex-1" loading={deleteLoading} onClick={handleDelete}>
                Eliminar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
