import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const ATTEMPT_WINDOW_MINUTES = 15;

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
    const { code } = await req.json();

    if (!code || !/^\d{6}$/.test(String(code))) {
      return new Response(JSON.stringify({ error: "Introduza um código de 6 dígitos válido." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const supabasePublic = createClient(supabaseUrl, anonKey);

    const codeStr = String(code);
    const codeHash = await hashCode(codeStr);
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

    // 1. Check attempt blocking
    const windowStart = new Date(Date.now() - ATTEMPT_WINDOW_MINUTES * 60 * 1000).toISOString();
    const { data: recentFailures } = await supabaseAdmin
      .from("access_attempts")
      .select("id")
      .eq("code_tried", codeStr)
      .eq("success", false)
      .gte("created_at", windowStart);

    if (recentFailures && recentFailures.length >= MAX_ATTEMPTS) {
      await supabaseAdmin.from("access_attempts").insert({
        code_tried: codeStr,
        ip_address: clientIp,
        success: false,
      });

      return new Response(JSON.stringify({
        error: `Muitas tentativas falhadas. Tente novamente em ${LOCKOUT_MINUTES} minutos.`,
        locked: true,
      }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Look up super_admin by code_hash
    const { data: admin, error: lookupErr } = await supabaseAdmin
      .from("super_admins")
      .select("id, email, user_id, code, must_change_password")
      .eq("code_hash", codeHash)
      .maybeSingle();

    // Record attempt
    await supabaseAdmin.from("access_attempts").insert({
      code_tried: codeStr,
      ip_address: clientIp,
      success: !lookupErr && !!admin,
    });

    if (lookupErr || !admin) {
      return new Response(JSON.stringify({ error: "Código de acesso inválido." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 3. Sign in with the auth user
    const adminPassword = codeStr + "FcA!2026";
    let signInErr: unknown = null;
    let sessionData: { session: { access_token: string; refresh_token: string; expires_at: number | undefined } | null } | null = null;

    const first = await supabasePublic.auth.signInWithPassword({
      email: admin.email,
      password: adminPassword,
    });
    signInErr = first.error;
    sessionData = first.data;

    // Self-heal: if the code was valid but the underlying auth user has a stale or
    // improperly-created password (e.g. created outside the Admin API), reset the
    // password via the Admin API and retry once.
    if ((signInErr || !sessionData?.session) && admin.user_id) {
      const { error: resetErr } = await supabaseAdmin.auth.admin.updateUserById(admin.user_id, {
        password: adminPassword,
        email_confirm: true,
      });
      if (!resetErr) {
        const retry = await supabasePublic.auth.signInWithPassword({
          email: admin.email,
          password: adminPassword,
        });
        signInErr = retry.error;
        sessionData = retry.data;
      }
    }

    if (signInErr || !sessionData?.session) {
      // Last resort: the auth account may be corrupted (e.g. created directly in
      // the DB). Recreate it through the official Admin API and retry.
      if (admin.user_id) {
        await supabaseAdmin.auth.admin.deleteUser(admin.user_id);
        const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: admin.email,
          password: adminPassword,
          email_confirm: true,
          user_metadata: { role: "super_admin" },
        });
        if (!createErr && created.user) {
          await supabaseAdmin
            .from("super_admins")
            .update({ user_id: created.user.id })
            .eq("id", admin.id);
          const retry2 = await supabasePublic.auth.signInWithPassword({
            email: admin.email,
            password: adminPassword,
          });
          sessionData = retry2.data;
        }
      }
    }

    if (!sessionData?.session) {
      const detail = signInErr instanceof Error ? `${signInErr.message}` : JSON.stringify(signInErr) ?? 'desconhecido';
      return new Response(JSON.stringify({ error: `Não foi possível iniciar sessão com este código. Motivo: ${detail}` }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      access_token: sessionData.session.access_token,
      refresh_token: sessionData.session.refresh_token,
      expires_at: sessionData.session.expires_at,
      user_id: sessionData.user.id,
      email: admin.email,
      perfil: "super_admin",
      must_change_password: admin.must_change_password ?? false,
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

