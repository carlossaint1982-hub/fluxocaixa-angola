import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const FORBIDDEN_CODES = ["000000", "123456", "111111"];

async function hashCode(code: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(code + "_fluxocaixa_salt");
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function makeSlug(nome: string): string {
  let s = nome.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!s) s = "empresa";
  return s.slice(0, 50);
}

async function generateUniqueSlug(supabaseAdmin: any, baseSlug: string): Promise<string> {
  let slug = baseSlug;
  let counter = 1;
  for (let attempts = 0; attempts < 50; attempts++) {
    const { data } = await supabaseAdmin.from("companies").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
    slug = `${baseSlug}-${counter}`;
    counter++;
  }
  return `${baseSlug}-${Date.now()}`;
}

async function generateUniqueCode(supabaseAdmin: any): Promise<string> {
  for (let attempts = 0; attempts < 100; attempts++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (FORBIDDEN_CODES.includes(code)) continue;
    // Check team_members
    const { data: tm } = await supabaseAdmin.from("team_members").select("id").eq("code_hash", await hashCode(code)).maybeSingle();
    if (tm) continue;
    // Check access_codes (legacy)
    const { data: ac } = await supabaseAdmin.from("access_codes").select("code").eq("code", code).maybeSingle();
    if (ac) continue;
    return code;
  }
  // Fallback
  return String(Math.floor(100000 + Math.random() * 900000));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Não autorizado." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const supabaseAuthed = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    // Verify caller is super_admin
    const { data: { user }, error: userErr } = await supabaseAuthed.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Sessão inválida." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: adminRec } = await supabaseAdmin
      .from("super_admins")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!adminRec) {
      return new Response(JSON.stringify({ error: "Acesso negado. Apenas Super Admin." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { nif, nome, endereco, telefone, email, responsavel_nome, responsavel_telefone } = body;

    if (!nif || !nome) {
      return new Response(JSON.stringify({ error: "NIF e nome da empresa são obrigatórios." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check NIF uniqueness
    const { data: existingCompany } = await supabaseAdmin
      .from("companies")
      .select("id, nif")
      .eq("nif", String(nif).trim())
      .maybeSingle();

    if (existingCompany) {
      return new Response(JSON.stringify({ error: "Já existe uma empresa com este NIF." }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1. Create company
    const { data: company, error: companyErr } = await supabaseAdmin
      .from("companies")
      .insert({
        nif: String(nif).trim(),
        nome: String(nome).trim(),
        endereco: endereco ?? null,
        telefone: telefone ?? null,
        email: email ?? null,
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
    const baseSlug = makeSlug(String(nome).trim());
    const companySlug = await generateUniqueSlug(supabaseAdmin, baseSlug);

    // Update company with slug
    await supabaseAdmin.from("companies").update({ slug: companySlug }).eq("id", companyId);

    // 2. Generate unique 6-digit code for Responsável
    const responsavelCode = await generateUniqueCode(supabaseAdmin);
    const codeHash = await hashCode(responsavelCode);

    // 3. Create synthetic auth user for Responsável
    const authEmail = `${companySlug}.admin.${companyId.slice(0, 8)}@fluxocaixa.ao`;
    const authPassword = responsavelCode + "FcA!2026";

    const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: authPassword,
      email_confirm: true,
    });

    if (authErr || !authUser.user) {
      // Rollback: delete the created company
      await supabaseAdmin.from("companies").delete().eq("id", companyId);
      return new Response(JSON.stringify({ error: "Erro ao criar empresa, tente novamente." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authUserId = authUser.user.id;

    // 4. Insert team_member (Responsável / admin_empresa)
    const { error: memberErr } = await supabaseAdmin.from("team_members").insert({
      company_id: companyId,
      user_id: authUserId,
      nome: responsavel_nome || "Responsável",
      perfil: "admin_empresa",
      telefone: responsavel_telefone || null,
      email: email || null,
      code: responsavelCode,
      code_hash: codeHash,
      is_active: true,
    });

    if (memberErr) {
      // Rollback: delete auth user and company
      await supabaseAdmin.auth.admin.deleteUser(authUserId);
      await supabaseAdmin.from("companies").delete().eq("id", companyId);
      return new Response(JSON.stringify({ error: "Erro ao criar empresa, tente novamente." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Also insert into company_members for RLS compatibility
    const { error: cmErr } = await supabaseAdmin.from("company_members").insert({
      company_id: companyId,
      user_id: authUserId,
      perfil: "admin_empresa",
      is_active: true,
    });

    if (cmErr) {
      // Rollback: delete team_member, auth user, and company
      await supabaseAdmin.from("team_members").delete().eq("company_id", companyId).eq("user_id", authUserId);
      await supabaseAdmin.auth.admin.deleteUser(authUserId);
      await supabaseAdmin.from("companies").delete().eq("id", companyId);
      return new Response(JSON.stringify({ error: "Erro ao criar empresa, tente novamente." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 5. Seed PGC base accounts — MANDATORY. Roll back everything if this fails.
    const { data: seeded, error: pgcErr } = await supabaseAdmin
      .rpc("seed_pgc_for_company", { p_company_id: companyId });
    if (pgcErr || seeded === null) {
      // Rollback: delete company_members, team_member, auth user, and company
      await supabaseAdmin.from("company_members").delete().eq("company_id", companyId).eq("user_id", authUserId);
      await supabaseAdmin.from("team_members").delete().eq("company_id", companyId).eq("user_id", authUserId);
      await supabaseAdmin.auth.admin.deleteUser(authUserId);
      await supabaseAdmin.from("companies").delete().eq("id", companyId);
      return new Response(JSON.stringify({ error: "Erro ao carregar o Plano de Contas Angola. A criação da empresa foi cancelada." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 6. Create subscription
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
      company: { id: companyId, nome: company.nome, nif: company.nif, slug: companySlug },
      responsavel_code: responsavelCode,
      responsavel_nome: responsavel_nome || "Responsável",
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

