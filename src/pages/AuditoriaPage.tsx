import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card, CardHeader } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { EmptyState, Badge } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { PeriodoSelector, getPeriodoLabel, PeriodoSelecionado } from '@/components/PeriodoSelector';
import { AuditLog } from '@/lib/types';
import { formatDateTime, formatKz } from '@/lib/format';
import { ScrollText, Search } from 'lucide-react';

export function AuditoriaPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const [logs, setLogs] = useState<(AuditLog & { user_email?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoSelecionado>({ tipo: 'ano', ano: new Date().getFullYear() });
  const [filterOperacao, setFilterOperacao] = useState('all');
  const [filterTabela, setFilterTabela] = useState('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const ano = periodo.ano;
    const { data } = await supabase
      .from('audit_log')
      .select('*')
      .eq('company_id', companyId)
      .gte('created_at', `${ano}-01-01T00:00:00`)
      .lte('created_at', `${ano}-12-31T23:59:59`)
      .order('created_at', { ascending: false });
    setLogs(data as AuditLog[] ?? []);
    setLoading(false);
  }, [companyId, periodo.ano]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      const matchOperacao = filterOperacao === 'all' || l.operacao === filterOperacao;
      const matchTabela = filterTabela === 'all' || l.tabela === filterTabela;
      const matchSearch = !search || l.descricao?.toLowerCase().includes(search.toLowerCase()) || l.tabela.toLowerCase().includes(search.toLowerCase());
      return matchOperacao && matchTabela && matchSearch;
    });
  }, [logs, filterOperacao, filterTabela, search]);

  const exportHeaders = ['Data/Hora', 'Operação', 'Tabela', 'Descrição', 'Registo ID'];
  const exportRows = filtered.map((l) => [
    formatDateTime(l.created_at),
    l.operacao,
    l.tabela,
    l.descricao ?? '',
    l.registo_id ?? '',
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Registo de auditoria - todas as operações</p>
          <p className="text-slate-400 text-xs mt-0.5">Ano {periodo.ano}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodoSelector value={periodo} onChange={setPeriodo} />
          <ExportButtons
            title="Log de Auditoria"
            company={user?.company?.nome ?? ''}
            periodLabel={`Ano ${periodo.ano}`}
            headers={exportHeaders}
            rows={exportRows}
          />
        </div>
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Pesquisar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div className="w-full sm:w-40">
            <Select value={filterOperacao} onChange={(e) => setFilterOperacao(e.target.value)}>
              <option value="all">Todas as operações</option>
              <option value="criar">Criações</option>
              <option value="editar">Edições</option>
              <option value="anular">Anulações</option>
            </Select>
          </div>
          <div className="w-full sm:w-44">
            <Select value={filterTabela} onChange={(e) => setFilterTabela(e.target.value)}>
              <option value="all">Todas as tabelas</option>
              <option value="pgc_accounts">Plano de Contas</option>
              <option value="budgets">Orçamentos</option>
              <option value="journal_entries">Diário</option>
              <option value="subscriptions">Subscrições</option>
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : filtered.length === 0 ? (
          <EmptyState message="Sem registos neste período" icon={<ScrollText className="w-7 h-7" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-semibold">Data/Hora</th>
                  <th className="text-left px-4 py-3 font-semibold">Operação</th>
                  <th className="text-left px-4 py-3 font-semibold">Tabela</th>
                  <th className="text-left px-4 py-3 font-semibold">Descrição</th>
                  <th className="text-left px-4 py-3 font-semibold">Valor Anterior</th>
                  <th className="text-left px-4 py-3 font-semibold">Valor Novo</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-3 text-slate-600 text-xs whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                    <td className="px-4 py-3">
                      <Badge color={l.operacao === 'criar' ? 'green' : l.operacao === 'editar' ? 'blue' : 'red'}>
                        {l.operacao === 'criar' ? 'Criar' : l.operacao === 'editar' ? 'Editar' : 'Anular'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{l.tabela}</td>
                    <td className="px-4 py-3 text-slate-800 text-xs">{l.descricao ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs font-mono max-w-xs truncate">
                      {l.valor_anterior ? JSON.stringify(l.valor_anterior).slice(0, 80) : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs font-mono max-w-xs truncate">
                      {l.valor_novo ? JSON.stringify(l.valor_novo).slice(0, 80) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
