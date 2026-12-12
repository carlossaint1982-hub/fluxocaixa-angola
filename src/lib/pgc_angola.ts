import { ClasseDFC, TipoFluxo } from './types';

// ── PGC Angola — Plano Geral de Contabilidade oficial (Decreto n.º 82/2001) ──
// Fonte única de verdade no frontend: Classes 1 a 7, 50 contas oficiais.
// Esta lista espelha a tabela `pgc_angola_template` na base de dados — manter em sincronia.
export type PgcTipo = 'ativo' | 'passivo' | 'proveito' | 'custo';
export type PgcNatureza = 'devedora' | 'credora';

export interface PgcAngolaAccount {
  codigo: string;
  nome: string;
  classe: string;
  tipo: PgcTipo;
  natureza: PgcNatureza;
  descricao: string;
  classe_dfc: ClasseDFC;
  tipo_fluxo: TipoFluxo;
  incluir_no_dfc: boolean;
}

export const PGC_CLASSE_LABELS: Record<string, string> = {
  '1': 'Classe 1 — Meios Fixos e Investimentos',
  '2': 'Classe 2 — Existências',
  '3': 'Classe 3 — Terceiros',
  '4': 'Classe 4 — Meios Monetários',
  '5': 'Classe 5 — Capital e Reservas',
  '6': 'Classe 6 — Proveitos e Ganhos',
  '7': 'Classe 7 — Custos e Perdas',
};

export const PGC_CLASSE_TIPO: Record<string, PgcTipo> = {
  '1': 'ativo',
  '2': 'ativo',
  '3': 'passivo',
  '4': 'ativo',
  '5': 'passivo',
  '6': 'proveito',
  '7': 'custo',
};

export const PGC_TIPO_LABELS: Record<PgcTipo, string> = {
  ativo: 'Ativo',
  passivo: 'Passivo',
  proveito: 'Proveito',
  custo: 'Custo',
};

export const PGC_NATUREZA_LABELS: Record<PgcNatureza, string> = {
  devedora: 'Devedora',
  credora: 'Credora',
};

export function pgcClasseOf(codigo: string): string {
  return codigo.charAt(0);
}

