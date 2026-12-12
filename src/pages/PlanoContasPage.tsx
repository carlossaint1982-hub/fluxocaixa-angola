import { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Feedback';
import { insertAuditLog } from '@/lib/api';
import { PgcAccount } from '@/lib/types';
import { PGC_CLASSE_LABELS, pgcClasseOf } from '@/lib/pgc_angola';
import { compareCodigos, nextChildCode, CODIGO_FORMAT_REGEX } from '@/lib/pgcOrder';
import { formatClassification } from '@/lib/pgcBase';
import { Search, Plus, Power, Edit, Trash2, ChevronDown, ChevronRight, AlertCircle, Lock, FolderPlus, Wand2 } from 'lucide-react';

const CLASSES = ['1', '2', '3', '4', '5', '6', '7'];

// Formatação PGC enquanto digita: XX.X.XXXX (2+1+4 dígitos, pontos automáticos).
// Aceita colagem com ou sem pontos; bloqueia letras e símbolos.
function formatCodigoInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 7);
  if (digits.length <= 2) return digits;
  return [digits.slice(0, 2), digits.slice(2, 3), digits.slice(3, 7)].filter(Boolean).join('.');
}

// Nível hierárquico pelo formato do código PGC:
// "4" → Grau 1 · "42" → Grau 2 · "42.1" → Grau 3 · "42.1.0001" → Grau 4 (movimento)
function levelOfCodigo(codigo: string): number {
  const segs = codigo.split('.');
  if (segs.length === 1) return segs[0].length;
  return segs.length + 1;
}

// Comparação normalizada: "42.1.0001" === "42.1.1" (padding do último segmento é opcional ao digitar)
function normCodigo(codigo: string): string {
  return codigo.split('.').map((s) => String(parseInt(s, 10))).join('.');
}

interface TreeNode {
  acc: PgcAccount;
  children: TreeNode[];
}

