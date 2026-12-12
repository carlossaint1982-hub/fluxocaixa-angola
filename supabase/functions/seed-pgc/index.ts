import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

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

    // Verify caller is authenticated
    const { data: { user }, error: userErr } = await supabaseAuthed.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Sessão inválida." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { company_id } = body;
    if (!company_id) {
      return new Response(JSON.stringify({ error: "ID da empresa é obrigatório." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check if caller is a Super Admin OR a member of the target company
    const { data: adminRec } = await supabaseAdmin
      .from("super_admins")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!adminRec) {
      const { data: memberRec } = await supabaseAdmin
        .from("company_members")
        .select("id, perfil")
        .eq("company_id", company_id)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (!memberRec) {
        return new Response(JSON.stringify({ error: "Acesso negado. Não tem permissão para esta empresa." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (memberRec.perfil !== "admin_empresa" && memberRec.perfil !== "contabilista") {
        return new Response(JSON.stringify({ error: "Apenas o Responsável ou Contabilista pode carregar o PGC." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Insert any missing official accounts (never duplicates)
    const { data: inserted, error: seedErr } = await supabaseAdmin
      .rpc("seed_pgc_for_company", { p_company_id: company_id });

    if (seedErr) {
      return new Response(JSON.stringify({ error: "Erro ao carregar o Plano de Contas: " + seedErr.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { count: totalCount } = await supabaseAdmin
      .from("pgc_accounts")
      .select("id", { count: "exact", head: true })
      .eq("company_id", company_id);

    const insertedCount = inserted ?? 0;
    return new Response(JSON.stringify({
      inserted: insertedCount,
      total: totalCount ?? 0,
      message: insertedCount === 0
        ? "O Plano de Contas Angola já está carregado."
        : `Carregadas ${insertedCount} contas PGC Angola.`,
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

