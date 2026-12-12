import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { PeriodoSelector, getPeriodoLabel, getPeriodoRange, PeriodoSelecionado } from '@/components/PeriodoSelector';
import { PgcAccount, JournalEntry, ClasseDFC, ThirdParty } from '@/lib/types';
import { formatKz } from '@/lib/format';
import { CLASSE_DFC_LABELS } from '@/lib/pgcBase';
import { compareCodigos } from '@/lib/pgcOrder';
import { ChevronDown, ChevronRight, Scale, ListFilter } from 'lucide-react';

interface BalanceteRow {
  acc: PgcAccount;
  movimentosDebito: number;
  movimentosCredito: number;
  acumuladoDebito: number;
  acumuladoCredito: number;
  saldo: number;
}

interface AggNode {
  acc: PgcAccount;
  children: AggNode[];
  movDebito: number;
  movCredito: number;
  acuDebito: number;
  acuCredito: number;
  saldo: number;
  ownMovement: boolean;
}

export function BalancetePage({ focoCodigoPgc }: { focoCodigoPgc?: string }) {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const [periodo, setPeriodo] = useState<PeriodoSelecionado>({ tipo: 'mes', ano: new Date().getFullYear(), mes: new Date().getMonth() + 1 });
  const [accounts, setAccounts] = useState<PgcAccount[]>([]);
  const [entriesPeriodo, setEntriesPeriodo] = useState<JournalEntry[]>([]);
  const [entriesAcumulado, setEntriesAcumulado] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'movimento' | 'resumo'>('todos');
  const [thirdPartyByAccount, setThirdPartyByAccount] = useState<Map<string, ThirdParty>>(new Map());

  const range = getPeriodoRange(periodo);
  // Acumulado: do início do ano até à data fim do período
  const anoInicio = `${range.fim.slice(0, 4)}-01-01`;

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const [accRes, entPerRes, entAcuRes, tpRes] = await Promise.all([
      supabase.from('pgc_accounts').select('*').eq('company_id', companyId).eq('ativa', true).order('codigo_pgc'),
      supabase.from('journal_entries')
        .select('*')
        .eq('company_id', companyId)
        .gte('data', range.inicio)
        .lte('data', range.fim)
        .is('anulado_em', null),
      supabase.from('journal_entries')
        .select('*')
        .eq('company_id', companyId)
        .gte('data', anoInicio)
        .lte('data', range.fim)
        .is('anulado_em', null),
      supabase.from('third_parties').select('*').eq('company_id', companyId),
    ]);
    const tps = (tpRes.data as ThirdParty[]) ?? [];
    const tpMap = new Map<string, ThirdParty>();
    tps.forEach((tp) => { if (tp.pgc_account_id) tpMap.set(tp.pgc_account_id, tp); });
    setThirdPartyByAccount(tpMap);
    setAccounts(accRes.data as PgcAccount[] ?? []);
    setEntriesPeriodo(entPerRes.data as JournalEntry[] ?? []);
    setEntriesAcumulado(entAcuRes.data as JournalEntry[] ?? []);
    setLoading(false);
  }, [companyId, range.inicio, range.fim, anoInicio]);

  useEffect(() => { load(); }, [load]);

  // Build hierarchy and aggregate totals bottom-up
  const balancete = useMemo(() => {
    const movByAcc = new Map<string, { movD: number; movC: number; acuD: number; acuC: number }>();
    const addEntry = (e: JournalEntry, key: 'movD' | 'movC' | 'acuD' | 'acuC', map: Map<string, { movD: number; movC: number; acuD: number; acuC: number }>) => {
      const cur = map.get(e.pgc_account_id) ?? { movD: 0, movC: 0, acuD: 0, acuC: 0 };
      cur[key] += Number(e.valor);
      map.set(e.pgc_account_id, cur);
    };
    entriesPeriodo.forEach((e) => addEntry(e, e.tipo_fluxo === 'entrada' ? 'movD' : 'movC', movByAcc));
    entriesAcumulado.forEach((e) => addEntry(e, e.tipo_fluxo === 'entrada' ? 'acuD' : 'acuC', movByAcc));

    // Aggregate: each movement account sums its own entries; parents sum children.
    const byId = new Map<string, AggNode>();
    accounts.forEach((a) => byId.set(a.id, {
      acc: a, children: [],
      movDebito: 0, movCredito: 0, acuDebito: 0, acuCredito: 0, saldo: 0,
      ownMovement: a.is_movement === true,
    }));
    const roots: AggNode[] = [];
    accounts.forEach((a) => {
      const node = byId.get(a.id)!;
      if (a.conta_pai_id && byId.has(a.conta_pai_id)) {
        byId.get(a.conta_pai_id)!.children.push(node);
      } else {
        roots.push(node);
      }
    });

    const compute = (node: AggNode): void => {
      node.children.forEach(compute);
      for (const child of node.children) {
        node.movDebito += child.movDebito;
        node.movCredito += child.movCredito;
        node.acuDebito += child.acuDebito;
        node.acuCredito += child.acuCredito;
      }
      if (node.ownMovement) {
        const m = movByAcc.get(node.acc.id);
        if (m) {
          node.movDebito += m.movD;
          node.movCredito += m.movC;
          node.acuDebito += m.acuD;
          node.acuCredito += m.acuC;
        }
      }
      node.saldo = node.acuDebito - node.acuCredito;
    };
    roots.forEach(compute);

    // Ordenação numérica segmento a segmento em todos os níveis
    const sortNodes = (nodes: AggNode[]) => {
      nodes.sort((x, y) => compareCodigos(x.acc.codigo_pgc, y.acc.codigo_pgc));
      nodes.forEach((n) => sortNodes(n.children));
    };
    sortNodes(roots);

    const classes: ClasseDFC[] = ['operacional', 'investimento', 'financiamento'];
    const classeOf = (a: PgcAccount): ClasseDFC => a.classe_dfc as ClasseDFC;
    const hasActivity = (n: AggNode): boolean =>
      n.movDebito !== 0 || n.movCredito !== 0 || n.saldo !== 0 || n.children.some(hasActivity);
    const matchFiltro = (n: AggNode): boolean => {
      if (filtroTipo === 'movimento') return n.ownMovement || n.children.some(matchFiltro);
      if (filtroTipo === 'resumo') return !n.ownMovement || n.children.some(matchFiltro);
      return true;
    };
    const pruneFiltro = (n: AggNode): AggNode | null => {
      const keptChildren = n.children.map(pruneFiltro).filter((c): c is AggNode => c !== null);
      const keep = matchFiltro(n);
      if (!keep && keptChildren.length === 0) return null;
      return { ...n, children: keptChildren };
    };

    const estrutura = classes.map((classe) => {
      const classRoots = roots
        .filter((n) => classeOf(n.acc) === classe)
        .map(pruneFiltro)
        .filter((n): n is AggNode => n !== null)
        .map((n) => ({ ...n, children: n.children.filter(hasActivity) }))
        .filter(hasActivity);
      const totais = {
        movDebito: classRoots.reduce((s, n) => s + n.movDebito, 0),
        movCredito: classRoots.reduce((s, n) => s + n.movCredito, 0),
        acuDebito: classRoots.reduce((s, n) => s + n.acuDebito, 0),
        acuCredito: classRoots.reduce((s, n) => s + n.acuCredito, 0),
        saldo: classRoots.reduce((s, n) => s + n.saldo, 0),
      };
      return { classe, rows: classRoots, totais };
    });

    const totaisGeral = {
      movDebito: estrutura.reduce((s, c) => s + c.totais.movDebito, 0),
      movCredito: estrutura.reduce((s, c) => s + c.totais.movCredito, 0),
      acuDebito: estrutura.reduce((s, c) => s + c.totais.acuDebito, 0),
      acuCredito: estrutura.reduce((s, c) => s + c.totais.acuCredito, 0),
      saldo: estrutura.reduce((s, c) => s + c.totais.saldo, 0),
    };

    return { estrutura, totaisGeral };
  }, [accounts, entriesPeriodo, entriesAcumulado, filtroTipo]);

  const hasData = balancete.estrutura.some((c) => c.rows.length > 0);

  // Expand/collapse per level (Grau 2 default expanded)
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Default: expand all Grau 2 roots that have children
  useEffect(() => {
    if (!loading && balancete.estrutura.length > 0) {
      const ids = new Set<string>();
      balancete.estrutura.forEach((c) => c.rows.forEach((n) => ids.add(n.acc.id)));
      setExpanded(ids);
    }
  }, [loading, balancete.estrutura]);

  useEffect(() => {
    if (focoCodigoPgc) {
      const ids = new Set<string>();
      const walk = (nodes: AggNode[]) => nodes.forEach((n) => {
        if (focoCodigoPgc.startsWith(n.acc.codigo_pgc) || n.acc.codigo_pgc.startsWith(focoCodigoPgc)) ids.add(n.acc.id);
        walk(n.children);
      });
      balancete.estrutura.forEach((c) => walk(c.rows));
      setExpanded((prev) => new Set([...prev, ...ids]));
    }
  }, [focoCodigoPgc, balancete.estrutura]);

  const exportHeaders = ['Cód. PGC', 'Designação', 'Mov. Débito (Período)', 'Mov. Crédito (Período)', 'Acum. Débito', 'Acum. Crédito', 'Saldo'];
  const exportRows: (string | number)[][] = [];
  balancete.estrutura.forEach((c) => {
    exportRows.push([CLASSE_DFC_LABELS[c.classe], '', '', '', '', '', '']);
    const flatten = (nodes: AggNode[], depth: number) => nodes.forEach((n) => {
      exportRows.push([
        `${'  '.repeat(depth)}${n.acc.codigo_pgc}`,
        `${'  '.repeat(depth)}${n.acc.nome}`,
        formatKz(n.movDebito), formatKz(n.movCredito),
        formatKz(n.acuDebito), formatKz(n.acuCredito), formatKz(n.saldo),
      ]);
      flatten(n.children, depth + 1);
    });
    flatten(c.rows, 0);
    exportRows.push([
      `Total ${CLASSE_DFC_LABELS[c.classe].split(' - ')[1]}`, '',
      formatKz(c.totais.movDebito), formatKz(c.totais.movCredito),
      formatKz(c.totais.acuDebito), formatKz(c.totais.acuCredito), formatKz(c.totais.saldo),
    ]);
  });
  exportRows.push([
    'TOTAL GERAL', '',
    formatKz(balancete.totaisGeral.movDebito), formatKz(balancete.totaisGeral.movCredito),
    formatKz(balancete.totaisGeral.acuDebito), formatKz(balancete.totaisGeral.acuCredito),
    formatKz(balancete.totaisGeral.saldo),
  ]);

  const renderNode = (node: AggNode, depth: number): JSX.Element => {
    const isOpen = expanded.has(node.acc.id);
    const hasChildren = node.children.length > 0;
    return (
      <>
        <tr key={node.acc.id} className={`border-t border-slate-100 hover:bg-slate-50/50 ${depth === 0 ? 'bg-slate-50/60' : ''}`}>
          <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap" style={{ paddingLeft: `${16 + depth * 24}px` }}>
            {hasChildren ? (
              <button onClick={() => setExpanded((prev) => {
                const next = new Set(prev);
                if (next.has(node.acc.id)) next.delete(node.acc.id);
                else next.add(node.acc.id);
                return next;
              })} className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-700">
                {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                <span className="text-slate-600">{node.acc.codigo_pgc}</span>
              </button>
            ) : (
              <span style={{ paddingLeft: '20px' }} className="text-slate-600">{node.acc.codigo_pgc}</span>
            )}
          </td>
          <td className={`px-4 py-2.5 ${depth === 0 ? 'font-semibold text-slate-800' : 'text-slate-700'}`}>
            <span style={{ fontSize: depth === 0 ? 'inherit' : '0.8125rem' }}>{node.acc.nome}</span>
            {!node.ownMovement && hasChildren && <span className="ml-2 text-[10px] text-slate-400">resumo</span>}
          </td>
          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600">{node.movDebito ? formatKz(node.movDebito) : '—'}</td>
          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600">{node.movCredito ? formatKz(node.movCredito) : '—'}</td>
          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">{node.acuDebito ? formatKz(node.acuDebito) : '—'}</td>
          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">{node.acuCredito ? formatKz(node.acuCredito) : '—'}</td>
          <td className={`px-4 py-2.5 text-right font-mono text-xs font-medium ${node.saldo >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {node.saldo !== 0 ? formatKz(node.saldo) : '—'}
          </td>
        </tr>
        {isOpen && hasChildren && node.children.map((c) => renderNode(c, depth + 1))}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Balancete de Fluxos de Caixa - Hierarquia PGC (Grau 2 → 3 → 4) com totais agregados</p>
          <p className="text-slate-400 text-xs mt-0.5">Período: {getPeriodoLabel(periodo)} · Acumulado desde 01/01/{range.fim.slice(0, 4)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodoSelector value={periodo} onChange={setPeriodo} />
          <div className="w-full sm:w-52">
            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value as 'todos' | 'movimento' | 'resumo')}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            >
              <option value="todos">Todas as contas</option>
              <option value="movimento">Só contas de movimento</option>
              <option value="resumo">Só contas resumo</option>
            </select>
          </div>
          <ExportButtons
            title="Balancete de Fluxos de Caixa"
            company={user?.company?.nome ?? ''}
            periodLabel={`${getPeriodoLabel(periodo)} (Acum. desde 01/01/${range.fim.slice(0, 4)})`}
            headers={exportHeaders}
            rows={exportRows}
            summary={[{ label: 'Saldo Total Geral', value: formatKz(balancete.totaisGeral.saldo) }]}
            whatsappText={`Balancete - ${user?.company?.nome ?? ''}\nPeríodo: ${getPeriodoLabel(periodo)}\n\nMov. Débito: ${formatKz(balancete.totaisGeral.movDebito)}\nMov. Crédito: ${formatKz(balancete.totaisGeral.movCredito)}\nSaldo: ${formatKz(balancete.totaisGeral.saldo)}`}
          />
        </div>
      </div>

      {focoCodigoPgc && (
        <div className="flex items-center justify-between gap-3 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
          <span>A mostrar detalhe da conta <strong>{focoCodigoPgc}</strong> e subcontas.</span>
        </div>
      )}

      <Card>
        <CardHeader title="Balancete de Fluxos de Caixa" subtitle="Árvore hierárquica com agregação — os totais dos Graus 2 e 3 incluem todas as contas de movimento descendentes" />
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : !hasData ? (
          <EmptyState message="Sem registos neste período" icon={<Scale className="w-7 h-7" />} />
        ) : (
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                    <th className="text-left px-4 py-3 font-semibold w-28">Cód. PGC</th>
                    <th className="text-left px-4 py-3 font-semibold">Designação</th>
                    <th className="text-right px-4 py-3 font-semibold">Mov. Débito</th>
                    <th className="text-right px-4 py-3 font-semibold">Mov. Crédito</th>
                    <th className="text-right px-4 py-3 font-semibold">Acum. Débito</th>
                    <th className="text-right px-4 py-3 font-semibold">Acum. Crédito</th>
                    <th className="text-right px-4 py-3 font-semibold">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {balancete.estrutura.map((c) => (
                    <BalanceteClasseSection key={c.classe} classe={c.classe} rows={c.rows} totais={c.totais} renderNode={renderNode} />
                  ))}
                  <tr className="border-t-2 border-slate-300 bg-blue-50">
                    <td colSpan={2} className="px-4 py-4 font-bold text-slate-900">TOTAL GERAL</td>
                    <td className="px-4 py-4 text-right font-bold text-slate-800">{formatKz(balancete.totaisGeral.movDebito)}</td>
                    <td className="px-4 py-4 text-right font-bold text-slate-800">{formatKz(balancete.totaisGeral.movCredito)}</td>
                    <td className="px-4 py-4 text-right font-bold text-slate-800">{formatKz(balancete.totaisGeral.acuDebito)}</td>
                    <td className="px-4 py-4 text-right font-bold text-slate-800">{formatKz(balancete.totaisGeral.acuCredito)}</td>
                    <td className={`px-4 py-4 text-right font-bold ${balancete.totaisGeral.saldo >= 0 ? 'text-blue-700' : 'text-red-600'}`}>{formatKz(balancete.totaisGeral.saldo)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardBody>
        )}
      </Card>
    </div>
  );
}

function BalanceteClasseSection({ classe, rows, totais, renderNode }: {
  classe: ClasseDFC;
  rows: AggNode[];
  totais: { movDebito: number; movCredito: number; acuDebito: number; acuCredito: number; saldo: number };
  renderNode: (node: AggNode, depth: number) => JSX.Element;
}) {
  return (
    <>
      <tr className="bg-slate-100 border-t border-slate-200">
        <td colSpan={7} className="px-4 py-3 font-semibold text-slate-800 text-sm">{CLASSE_DFC_LABELS[classe]}</td>
      </tr>
      {rows.length === 0 ? (
        <tr className="border-t border-slate-100"><td colSpan={7} className="px-4 py-2.5 text-slate-400 text-xs italic">Sem registos</td></tr>
      ) : (
        rows.map((n) => renderNode(n, 0))
      )}
      <tr className="border-t border-slate-200 bg-slate-50">
        <td colSpan={2} className="px-4 py-3 font-semibold text-slate-700 text-sm">Total {CLASSE_DFC_LABELS[classe].split(' - ')[1]}</td>
        <td className="px-4 py-3 text-right font-semibold text-slate-700">{formatKz(totais.movDebito)}</td>
        <td className="px-4 py-3 text-right font-semibold text-slate-700">{formatKz(totais.movCredito)}</td>
        <td className="px-4 py-3 text-right font-semibold text-slate-700">{formatKz(totais.acuDebito)}</td>
        <td className="px-4 py-3 text-right font-semibold text-slate-700">{formatKz(totais.acuCredito)}</td>
        <td className={`px-4 py-3 text-right font-semibold ${totais.saldo >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatKz(totais.saldo)}</td>
      </tr>
    </>
  );
}
