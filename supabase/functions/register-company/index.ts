import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface RegisterBody {
  nif: string;
  nome: string;
  endereco?: string | null;
  telefone?: string | null;
  email?: string | null;
  logotipo_url?: string | null;
}

const PGC_BASE_ACCOUNTS = [
  { codigo_pgc: "31", codigo_dfc: "1.1", nome: "Recebimentos de Clientes", classe_dfc: "operacional", natureza: "debito", tipo_fluxo: "entrada", conta_pgc: "31 - Clientes" },
  { codigo_pgc: "37", codigo_dfc: "1.2", nome: "Recebimentos de Outros Devedores", classe_dfc: "operacional", natureza: "debito", tipo_fluxo: "entrada", conta_pgc: "37 - Outros Valores a Receber" },
  { codigo_pgc: "32", codigo_dfc: "1.3", nome: "Pagamentos a Fornecedores", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "32 - Fornecedores" },
  { codigo_pgc: "72.1", codigo_dfc: "1.4", nome: "Pagamentos ao Pessoal - Salários", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "72.1 - Custos com Pessoal" },
  { codigo_pgc: "72.2", codigo_dfc: "1.5", nome: "Pagamentos ao Pessoal - INSS / Segurança Social", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "72.2 - INSS / Segurança Social" },
  { codigo_pgc: "34.1", codigo_dfc: "1.6", nome: "Pagamentos de Impostos - IRT", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "34.1 - Estado (IRT)" },
  { codigo_pgc: "34.2", codigo_dfc: "1.7", nome: "Pagamentos de Impostos - IVA / Imposto de Selo", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "34.2 / 34.3 - IVA / Imposto de Selo" },
  { codigo_pgc: "75.2", codigo_dfc: "1.8", nome: "Pagamentos de Rendas e Alugueres", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "75.2 - Fornecimentos e Serviços Externos" },
  { codigo_pgc: "75.3", codigo_dfc: "1.9", nome: "Pagamentos de Água, Luz, Comunicações", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "75.3 - Água, Luz, Comunicações" },
  { codigo_pgc: "75", codigo_dfc: "1.10", nome: "Outros Pagamentos Operacionais", classe_dfc: "operacional", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "75 - Fornecimentos e Serviços Externos" },
  { codigo_pgc: "11", codigo_dfc: "2.1", nome: "Recebimentos de Venda de Imobilizado", classe_dfc: "investimento", natureza: "credito", tipo_fluxo: "entrada", conta_pgc: "11 / 12 - Imobilizado" },
  { codigo_pgc: "12", codigo_dfc: "2.2", nome: "Pagamentos de Compra de Imobilizado", classe_dfc: "investimento", natureza: "debito", tipo_fluxo: "saida", conta_pgc: "11 / 12 - Imobilizado" },
  { codigo_pgc: "11.3", codigo_dfc: "2.3", nome: "Pagamentos de Compra de Equipamentos", classe_dfc: "investimento", natureza: "debito", tipo_fluxo: "saida", conta_pgc: "11.3 - Equipamentos" },
  { codigo_pgc: "33", codigo_dfc: "3.1", nome: "Recebimentos de Empréstimos Bancários", classe_dfc: "financiamento", natureza: "credito", tipo_fluxo: "entrada", conta_pgc: "33 - Empréstimos" },
  { codigo_pgc: "33.2", codigo_dfc: "3.2", nome: "Pagamentos de Empréstimos Bancários", classe_dfc: "financiamento", natureza: "debito", tipo_fluxo: "saida", conta_pgc: "33 - Empréstimos" },
  { codigo_pgc: "76", codigo_dfc: "3.3", nome: "Pagamentos de Juros Bancários", classe_dfc: "financiamento", natureza: "credito", tipo_fluxo: "saida", conta_pgc: "76 - Custos Financeiros" },
  { codigo_pgc: "51", codigo_dfc: "3.4", nome: "Entradas de Capital dos Sócios", classe_dfc: "financiamento", natureza: "credito", tipo_fluxo: "entrada", conta_pgc: "51 - Capital" },
  { codigo_pgc: "51.2", codigo_dfc: "3.5", nome: "Pagamentos de Dividendos aos Sócios", classe_dfc: "financiamento", natureza: "debito", tipo_fluxo: "saida", conta_pgc: "51 - Capital" },
];

function generateUniqueCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function generateUniqueCodes(supabaseAdmin: any): Promise<{ admin: string; contabilista: string; visualizador: string }> {
  const generate = async (): Promise<string> => {
    let attempts = 0;
    while (attempts < 100) {
      const code = generateUniqueCode();
      const { data } = await supabaseAdmin.from("access_codes").select("code").eq("code", code).maybeSingle();
      if (!data) return code;
      attempts++;
    }
    return generateUniqueCode();
  };
  const admin = await generate();
  const contabilista = await generate();
  const visualizador = await generate();
  return { admin, contabilista, visualizador };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body: RegisterBody = await req.json();

    if (!body.nif || !body.nome) {
      return new Response(JSON.stringify({ error: "NIF e nome da empresa são obrigatórios." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // 1. Criar empresa
    const { data: company, error: companyErr } = await supabaseAdmin
      .from("companies")
      .insert({
        nif: body.nif,
        nome: body.nome,
        endereco: body.endereco ?? null,
        telefone: body.telefone ?? null,
        email: body.email ?? null,
        logotipo_url: body.logotipo_url ?? null,
      })
      .select()
      .single();

    if (companyErr || !company) {
      return new Response(JSON.stringify({ error: "Erro ao criar empresa: " + (companyErr?.message ?? "desconhecido") }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const companyId = company.id;
    const companySlug = body.nome.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "empresa";

    // 2. Criar 3 utilizadores Auth (um por perfil) com email sintético
    const perfis = [
      { perfil: "admin_empresa", suffix: "admin" },
      { perfil: "contabilista", suffix: "cont" },
      { perfil: "visualizador", suffix: "view" },
    ] as const;

    const codes = await generateUniqueCodes(supabaseAdmin);
    const codeMap: Record<string, string> = {
      admin_empresa: codes.admin,
      contabilista: codes.contabilista,
      visualizador: codes.visualizador,
    };

    for (const p of perfis) {
      const email = `${companySlug}.${p.suffix}.${companyId.slice(0, 8)}@fluxocaixa.ao`;
      const password = codeMap[p.perfil] + "FcA!2026";

      const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

      if (authErr || !authUser) {
        return new Response(JSON.stringify({ error: `Erro ao criar utilizador ${p.perfil}: ${authErr?.message}` }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 3. Associar utilizador à empresa como member
      await supabaseAdmin.from("company_members").insert({
        company_id: companyId,
        user_id: authUser.user.id,
        perfil: p.perfil,
      });

      // 4. Guardar código de acesso
      await supabaseAdmin.from("access_codes").insert({
        code: codeMap[p.perfil],
        company_id: companyId,
        perfil: p.perfil,
        email,
        password,
        is_active: true,
      });
    }

    // 5. Pré-carregar rubricas PGC base
    const pgcRows = PGC_BASE_ACCOUNTS.map((a) => ({
      company_id: companyId,
      codigo_pgc: a.codigo_pgc,
      codigo_dfc: a.codigo_dfc,
      nome: a.nome,
      classe_dfc: a.classe_dfc,
      natureza: a.natureza,
      tipo_fluxo: a.tipo_fluxo,
      conta_pgc: a.conta_pgc,
      ativa: true,
      is_base: true,
    }));
    await supabaseAdmin.from("pgc_accounts").insert(pgcRows);

    // 6. Criar subscrição inicial pendente
    const today = new Date();
    const dataFim = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate());
    await supabaseAdmin.from("subscriptions").insert({
      company_id: companyId,
      tipo: "mensal",
      data_inicio: today.toISOString().slice(0, 10),
      data_fim: dataFim.toISOString().slice(0, 10),
      estado: "pendente",
    });

    return new Response(JSON.stringify({
      company: { id: companyId, nome: company.nome, nif: company.nif },
      codes: {
        admin_empresa: codes.admin,
        contabilista: codes.contabilista,
        visualizador: codes.visualizador,
      },
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

