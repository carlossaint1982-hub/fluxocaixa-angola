import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { insertAuditLog } from '@/lib/api';
import { PgcAccount, Budget } from '@/lib/types';
import { formatKz, formatNumberInput, parseKzInput, MESES } from '@/lib/format';
import { CLASSE_DFC_LABELS } from '@/lib/pgcBase';
import { Plus, Edit, Ban, CalendarClock } from 'lucide-react';

export function OrcamentoPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const canEdit = user?.perfil === 'admin_empresa' || user?.perfil === 'contabilista';

  const [accounts, setAccounts] = useState<PgcAccount[]>([]);
  const [budgets, setBudgets] = useState<(Budget & { pgc_account: PgcAccount })[]>([]);
  const [loading, setLoading] = useState(true);
  const [ano, setAno] = useState(new Date().getFullYear());
  const [filterClasse, setFilterClasse] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const [accRes, budRes] = await Promise.all([
      supabase.from('pgc_accounts').select('*').eq('company_id', companyId).eq('ativa', true).order('codigo_pgc'),
      supabase.from('budgets').select('*, pgc_account:pgc_accounts(*)').eq('company_id', companyId).eq('ano', ano).is('anulado_em', null).order('mes'),
    ]);
    setAccounts(accRes.data as PgcAccount[] ?? []);
    setBudgets(budRes.data as (Budget & { pgc_account: PgcAccount })[] ?? []);
    setLoading(false);
  }, [companyId, ano]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    return budgets.filter((b) => filterClasse === 'all' || b.pgc_account?.classe_dfc === filterClasse);
  }, [budgets, filterClasse]);

  // Grelha mensal
  const grelha = useMemo(() => {
    const map = new Map<string, Budget[]>();
    filtered.forEach((b) => {
      const key = b.pgc_account_id;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(b);
    });
    const result: { acc: PgcAccount; meses: number[]; total: number }[] = [];
    map.forEach((buds, accId) => {
      const acc = accounts.find((a) => a.id === accId);
      if (!acc) return;
      const meses: number[] = Array(12).fill(0);
      buds.forEach((b) => { meses[b.mes - 1] = Number(b.valor); });
      result.push({ acc, meses, total: meses.reduce((s, v) => s + v, 0) });
    });
    return result;
  }, [filtered, accounts]);

  const totaisMes = useMemo(() => {
    const t = Array(12).fill(0);
    grelha.forEach((r) => r.meses.forEach((v, i) => { t[i] += v; }));
    return t;
  }, [grelha]);

  const totalGeral = totaisMes.reduce((s, v) => s + v, 0);

  const anular = async (b: Budget) => {
    if (!confirm('Confirma a anulação desta linha orçamental?')) return;
    const { error } = await supabase.from('budgets').update({ anulado_em: new Date().toISOString() }).eq('id', b.id);
    if (error) return;
    await insertAuditLog(companyId!, 'budgets', b.id, 'anular', { ...b } as never, null, `Orçamento anulado: ${b.ano}/${b.mes}`);
    load();
  };

  const exportHeaders = ['Conta', ...MESES.map((m) => m), 'Total'];
  const exportRows = grelha.map((r) => [
    `${r.acc.codigo_pgc} - ${r.acc.nome}`,
    ...r.meses.map((v) => formatKz(v)),
    formatKz(r.total),
  ]);
  exportRows.push(['Total Geral', ...totaisMes.map((v) => formatKz(v)), formatKz(totalGeral)]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Fluxo de caixa planificado por rubrica</p>
          <p className="text-slate-400 text-xs mt-0.5">Ano {ano}</p>
        </div>
        <div className="flex items-end gap-3">
          <div className="w-32">
            <Select label="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))}>
              {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 5 + i).map((a) => <option key={a} value={a}>{a}</option>)}
            </Select>
          </div>
          <div className="w-48">
            <Select label="Classe" value={filterClasse} onChange={(e) => setFilterClasse(e.target.value)}>
              <option value="all">Todas</option>
              <option value="operacional">Operacionais</option>
              <option value="investimento">Investimento</option>
              <option value="financiamento">Financiamento</option>
            </Select>
          </div>
          {canEdit && <Button onClick={() => { setEditing(null); setModalOpen(true); }}><Plus className="w-4 h-4" /> Lançar</Button>}
        </div>
      </div>

      {canEdit && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <CalendarClock className="w-4 h-4" />
          Para lançar orçamento, seleccione uma rubrica ativa, um mês e valor.
        </div>
      )}

      <Card>
        <CardHeader
          title={`Orçamento ${ano}`}
          subtitle={`${grelha.length} rubricas com orçamento`}
          action={
            <ExportButtons
              title={`Orçamento ${ano}`}
              company={user?.company?.nome ?? ''}
              periodLabel={`Ano ${ano}`}
              headers={exportHeaders}
              rows={exportRows}
              summary={[{ label: 'Total Geral', value: formatKz(totalGeral) }]}
            />
          }
        />
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : grelha.length === 0 ? (
          <EmptyState message="Sem registos neste período" icon={<CalendarClock className="w-7 h-7" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs">
                  <th className="text-left px-4 py-3 font-semibold sticky left-0 bg-slate-50">Conta</th>
                  {MESES.map((m) => <th key={m} className="text-right px-2 py-3 font-semibold">{m.slice(0, 3)}</th>)}
                  <th className="text-right px-4 py-3 font-semibold">Total</th>
                  {canEdit && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody>
                {grelha.map((r) => (
                  <tr key={r.acc.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-xs text-slate-600">{r.acc.codigo_pgc}</div>
                      <div className="text-xs text-slate-600">{r.acc.nome}</div>
                    </td>
                    {r.meses.map((v, i) => (
                      <td key={i} className={`px-2 py-2.5 text-right font-mono text-xs ${v > 0 ? 'text-slate-700' : 'text-slate-300'}`}>
                        {v > 0 ? formatKz(v).replace(' Kz', '') : '—'}
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{formatKz(r.total)}</td>
                    {canEdit && (
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1">
                          <button onClick={() => { const b = budgets.find((bb) => bb.pgc_account_id === r.acc.id && bb.mes === r.meses.findIndex((mv) => mv > 0) + 1); if (b) { setEditing(b); setModalOpen(true); } }} className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors" title="Editar">
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                  <td className="px-4 py-3 text-slate-800">Total Geral</td>
                  {totaisMes.map((v, i) => <td key={i} className="px-2 py-3 text-right text-slate-700">{formatKz(v).replace(' Kz', '')}</td>)}
                  <td className="px-4 py-3 text-right text-slate-900">{formatKz(totalGeral)}</td>
                  {canEdit && <td></td>}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Lista de lançamentos orçamentais */}
      {filtered.length > 0 && (
        <Card>
          <CardHeader title="Lançamentos Orçamentais" subtitle={`${filtered.length} registos`} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-semibold">Rubrica</th>
                  <th className="text-left px-4 py-3 font-semibold">Mês</th>
                  <th className="text-right px-4 py-3 font-semibold">Valor</th>
                  <th className="text-left px-4 py-3 font-semibold">Observações</th>
                  {canEdit && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-xs text-slate-600">{b.pgc_account?.codigo_pgc}</span>
                      <span className="text-slate-600 text-xs ml-2">{b.pgc_account?.nome}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{MESES[b.mes - 1]} {b.ano}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-slate-800">{formatKz(b.valor)}</td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">{b.observacoes ?? '—'}</td>
                    {canEdit && (
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1">
                          <button onClick={() => { setEditing(b); setModalOpen(true); }} className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"><Edit className="w-3.5 h-3.5" /></button>
                          <button onClick={() => anular(b)} className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"><Ban className="w-3.5 h-3.5" /></button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {modalOpen && (
        <BudgetModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          accounts={accounts}
          companyId={companyId!}
          ano={ano}
          onSaved={() => { setModalOpen(false); load(); }}
        />
      )}
    </div>
  );
}

function BudgetModal({ open, onClose, editing, accounts, companyId, ano, onSaved }: {
  open: boolean; onClose: () => void; editing: Budget | null; accounts: PgcAccount[]; companyId: string; ano: number; onSaved: () => void;
}) {
  const [pgcAccountId, setPgcAccountId] = useState(editing?.pgc_account_id ?? accounts[0]?.id ?? '');
  const [mes, setMes] = useState(editing?.mes ?? new Date().getMonth() + 1);
  const [valorStr, setValorStr] = useState(editing ? formatNumberInput(String(editing.valor)) : '');
  const [observacoes, setObservacoes] = useState(editing?.observacoes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const valor = parseKzInput(valorStr);
    if (!pgcAccountId || valor <= 0) {
      setError('Selecione uma rubrica e introduza um valor válido.');
      setSaving(false);
      return;
    }
    const payload = { company_id: companyId, pgc_account_id: pgcAccountId, ano, mes, valor, observacoes: observacoes || null };

    if (editing) {
      const valorAnterior = { ...editing };
      const { error: err } = await supabase.from('budgets').update({ valor, observacoes: observacoes || null }).eq('id', editing.id);
      if (err) { setError(err.message); setSaving(false); return; }
      await insertAuditLog(companyId, 'budgets', editing.id, 'editar', valorAnterior as never, payload as never, `Orçamento editado: ${ano}/${mes}`);
    } else {
      const { error: err } = await supabase.from('budgets').insert({ ...payload, anulado_em: null });
      if (err) {
        if (err.code === '23505') setError('Já existe orçamento para esta rubrica neste mês. Edite o existente.');
        else setError(err.message);
        setSaving(false);
        return;
      }
      await insertAuditLog(companyId, 'budgets', null, 'criar', null, payload as never, `Orçamento criado: ${ano}/${mes}`);
    }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar Orçamento' : 'Lançar Orçamento'}>
      <div className="space-y-4">
        <Select label="Conta *" value={pgcAccountId} onChange={(e) => setPgcAccountId(e.target.value)}>
          <option value="">Selecione...</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.codigo_pgc} - {a.nome}</option>)}
        </Select>
        <div className="grid grid-cols-2 gap-4">
          <Select label="Mês *" value={mes} onChange={(e) => setMes(Number(e.target.value))}>
            {MESES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </Select>
          <Input
            label="Valor (Kz) *"
            value={valorStr}
            onChange={(e) => setValorStr(formatNumberInput(e.target.value))}
            placeholder="0,00"
          />
        </div>
        <Textarea label="Observações" value={observacoes ?? ''} onChange={(e) => setObservacoes(e.target.value)} rows={2} placeholder="Notas adicionais..." />
        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving}>Guardar</Button>
        </div>
      </div>
    </Modal>
  );
}
