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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Check if super admin already exists
    const { data: existing } = await supabaseAdmin
      .from("super_admins")
      .select("id, email, user_id, code")
      .maybeSingle();

    if (existing && existing.code) {
      return new Response(JSON.stringify({
        message: "Super Admin já existe.",
        email: existing.email,
        code: existing.code,
        already_exists: true,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Generate unique 6-digit code
    let superCode = "";
    for (let attempts = 0; attempts < 100; attempts++) {
      const candidate = String(Math.floor(100000 + Math.random() * 900000));
      if (FORBIDDEN_CODES.includes(candidate)) continue;
      const { data: tmConflict } = await supabaseAdmin
        .from("team_members")
        .select("id")
        .eq("code_hash", await hashCode(candidate))
        .maybeSingle();
      if (tmConflict) continue;
      const { data: saConflict } = await supabaseAdmin
        .from("super_admins")
        .select("id")
        .eq("code_hash", await hashCode(candidate))
        .maybeSingle();
      if (saConflict) continue;
      superCode = candidate;
      break;
    }
    if (!superCode) {
      superCode = String(Math.floor(100000 + Math.random() * 900000));
    }

    const codeHash = await hashCode(superCode);
    const email = "superadmin@fluxocaixa.ao";
    const password = superCode + "FcA!2026";

    let userId: string;

    if (existing && existing.user_id) {
      // Update existing super admin with code and new password
      userId = existing.user_id;

      await supabaseAdmin.auth.admin.updateUserById(userId, {
        password,
      });

      await supabaseAdmin
        .from("super_admins")
        .update({ code: superCode, code_hash: codeHash, must_change_password: false })
        .eq("id", existing.id);
    } else {
      // Create new auth user
      const { data: authData, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { role: "super_admin" },
      });

      if (authErr || !authData.user) {
        return new Response(JSON.stringify({ error: "Erro ao criar Super Admin: " + (authErr?.message ?? "desconhecido") }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      userId = authData.user.id;

      const { error: insertErr } = await supabaseAdmin
        .from("super_admins")
        .insert({
          email,
          user_id: userId,
          code: superCode,
          code_hash: codeHash,
          must_change_password: false,
        });

      if (insertErr) {
        return new Response(JSON.stringify({ error: "Erro ao registar Super Admin: " + insertErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    return new Response(JSON.stringify({
      message: "Super Admin configurado com sucesso.",
      email,
      code: superCode,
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

