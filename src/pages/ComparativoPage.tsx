import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { PeriodoSelector, getPeriodoLabel, getPeriodoRange, PeriodoSelecionado } from '@/components/PeriodoSelector';
import { PgcAccount, JournalEntry, Budget, ClasseDFC } from '@/lib/types';
import { formatKz, formatPercent } from '@/lib/format';
import { CLASSE_DFC_LABELS } from '@/lib/pgcBase';
import { GitCompareArrows } from 'lucide-react';

export function ComparativoPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const [periodo, setPeriodo] = useState<PeriodoSelecionado>({ tipo: 'mes', ano: new Date().getFullYear(), mes: new Date().getMonth() + 1 });
  const [accounts, setAccounts] = useState<PgcAccount[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);

  const range = getPeriodoRange(periodo);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const [accRes, entRes, budRes] = await Promise.all([
      supabase.from('pgc_accounts').select('*').eq('company_id', companyId).eq('ativa', true).order('codigo_pgc'),
      supabase.from('journal_entries')
        .select('*')
        .eq('company_id', companyId)
        .gte('data', range.inicio)
        .lte('data', range.fim)
        .is('anulado_em', null),
      supabase.from('budgets')
        .select('*')
        .eq('company_id', companyId)
        .eq('ano', periodo.ano)
        .is('anulado_em', null),
    ]);
    setAccounts(accRes.data as PgcAccount[] ?? []);
    setEntries(entRes.data as JournalEntry[] ?? []);
    setBudgets(budRes.data as Budget[] ?? []);
    setLoading(false);
  }, [companyId, range.inicio, range.fim, periodo.ano]);

  useEffect(() => { load(); }, [load]);

  // Determinar meses do período
  const mesesPeriodo = useMemo(() => {
    if (periodo.tipo === 'mes') return [periodo.mes ?? 1];
    if (periodo.tipo === 'trimestre') {
      const t = periodo.trimestre ?? 1;
      return [(t - 1) * 3 + 1, (t - 1) * 3 + 2, t * 3];
    }
    if (periodo.tipo === 'intervalo') {
      const meses: number[] = [];
      const inicio = new Date(range.inicio);
      const fim = new Date(range.fim);
      let cur = new Date(inicio.getFullYear(), inicio.getMonth(), 1);
      while (cur <= fim) { meses.push(cur.getMonth() + 1); cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1); }
      return meses;
    }
    return Array.from({ length: 12 }, (_, i) => i + 1);
  }, [periodo, range]);

  const comparativo = useMemo(() => {
    const classes: ClasseDFC[] = ['operacional', 'investimento', 'financiamento'];
    const estrutura = classes.map((classe) => {
      const accsClasse = accounts.filter((a) => a.classe_dfc === classe);
      const rows = accsClasse.map((acc) => {
        const real = entries.filter((e) => e.pgc_account_id === acc.id).reduce((s, e) => s + (e.tipo_fluxo === 'entrada' ? Number(e.valor) : -Number(e.valor)), 0);
        const orcadoRaw = budgets.filter((b) => b.pgc_account_id === acc.id && mesesPeriodo.includes(b.mes)).reduce((s, b) => s + Number(b.valor), 0);
        // O orçamento é sempre positivo (valor planeado); aplicar sinal conforme tipo_fluxo da conta
        const orcadoSign = acc.tipo_fluxo === 'entrada' ? Math.abs(orcadoRaw) : -Math.abs(orcadoRaw);
        const desvio = real - orcadoSign;
        const desvioPct = orcadoSign !== 0 ? (desvio / Math.abs(orcadoSign)) * 100 : 0;
        return { acc, real, orcado: orcadoSign, desvio, desvioPct };
      }).filter((r) => r.real !== 0 || r.orcado !== 0);

      const totaisReal = rows.reduce((s, r) => s + r.real, 0);
      const totaisOrcado = rows.reduce((s, r) => s + r.orcado, 0);
      const totaisDesvio = totaisReal - totaisOrcado;
      const totaisDesvioPct = totaisOrcado !== 0 ? (totaisDesvio / Math.abs(totaisOrcado)) * 100 : 0;
      const totais = { real: totaisReal, orcado: totaisOrcado, desvio: totaisDesvio, desvioPct: totaisDesvioPct };
      return { classe, rows, totais };
    });

    const totaisGeralReal = estrutura.reduce((s, c) => s + c.totais.real, 0);
    const totaisGeralOrcado = estrutura.reduce((s, c) => s + c.totais.orcado, 0);
    const totaisGeralDesvio = totaisGeralReal - totaisGeralOrcado;
    const totaisGeralDesvioPct = totaisGeralOrcado !== 0 ? (totaisGeralDesvio / Math.abs(totaisGeralOrcado)) * 100 : 0;
    const totaisGeral = { real: totaisGeralReal, orcado: totaisGeralOrcado, desvio: totaisGeralDesvio, desvioPct: totaisGeralDesvioPct };
    return { estrutura, totaisGeral };
  }, [accounts, entries, budgets, mesesPeriodo]);

  const hasData = comparativo.estrutura.some((c) => c.rows.length > 0);

  const exportHeaders = ['Código', 'Designação', 'Real (Kz)', 'Orçamentado (Kz)', 'Desvio (Kz)', 'Desvio (%)'];
  const exportRows: (string | number)[][] = [];
  comparativo.estrutura.forEach((c) => {
    exportRows.push([CLASSE_DFC_LABELS[c.classe], '', '', '', '', '']);
    c.rows.forEach((r) => {
      exportRows.push([r.acc.codigo_pgc, r.acc.nome, formatKz(r.real), formatKz(r.orcado), formatKz(r.desvio), formatPercent(r.desvioPct)]);
    });
    exportRows.push([`Total ${CLASSE_DFC_LABELS[c.classe].split(' - ')[1]}`, '', formatKz(c.totais.real), formatKz(c.totais.orcado), formatKz(c.totais.desvio), formatPercent(c.totais.desvioPct)]);
  });
  exportRows.push(['TOTAL GERAL', '', formatKz(comparativo.totaisGeral.real), formatKz(comparativo.totaisGeral.orcado), formatKz(comparativo.totaisGeral.desvio), formatPercent(comparativo.totaisGeral.desvioPct)]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Comparativo Real vs. Orçamentado</p>
          <p className="text-slate-400 text-xs mt-0.5">Período: {getPeriodoLabel(periodo)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodoSelector value={periodo} onChange={setPeriodo} />
          <ExportButtons
            title="Comparativo Real vs Orçamentado"
            company={user?.company?.nome ?? ''}
            periodLabel={getPeriodoLabel(periodo)}
            headers={exportHeaders}
            rows={exportRows}
            summary={[
              { label: 'Total Real', value: formatKz(comparativo.totaisGeral.real) },
              { label: 'Total Orçamentado', value: formatKz(comparativo.totaisGeral.orcado) },
              { label: 'Desvio', value: formatKz(comparativo.totaisGeral.desvio) },
            ]}
          />
        </div>
      </div>

      <Card>
        <CardHeader title="Real vs. Orçamentado" subtitle="Análise de desvios por rubrica" />
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : !hasData ? (
          <EmptyState message="Sem registos neste período" icon={<GitCompareArrows className="w-7 h-7" />} />
        ) : (
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                    <th className="text-left px-4 py-3 font-semibold w-20">Código</th>
                    <th className="text-left px-4 py-3 font-semibold">Designação</th>
                    <th className="text-right px-4 py-3 font-semibold">Real (Kz)</th>
                    <th className="text-right px-4 py-3 font-semibold">Orçamentado (Kz)</th>
                    <th className="text-right px-4 py-3 font-semibold">Desvio (Kz)</th>
                    <th className="text-right px-4 py-3 font-semibold">Desvio (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {comparativo.estrutura.map((c) => (
                    <ClasseComparativoSection key={c.classe} classe={c.classe} rows={c.rows} totais={c.totais} />
                  ))}
                  <tr className="border-t-2 border-slate-300 bg-blue-50">
                    <td colSpan={2} className="px-4 py-4 font-bold text-slate-900">TOTAL GERAL</td>
                    <td className="px-4 py-4 text-right font-bold text-slate-800">{formatKz(comparativo.totaisGeral.real)}</td>
                    <td className="px-4 py-4 text-right font-bold text-slate-800">{formatKz(comparativo.totaisGeral.orcado)}</td>
                    <td className={`px-4 py-4 text-right font-bold ${comparativo.totaisGeral.desvio >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatKz(comparativo.totaisGeral.desvio)}</td>
                    <td className={`px-4 py-4 text-right font-bold ${comparativo.totaisGeral.desvio >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatPercent(comparativo.totaisGeral.desvioPct)}</td>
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

function ClasseComparativoSection({ classe, rows, totais }: {
  classe: ClasseDFC;
  rows: { acc: PgcAccount; real: number; orcado: number; desvio: number; desvioPct: number }[];
  totais: { real: number; orcado: number; desvio: number; desvioPct: number };
}) {
  return (
    <>
      <tr className="bg-slate-100 border-t border-slate-200">
        <td colSpan={6} className="px-4 py-3 font-semibold text-slate-800 text-sm">{CLASSE_DFC_LABELS[classe]}</td>
      </tr>
      {rows.length === 0 ? (
        <tr className="border-t border-slate-100"><td colSpan={6} className="px-4 py-2.5 text-slate-400 text-xs italic">Sem registos</td></tr>
      ) : (
        rows.map((r) => (
          <tr key={r.acc.id} className="border-t border-slate-100 hover:bg-slate-50/50">
            <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.acc.codigo_pgc}</td>
            <td className="px-4 py-2.5 text-slate-700">{r.acc.nome}</td>
            <td className="px-4 py-2.5 text-right font-mono text-slate-700">{formatKz(r.real)}</td>
            <td className="px-4 py-2.5 text-right font-mono text-slate-600">{formatKz(r.orcado)}</td>
            <td className={`px-4 py-2.5 text-right font-mono ${r.desvio >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatKz(r.desvio)}</td>
            <td className={`px-4 py-2.5 text-right font-mono ${r.desvio >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatPercent(r.desvioPct)}</td>
          </tr>
        ))
      )}
      <tr className="border-t border-slate-200 bg-slate-50">
        <td colSpan={2} className="px-4 py-3 font-semibold text-slate-700 text-sm">Total {CLASSE_DFC_LABELS[classe].split(' - ')[1]}</td>
        <td className="px-4 py-3 text-right font-semibold text-slate-700">{formatKz(totais.real)}</td>
        <td className="px-4 py-3 text-right font-semibold text-slate-700">{formatKz(totais.orcado)}</td>
        <td className={`px-4 py-3 text-right font-semibold ${totais.desvio >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatKz(totais.desvio)}</td>
        <td className={`px-4 py-3 text-right font-semibold ${totais.desvio >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatPercent(totais.desvioPct)}</td>
      </tr>
    </>
  );
}
