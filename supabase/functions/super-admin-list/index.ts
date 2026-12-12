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

    // List all companies with team member counts
    const { data: companies, error } = await supabaseAdmin
      .from("companies")
      .select("id, nif, nome, slug, endereco, telefone, email, suspenso, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      return new Response(JSON.stringify({ error: "Erro ao listar empresas: " + error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Auto-generate slugs for any companies that don't have one
    for (const c of (companies || [])) {
      if (!c.slug) {
        let baseSlug = (c.nome as string).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        if (!baseSlug) baseSlug = "empresa";
        baseSlug = baseSlug.slice(0, 50);
        let finalSlug = baseSlug;
        let counter = 1;
        for (let attempts = 0; attempts < 50; attempts++) {
          const { data: existing } = await supabaseAdmin.from("companies").select("id").eq("slug", finalSlug).neq("id", c.id).maybeSingle();
          if (!existing) break;
          finalSlug = `${baseSlug}-${counter}`;
          counter++;
        }
        await supabaseAdmin.from("companies").update({ slug: finalSlug }).eq("id", c.id);
        c.slug = finalSlug;
      }
    }

    // Get team member counts per company
    const { data: members } = await supabaseAdmin
      .from("team_members")
      .select("company_id, id, perfil, is_active, anulado_em")
      .is("anulado_em", null);

    const memberCounts: Record<string, { total: number; active: number; perfis: Record<string, number> }> = {};
    if (members) {
      for (const m of members) {
        if (!memberCounts[m.company_id]) {
          memberCounts[m.company_id] = { total: 0, active: 0, perfis: {} };
        }
        memberCounts[m.company_id].total++;
        if (m.is_active) memberCounts[m.company_id].active++;
        memberCounts[m.company_id].perfis[m.perfil] = (memberCounts[m.company_id].perfis[m.perfil] || 0) + 1;
      }
    }

    // Get PGC account counts per company
    const { data: pgcCounts } = await supabaseAdmin
      .from("pgc_accounts")
      .select("company_id");

    const pgcCountMap: Record<string, number> = {};
    if (pgcCounts) {
      for (const p of pgcCounts) {
        pgcCountMap[p.company_id] = (pgcCountMap[p.company_id] || 0) + 1;
      }
    }

    // Get access logs per company
    const { data: logs } = await supabaseAdmin
      .from("access_log")
      .select("company_id, created_at")
      .order("created_at", { ascending: false })
      .limit(500);

    const lastAccess: Record<string, string> = {};
    if (logs) {
      for (const l of logs) {
        if (!lastAccess[l.company_id]) {
          lastAccess[l.company_id] = l.created_at;
        }
      }
    }

    const result = (companies || []).map((c) => ({
      ...c,
      membros: memberCounts[c.id] || { total: 0, active: 0, perfis: {} },
      pgc_count: pgcCountMap[c.id] || 0,
      ultimo_acesso: lastAccess[c.id] || null,
    }));

    // Also list all access logs for the Logs tab
    const { data: allLogs } = await supabaseAdmin
      .from("access_log")
      .select("id, company_id, member_id, perfil, success, ip_address, created_at")
      .order("created_at", { ascending: false })
      .limit(200);

    const memberNames: Record<string, string> = {};
    if (allLogs && allLogs.length > 0) {
      const memberIds = [...new Set(allLogs.map((l) => l.member_id).filter(Boolean))] as string[];
      if (memberIds.length > 0) {
        const { data: memDetails } = await supabaseAdmin
          .from("team_members")
          .select("id, nome, perfil")
          .in("id", memberIds);
        if (memDetails) {
          for (const m of memDetails) {
            memberNames[m.id] = m.nome;
          }
        }
      }
    }

    const logsWithNames = (allLogs || []).map((l) => ({
      ...l,
      member_name: l.member_id ? (memberNames[l.member_id] || "Desconhecido") : null,
    }));

    // Get all team members with codes (for Códigos tab)
    const { data: allMembers } = await supabaseAdmin
      .from("team_members")
      .select("id, company_id, nome, perfil, telefone, email, code, is_active, last_access, created_at, anulado_em")
      .is("anulado_em", null)
      .order("created_at", { ascending: false });

    const companyNames: Record<string, { nome: string; nif: string }> = {};
    if (companies) {
      for (const c of companies) {
        companyNames[c.id] = { nome: c.nome, nif: c.nif };
      }
    }

    const membersWithCompany = (allMembers || []).map((m) => ({
      ...m,
      company_name: companyNames[m.company_id]?.nome || "Desconhecida",
      company_nif: companyNames[m.company_id]?.nif || "",
    }));

    return new Response(JSON.stringify({
      companies: result,
      logs: logsWithNames,
      members: membersWithCompany,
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

