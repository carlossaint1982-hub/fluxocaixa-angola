import { ClasseDFC, TipoFluxo } from './types';

// ── PGC Angola chart of accounts (full, auto-loaded on company creation) ──
// Each account has: codigo, nome, descricao, classe_dfc (derived), tipo_fluxo (derived),
// incluir_no_dfc (default true; false for non-cash accounts like Amortizações).
export interface PgcAngolaAccount {
  codigo: string;
  nome: string;
  descricao: string;
  classe_dfc: ClasseDFC;
  tipo_fluxo: TipoFluxo;
  incluir_no_dfc: boolean;
}

export const PGC_ANGOLA_ACCOUNTS: PgcAngolaAccount[] = [
  // Classe 1 — Meios Fixos e Investimentos
  { codigo: '11', nome: 'Imobilizações Corpóreas', descricao: 'Terrenos, edifícios, equipamentos', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '12', nome: 'Imobilizações Incorpóreas', descricao: 'Software, marcas, patentes', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '13', nome: 'Investimentos Financeiros', descricao: 'Participações, títulos', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '14', nome: 'Imobilizações em Curso', descricao: 'Investimentos em curso', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '18', nome: 'Amortizações Acumuladas', descricao: 'Amortizações acumuladas do imobilizado', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: false },

  // Classe 2 — Existências
  { codigo: '21', nome: 'Matérias-Primas', descricao: 'Matérias-primas e consumíveis', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '22', nome: 'Produtos em Curso', descricao: 'Produção em curso', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '23', nome: 'Produtos Acabados', descricao: 'Produtos acabados e intermédios', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '26', nome: 'Mercadorias', descricao: 'Mercadorias destinadas a venda', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },

  // Classe 3 — Terceiros
  { codigo: '31', nome: 'Clientes', descricao: 'Valores a receber de clientes', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '32', nome: 'Fornecedores', descricao: 'Valores a pagar a fornecedores', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '33', nome: 'Empréstimos Obtidos', descricao: 'Empréstimos bancários obtidos', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '34', nome: 'Estado', descricao: 'Impostos, IRT, IVA, INSS', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '35', nome: 'Sócios / Acionistas', descricao: 'Contas com sócios e acionistas', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '36', nome: 'Pessoal', descricao: 'Remunerações a pagar ao pessoal', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '37', nome: 'Outros Valores a Receber/Pagar', descricao: 'Outros devedores e credores', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '38', nome: 'Provisões', descricao: 'Provisões para riscos e encargos', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: false },
  { codigo: '39', nome: 'Acréscimos e Diferimentos', descricao: 'Acréscimos de proveitos e custos', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },

  // Classe 4 — Meios Monetários
  { codigo: '41', nome: 'Caixa', descricao: 'Numerário em caixa', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '42', nome: 'Depósitos à Ordem', descricao: 'Conta bancária à ordem', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '43', nome: 'Depósitos a Prazo', descricao: 'Depósitos a prazo bancários', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '45', nome: 'Outros Meios Monetários', descricao: 'Outros meios líquidos de pagamento', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },

  // Classe 6 — Proveitos
  { codigo: '61', nome: 'Vendas de Mercadorias', descricao: 'Receitas de vendas', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '62', nome: 'Prestação de Serviços', descricao: 'Receitas de serviços prestados', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '63', nome: 'Outros Proveitos Operacionais', descricao: 'Proveitos operacionais diversos', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '66', nome: 'Proveitos Financeiros', descricao: 'Juros obtidos, proveitos financeiros', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },

  // Classe 7 — Custos
  { codigo: '71', nome: 'Custo das Mercadorias Vendidas', descricao: 'CMV', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '72', nome: 'Fornecimentos e Serviços Externos', descricao: 'FSE — rendas, água, luz, etc.', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '73', nome: 'Custos com Pessoal', descricao: 'Salários, encargos sociais', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '74', nome: 'Amortizações', descricao: 'Amortizações do exercício', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: false },
  { codigo: '75', nome: 'Outros Custos Operacionais', descricao: 'Custos operacionais diversos', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '76', nome: 'Custos Financeiros', descricao: 'Juros pagos, custos financeiros', classe_dfc: 'financiamento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '77', nome: 'Impostos', descricao: 'Impostos sobre o rendimento', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
];

// ── Automatic DFC classification engine ──
// Maps a PGC code prefix to its DFC class, default flux direction, and DFC inclusion.
// Sub-accounts (e.g. "31.1") are classified by their root prefix.

const INVESTIMENTO = new Set(['11', '12', '13', '14', '18']);
const FINANCIAMENTO = new Set(['33', '35', '43', '45', '66', '76']);
const ENTRADA_DEFAULT = new Set(['23', '31', '33', '35', '37', '41', '42', '43', '45', '51', '61', '62', '63', '66']);
const NAO_INCLUIR_DFC = new Set(['18', '38', '74']);

export function getRootCode(codigo: string): string {
  return codigo.split('.')[0];
}

export function classifyPgcAccount(codigo: string): { classe_dfc: ClasseDFC; tipo_fluxo: TipoFluxo; incluir_no_dfc: boolean } {
  const root = getRootCode(codigo);

  let classe_dfc: ClasseDFC = 'operacional';
  if (INVESTIMENTO.has(root)) classe_dfc = 'investimento';
  else if (FINANCIAMENTO.has(root)) classe_dfc = 'financiamento';

  const tipo_fluxo: TipoFluxo = ENTRADA_DEFAULT.has(root) ? 'entrada' : 'saida';
  const incluir_no_dfc = !NAO_INCLUIR_DFC.has(root);

  return { classe_dfc, tipo_fluxo, incluir_no_dfc };
}

export const CLASSE_DFC_LABELS: Record<ClasseDFC, string> = {
  operacional: 'A - Atividades Operacionais',
  investimento: 'B - Atividades de Investimento',
  financiamento: 'C - Atividades de Financiamento',
};

export const CLASSE_DFC_SHORT: Record<ClasseDFC, string> = {
  operacional: 'Operacional',
  investimento: 'Investimento',
  financiamento: 'Financiamento',
};

export const CLASSE_DFC_FLUXO_LABEL: Record<ClasseDFC, string> = {
  operacional: 'Fluxo Operacional',
  investimento: 'Fluxo de Investimento',
  financiamento: 'Fluxo de Financiamento',
};

export const TIPO_FLUXO_LABEL: Record<TipoFluxo, string> = {
  entrada: 'Entrada',
  saida: 'Saída',
};

export function formatClassification(classe: ClasseDFC, fluxo: TipoFluxo): string {
  return `${CLASSE_DFC_SHORT[classe]} • ${TIPO_FLUXO_LABEL[fluxo]}`;
}

// ── Legacy support (kept for backward compatibility with existing data) ──
export interface PgcBaseAccount {
  codigo_pgc: string;
  codigo_dfc: string;
  nome: string;
  classe_dfc: ClasseDFC;
  natureza: 'debito' | 'credito';
  tipo_fluxo: TipoFluxo;
  conta_pgc: string;
}

export const PGC_BASE_ACCOUNTS: PgcBaseAccount[] = PGC_ANGOLA_ACCOUNTS.map((a) => ({
  codigo_pgc: a.codigo,
  codigo_dfc: '',
  nome: a.nome,
  classe_dfc: a.classe_dfc,
  natureza: a.tipo_fluxo === 'entrada' ? 'debito' as const : 'credito' as const,
  tipo_fluxo: a.tipo_fluxo,
  conta_pgc: `${a.codigo} - ${a.nome}`,
}));

export const PERIODO_LABELS: Record<string, string> = {
  mensal: 'Mensal',
  trimestral: 'Trimestral',
  anual: 'Anual',
};

export const ESTADO_LABELS: Record<string, string> = {
  pendente: 'Pendente',
  aprovado: 'Aprovado',
  expirado: 'Expirado',
  recusado: 'Recusado',
};

export const PERFIL_LABELS: Record<string, string> = {
  admin_empresa: 'Responsável',
  contabilista: 'Contabilista',
  caixa: 'Caixa',
  visualizador: 'Visualizador',
  super_admin: 'Super Admin SaaS',
};

export const PERFIL_DESCRIPTIONS: Record<string, string> = {
  admin_empresa: 'Gestão total da empresa e da equipa',
  contabilista: 'Regista e edita movimentos e orçamentos',
  caixa: 'Regista movimentos de caixa (diário)',
  visualizador: 'Consulta apenas (sem edição)',
  super_admin: 'Administração da plataforma SaaS',
};
