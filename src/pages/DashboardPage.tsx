import { useState, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useCompanyData } from '@/hooks/useCompanyData';
import { PeriodoSelector, getPeriodoLabel } from '@/components/PeriodoSelector';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { formatKz, MESES_ABREV } from '@/lib/format';
import { CLASSE_DFC_SHORT } from '@/lib/pgcBase';
import { ArrowUpCircle, ArrowDownCircle, Wallet, TrendingUp, Scale, Activity } from 'lucide-react';
import { PeriodoSelecionado } from '@/components/PeriodoSelector';

export function DashboardPage() {
  const { user } = useAuth();
  const [periodo, setPeriodo] = useState<PeriodoSelecionado>({
    tipo: 'mes', ano: new Date().getFullYear(), mes: new Date().getMonth() + 1,
  });
  const { pgcAccounts, journal, loading } = useCompanyData(periodo);

  const stats = useMemo(() => {
    const entradas = journal.filter((j) => j.tipo_fluxo === 'entrada').reduce((s, j) => s + Number(j.valor), 0);
    const saidas = journal.filter((j) => j.tipo_fluxo === 'saida').reduce((s, j) => s + Number(j.valor), 0);
    const saldo = entradas - saidas;

    const porClasse = {
      operacional: { entradas: 0, saidas: 0 },
      investimento: { entradas: 0, saidas: 0 },
      financiamento: { entradas: 0, saidas: 0 },
    };

    journal.forEach((j) => {
      const acc = pgcAccounts.find((a) => a.id === j.pgc_account_id);
      if (acc) {
        if (j.tipo_fluxo === 'entrada') porClasse[acc.classe_dfc].entradas += Number(j.valor);
        else porClasse[acc.classe_dfc].saidas += Number(j.valor);
      }
    });

    return { entradas, saidas, saldo, porClasse };
  }, [journal, pgcAccounts]);

  // Gráfico de evolução mensal (últimos 6 meses do ano atual)
  const evolucao = useMemo(() => {
    const ano = periodo.ano;
    const meses: { mes: number; entradas: number; saidas: number; saldo: number }[] = [];
    for (let m = 1; m <= 12; m++) {
      const mJournal = journal.filter((j) => {
        const d = new Date(j.data);
        return d.getFullYear() === ano && d.getMonth() + 1 === m;
      });
      const ent = mJournal.filter((j) => j.tipo_fluxo === 'entrada').reduce((s, j) => s + Number(j.valor), 0);
      const sai = mJournal.filter((j) => j.tipo_fluxo === 'saida').reduce((s, j) => s + Number(j.valor), 0);
      meses.push({ mes: m, entradas: ent, saidas: sai, saldo: ent - sai });
    }
    return meses;
  }, [journal, periodo.ano]);

  const maxVal = Math.max(...evolucao.map((m) => Math.max(m.entradas, m.saidas)), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Visão geral do fluxo de caixa</p>
          <p className="text-slate-400 text-xs mt-0.5">Período: {getPeriodoLabel(periodo)}</p>
        </div>
        <PeriodoSelector value={periodo} onChange={setPeriodo} />
      </div>

      {/* Cards de indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={<Wallet className="w-5 h-5" />}
          label="Saldo de Caixa do Período"
          value={formatKz(stats.saldo)}
          color={stats.saldo >= 0 ? 'blue' : 'red'}
        />
        <StatCard
          icon={<ArrowUpCircle className="w-5 h-5" />}
          label="Entradas do Período"
          value={formatKz(stats.entradas)}
          color="green"
        />
        <StatCard
          icon={<ArrowDownCircle className="w-5 h-5" />}
          label="Saídas do Período"
          value={formatKz(stats.saidas)}
          color="red"
        />
        <StatCard
          icon={<Activity className="w-5 h-5" />}
          label="Lançamentos no Período"
          value={String(journal.length)}
          color="amber"
        />
      </div>

      {/* Por atividade */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {(['operacional', 'investimento', 'financiamento'] as const).map((classe) => {
          const c = stats.porClasse[classe];
          const saldoClasse = c.entradas - c.saidas;
          return (
            <Card key={classe}>
              <CardHeader title={CLASSE_DFC_SHORT[classe]} subtitle="Saldo líquido da atividade" />
              <CardBody>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-600 flex items-center gap-1.5"><ArrowUpCircle className="w-4 h-4 text-emerald-500" /> Entradas</span>
                    <span className="text-sm font-semibold text-emerald-600">{formatKz(c.entradas)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-600 flex items-center gap-1.5"><ArrowDownCircle className="w-4 h-4 text-red-500" /> Saídas</span>
                    <span className="text-sm font-semibold text-red-600">{formatKz(c.saidas)}</span>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex justify-between items-center">
                    <span className="text-sm font-medium text-slate-700">Saldo</span>
                    <span className={`text-sm font-bold ${saldoClasse >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatKz(saldoClasse)}</span>
                  </div>
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>

      {/* Gráfico de evolução */}
      <Card>
        <CardHeader title="Evolução Mensal" subtitle={`Ano ${periodo.ano}`} />
        <CardBody>
          {evolucao.every((m) => m.entradas === 0 && m.saidas === 0) ? (
            <p className="text-slate-500 text-sm text-center py-8">Sem registos neste período</p>
          ) : (
            <div className="flex items-end justify-between gap-2 h-48">
              {evolucao.map((m) => (
                <div key={m.mes} className="flex-1 flex flex-col items-center gap-1.5">
                  <div className="w-full flex items-end justify-center gap-1 h-36">
                    <div
                      className="w-3 rounded-t bg-emerald-400 hover:bg-emerald-500 transition-colors"
                      style={{ height: `${(m.entradas / maxVal) * 100}%`, minHeight: m.entradas > 0 ? '4px' : '0' }}
                      title={`Entradas: ${formatKz(m.entradas)}`}
                    />
                    <div
                      className="w-3 rounded-t bg-red-400 hover:bg-red-500 transition-colors"
                      style={{ height: `${(m.saidas / maxVal) * 100}%`, minHeight: m.saidas > 0 ? '4px' : '0' }}
                      title={`Saídas: ${formatKz(m.saidas)}`}
                    />
                  </div>
                  <span className="text-[10px] text-slate-500">{MESES_ABREV[m.mes - 1]}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-center gap-6 mt-4">
            <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded bg-emerald-400" /><span className="text-xs text-slate-600">Entradas</span></div>
            <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded bg-red-400" /><span className="text-xs text-slate-600">Saídas</span></div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: 'blue' | 'green' | 'red' | 'amber' }) {
  const colors = {
    blue: 'bg-blue-50 text-blue-700',
    green: 'bg-emerald-50 text-emerald-700',
    red: 'bg-red-50 text-red-700',
    amber: 'bg-amber-50 text-amber-700',
  };
  return (
    <Card className="hover:shadow-md transition-shadow">
      <div className="p-5">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${colors[color]}`}>{icon}</div>
        <p className="text-slate-500 text-xs mb-1">{label}</p>
        <p className="text-xl font-bold text-slate-900">{value}</p>
      </div>
    </Card>
  );
}
