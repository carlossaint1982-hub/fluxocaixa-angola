export type Perfil = 'admin_empresa' | 'contabilista' | 'caixa' | 'visualizador' | 'super_admin';

export type ClasseDFC = 'operacional' | 'investimento' | 'financiamento';

export type TipoFluxo = 'entrada' | 'saida';

export type Natureza = 'debito' | 'credito';

export type EstadoSubscricao = 'pendente' | 'aprovado' | 'expirado' | 'recusado';

export type TipoSubscricao = 'mensal' | 'trimestral' | 'anual';

export type OperacaoAuditoria = 'criar' | 'editar' | 'anular';

export interface Company {
  id: string;
  nif: string;
  nome: string;
  slug?: string | null;
  logotipo_url: string | null;
  endereco: string | null;
  telefone: string | null;
  email: string | null;
  suspenso: boolean;
  created_at: string;
}

export interface CompanyMember {
  id: string;
  company_id: string;
  user_id: string;
  perfil: Perfil;
  is_active: boolean;
  created_at: string;
}

export interface Subscription {
  id: string;
  company_id: string;
  tipo: TipoSubscricao;
  data_inicio: string;
  data_fim: string;
  estado: EstadoSubscricao;
  metodo_pagamento: string | null;
  comprovativo_url: string | null;
  created_at: string;
}

export interface PgcAccount {
  id: string;
  company_id: string;
  codigo_pgc: string;
  codigo_dfc: string | null;
  nome: string;
  classe_dfc: ClasseDFC;
  natureza: Natureza;
  tipo_fluxo: TipoFluxo;
  conta_pgc: string | null;
  ativa: boolean;
  is_base: boolean;
  created_at: string;
  descricao?: string | null;
  conta_pai_id?: string | null;
  incluir_no_dfc?: boolean;
  is_system?: boolean;
  level?: number;
  is_movement?: boolean;
  is_summary?: boolean;
}

export interface Budget {
  id: string;
  company_id: string;
  pgc_account_id: string;
  ano: number;
  mes: number;
  valor: number;
  observacoes: string | null;
  created_at: string;
  anulado_em: string | null;
}

export interface JournalEntry {
  id: string;
  company_id: string;
  pgc_account_id: string;
  pgc_account_tesouraria_id?: string | null;
  doc_ano?: number | null;
  doc_mes?: number | null;
  doc_seq?: number | null;
  data: string;
  descricao: string;
  valor: number;
  tipo_fluxo: TipoFluxo;
  documento: string | null;
  created_at: string;
  anulado_em: string | null;
  created_by: string | null;
}

export interface AuditLog {
  id: string;
  company_id: string;
  user_id: string | null;
  tabela: string;
  registo_id: string | null;
  operacao: OperacaoAuditoria;
  valor_anterior: Record<string, unknown> | null;
  valor_novo: Record<string, unknown> | null;
  descricao: string | null;
  created_at: string;
}

export interface TeamMember {
  id: string;
  company_id: string;
  nome: string;
  perfil: Perfil;
  telefone: string | null;
  email: string | null;
  code: string;
  is_active: boolean;
  observacoes: string | null;
  last_access: string | null;
  created_at: string;
  anulado_em: string | null;
  company_name?: string;
  company_nif?: string;
}

export type TipoTerceiro = 'cliente' | 'fornecedor' | 'outro';

export interface ThirdParty {
  id: string;
  company_id: string;
  tipo: TipoTerceiro;
  nome: string;
  nif: string | null;
  telefone: string | null;
  email: string | null;
  pgc_account_id: string | null;
  ativa: boolean;
  created_at: string;
}

export interface AppUser {
  id: string;
  email: string;
  perfil: Perfil;
  company_id: string | null;
  company: Company | null;
  member_id?: string | null;
  member_nome?: string | null;
  must_change_password?: boolean;
}
