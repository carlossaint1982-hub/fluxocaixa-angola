import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { PgcAccount, JournalEntry, Budget } from '@/lib/types';
import { getPeriodoRange, PeriodoSelecionado } from '@/components/PeriodoSelector';

export function useCompanyData(periodo: PeriodoSelecionado) {
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  const [pgcAccounts, setPgcAccounts] = useState<PgcAccount[]>([]);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);

  const range = getPeriodoRange(periodo);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);

    const [pgcRes, journalRes, budgetRes] = await Promise.all([
      supabase.from('pgc_accounts').select('*').eq('company_id', companyId).order('codigo_pgc'),
      supabase.from('journal_entries')
        .select('*, pgc_account:pgc_accounts(*)')
        .eq('company_id', companyId)
        .gte('data', range.inicio)
        .lte('data', range.fim)
        .is('anulado_em', null)
        .order('data', { ascending: false }),
      supabase.from('budgets')
        .select('*')
        .eq('company_id', companyId)
        .is('anulado_em', null),
    ]);

    setPgcAccounts(pgcRes.data as PgcAccount[] ?? []);
    setJournal(journalRes.data as JournalEntry[] ?? []);
    setBudgets(budgetRes.data as Budget[] ?? []);
    setLoading(false);
  }, [companyId, range.inicio, range.fim]);

  useEffect(() => {
    load();
  }, [load]);

  return { pgcAccounts, journal, budgets, loading, reload: load, range, companyId };
}

export function useAllJournal(periodo: PeriodoSelecionado) {
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  const [allJournal, setAllJournal] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const range = getPeriodoRange(periodo);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const { data } = await supabase
      .from('journal_entries')
      .select('*')
      .eq('company_id', companyId)
      .is('anulado_em', null)
      .order('data', { ascending: true });
    setAllJournal(data as JournalEntry[] ?? []);
    setLoading(false);
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  return { allJournal, loading, reload: load, range };
}