export function PlanoContasPage() {
  const { user } = useAuth();
  const companyId = user?.company_id;
  const canEdit = user?.perfil === 'admin_empresa' || user?.perfil === 'contabilista';

  const [accounts, setAccounts] = useState<PgcAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterClasse, setFilterClasse] = useState<string>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PgcAccount | null>(null);
  const [parentForNew, setParentForNew] = useState<PgcAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PgcAccount | null>(null);
  const [deleteInfo, setDeleteInfo] = useState<{ hasMovements: boolean; isSystem: boolean; loading: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    const { error: rpcErr } = await supabase.rpc('ensure_pgc_for_company', { p_company_id: companyId });
    if (rpcErr) setSeedError(rpcErr.message);
    const { data, error } = await supabase.from('pgc_accounts').select('*').eq('company_id', companyId).order('codigo_pgc');
    if (error) setSeedError(error.message);
    setAccounts((data as PgcAccount[]) ?? []);
    setLoading(false);
  }, [companyId]);

  useEffect(() => { load(); }, [load]);

  // Build tree from flat list
  const tree = useMemo(() => {
    const byId = new Map<string, TreeNode>();
    accounts.forEach((a) => byId.set(a.id, { acc: a, children: [] }));
    const roots: TreeNode[] = [];
    accounts.forEach((a) => {
      const node = byId.get(a.id)!;
      if (a.conta_pai_id && byId.has(a.conta_pai_id)) {
        byId.get(a.conta_pai_id)!.children.push(node);
      } else {
        roots.push(node);
      }
    });
    // Ordenação numérica segmento a segmento (31.1.0009 antes de 31.1.0100)
    const sortNodes = (nodes: TreeNode[]) => {
      nodes.sort((x, y) => compareCodigos(x.acc.codigo_pgc, y.acc.codigo_pgc));
      nodes.forEach((n) => sortNodes(n.children));
    };
    sortNodes(roots);
    return roots;
  }, [accounts]);

  // Filter: keep node if it or any descendant matches
  const matchesFilter = useCallback((node: TreeNode): boolean => {
    const q = search.toLowerCase();
    const selfMatch = (!q ||
        node.acc.codigo_pgc.toLowerCase().includes(q) ||
        node.acc.nome.toLowerCase().includes(q)) &&
      (filterClasse === 'all' || pgcClasseOf(node.acc.codigo_pgc) === filterClasse);
    return selfMatch || node.children.some(matchesFilter);
  }, [search, filterClasse]);

  const filteredTree = useMemo(() => {
    if (!search && filterClasse === 'all') return tree;
    const pruned = (nodes: TreeNode[]): TreeNode[] =>
      nodes.filter(matchesFilter).map((n) => ({ ...n, children: pruned(n.children) }));
    return pruned(tree);
  }, [tree, search, filterClasse, matchesFilter]);

  // Auto-expand when searching
  useEffect(() => {
    if (search || filterClasse !== 'all') {
      const ids = new Set<string>();
      const walk = (nodes: TreeNode[]) => nodes.forEach((n) => { ids.add(n.acc.id); walk(n.children); });
      walk(filteredTree);
      setExpanded(ids);
    }
  }, [search, filterClasse, filteredTree]);

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAtiva = async (acc: PgcAccount) => {
    const { error } = await supabase.from('pgc_accounts').update({ ativa: !acc.ativa }).eq('id', acc.id);
    if (error) return;
    await insertAuditLog(companyId!, 'pgc_accounts', acc.id, 'editar',
      { ativa: acc.ativa }, { ativa: !acc.ativa }, `Conta ${acc.codigo_pgc} ${!acc.ativa ? 'ativada' : 'desativada'}`);
    load();
  };

  const openEdit = (acc: PgcAccount) => {
    setEditing(acc);
    setParentForNew(null);
    setModalOpen(true);
  };

  const openNewSubconta = (parent: PgcAccount) => {
    setEditing(null);
    setParentForNew(parent);
    setModalOpen(true);
  };

  const openNewRoot = () => {
    setEditing(null);
    setParentForNew(null);
    setModalOpen(true);
  };

  const checkDelete = async (acc: PgcAccount) => {
    const isSystem = acc.is_system ?? acc.is_base;
    if (isSystem) {
      setDeleteTarget(acc);
      setDeleteInfo({ hasMovements: false, isSystem: true, loading: false });
      return;
    }
    setDeleteTarget(acc);
    setDeleteInfo({ hasMovements: false, isSystem: false, loading: true });
    const { count } = await supabase
      .from('journal_entries')
      .select('id', { count: 'exact', head: true })
      .eq('pgc_account_id', acc.id)
      .is('anulado_em', null);
    setDeleteInfo({ hasMovements: (count ?? 0) > 0, isSystem: false, loading: false });
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !deleteInfo) return;
    if (deleteInfo.isSystem || deleteInfo.hasMovements) return;
    const { error } = await supabase.from('pgc_accounts').delete().eq('id', deleteTarget.id);
    if (!error) {
      await insertAuditLog(companyId!, 'pgc_accounts', deleteTarget.id, 'anular',
        { ...deleteTarget } as never, null, `Conta ${deleteTarget.codigo_pgc} eliminada`);
      load();
    }
    setDeleteTarget(null);
    setDeleteInfo(null);
  };

  const visibleCount = useMemo(() => {
    let count = 0;
    const walk = (nodes: TreeNode[]) => nodes.forEach((n) => { count += 1; walk(n.children); });
    walk(filteredTree);
    return count;
  }, [filteredTree]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-slate-500 text-sm">Plano Geral de Contabilidade de Angola (Decreto n.º 82/2001)</p>
          <p className="text-slate-400 text-xs mt-0.5">
            {accounts.length} contas · {accounts.filter(a => a.ativa).length} ativas · {accounts.filter(a => a.is_movement).length} contas de movimento
          </p>
        </div>
        {canEdit && <Button onClick={openNewRoot}><Plus className="w-4 h-4" /> Nova Conta</Button>}
      </div>

      {seedError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{seedError}</span>
        </div>
      )}

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Pesquisar por código ou nome..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div className="w-full sm:w-64">
            <Select value={filterClasse} onChange={(e) => setFilterClasse(e.target.value)}>
              <option value="all">Todas as classes</option>
              {CLASSES.map((c) => (
                <option key={c} value={c}>{PGC_CLASSE_LABELS[c]}</option>
              ))}
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">A carregar...</div>
        ) : filteredTree.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">Nenhuma conta encontrada com os filtros aplicados.</div>
        ) : (
          <div className="p-2">
            {filteredTree.map((node) => (
              <TreeRow
                key={node.acc.id}
                node={node}
                depth={0}
                expanded={expanded}
                toggleExpanded={toggleExpanded}
                canEdit={canEdit}
                onEdit={openEdit}
                onAddChild={openNewSubconta}
                onDelete={checkDelete}
                onToggleAtiva={toggleAtiva}
              />
            ))}
            {search && (
              <p className="px-4 py-2 text-xs text-slate-400">{visibleCount} conta(s) encontrada(s)</p>
            )}
          </div>
        )}
      </Card>

      {modalOpen && (
        <AccountModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          parentForNew={parentForNew}
          accounts={accounts}
          companyId={companyId!}
          onSaved={() => { setModalOpen(false); load(); }}
        />
      )}

      <Modal open={!!deleteTarget} onClose={() => { setDeleteTarget(null); setDeleteInfo(null); }} title="Eliminar Conta" size="sm">
        {deleteInfo?.loading ? (
          <div className="p-4 text-center text-slate-500 text-sm">A verificar movimentos...</div>
        ) : deleteInfo?.isSystem ? (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
              Contas oficiais do PGC Angola não podem ser eliminadas — apenas desativadas.
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => { setDeleteTarget(null); setDeleteInfo(null); }}>Fechar</Button>
              <Button variant="outline" className="text-amber-700 border-amber-300 hover:bg-amber-50" onClick={() => {
                if (deleteTarget) toggleAtiva(deleteTarget);
                setDeleteTarget(null);
                setDeleteInfo(null);
              }}>
                <Power className="w-4 h-4" /> Desativar
              </Button>
            </div>
          </div>
        ) : deleteInfo?.hasMovements ? (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
              Não pode eliminar, esta conta já tem movimentos. Pode desativar.
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => { setDeleteTarget(null); setDeleteInfo(null); }}>Cancelar</Button>
              <Button variant="outline" className="text-amber-700 border-amber-300 hover:bg-amber-50" onClick={() => {
                if (deleteTarget) toggleAtiva(deleteTarget);
                setDeleteTarget(null);
                setDeleteInfo(null);
              }}>
                <Power className="w-4 h-4" /> Desativar
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Confirma a eliminação da conta <strong>{deleteTarget?.codigo_pgc} - {deleteTarget?.nome}</strong>?
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => { setDeleteTarget(null); setDeleteInfo(null); }}>Cancelar</Button>
              <Button variant="danger" onClick={confirmDelete}><Trash2 className="w-4 h-4" /> Eliminar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function TreeRow({ node, depth, expanded, toggleExpanded, canEdit, onEdit, onAddChild, onDelete, onToggleAtiva }: {
  node: TreeNode;
  depth: number;
  expanded: Set<string>;
  toggleExpanded: (id: string) => void;
  canEdit: boolean;
  onEdit: (acc: PgcAccount) => void;
  onAddChild: (acc: PgcAccount) => void;
  onDelete: (acc: PgcAccount) => void;
  onToggleAtiva: (acc: PgcAccount) => void;
}) {
  const { acc, children } = node;
  const isOpen = expanded.has(acc.id) || children.length === 0;
  const isMovement = acc.is_movement ?? false;
  const isSystem = acc.is_system ?? acc.is_base;
  const canHaveChildren = (acc.level ?? 2) < 4;

  return (
    <div>
      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors ${depth === 0 ? 'bg-slate-50/80 font-semibold' : ''}`}
        style={{ paddingLeft: `${12 + depth * 24}px` }}
      >
        {children.length > 0 ? (
          <button onClick={() => toggleExpanded(acc.id)} className="p-0.5 text-slate-400 hover:text-slate-600">
            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        <span className="font-mono text-xs text-slate-600 w-20 shrink-0">{acc.codigo_pgc}</span>
        <span className={`flex-1 text-sm ${depth === 0 ? 'text-slate-900' : 'text-slate-700'} ${!acc.ativa ? 'text-slate-400 line-through' : ''}`}>
          {acc.nome}
        </span>
        {isMovement && <Badge color="blue">Movimento</Badge>}
        {acc.incluir_no_dfc === false && <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">fora do DFC</span>}
        <Badge color={acc.ativa ? 'green' : 'slate'}>{acc.ativa ? 'Ativa' : 'Inativa'}</Badge>
        {canEdit && (
          <div className="flex items-center gap-0.5 shrink-0">
            {canHaveChildren && (
              <button onClick={() => onAddChild(acc)} className="p-1.5 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors" title="Criar Subconta / Conta de Movimento">
                <FolderPlus className="w-4 h-4" />
              </button>
            )}
            <button onClick={() => onEdit(acc)} className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors" title="Editar">
              <Edit className="w-4 h-4" />
            </button>
            <button onClick={() => onToggleAtiva(acc)} className="p-1.5 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors" title={acc.ativa ? 'Desativar' : 'Ativar'}>
              <Power className="w-4 h-4" />
            </button>
            {isSystem ? (
              <span className="p-1.5 rounded text-slate-300 cursor-not-allowed" title="Conta do sistema: apenas pode ser desativada">
                <Lock className="w-4 h-4" />
              </span>
            ) : (
              <button onClick={() => onDelete(acc)} className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors" title="Eliminar">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
      {isOpen && children.map((child) => (
        <TreeRow
          key={child.acc.id}
          node={child}
          depth={depth + 1}
          expanded={expanded}
          toggleExpanded={toggleExpanded}
          canEdit={canEdit}
          onEdit={onEdit}
          onAddChild={onAddChild}
          onDelete={onDelete}
          onToggleAtiva={onToggleAtiva}
        />
      ))}
    </div>
  );
}

function AccountModal({ open, onClose, editing, parentForNew, accounts, companyId, onSaved }: {
  open: boolean; onClose: () => void; editing: PgcAccount | null; parentForNew: PgcAccount | null;
  accounts: PgcAccount[]; companyId: string; onSaved: () => void;
}) {
  const isSubcontaMode = !editing && !!parentForNew;
  const [codigo, setCodigo] = useState(editing?.codigo_pgc ?? (parentForNew ? parentForNew.codigo_pgc + '.1' : ''));
  const [nome, setNome] = useState(editing?.nome ?? '');
  const [descricao, setDescricao] = useState(editing?.descricao ?? '');
  const [incluirDfc, setIncluirDfc] = useState(editing?.incluir_no_dfc ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const codigoFormatado = useMemo(() => formatCodigoInput(codigo), [codigo]);
  const codigoValido = CODIGO_FORMAT_REGEX.test(codigoFormatado);
  const segs = useMemo(() => codigoFormatado.split('.'), [codigoFormatado]);
  const isMovementLeaf = codigoValido && segs.length === 3;
  const newLevel = codigoValido ? levelOfCodigo(codigoFormatado) : null;
  const finalCodigo = segs.length === 3
    ? `${segs[0]}.${segs[1]}.${segs[2].padStart(4, '0')}`
    : codigoFormatado;

  const duplicate = useMemo(() => {
    if (!codigoValido) return undefined;
    const target = normCodigo(codigoFormatado);
    return accounts.find((a) => normCodigo(a.codigo_pgc) === target && a.id !== editing?.id);
  }, [accounts, codigoFormatado, codigoValido, editing]);

  // Hierarquia do código digitado: antecessores existentes + a conta nova
  const hierarquia = useMemo(() => {
    if (!codigoFormatado || !codigoValido) return null;
    return segs.map((_, i) => {
      const prefix = segs.slice(0, i + 1).join('.');
      const isLeaf = i === segs.length - 1;
      const acc = accounts.find((a) => normCodigo(a.codigo_pgc) === normCodigo(prefix) && (isLeaf ? a.id !== editing?.id : true));
      return { codigo: prefix, acc, isLeaf };
    });
  }, [codigoFormatado, codigoValido, segs, accounts, editing]);

  // Antecessor existente mais profundo (herda a classificação DFC)
  const ancestor = useMemo(() => {
    if (!codigoValido) return undefined;
    for (let i = segs.length - 1; i >= 1; i--) {
      const prefix = segs.slice(0, i).join('.');
      const found = accounts.find((a) => normCodigo(a.codigo_pgc) === normCodigo(prefix));
      if (found) return found;
    }
    return undefined;
  }, [codigoValido, segs, accounts]);

  // Pais-resumo em falta entre a raiz e o pai direto (criados em sequência ao gravar)
  const missingAncestors = useMemo(() => {
    if (!codigoValido || segs.length < 2) return [] as string[];
    const missing: string[] = [];
    for (let i = 1; i < segs.length; i++) {
      const prefix = segs.slice(0, i).join('.');
      if (!accounts.some((a) => normCodigo(a.codigo_pgc) === normCodigo(prefix))) missing.push(prefix);
    }
    return missing;
  }, [codigoValido, segs, accounts]);

  // Bloqueio: algum antecessor existente é conta de movimento (não pode ter filhos)
  const movementAncestorBlock = useMemo(() => {
    if (!codigoValido || segs.length < 2) return null;
    for (let i = 1; i < segs.length; i++) {
      const prefix = segs.slice(0, i).join('.');
      const ex = accounts.find((a) => normCodigo(a.codigo_pgc) === normCodigo(prefix));
      if (ex?.is_movement) {
        return `Não pode criar conta filha de uma conta de movimento (${ex.codigo_pgc} - ${ex.nome} é de movimento). Escolha uma conta-resumo.`;
      }
    }
    return null;
  }, [codigoValido, segs, accounts]);

  const [hasMovements, setHasMovements] = useState(false);
  useEffect(() => {
    if (editing) {
      supabase
        .from('journal_entries')
        .select('id', { count: 'exact', head: true })
        .eq('pgc_account_id', editing.id)
        .is('anulado_em', null)
        .then(({ count }) => setHasMovements((count ?? 0) > 0));
    } else {
      setHasMovements(false);
    }
  }, [editing, open]);

  // Auto-suggest next free code when creating a subconta (padding de 4 dígitos, ilimitado)
  useEffect(() => {
    if (isSubcontaMode && parentForNew) {
      const children = accounts.filter((a) => a.conta_pai_id === parentForNew.id);
      setCodigo(nextChildCode(parentForNew.codigo_pgc, children.map((c) => c.codigo_pgc)));
    }
  }, [isSubcontaMode, parentForNew, accounts]);

  // Família ao digitar 2 dígitos (ex: 42): filhas-resumo existentes + última conta de movimento de cada
  const familyRows = useMemo(() => {
    if (!/^\d{2}$/.test(codigoFormatado)) return [] as { kid: PgcAccount; last?: PgcAccount }[];
    return accounts
      .filter((a) => {
        const s = a.codigo_pgc.split('.');
        return s.length === 2 && s[0] === codigoFormatado;
      })
      .sort((a, b) => compareCodigos(a.codigo_pgc, b.codigo_pgc))
      .map((kid) => {
        const moves = accounts
          .filter((a) => {
            const s = a.codigo_pgc.split('.');
            return s.length === 3 && s[0] === codigoFormatado && s[1] === kid.codigo_pgc.split('.')[1];
          })
          .sort((x, y) => compareCodigos(x.codigo_pgc, y.codigo_pgc));
        return { kid, last: moves.length > 0 ? moves[moves.length - 1] : undefined };
      });
  }, [codigoFormatado, accounts]);

  // Próximo código livre sob um código-resumo (padding de 4 apenas para contas de movimento)
  const suggestNextUnder = useCallback((parentCode: string): string => {
    const depth = parentCode.split('.').length + 1;
    let max = 0;
    accounts.forEach((a) => {
      const s = a.codigo_pgc.split('.');
      if (s.length === depth && a.codigo_pgc.startsWith(parentCode + '.')) {
        const last = parseInt(s[s.length - 1], 10);
        if (!Number.isNaN(last) && last > max) max = last;
      }
    });
    const nextNum = String(max + 1);
    return `${parentCode}.${depth === 3 ? nextNum.padStart(4, '0') : nextNum}`;
  }, [accounts]);

  const nextSuggestion = useMemo(() => {
    if (!codigoValido || codigoFormatado.length < 2) return null;
    if (segs.length === 3) return suggestNextUnder(segs.slice(0, 2).join('.'));
    return suggestNextUnder(codigoFormatado);
  }, [codigoValido, codigoFormatado, segs, suggestNextUnder]);

  const applySuggestion = () => {
    if (!nextSuggestion) {
      setHint('Digite primeiro os 2 dígitos da família (ex: 42).');
      return;
    }
    setHint(null);
    setCodigo(nextSuggestion);
  };

  const saveBloqueado = !!duplicate || (!!codigo && !codigoValido) || !!movementAncestorBlock;
  const directParentCode = segs.length >= 2 ? segs.slice(0, segs.length - 1).join('.') : null;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    if (!codigo || !nome) {
      setError('Preencha código e nome.');
      setSaving(false);
      return;
    }
    if (!CODIGO_FORMAT_REGEX.test(codigo)) {
      setError('Formato de código inválido. Use o formato hierárquico (ex: 31.1.0001) — até 4 níveis, cada segmento com até 4 dígitos.');
      setSaving(false);
      return;
    }
    const dupLocal = accounts.find((a) => normCodigo(a.codigo_pgc) === normCodigo(codigo) && a.id !== editing?.id);
    if (dupLocal) {
      setError(`Esta conta já existe: ${dupLocal.codigo_pgc} - ${dupLocal.nome}`);
      setSaving(false);
      return;
    }

    if (editing) {
      if (hasMovements && codigo !== editing.codigo_pgc) {
        setError('Não pode alterar o código de uma conta com movimentos.');
        setSaving(false);
        return;
      }
      const valorAnterior = { ...editing };
      const payload = {
        nome,
        descricao: descricao || null,
        incluir_no_dfc: incluirDfc,
      };
      const { error: err } = await supabase.from('pgc_accounts').update(payload).eq('id', editing.id);
      if (err) { setError(err.message); setSaving(false); return; }
      await insertAuditLog(companyId, 'pgc_accounts', editing.id, 'editar', valorAnterior as never, payload as never, `Conta ${codigo} editada`);
    } else {
      const segsLocal = codigo.split('.');
      const level = levelOfCodigo(codigo);
      const finalCodigoLocal = segsLocal.length === 3
        ? `${segsLocal[0]}.${segsLocal[1]}.${segsLocal[2].padStart(4, '0')}`
        : codigo;

      // Criação em sequência dos pais-resumo em falta (ex: 42.2 em falta para criar 42.2.1)
      let prevAcc: PgcAccount | null = null;
      let prevId: string | null = null;
      for (let i = 1; i < segsLocal.length; i++) {
        const prefix = segsLocal.slice(0, i).join('.');
        const existing = accounts.find((a) => normCodigo(a.codigo_pgc) === normCodigo(prefix));
        if (existing) {
          if (existing.is_movement) {
            setError('Não pode criar conta filha de uma conta de movimento. Escolha uma conta-resumo.');
            setSaving(false);
            return;
          }
          prevAcc = existing;
          prevId = existing.id;
          continue;
        }
        const payloadPai: Record<string, unknown> = {
          company_id: companyId,
          codigo_pgc: prefix,
          codigo_dfc: null,
          nome: `Resumo ${prefix}`,
          descricao: 'Criada automaticamente como conta-resumo',
          conta_pai_id: prevId,
          classe_dfc: prevAcc?.classe_dfc ?? null,
          natureza: prevAcc?.natureza ?? null,
          tipo_fluxo: prevAcc?.tipo_fluxo ?? null,
          conta_pgc: null,
          incluir_no_dfc: true,
          ativa: true,
          is_base: false,
          is_system: false,
          level: levelOfCodigo(prefix),
          is_movement: false,
          is_summary: true,
        };
        const { data: created, error: errPai } = await supabase
          .from('pgc_accounts')
          .insert(payloadPai as never)
          .select('id, codigo_pgc, nome, classe_dfc, natureza, tipo_fluxo, is_movement')
          .single();
        if (errPai || !created) { setError(errPai?.message ?? 'Erro ao criar a conta pai.'); setSaving(false); return; }
        await insertAuditLog(companyId, 'pgc_accounts', created.id, 'criar', null, payloadPai as never, `Conta-resumo ${prefix} criada automaticamente`);
        prevAcc = created as unknown as PgcAccount;
        prevId = created.id;
      }
      if (prevAcc?.is_movement) {
        setError('Não pode criar conta filha de uma conta de movimento. Escolha uma conta-resumo.');
        setSaving(false);
        return;
      }

      // Uniqueness check within company (código já com padding de 4 no último nível)
      const { data: dup } = await supabase
        .from('pgc_accounts')
        .select('id')
        .eq('company_id', companyId)
        .eq('codigo_pgc', finalCodigoLocal)
        .maybeSingle();
      if (dup) {
        setError('Este código já existe para esta empresa');
        setSaving(false);
        return;
      }
      const payload = {
        company_id: companyId,
        codigo_pgc: finalCodigoLocal,
        codigo_dfc: null,
        nome,
        descricao: descricao || null,
        conta_pai_id: prevId,
        classe_dfc: prevAcc?.classe_dfc ?? null,
        natureza: prevAcc?.natureza ?? null,
        tipo_fluxo: prevAcc?.tipo_fluxo ?? null,
        conta_pgc: null,
        incluir_no_dfc: incluirDfc,
        ativa: true,
        is_base: false,
        is_system: false,
        level,
        is_movement: level === 4,
        is_summary: level < 4,
      };
      const { error: err } = await supabase.from('pgc_accounts').insert(payload);
      if (err) { setError(err.message); setSaving(false); return; }
      await insertAuditLog(companyId, 'pgc_accounts', null, 'criar', null, payload as never, `Conta ${finalCodigoLocal} criada`);
    }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar Conta' : isSubcontaMode ? `Nova Subconta de ${parentForNew?.codigo_pgc}` : 'Nova Conta'} size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Código *</label>
            <div className="flex gap-2">
              <input
                value={codigo}
                onChange={(e) => { setCodigo(formatCodigoInput(e.target.value)); setHint(null); }}
                placeholder="Ex: 42.1.1"
                inputMode="numeric"
                disabled={!!editing && hasMovements}
                className={`flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono border rounded-lg transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 ${
                  duplicate ? 'border-red-400 bg-red-50/30' : 'border-slate-300 bg-white'
                } ${!!editing && hasMovements ? 'bg-slate-100 text-slate-400' : ''}`}
              />
              {!editing && (
                <Button variant="outline" onClick={applySuggestion} title="Sugerir próximo código livre" className="shrink-0 whitespace-nowrap">
                  <Wand2 className="w-4 h-4" /> Sugerir
                </Button>
              )}
            </div>
            {codigoValido && codigoFormatado.length >= 2 && (
              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                {isMovementLeaf ? (
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">Movimento</span>
                ) : (
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">Resumo</span>
                )}
                {nextSuggestion && (
                  <button onClick={() => { setHint(null); setCodigo(nextSuggestion); }} className="text-xs text-blue-700 hover:underline">
                    Próximo livre: <span className="font-mono font-medium">{nextSuggestion}</span>
                  </button>
                )}
              </div>
            )}
            {editing && hasMovements && (
              <p className="text-xs text-amber-600 mt-1">Código bloqueado (conta com movimentos)</p>
            )}
            {duplicate && (
              <p className="text-xs text-red-600 mt-1">Esta conta já existe: {duplicate.codigo_pgc} - {duplicate.nome}</p>
            )}
            {hint && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
          </div>
          <Input label="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder={isSubcontaMode ? 'Ex: Domingas Pinto / Banco BAI 1234' : 'Nome da conta'} />
        </div>

        {!editing && familyRows.length > 0 && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">Família {codigoFormatado} · contas existentes</p>
            <div className="space-y-1">
              {familyRows.map(({ kid, last }) => (
                <button
                  key={kid.id}
                  onClick={() => { setHint(null); setCodigo(suggestNextUnder(kid.codigo_pgc)); }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-blue-50 text-left transition-colors group"
                >
                  <span className="font-mono text-xs text-slate-700 w-14 shrink-0">{kid.codigo_pgc}</span>
                  <span className="text-sm text-slate-700 flex-1 truncate">{kid.nome}</span>
                  {last ? (
                    <span className="text-xs text-slate-400 truncate">
                      última: <span className="font-mono text-slate-600">{last.codigo_pgc}</span> {last.nome}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400 italic">sem contas de movimento</span>
                  )}
                  <Plus className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 shrink-0" />
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-2">Clique numa família para preencher o próximo código livre e a conta pai.</p>
          </div>
        )}
        {!editing && /^\d{2}$/.test(codigoFormatado) && familyRows.length === 0 && (
          <p className="text-xs text-slate-500">A família {codigoFormatado} ainda não tem subcontas — continue a digitar (ex: {codigoFormatado}1) ou use "Sugerir".</p>
        )}

        {!editing && hierarquia && hierarquia.length > 1 && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm">
            <p className="text-xs font-medium text-blue-800 uppercase tracking-wider mb-1.5">Onde vai ficar</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {hierarquia.map((h, i) => (
                <span key={h.codigo} className="inline-flex items-center gap-1.5">
                  {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                  <span className={`font-mono text-xs px-1.5 py-0.5 rounded ${
                    h.isLeaf
                      ? 'bg-blue-700 text-white font-medium'
                      : h.acc ? 'bg-white border border-blue-200 text-slate-700' : 'bg-amber-100 text-amber-700'
                  }`}>
                    {h.isLeaf ? finalCodigo : h.codigo}
                  </span>
                  {h.acc && !h.isLeaf && <span className="text-xs text-slate-600">{h.acc.nome}</span>}
                  {!h.acc && !h.isLeaf && <span className="text-xs text-amber-700 italic">não existe ainda</span>}
                  {h.isLeaf && <span className="text-xs text-blue-800 italic">esta conta (nova)</span>}
                </span>
              ))}
            </div>
          </div>
        )}

        {editing && (
          <Textarea label="Descrição" value={descricao ?? ''} onChange={(e) => setDescricao(e.target.value)} rows={2} placeholder="Descrição curta da conta" />
        )}

        {!editing && movementAncestorBlock && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{movementAncestorBlock}</div>
        )}

        {!editing && !movementAncestorBlock && missingAncestors.length > 0 && directParentCode && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
            A conta pai <strong className="font-mono">{directParentCode}</strong> ainda não existe. Vai ser criada automaticamente como Resumo?
          </div>
        )}

        {!editing && newLevel !== null && codigoFormatado.length >= 2 && ancestor && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-500">
            Será criada no Grau {newLevel} como{' '}
            {newLevel === 4 ? (
              <span className="font-medium text-emerald-700">conta de movimento (aceita lançamentos)</span>
            ) : (
              <span className="font-medium text-slate-700">conta-resumo (agrega filhos) · {formatClassification(ancestor.classe_dfc, ancestor.tipo_fluxo)}</span>
            )}
          </div>
        )}

        {editing && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={incluirDfc} onChange={(e) => setIncluirDfc(e.target.checked)} className="rounded" />
            Incluir no DFC (Demonstração de Fluxos de Caixa)
          </label>
        )}

        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving} disabled={saveBloqueado}>
            {!editing && missingAncestors.length > 0 && !movementAncestorBlock ? 'Criar Pai + Conta' : 'Guardar'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
