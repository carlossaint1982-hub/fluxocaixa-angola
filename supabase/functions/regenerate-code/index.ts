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

async function generateUniqueCode(supabaseAdmin: any): Promise<string> {
  for (let attempts = 0; attempts < 100; attempts++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (FORBIDDEN_CODES.includes(code)) continue;
    const { data: tm } = await supabaseAdmin.from("team_members").select("id").eq("code_hash", await hashCode(code)).maybeSingle();
    if (tm) continue;
    const { data: ac } = await supabaseAdmin.from("access_codes").select("code").eq("code", code).maybeSingle();
    if (ac) continue;
    return code;
  }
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
    const { member_id } = body;
    if (!member_id) {
      return new Response(JSON.stringify({ error: "ID do membro é obrigatório." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get the team member
    const { data: member, error: memberErr } = await supabaseAdmin
      .from("team_members")
      .select("id, company_id, user_id, nome, perfil")
      .eq("id", member_id)
      .maybeSingle();

    if (memberErr || !member) {
      return new Response(JSON.stringify({ error: "Membro não encontrado." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Generate new unique code
    const newCode = await generateUniqueCode(supabaseAdmin);
    const newHash = await hashCode(newCode);

    // Update team member with new code
    const { error: updateErr } = await supabaseAdmin
      .from("team_members")
      .update({ code: newCode, code_hash: newHash })
      .eq("id", member_id);

    if (updateErr) {
      return new Response(JSON.stringify({ error: "Erro ao regenerar código: " + updateErr.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Also update the auth user password to match the new code
    if (member.user_id) {
      const newAuthPassword = newCode + "FcA!2026";
      await supabaseAdmin.auth.admin.updateUserById(member.user_id, { password: newAuthPassword });
    }

    // Get company slug for the response
    const { data: company } = await supabaseAdmin
      .from("companies")
      .select("slug, nome")
      .eq("id", member.company_id)
      .maybeSingle();

    return new Response(JSON.stringify({
      member_id,
      new_code: newCode,
      company_slug: company?.slug || null,
      company_nome: company?.nome || null,
      message: "Código regenerado com sucesso. O link de acesso mantém-se o mesmo.",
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

