import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { PeriodoSelector, getPeriodoLabel, getPeriodoRange, PeriodoSelecionado } from '@/components/PeriodoSelector';
import { insertAuditLog } from '@/lib/api';
import { PgcAccount, JournalEntry, TipoFluxo, ThirdParty } from '@/lib/types';

const CODIGOS_TESOURARIA = ['43.1', '43.2', '45.1', '45.2'];
const CODIGOS_INVESTIMENTO = ['11', '12', '13', '14'];
import { formatKz, formatNumberInput, parseKzInput, formatDate } from '@/lib/format';
import { formatClassification } from '@/lib/pgcBase';
import { Plus, Edit, Ban, Search, Receipt, ArrowUpCircle, ArrowDownCircle, AlertCircle } from 'lucide-react';

export function DiarioPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const canEdit = user?.perfil === 'admin_empresa' || user?.perfil === 'contabilista';

  const [accounts, setAccounts] = useState<PgcAccount[]>([]);
  const [movementAccounts, setMovementAccounts] = useState<PgcAccount[]>([]);
  const [tesourariaAccounts, setTesourariaAccounts] = useState<PgcAccount[]>([]);
  const [thirdPartyByAccount, setThirdPartyByAccount] = useState<Map<string, ThirdParty>>(new Map());
  const [entries, setEntries] = useState<(JournalEntry & { pgc_account: PgcAccount })[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoSelecionado>({ tipo: 'mes', ano: new Date().getFullYear(), mes: new Date().getMonth() + 1 });
  const [search, setSearch] = useState('');
  const [filterTipo, setFilterTipo] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JournalEntry | null>(null);

  const range = getPeriodoRange(periodo);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const [accRes, entRes, tpRes] = await Promise.all([
      supabase.from('pgc_accounts').select('*').eq('company_id', companyId).eq('ativa', true).eq('is_movement', true).order('codigo_pgc'),
      supabase.from('journal_entries')
        .select('*, pgc_account:pgc_accounts(*)')
        .eq('company_id', companyId)
        .gte('data', range.inicio)
        .lte('data', range.fim)
        .is('anulado_em', null)
        .order('data', { ascending: false }),
      supabase.from('third_parties').select('*').eq('company_id', companyId),
    ]);
    const tps = (tpRes.data as ThirdParty[]) ?? [];
    const tpMap = new Map<string, ThirdParty>();
    tps.forEach((tp) => { if (tp.pgc_account_id) tpMap.set(tp.pgc_account_id, tp); });
    setThirdPartyByAccount(tpMap);
    const accs = (accRes.data as PgcAccount[]) ?? [];
    setAccounts(accs);
    setMovementAccounts(accs);
    setTesourariaAccounts(accs.filter((a) => CODIGOS_TESOURARIA.some((c) => a.codigo_pgc === c || a.codigo_pgc.startsWith(c + '.'))));
    setEntries(entRes.data as (JournalEntry & { pgc_account: PgcAccount })[] ?? []);
    setLoading(false);
  }, [companyId, range.inicio, range.fim]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      const matchSearch = !search || e.descricao.toLowerCase().includes(search.toLowerCase()) || e.documento?.toLowerCase().includes(search.toLowerCase());
      const matchTipo = filterTipo === 'all' || e.tipo_fluxo === filterTipo;
      return matchSearch && matchTipo;
    });
  }, [entries, search, filterTipo]);

  const totalEntradas = filtered.filter((e) => e.tipo_fluxo === 'entrada').reduce((s, e) => s + Number(e.valor), 0);
  const totalSaidas = filtered.filter((e) => e.tipo_fluxo === 'saida').reduce((s, e) => s + Number(e.valor), 0);

  const anular = async (e: JournalEntry) => {
    if (!confirm('Confirma a anulação deste lançamento? O registo não será apagado, apenas anulado.')) return;
    const { error } = await supabase.from('journal_entries').update({ anulado_em: new Date().toISOString() }).eq('id', e.id);
    if (error) return;
    await insertAuditLog(companyId!, 'journal_entries', e.id, 'anular', { ...e } as never, null, `Lançamento anulado: ${e.descricao}`);
    load();
  };

  const exportHeaders = ['Nº Documento', 'Data', 'Cód. PGC', 'Conta', 'Descrição', 'Tipo', 'Valor'];
  const exportRows = filtered.map((e) => [
    e.documento ?? '',
    formatDate(e.data),
    e.pgc_account?.codigo_pgc ?? '',
    e.pgc_account?.nome ?? '',
    e.descricao,
    e.tipo_fluxo === 'entrada' ? 'Entrada' : 'Saída',
    formatKz(e.valor),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Lançamentos de movimentos de caixa</p>
          <p className="text-slate-400 text-xs mt-0.5">Período: {getPeriodoLabel(periodo)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodoSelector value={periodo} onChange={setPeriodo} />
          {canEdit && <Button onClick={() => { setEditing(null); setModalOpen(true); }}><Plus className="w-4 h-4" /> Novo Lançamento</Button>}
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 text-emerald-600 mb-2"><ArrowUpCircle className="w-5 h-5" /><span className="text-sm text-slate-600">Entradas</span></div>
          <p className="text-xl font-bold text-slate-900">{formatKz(totalEntradas)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 text-red-600 mb-2"><ArrowDownCircle className="w-5 h-5" /><span className="text-sm text-slate-600">Saídas</span></div>
          <p className="text-xl font-bold text-slate-900">{formatKz(totalSaidas)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 text-blue-600 mb-2"><Receipt className="w-5 h-5" /><span className="text-sm text-slate-600">Saldo do Período</span></div>
          <p className={`text-xl font-bold ${totalEntradas - totalSaidas >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatKz(totalEntradas - totalSaidas)}</p>
        </div>
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Pesquisar por descrição ou documento..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select value={filterTipo} onChange={(e) => setFilterTipo(e.target.value)}>
              <option value="all">Todos os fluxos</option>
              <option value="entrada">Entradas</option>
              <option value="saida">Saídas</option>
            </Select>
          </div>
          <ExportButtons
            title="Diário de Caixa"
            company={user?.company?.nome ?? ''}
            periodLabel={getPeriodoLabel(periodo)}
            headers={exportHeaders}
            rows={exportRows}
            summary={[
              { label: 'Total Entradas', value: formatKz(totalEntradas) },
              { label: 'Total Saídas', value: formatKz(totalSaidas) },
              { label: 'Saldo', value: formatKz(totalEntradas - totalSaidas) },
            ]}
          />
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : filtered.length === 0 ? (
          <EmptyState message="Sem registos neste período" icon={<Receipt className="w-7 h-7" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-semibold">Nº Documento</th>
                  <th className="text-left px-4 py-3 font-semibold">Data</th>
                  <th className="text-left px-4 py-3 font-semibold">Conta</th>
                  <th className="text-left px-4 py-3 font-semibold">Descrição</th>
                  <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                  <th className="text-right px-4 py-3 font-semibold">Valor</th>
                  <th className="text-left px-4 py-3 font-semibold">Documento</th>
                  {canEdit && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-mono text-xs text-blue-700 font-medium whitespace-nowrap">{e.documento ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{formatDate(e.data)}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-slate-600">{e.pgc_account?.codigo_pgc}</div>
                      <div className="text-xs text-slate-500">{e.pgc_account?.nome}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-800">{e.descricao}</td>
                    <td className="px-4 py-3">
                      <Badge color={e.tipo_fluxo === 'entrada' ? 'green' : 'red'}>
                        {e.tipo_fluxo === 'entrada' ? 'Entrada' : 'Saída'}
                      </Badge>
                    </td>
                    <td className={`px-4 py-3 text-right font-medium ${e.tipo_fluxo === 'entrada' ? 'text-emerald-600' : 'text-red-600'}`}>
                      {e.tipo_fluxo === 'entrada' ? '+' : '-'}{formatKz(e.valor)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{e.documento ?? '—'}</td>
                    {canEdit && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={() => { setEditing(e); setModalOpen(true); }} className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"><Edit className="w-3.5 h-3.5" /></button>
                          <button onClick={() => anular(e)} className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"><Ban className="w-3.5 h-3.5" /></button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modalOpen && (
        <JournalModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          accounts={movementAccounts}
          tesourariaAccounts={tesourariaAccounts}
          thirdPartyByAccount={thirdPartyByAccount}
          companyId={companyId!}
          onSaved={() => { setModalOpen(false); load(); }}
        />
      )}
    </div>
  );
}

function AccountPicker({ label, accounts, selectedId, onSelect, thirdPartyByAccount }: {
  label: string; accounts: PgcAccount[]; selectedId: string;
  onSelect: (id: string) => void; thirdPartyByAccount: Map<string, ThirdParty>;
}) {
  const [search, setSearch] = useState('');
  const [showList, setShowList] = useState(false);
  const selected = accounts.find((a) => a.id === selectedId);
  const selectedParty = selected ? thirdPartyByAccount.get(selected.id) : undefined;

  const filtered = useMemo(() => {
    if (!search) return accounts;
    const q = search.toLowerCase();
    return accounts.filter((a) =>
      a.codigo_pgc.toLowerCase().includes(q) ||
      a.nome.toLowerCase().includes(q) ||
      (thirdPartyByAccount.get(a.id)?.nome ?? '').toLowerCase().includes(q));
  }, [accounts, search, thirdPartyByAccount]);

  return (
    <div className="relative">
      <label className="block text-sm font-medium text-slate-700 mb-1.5">{label}</label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
        <input
          type="text"
          placeholder={selected
            ? `${selected.codigo_pgc}${selectedParty ? ` - ${selectedParty.nome}` : ` - ${selected.nome}`}`
            : 'Pesquisar conta de movimento... (ex: 31.1.0001)'}
          value={search}
          onChange={(e) => { setSearch(e.target.value); setShowList(true); }}
          onFocus={() => setShowList(true)}
          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
        />
      </div>
      {showList && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setShowList(false)} />
          <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-4 py-3 text-sm text-slate-400">Nenhuma conta encontrada.</div>
            ) : (
              filtered.map((a) => {
                const party = thirdPartyByAccount.get(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => { onSelect(a.id); setShowList(false); setSearch(''); }}
                    className={`w-full text-left px-4 py-2.5 text-sm hover:bg-blue-50 transition-colors border-b border-slate-50 last:border-0 ${a.id === selectedId ? 'bg-blue-50' : ''}`}
                  >
                    <span className="font-mono text-xs text-slate-600 font-medium">{a.codigo_pgc}</span>
                    <span className="text-slate-700 ml-2">{party ? party.nome : a.nome}</span>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}

function JournalModal({ open, onClose, editing, accounts, tesourariaAccounts, thirdPartyByAccount, companyId, onSaved }: {
  open: boolean; onClose: () => void; editing: JournalEntry | null; accounts: PgcAccount[];
  tesourariaAccounts: PgcAccount[]; thirdPartyByAccount: Map<string, ThirdParty>; companyId: string; onSaved: () => void;
}) {
  const [pgcAccountId, setPgcAccountId] = useState(editing?.pgc_account_id ?? '');
  const [tesourariaId, setTesourariaId] = useState(editing?.pgc_account_tesouraria_id ?? tesourariaAccounts[0]?.id ?? '');
  const [data, setData] = useState(editing?.data ?? new Date().toISOString().slice(0, 10));
  const [descricao, setDescricao] = useState(editing?.descricao ?? '');
  const [valorStr, setValorStr] = useState(editing ? formatNumberInput(String(editing.valor)) : '');
  const [tipoFluxo, setTipoFluxo] = useState<TipoFluxo>(editing?.tipo_fluxo ?? 'entrada');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAcc = accounts.find((a) => a.id === pgcAccountId);
  const selectedParty = selectedAcc ? thirdPartyByAccount.get(selectedAcc.id) : undefined;
  const summaryAccountSelected = selectedAcc !== undefined && selectedAcc.is_movement === false;

  // Classificação decidida pela CONTRAPARTIDA + tipo de fluxo escolhido
  const classificacao = useMemo(() => {
    if (!selectedAcc) return null;
    const classe = selectedAcc.classe_dfc;
    return formatClassification(classe, tipoFluxo);
  }, [selectedAcc, tipoFluxo]);

  // Pré-visualização do nº de documento (só em novo lançamento)
  const [previewDoc, setPreviewDoc] = useState<string>('');
  useEffect(() => {
    if (editing || !open || !companyId) { setPreviewDoc(''); return; }
    let alive = true;
    supabase.rpc('preview_doc_seq', { p_company_id: companyId, p_data: data })
      .then(({ data: seq, error }) => {
        if (!alive) return;
        if (error || typeof seq !== 'number') { setPreviewDoc(''); return; }
        const [y, m] = data.split('-');
        setPreviewDoc(`DC-${y}-${m}-${String(seq).padStart(4, '0')}`);
      });
    return () => { alive = false; };
  }, [editing, open, companyId, data]);

  const isInvestimento = selectedAcc?.classe_dfc === 'investimento';
  const contrapartidaInvalida = selectedAcc ? isInvestimento && !CODIGOS_INVESTIMENTO.includes(selectedAcc.codigo_pgc.split('.')[0]) : false;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const valor = parseKzInput(valorStr);
    if (!pgcAccountId || !tesourariaId || !data || !descricao.trim() || valor <= 0) {
      setError('Preencha todos os campos obrigatórios (contas, data, descrição e valor maior que zero).');
      setSaving(false);
      return;
    }
    if (tesourariaId === pgcAccountId) {
      setError('A Conta de Tesouraria e a Conta de Contrapartida têm de ser diferentes.');
      setSaving(false);
      return;
    }
    if (contrapartidaInvalida) {
      setError('A Conta de Contrapartida tem de ser uma conta de movimento (11, 12, 13 ou 14) para fluxos de Investimento.');
      setSaving(false);
      return;
    }

    if (editing) {
      const valorAnterior = { ...editing };
      const { error: err } = await supabase.from('journal_entries').update({
        pgc_account_id: pgcAccountId, pgc_account_tesouraria_id: tesourariaId,
        data, descricao, valor, tipo_fluxo: tipoFluxo,
      }).eq('id', editing.id);
      if (err) { setError(err.message); setSaving(false); return; }
      await insertAuditLog(companyId, 'journal_entries', editing.id, 'editar', valorAnterior as never,
        { pgc_account_id: pgcAccountId, pgc_account_tesouraria_id: tesourariaId, data, descricao, valor, tipo_fluxo: tipoFluxo } as never,
        `Lançamento editado: ${descricao}`);
    } else {
      const { data: rpcData, error: err } = await supabase.rpc('create_journal_entry', {
        p_company_id: companyId,
        p_pgc_account_id: pgcAccountId,
        p_tesouraria_id: tesourariaId,
        p_data: data,
        p_descricao: descricao.trim(),
        p_valor: valor,
        p_tipo_fluxo: tipoFluxo,
      });
      if (err) {
        const msg = err.message;
        if (msg.includes('CONTAS_IGUAIS')) setError('A Conta de Tesouraria e a Conta de Contrapartida têm de ser diferentes.');
        else if (msg.includes('VALOR_INVALIDO')) setError('O valor tem de ser maior que zero.');
        else if (msg.includes('CONTA_INVALIDA') || msg.includes('TESOURARIA_INVALIDA')) setError('Conta inválida ou inativa. Escolha uma conta de movimento ativa.');
        else setError('Erro ao gravar lançamento: ' + msg);
        setSaving(false);
        return;
      }
      const docNum = (rpcData as { documento: string }[] | null)?.[0]?.documento ?? '';
      await insertAuditLog(companyId, 'journal_entries', (rpcData as { entry_id: string }[] | null)?.[0]?.entry_id ?? null, 'criar',
        null, { pgc_account_id: pgcAccountId, pgc_account_tesouraria_id: tesourariaId, data, descricao, valor, tipo_fluxo: tipoFluxo } as never,
        `Lançamento criado: ${descricao} (${docNum})`);
    }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar Lançamento' : 'Novo Lançamento'} size="lg">
      <div className="space-y-4">
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-slate-600">
          <strong className="text-slate-700">Nº Documento:</strong>{' '}
          <span className="font-mono font-medium text-blue-700">{editing?.documento ?? (previewDoc || 'a gerar ao gravar')}</span>
          {!editing && ' — gerado automaticamente (não editável).'}
        </div>
        <AccountPicker
          label="Conta de Tesouraria (Caixa / Banco) *"
          accounts={tesourariaAccounts}
          selectedId={tesourariaId}
          onSelect={setTesourariaId}
          thirdPartyByAccount={thirdPartyByAccount}
        />
        <AccountPicker
          label="Conta de Contrapartida (bem, cliente, fornecedor, custo...) *"
          accounts={accounts}
          selectedId={pgcAccountId}
          onSelect={setPgcAccountId}
          thirdPartyByAccount={thirdPartyByAccount}
        />
        {summaryAccountSelected && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>Escolha uma conta de movimento (ex: 31.1.0001) e não uma conta resumo.</span>
          </div>
        )}
        {selectedAcc && !summaryAccountSelected && classificacao && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-500">
            Classificação: <span className="font-medium text-slate-700">{classificacao}</span>
            {selectedParty ? ` · ${selectedAcc.codigo_pgc} - ${selectedParty.nome}` : ` · ${selectedAcc.codigo_pgc} - ${selectedAcc.nome}`}
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Input label="Data *" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          <Select label="Tipo de Fluxo *" value={tipoFluxo} onChange={(e) => setTipoFluxo(e.target.value as TipoFluxo)}>
            <option value="entrada">Entrada</option>
            <option value="saida">Saída</option>
          </Select>
        </div>
        <Input label="Descrição *" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Descrição do movimento" />
        <Input
          label="Valor (Kz) *"
          value={valorStr}
          onChange={(e) => setValorStr(formatNumberInput(e.target.value))}
          placeholder="0,00"
        />
        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving}>Guardar</Button>
        </div>
      </div>
    </Modal>
  );
}