export const PGC_ANGOLA_ACCOUNTS: PgcAngolaAccount[] = [
  // Classe 1 — Meios Fixos e Investimentos (Ativo)
  { codigo: '11', nome: 'Imobilizações Corpóreas', classe: '1', tipo: 'ativo', natureza: 'devedora', descricao: 'Terrenos, edifícios, equipamentos', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '12', nome: 'Imobilizações Incorpóreas', classe: '1', tipo: 'ativo', natureza: 'devedora', descricao: 'Software, marcas, patentes', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '13', nome: 'Investimentos Financeiros', classe: '1', tipo: 'ativo', natureza: 'devedora', descricao: 'Participações, títulos', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '14', nome: 'Imobilizações em Curso', classe: '1', tipo: 'ativo', natureza: 'devedora', descricao: 'Investimentos em curso', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '18', nome: 'Amortizações Acumuladas', classe: '1', tipo: 'ativo', natureza: 'credora', descricao: 'Amortizações acumuladas do imobilizado', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: false },
  { codigo: '19', nome: 'Provisões para Investimentos', classe: '1', tipo: 'ativo', natureza: 'credora', descricao: 'Provisões do imobilizado', classe_dfc: 'investimento', tipo_fluxo: 'saida', incluir_no_dfc: false },

  // Classe 2 — Existências (Ativo)
  { codigo: '21', nome: 'Matérias-Primas', classe: '2', tipo: 'ativo', natureza: 'devedora', descricao: 'Matérias-primas e consumíveis', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '22', nome: 'Produtos em Curso', classe: '2', tipo: 'ativo', natureza: 'devedora', descricao: 'Produção em curso', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '23', nome: 'Produtos Acabados', classe: '2', tipo: 'ativo', natureza: 'devedora', descricao: 'Produtos acabados e intermédios', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '24', nome: 'Subprodutos, Resíduos e Devoluções', classe: '2', tipo: 'ativo', natureza: 'devedora', descricao: 'Subprodutos, resíduos e devoluções', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '25', nome: 'Mercadorias em Trânsito', classe: '2', tipo: 'ativo', natureza: 'devedora', descricao: 'Mercadorias em trânsito', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '26', nome: 'Mercadorias', classe: '2', tipo: 'ativo', natureza: 'devedora', descricao: 'Mercadorias destinadas a venda', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },

  // Classe 3 — Terceiros (Passivo)
  { codigo: '31', nome: 'Clientes', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Valores a receber de clientes', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '32', nome: 'Fornecedores', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Valores a pagar a fornecedores', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '33', nome: 'Empréstimos Obtidos', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Empréstimos bancários obtidos', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '34', nome: 'Estado', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Impostos, IRT, IVA, INSS', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '35', nome: 'Sócios / Acionistas', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Contas com sócios e acionistas', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '36', nome: 'Pessoal', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Remunerações a pagar ao pessoal', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '37', nome: 'Outros Valores a Receber/Pagar', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Outros devedores e credores', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '38', nome: 'Provisões', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Provisões para riscos e encargos', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: false },
  { codigo: '39', nome: 'Acréscimos e Diferimentos', classe: '3', tipo: 'passivo', natureza: 'credora', descricao: 'Acréscimos de proveitos e custos', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },

  // Classe 4 — Meios Monetários (Ativo)
  { codigo: '41', nome: 'Caixa', classe: '4', tipo: 'ativo', natureza: 'devedora', descricao: 'Numerário em caixa', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '42', nome: 'Depósitos à Ordem', classe: '4', tipo: 'ativo', natureza: 'devedora', descricao: 'Contas bancárias à ordem', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '43', nome: 'Depósitos a Prazo', classe: '4', tipo: 'ativo', natureza: 'devedora', descricao: 'Depósitos a prazo bancários', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '45', nome: 'Outros Depósitos Bancários', classe: '4', tipo: 'ativo', natureza: 'devedora', descricao: 'Outros depósitos bancários', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '48', nome: 'Outros Meios Monetários', classe: '4', tipo: 'ativo', natureza: 'devedora', descricao: 'Outros meios líquidos de pagamento', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },

  // Classe 5 — Capital e Reservas (Passivo)
  { codigo: '51', nome: 'Capital', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Capital social realizado', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '52', nome: 'Ações / Quotas Próprias', classe: '5', tipo: 'passivo', natureza: 'devedora', descricao: 'Ações e quotas próprias', classe_dfc: 'financiamento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '53', nome: 'Prestações Suplementares', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Prestações suplementares de capital', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '54', nome: 'Prémios de Emissão', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Prémios de emissão de ações', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '55', nome: 'Reservas de Reavaliação', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Reservas de reavaliação', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '56', nome: 'Reservas', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Reservas legais e livres', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '57', nome: 'Resultados Transitados', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Resultados de exercícios anteriores', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '58', nome: 'Resultados Transitados do Período', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Resultados transitados do período', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '59', nome: 'Resultados do Período', classe: '5', tipo: 'passivo', natureza: 'credora', descricao: 'Resultados do exercício', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },

  // Classe 6 — Proveitos e Ganhos (Proveito)
  { codigo: '61', nome: 'Vendas de Mercadorias', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Receitas de vendas', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '62', nome: 'Prestação de Serviços', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Receitas de serviços prestados', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '63', nome: 'Outros Proveitos Operacionais', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Proveitos operacionais diversos', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '64', nome: 'Suprimentos / Reversões de Custos', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Suprimentos e reversões de custos', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '65', nome: 'Ganhos e Proveitos Financeiros', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Juros obtidos, proveitos financeiros', classe_dfc: 'financiamento', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '66', nome: 'Outros Proveitos e Ganhos', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Proveitos não operacionais', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '67', nome: 'Proveitos por Acréscimos', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Proveitos por acréscimos', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },
  { codigo: '68', nome: 'Proveitos e Ganhos Extraordinários', classe: '6', tipo: 'proveito', natureza: 'credora', descricao: 'Proveitos extraordinários', classe_dfc: 'operacional', tipo_fluxo: 'entrada', incluir_no_dfc: true },

  // Classe 7 — Custos e Perdas (Custo)
  { codigo: '71', nome: 'Custo das Mercadorias Vendidas', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'CMV', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '72', nome: 'Fornecimentos e Serviços Externos', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'FSE — rendas, água, luz, etc.', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '73', nome: 'Custos com Pessoal', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'Salários, encargos sociais', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '74', nome: 'Amortizações', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'Amortizações do exercício', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: false },
  { codigo: '75', nome: 'Outros Custos Operacionais', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'Custos operacionais diversos', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '76', nome: 'Custos Financeiros', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'Juros pagos, custos financeiros', classe_dfc: 'financiamento', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '77', nome: 'Impostos', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'Impostos sobre o rendimento', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
  { codigo: '78', nome: 'Custos e Perdas Extraordinários', classe: '7', tipo: 'custo', natureza: 'devedora', descricao: 'Custos extraordinários', classe_dfc: 'operacional', tipo_fluxo: 'saida', incluir_no_dfc: true },
];

// ── Grau 3 subcontas oficiais usadas em Angola ──
// Espelha a tabela `pgc_angola_subcontas` na base de dados — manter em sincronia.
// A classificação DFC (classe_dfc, tipo_fluxo, incluir_no_dfc) é herdada da conta Grau 2 pai.
export const PGC_ANGOLA_SUBCONTAS: { codigo: string; nome: string; pai_codigo: string }[] = [
  { codigo: '11.1', nome: 'Terrenos', pai_codigo: '11' },
  { codigo: '11.2', nome: 'Edifícios', pai_codigo: '11' },
  { codigo: '11.3', nome: 'Equipamento Básico', pai_codigo: '11' },
  { codigo: '11.4', nome: 'Equipamento de Transporte', pai_codigo: '11' },
  { codigo: '11.5', nome: 'Ferramentas', pai_codigo: '11' },
  { codigo: '12.1', nome: 'Software e Aplicações', pai_codigo: '12' },
  { codigo: '12.2', nome: 'Marcas e Patentes', pai_codigo: '12' },
  { codigo: '31.1', nome: 'Clientes Correntes', pai_codigo: '31' },
  { codigo: '31.2', nome: 'Clientes - Títulos a Receber', pai_codigo: '31' },
  { codigo: '31.9', nome: 'Clientes Duvidosos', pai_codigo: '31' },
  { codigo: '32.1', nome: 'Fornecedores Correntes', pai_codigo: '32' },
  { codigo: '32.2', nome: 'Fornecedores - Títulos a Pagar', pai_codigo: '32' },
  { codigo: '34.1', nome: 'Estado - Imposto sobre Rendimento', pai_codigo: '34' },
  { codigo: '34.2', nome: 'Estado - IVA', pai_codigo: '34' },
  { codigo: '34.3', nome: 'Estado - INSS / Segurança Social', pai_codigo: '34' },
  { codigo: '35.1', nome: 'Sócios - Remunerações a Pagar', pai_codigo: '35' },
  { codigo: '35.2', nome: 'Sócios - Adiantamentos', pai_codigo: '35' },
  { codigo: '41.1', nome: 'Caixa Geral', pai_codigo: '41' },
  { codigo: '42.1', nome: 'Bancos / Depósitos à Ordem', pai_codigo: '42' },
  { codigo: '43.1', nome: 'Caixa', pai_codigo: '43' },
  { codigo: '43.2', nome: 'Bancos / Depósitos à Ordem', pai_codigo: '43' },
  { codigo: '45.1', nome: 'Caixa - Kwanzas', pai_codigo: '45' },
  { codigo: '45.2', nome: 'Caixa - Moeda Estrangeira', pai_codigo: '45' },
  { codigo: '61.1', nome: 'Vendas de Mercadorias', pai_codigo: '61' },
  { codigo: '61.2', nome: 'Vendas de Produtos', pai_codigo: '61' },
  { codigo: '62.1', nome: 'Prestações de Serviços', pai_codigo: '62' },
  { codigo: '37.0', nome: 'Outros Terceiros', pai_codigo: '37' },
  { codigo: '71.1', nome: 'Custo das Mercadorias Vendidas', pai_codigo: '71' },
  { codigo: '72.1', nome: 'Custos com Pessoal', pai_codigo: '72' },
  { codigo: '72.2', nome: 'Fornecimentos de Serviços de Terceiros', pai_codigo: '72' },
];
