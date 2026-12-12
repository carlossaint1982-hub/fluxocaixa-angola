import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { ExportButtons } from '@/components/ui/ExportButtons';
import { insertAuditLog } from '@/lib/api';
import { ThirdParty, TipoTerceiro, PgcAccount } from '@/lib/types';
import { compareCodigos } from '@/lib/pgcOrder';
import { Search, Plus, Edit, Power, Trash2, Users, AlertCircle, Lock } from 'lucide-react';

const TIPO_LABELS: Record<TipoTerceiro, string> = {
  cliente: 'Cliente',
  fornecedor: 'Fornecedor',
  outro: 'Outro Terceiro',
};

const TAB_LABELS: Record<TipoTerceiro, string> = {
  cliente: 'Cliente (31)',
  fornecedor: 'Fornecedor (32)',
  outro: 'Outro Terceiro (37)',
};

const CODIGO_PAI_POR_TIPO: Record<TipoTerceiro, string> = {
  cliente: '31.1',
  fornecedor: '32.1',
  outro: '37.0',
};

interface TerceiroRow {
  acc: PgcAccount;
  party: ThirdParty | null;
  tipo: TipoTerceiro;
}

export function TerceirosPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const canEdit = user?.perfil === 'admin_empresa' || user?.perfil === 'contabilista';

  const [rows, setRows] = useState<TerceiroRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TipoTerceiro>('cliente');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TerceiroRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TerceiroRow | null>(null);
  const [deleteHasMovements, setDeleteHasMovements] = useState(false);
  const [deleteChecking, setDeleteChecking] = useState(false);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const [accRes, ptRes] = await Promise.all([
      supabase.from('pgc_accounts').select('*').eq('company_id', companyId).order('codigo_pgc'),
      supabase.from('third_parties').select('*').eq('company_id', companyId),
    ]);
    const accounts = (accRes.data as PgcAccount[]) ?? [];
    const parties = (ptRes.data as ThirdParty[]) ?? [];

    const partyByAccount = new Map<string, ThirdParty>();
    parties.forEach((p) => { if (p.pgc_account_id) partyByAccount.set(p.pgc_account_id, p); });

    // Pais de terceiros por código (31.1 / 32.1 / 37.0) — independe de IDs
    const paiIdPorCodigo = new Map<string, string>();
    accounts.forEach((a) => {
      if (Object.values(CODIGO_PAI_POR_TIPO).includes(a.codigo_pgc)) paiIdPorCodigo.set(a.id, a.codigo_pgc);
    });
    const tipoPorPaiId = new Map<string, TipoTerceiro>();
    paiIdPorCodigo.forEach((codigo, id) => {
      const tipo = (Object.keys(CODIGO_PAI_POR_TIPO) as TipoTerceiro[]).find((t) => CODIGO_PAI_POR_TIPO[t] === codigo);
      if (tipo) tipoPorPaiId.set(id, tipo);
    });

    const list: TerceiroRow[] = [];
    accounts.forEach((acc) => {
      const tipo = acc.conta_pai_id ? tipoPorPaiId.get(acc.conta_pai_id) : undefined;
      if (!tipo || acc.level !== 4 || !acc.is_movement) return;
      list.push({ acc, party: partyByAccount.get(acc.id) ?? null, tipo });
    });
    list.sort((a, b) => compareCodigos(a.acc.codigo_pgc, b.acc.codigo_pgc));
    setRows(list);
    setLoading(false);
  }, [companyId]);

  useEffect(() => { load(); }, [load]);

  const byTipo = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => r.tipo === tab)
      .filter((r) => !q ||
        r.acc.nome.toLowerCase().includes(q) ||
        r.acc.codigo_pgc.toLowerCase().includes(q) ||
        (r.party?.nome ?? '').toLowerCase().includes(q) ||
        (r.party?.nif ?? '').toLowerCase().includes(q));
  }, [rows, tab, search]);

  const counts = useMemo(() => ({
    cliente: rows.filter((r) => r.tipo === 'cliente').length,
    fornecedor: rows.filter((r) => r.tipo === 'fornecedor').length,
    outro: rows.filter((r) => r.tipo === 'outro').length,
  }), [rows]);

  const openNew = () => { setEditing(null); setModalOpen(true); };
  const openEdit = (r: TerceiroRow) => { setEditing(r); setModalOpen(true); };

  const toggleAtivo = async (r: TerceiroRow) => {
    const novoEstado = !r.acc.ativa;
    await supabase.from('pgc_accounts').update({ ativa: novoEstado }).eq('id', r.acc.id);
    if (r.party) {
      await supabase.from('third_parties').update({ ativa: novoEstado }).eq('id', r.party.id);
    }
    await insertAuditLog(companyId!, 'pgc_accounts', r.acc.id, novoEstado ? 'editar' : 'anular',
      { ativa: r.acc.ativa }, { ativa: novoEstado },
      `${novoEstado ? 'Ativada' : 'Desativada'} conta de terceiro: ${r.acc.codigo_pgc} - ${r.acc.nome}`);
    load();
  };

  const checkDelete = async (r: TerceiroRow) => {
    setDeleteTarget(r);
    setDeleteChecking(true);
    const { count } = await supabase
      .from('journal_entries')
      .select('id', { count: 'exact', head: true })
      .eq('pgc_account_id', r.acc.id)
      .is('anulado_em', null);
    setDeleteHasMovements((count ?? 0) > 0);
    setDeleteChecking(false);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteTarget.acc.is_system) { setDeleteTarget(null); return; }
    if (deleteHasMovements) {
      // Desativa entidade + conta (soft-delete)
      await supabase.from('pgc_accounts').update({ ativa: false }).eq('id', deleteTarget.acc.id);
      if (deleteTarget.party) {
        await supabase.from('third_parties').update({ ativa: false }).eq('id', deleteTarget.party.id);
      }
      await insertAuditLog(companyId!, 'third_parties', deleteTarget.party?.id ?? deleteTarget.acc.id, 'anular',
        { ativa: true }, { ativa: false }, `Terceiro desativado: ${deleteTarget.acc.codigo_pgc} - ${deleteTarget.acc.nome}`);
    } else {
      await supabase.from('pgc_accounts').delete().eq('id', deleteTarget.acc.id);
      if (deleteTarget.party) {
        await supabase.from('third_parties').delete().eq('id', deleteTarget.party.id);
      }
      await insertAuditLog(companyId!, 'third_parties', deleteTarget.party?.id ?? deleteTarget.acc.id, 'anular',
        { codigo: deleteTarget.acc.codigo_pgc, nome: deleteTarget.acc.nome }, null,
        `Terceiro eliminado: ${deleteTarget.acc.codigo_pgc} - ${deleteTarget.acc.nome}`);
    }
    setDeleteTarget(null);
    load();
  };

  const exportHeaders = ['Código', 'Nome', 'NIF', 'Telefone', 'Email', 'Estado'];
  const exportRows = byTipo.map((r) => [
    r.acc.codigo_pgc, r.acc.nome, r.party?.nif ?? '', r.party?.telefone ?? '', r.party?.email ?? '',
    r.acc.ativa ? 'Ativo' : 'Inativo',
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Clientes, fornecedores e outros terceiros — cada entidade tem a sua conta de movimento</p>
          <p className="text-slate-400 text-xs mt-0.5">{counts.cliente} clientes · {counts.fornecedor} fornecedores · {counts.outro} outros</p>
        </div>
        {canEdit && <Button onClick={openNew}><Plus className="w-4 h-4" /> Novo Terceiro</Button>}
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {(Object.keys(TIPO_LABELS) as TipoTerceiro[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              tab === t ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Pesquisar por nome, código ou NIF..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <ExportButtons
            title={`Terceiros - ${TIPO_LABELS[tab]}`}
            company={user?.company?.nome ?? ''}
            periodLabel={`${byTipo.length} registos`}
            headers={exportHeaders}
            rows={exportRows}
            summary={[{ label: 'Total', value: `${byTipo.length} registos` }]}
          />
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : byTipo.length === 0 ? (
          <EmptyState message={search ? 'Nenhum terceiro encontrado' : `Sem ${TIPO_LABELS[tab].toLowerCase()}s registados`} icon={<Users className="w-7 h-7" />}
            action={canEdit && !search ? <Button onClick={openNew}><Plus className="w-4 h-4" /> Novo Terceiro</Button> : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-semibold">Código</th>
                  <th className="text-left px-4 py-3 font-semibold">Nome</th>
                  <th className="text-left px-4 py-3 font-semibold">NIF</th>
                  <th className="text-left px-4 py-3 font-semibold">Contactos</th>
                  <th className="text-left px-4 py-3 font-semibold">Estado</th>
                  {canEdit && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody>
                {byTipo.map((r) => (
                  <tr key={r.acc.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.acc.codigo_pgc}</td>
                    <td className="px-4 py-3 text-slate-800 font-medium">
                      <span className="inline-flex items-center gap-2">
                        {r.acc.nome}
                        {r.acc.is_system && <Badge color="blue">Conta Sistema · Geral</Badge>}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{r.party?.nif ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">
                      {r.party?.telefone ?? ''}{r.party?.telefone && r.party?.email ? ' · ' : ''}{r.party?.email ?? ''}
                    </td>
                    <td className="px-4 py-3"><Badge color={r.acc.ativa ? 'green' : 'slate'}>{r.acc.ativa ? 'Ativo' : 'Inativo'}</Badge></td>
                    {canEdit && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={() => openEdit(r)} title="Editar" className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"><Edit className="w-3.5 h-3.5" /></button>
                          <button onClick={() => toggleAtivo(r)} title={r.acc.ativa ? 'Desativar' : 'Ativar'} className="p-1.5 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"><Power className="w-3.5 h-3.5" /></button>
                          {!r.acc.is_system && (
                            <button onClick={() => { setDeleteHasMovements(false); checkDelete(r); }} title="Eliminar" className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                          )}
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
        <TerceiroModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          defaultTipo={tab}
          companyId={companyId!}
          onSaved={() => { setModalOpen(false); load(); }}
        />
      )}

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={deleteHasMovements ? 'Desativar Terceiro' : 'Eliminar Terceiro'} size="sm">
        {deleteChecking ? (
          <div className="p-4 text-center text-slate-500 text-sm">A verificar movimentos...</div>
        ) : deleteHasMovements ? (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
              <span className="flex items-start gap-2"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              {deleteTarget?.acc.nome} já tem movimentos e não pode ser eliminado. Pode desativar (a conta deixa de aparecer no Diário).</span>
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
              <Button variant="outline" className="text-amber-700 border-amber-300 hover:bg-amber-50" onClick={confirmDelete}>
                <Power className="w-4 h-4" /> Desativar
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Confirma a eliminação de <strong>{deleteTarget?.acc.nome}</strong> e da sua conta de movimento
              ({deleteTarget?.acc.codigo_pgc})? Esta ação não pode ser revertida.
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
              <Button variant="danger" onClick={confirmDelete}><Trash2 className="w-4 h-4" /> Eliminar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function TerceiroModal({ open, onClose, editing, defaultTipo, companyId, onSaved }: {
  open: boolean; onClose: () => void; editing: TerceiroRow | null; defaultTipo: TipoTerceiro;
  companyId: string; onSaved: () => void;
}) {
  const isEdit = !!editing;
  const hasParty = !!editing?.party;
  const [tipo, setTipo] = useState<TipoTerceiro>(editing?.tipo ?? defaultTipo);
  const [nome, setNome] = useState(editing?.party?.nome ?? editing?.acc.nome ?? '');
  const [descricao, setDescricao] = useState(editing?.acc.descricao ?? '');
  const [nif, setNif] = useState(editing?.party?.nif ?? '');
  const [telefone, setTelefone] = useState(editing?.party?.telefone ?? '');
  const [email, setEmail] = useState(editing?.party?.email ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    if (!nome.trim()) {
      setError('O nome é obrigatório.');
      setSaving(false);
      return;
    }

    if (isEdit && editing) {
      if (hasParty && editing.party) {
        // Entidade + conta atualizados em simultâneo
        const valorAnterior = { ...editing.party };
        const { error: err } = await supabase.from('third_parties').update({
          nome: nome.trim(), nif: nif || null, telefone: telefone || null, email: email || null,
        }).eq('id', editing.party.id);
        if (err) { setError(err.message); setSaving(false); return; }
        await supabase.from('pgc_accounts').update({ nome: nome.trim() }).eq('id', editing.acc.id);
        await insertAuditLog(companyId, 'third_parties', editing.party.id, 'editar', valorAnterior as never,
          { nome: nome.trim(), nif, telefone, email } as never, `Terceiro editado: ${nome.trim()}`);
      } else {
        // Conta de sistema (Geral): editar nome e descrição — nunca o código
        const { error: err } = await supabase.from('pgc_accounts').update({
          nome: nome.trim(), descricao: descricao || null,
        }).eq('id', editing.acc.id);
        if (err) { setError(err.message); setSaving(false); return; }
        await insertAuditLog(companyId, 'pgc_accounts', editing.acc.id, 'editar',
          { nome: editing.acc.nome, descricao: editing.acc.descricao },
          { nome: nome.trim(), descricao: descricao || null },
          `Conta de terceiro editada: ${editing.acc.codigo_pgc} - ${nome.trim()}`);
      }
    } else {
      const { data, error: err } = await supabase.rpc('create_third_party', {
        p_company_id: companyId,
        p_tipo: tipo,
        p_nome: nome.trim(),
        p_nif: nif || null,
        p_telefone: telefone || null,
        p_email: email || null,
      });
      if (err) {
        if (err.message.includes('TERCEIRO_DUPLICADO')) setError('Já existe um terceiro com este nome e tipo nesta empresa.');
        else setError('Erro ao criar terceiro: ' + err.message);
        setSaving(false);
        return;
      }
      await insertAuditLog(companyId, 'third_parties', (data as { party_id: string }[])[0]?.party_id ?? null, 'criar',
        null, { tipo, nome } as never, `Terceiro criado: ${nome} (conta ${(data as { codigo_conta: string }[])[0]?.codigo_conta})`);
    }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Editar Terceiro' : 'Novo Terceiro'} size="lg">
      <div className="space-y-4">
        {isEdit && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-600 flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Conta <strong className="font-mono">{editing?.acc.codigo_pgc}</strong>
              {editing?.acc.is_system && ' — conta de sistema: o código não é editável; o nome e a descrição podem ser alterados.'}
              {!editing?.acc.is_system && ' — o código é fixo; nome, NIF e contactos podem ser alterados.'}
            </span>
          </div>
        )}
        {!isEdit && (
          <Select label="Tipo *" value={tipo} onChange={(e) => setTipo(e.target.value as TipoTerceiro)}>
            <option value="cliente">Cliente (conta em 31.1)</option>
            <option value="fornecedor">Fornecedor (conta em 32.1)</option>
            <option value="outro">Outro Terceiro (conta em 37.0)</option>
          </Select>
        )}
        <Input label="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === 'cliente' ? 'Ex: Domingas Pinto' : 'Nome do terceiro'} />
        {isEdit && !hasParty && (
          <Input label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: Clientes Diversos (opcional)" />
        )}
        {(!isEdit || hasParty) && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Input label="NIF" value={nif} onChange={(e) => setNif(e.target.value)} placeholder="NIF (opcional)" />
              <Input label="Telefone" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="+244 9XX XXX XXX" />
            </div>
            <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.ao (opcional)" />
          </>
        )}
        {!isEdit && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-500">
            Será criada automaticamente uma conta de movimento em <strong>{CODIGO_PAI_POR_TIPO[tipo]}</strong> com o próximo código livre.
          </div>
        )}
        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving}>Guardar</Button>
        </div>
      </div>
    </Modal>
  );
}
