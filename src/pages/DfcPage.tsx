import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { PeriodoSelector, getPeriodoLabel, getPeriodoRange, PeriodoSelecionado } from '@/components/PeriodoSelector';
import { BalancetePage } from '@/pages/BalancetePage';
import { ClasseDFC } from '@/lib/types';
import { formatKz } from '@/lib/format';
import { CLASSE_DFC_LABELS } from '@/lib/pgcBase';
import { FileText, Eye, ArrowLeft } from 'lucide-react';

interface DfcRow {
  classe_dfc: ClasseDFC;
  codigo_pgc: string;
  nome: string;
  entradas: number;
  saidas: number;
  saldo: number;
}

export function DfcPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const [periodo, setPeriodo] = useState<PeriodoSelecionado>({ tipo: 'mes', ano: new Date().getFullYear(), mes: new Date().getMonth() + 1 });
  const [rows, setRows] = useState<DfcRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detalheCodigo, setDetalheCodigo] = useState<string | null>(null);

  const range = getPeriodoRange(periodo);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('get_dfc_aggregated', {
      p_company_id: companyId,
      p_data_inicio: range.inicio,
      p_data_fim: range.fim,
    });
    if (err) setError(err.message);
    setRows((data as DfcRow[]) ?? []);
    setLoading(false);
  }, [companyId, range.inicio, range.fim]);

  useEffect(() => { load(); }, [load]);

  const estrutura = useMemo(() => {
    const classes: ClasseDFC[] = ['operacional', 'investimento', 'financiamento'];
    return classes.map((classe) => {
      const rubricas = rows.filter((r) => r.classe_dfc === classe);
      const totalClasse = rubricas.reduce((s, r) => s + r.saldo, 0);
      return { classe, rubricas, totalClasse };
    });
  }, [rows]);

  const saldoFinal = estrutura.reduce((s, c) => s + c.totalClasse, 0);
  const hasData = estrutura.some((c) => c.rubricas.length > 0);

  const exportHeaders = ['Código', 'Designação', 'Entradas', 'Saídas', 'Saldo'];
  const exportRows: (string | number)[][] = [];
  estrutura.forEach((c) => {
    exportRows.push([CLASSE_DFC_LABELS[c.classe], '', '', '', '']);
    c.rubricas.forEach((r) => {
      exportRows.push([r.codigo_pgc, r.nome, formatKz(r.entradas), formatKz(r.saidas), formatKz(r.saldo)]);
    });
    exportRows.push(['', `Saldo ${CLASSE_DFC_LABELS[c.classe].split(' - ')[1]}`, '', '', formatKz(c.totalClasse)]);
  });
  exportRows.push(['', 'Saldo Final de Caixa', '', '', formatKz(saldoFinal)]);

  // "Ver Detalhe" view: full Balancete focused on the chosen account
  if (detalheCodigo) {
    return (
      <div className="space-y-4">
        <Button variant="outline" onClick={() => setDetalheCodigo(null)}>
          <ArrowLeft className="w-4 h-4" /> Voltar à DFC
        </Button>
        <BalancetePage focoCodigoPgc={detalheCodigo} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Demonstração de Fluxos de Caixa - Método Direto (IAS 7 / PGC Angola)</p>
          <p className="text-slate-400 text-xs mt-0.5">Período: {getPeriodoLabel(periodo)} · Agregado pela hierarquia de contas (Grau 2)</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodoSelector value={periodo} onChange={setPeriodo} />
          <ExportButtons
            title="Demonstração de Fluxos de Caixa"
            company={user?.company?.nome ?? ''}
            periodLabel={getPeriodoLabel(periodo)}
            headers={exportHeaders}
            rows={exportRows}
            summary={[{ label: 'Saldo Final de Caixa', value: formatKz(saldoFinal) }]}
            whatsappText={`DFC - ${user?.company?.nome ?? ''}\nPeríodo: ${getPeriodoLabel(periodo)}\n\nA. Operacionais: ${formatKz(estrutura[0]?.totalClasse ?? 0)}\nB. Investimento: ${formatKz(estrutura[1]?.totalClasse ?? 0)}\nC. Financiamento: ${formatKz(estrutura[2]?.totalClasse ?? 0)}\n\nSaldo Final: ${formatKz(saldoFinal)}`}
          />
        </div>
      </div>

      <Card>
        <CardHeader title="Demonstração de Fluxos de Caixa" subtitle="Método Direto — agregação por conta resumo Grau 2" />
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : error ? (
          <div className="p-4 text-sm text-red-700">{error}</div>
        ) : !hasData ? (
          <EmptyState message="Sem registos neste período" icon={<FileText className="w-7 h-7" />} />
        ) : (
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                    <th className="text-left px-6 py-3 font-semibold w-24">Código</th>
                    <th className="text-left px-6 py-3 font-semibold">Designação</th>
                    <th className="text-right px-6 py-3 font-semibold w-36">Entradas</th>
                    <th className="text-right px-6 py-3 font-semibold w-36">Saídas</th>
                    <th className="text-right px-6 py-3 font-semibold w-36">Saldo</th>
                    <th className="px-6 py-3 w-12"></th>
                  </tr>
                </thead>
                <tbody>
                  {estrutura.map((c) => (
                    <ClasseSection key={c.classe} classe={c.classe} rubricas={c.rubricas} totalClasse={c.totalClasse} onVerDetalhe={(codigo) => setDetalheCodigo(codigo)} />
                  ))}
                  <tr className="border-t-2 border-slate-300 bg-blue-50">
                    <td colSpan={4} className="px-6 py-4 font-bold text-slate-900 text-base">
                      Saldo Final de Caixa e Equivalentes
                    </td>
                    <td className={`px-6 py-4 text-right font-bold text-base ${saldoFinal >= 0 ? 'text-blue-700' : 'text-red-600'}`}>
                      {formatKz(saldoFinal)}
                    </td>
                    <td></td>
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

function ClasseSection({ classe, rubricas, totalClasse, onVerDetalhe }: {
  classe: ClasseDFC; rubricas: DfcRow[]; totalClasse: number; onVerDetalhe: (codigo: string) => void;
}) {
  return (
    <>
      <tr className="bg-slate-100 border-t border-slate-200">
        <td colSpan={6} className="px-6 py-3 font-semibold text-slate-800 text-sm">
          {CLASSE_DFC_LABELS[classe]}
        </td>
      </tr>
      {rubricas.length === 0 ? (
        <tr className="border-t border-slate-100">
          <td colSpan={6} className="px-6 py-2.5 text-slate-400 text-xs italic">Sem registos</td>
        </tr>
      ) : (
        rubricas.map((r) => (
          <tr key={r.codigo_pgc} className="border-t border-slate-100 hover:bg-slate-50/50">
            <td className="px-6 py-2.5 font-mono text-xs text-slate-600">{r.codigo_pgc}</td>
            <td className="px-6 py-2.5 text-slate-700">{r.nome}</td>
            <td className="px-6 py-2.5 text-right font-mono text-xs text-slate-600">{r.entradas ? formatKz(r.entradas) : '—'}</td>
            <td className="px-6 py-2.5 text-right font-mono text-xs text-slate-600">{r.saidas ? formatKz(r.saidas) : '—'}</td>
            <td className={`px-6 py-2.5 text-right font-mono font-medium ${r.saldo >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {formatKz(r.saldo)}
            </td>
            <td className="px-6 py-2.5 text-right">
              <Button variant="ghost" size="sm" onClick={() => onVerDetalhe(r.codigo_pgc)} title="Ver detalhe no Balancete">
                <Eye className="w-4 h-4" />
              </Button>
            </td>
          </tr>
        ))
      )}
      <tr className="border-t border-slate-200 bg-slate-50">
        <td colSpan={4} className="px-6 py-3 font-semibold text-slate-700 text-sm">
          Saldo da atividade - {CLASSE_DFC_LABELS[classe].split(' - ')[1]}
        </td>
        <td className={`px-6 py-3 text-right font-semibold ${totalClasse >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
          {formatKz(totalClasse)}
        </td>
        <td></td>
      </tr>
    </>
  );
}
