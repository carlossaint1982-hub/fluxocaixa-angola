import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { insertAuditLog } from '@/lib/api';
import { Subscription, TipoSubscricao } from '@/lib/types';
import { formatDate } from '@/lib/format';
import { ESTADO_LABELS, PERIODO_LABELS } from '@/lib/pgcBase';
import { CreditCard, Plus, Upload, CheckCircle, Clock, XCircle } from 'lucide-react';

export function SubscricaoPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const canEdit = user?.perfil === 'admin_empresa';
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const { data } = await supabase.from('subscriptions').select('*').eq('company_id', companyId).order('created_at', { ascending: false });
    setSubs(data as Subscription[] ?? []);
    setLoading(false);
  }, [companyId]);

  useEffect(() => { load(); }, [load]);

  const subAtiva = subs.find((s) => s.estado === 'aprovado' && new Date(s.data_fim) >= new Date());
  const subPendente = subs.find((s) => s.estado === 'pendente');

  const estadoIcon = (estado: string) => {
    if (estado === 'aprovado') return <CheckCircle className="w-4 h-4 text-emerald-500" />;
    if (estado === 'pendente') return <Clock className="w-4 h-4 text-amber-500" />;
    if (estado === 'expirado' || estado === 'recusado') return <XCircle className="w-4 h-4 text-red-500" />;
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Gestão de subscrição da empresa</p>
          <p className="text-slate-400 text-xs mt-0.5">{user?.company?.nome}</p>
        </div>
        {canEdit && <Button onClick={() => setModalOpen(true)}><Plus className="w-4 h-4" /> Nova Subscrição</Button>}
      </div>

      {/* Estado atual */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader title="Estado da Subscrição" subtitle={subAtiva ? 'Subscrição ativa' : subPendente ? 'Aguarda aprovação' : 'Sem subscrição ativa'} />
          <CardBody>
            {subAtiva ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center">
                    <CheckCircle className="w-6 h-6 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-slate-900">{PERIODO_LABELS[subAtiva.tipo]}</p>
                    <p className="text-sm text-slate-500">De {formatDate(subAtiva.data_inicio)} a {formatDate(subAtiva.data_fim)}</p>
                  </div>
                  <div className="ml-auto"><Badge color="green">Ativa</Badge></div>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500">Método de Pagamento</p>
                    <p className="text-sm font-medium text-slate-700">{subAtiva.metodo_pagamento ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Comprovativo</p>
                    <p className="text-sm font-medium text-slate-700">{subAtiva.comprovativo_url ? 'Enviado' : 'Não enviado'}</p>
                  </div>
                </div>
              </div>
            ) : subPendente ? (
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center">
                  <Clock className="w-6 h-6 text-amber-600" />
                </div>
                <div>
                  <p className="text-lg font-semibold text-slate-900">Subscrição Pendente</p>
                  <p className="text-sm text-slate-500">{PERIODO_LABELS[subPendente.tipo]} - Aguarda aprovação do administrador SaaS</p>
                </div>
                <div className="ml-auto"><Badge color="amber">Pendente</Badge></div>
              </div>
            ) : (
              <EmptyState message="Nenhuma subscrição registada" icon={<CreditCard className="w-7 h-7" />} />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Resumo" />
          <CardBody>
            <div className="space-y-3">
              <div className="flex justify-between"><span className="text-sm text-slate-600">Total de subscrições</span><span className="text-sm font-semibold text-slate-800">{subs.length}</span></div>
              <div className="flex justify-between"><span className="text-sm text-slate-600">Aprovadas</span><span className="text-sm font-semibold text-emerald-600">{subs.filter((s) => s.estado === 'aprovado').length}</span></div>
              <div className="flex justify-between"><span className="text-sm text-slate-600">Pendentes</span><span className="text-sm font-semibold text-amber-600">{subs.filter((s) => s.estado === 'pendente').length}</span></div>
              <div className="flex justify-between"><span className="text-sm text-slate-600">Expiradas/Recusadas</span><span className="text-sm font-semibold text-red-600">{subs.filter((s) => s.estado === 'expirado' || s.estado === 'recusado').length}</span></div>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Histórico */}
      <Card>
        <CardHeader title="Histórico de Subscrições" />
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : subs.length === 0 ? (
          <EmptyState message="Sem registos" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                  <th className="text-left px-4 py-3 font-semibold">Período</th>
                  <th className="text-left px-4 py-3 font-semibold">Estado</th>
                  <th className="text-left px-4 py-3 font-semibold">Pagamento</th>
                  <th className="text-left px-4 py-3 font-semibold">Comprovativo</th>
                </tr>
              </thead>
              <tbody>
                {subs.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-3 text-slate-700">{PERIODO_LABELS[s.tipo]}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{formatDate(s.data_inicio)} a {formatDate(s.data_fim)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {estadoIcon(s.estado)}
                        <Badge color={s.estado === 'aprovado' ? 'green' : s.estado === 'pendente' ? 'amber' : 'red'}>
                          {ESTADO_LABELS[s.estado]}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{s.metodo_pagamento ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      {s.comprovativo_url ? <a href={s.comprovativo_url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Ver comprovativo</a> : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modalOpen && (
        <SubscricaoModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          companyId={companyId!}
          onSaved={() => { setModalOpen(false); load(); }}
        />
      )}
    </div>
  );
}

function SubscricaoModal({ open, onClose, companyId, onSaved }: {
  open: boolean; onClose: () => void; companyId: string; onSaved: () => void;
}) {
  const [tipo, setTipo] = useState<TipoSubscricao>('mensal');
  const [dataInicio, setDataInicio] = useState(new Date().toISOString().slice(0, 10));
  const [metodoPagamento, setMetodoPagamento] = useState('multicaixa_express');
  const [comprovativoUrl, setComprovativoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calcularFim = () => {
    const inicio = new Date(dataInicio);
    if (tipo === 'mensal') return new Date(inicio.getFullYear(), inicio.getMonth() + 1, inicio.getDate());
    if (tipo === 'trimestral') return new Date(inicio.getFullYear(), inicio.getMonth() + 3, inicio.getDate());
    return new Date(inicio.getFullYear() + 1, inicio.getMonth(), inicio.getDate());
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const dataFim = calcularFim().toISOString().slice(0, 10);
    const payload = {
      company_id: companyId, tipo, data_inicio: dataInicio, data_fim: dataFim,
      estado: 'pendente', metodo_pagamento: metodoPagamento, comprovativo_url: comprovativoUrl || null,
    };
    const { error: err } = await supabase.from('subscriptions').insert(payload);
    if (err) { setError(err.message); setSaving(false); return; }
    await insertAuditLog(companyId, 'subscriptions', null, 'criar', null, payload as never, `Subscrição ${tipo} criada`);
    setSaving(false);
    onSaved();
  };

  const metodos = [
    { value: 'multicaixa_express', label: 'Multicaixa Express' },
    { value: 'transferencia', label: 'Transferência Bancária' },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Nova Subscrição">
      <div className="space-y-4">
        <Select label="Tipo de Subscrição" value={tipo} onChange={(e) => setTipo(e.target.value as TipoSubscricao)}>
          <option value="mensal">Mensal</option>
          <option value="trimestral">Trimestral</option>
          <option value="anual">Anual</option>
        </Select>
        <Input label="Data de Início" type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
        <div className="p-3 bg-slate-50 rounded-lg text-sm text-slate-600">
          Data de fim calculada: <span className="font-medium text-slate-800">{formatDate(calcularFim())}</span>
        </div>
        <Select label="Método de Pagamento" value={metodoPagamento} onChange={(e) => setMetodoPagamento(e.target.value)}>
          {metodos.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Comprovativo de Pagamento</label>
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <Upload className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={comprovativoUrl}
                onChange={(e) => setComprovativoUrl(e.target.value)}
                placeholder="URL do comprovativo (link)"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">Insira o link do comprovativo de pagamento (Multicaixa Express ou transferência).</p>
        </div>
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
          A subscrição ficará com estado "Pendente" até aprovação pelo Super Admin SaaS.
        </div>
        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving}>Submeter</Button>
        </div>
      </div>
    </Modal>
  );
}
