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
    const body = await req.json();
    const { code, test_only } = body;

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

    // Get client IP (best effort)
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

    // TEST-ONLY MODE: verify the code without creating a session, logging attempts,
    // updating last_access, or counting toward lockout. Used by the Super Admin
    // "Testar Código" tool to confirm a code exists and is active.
    if (test_only) {
      const { data: member, error: lookupErr } = await supabaseAdmin
        .from("team_members")
        .select("id, nome, perfil, is_active, anulado_em, company:companies(id, nome, nif, suspenso)")
        .eq("code_hash", codeHash)
        .maybeSingle();

      if (lookupErr || !member) {
        // Check if this is a Super Admin code before rejecting
        const { data: superAdmin } = await supabaseAdmin
          .from("super_admins")
          .select("id, email")
          .eq("code_hash", codeHash)
          .maybeSingle();

        if (superAdmin) {
          return new Response(JSON.stringify({
            valid: true,
            super_admin: true,
            message: "Este é um código de Super Admin válido.",
          }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ error: "Código de acesso inválido." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (member.anulado_em) {
        return new Response(JSON.stringify({ error: "Este código foi eliminado." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!member.is_active) {
        return new Response(JSON.stringify({ error: "Este código está desativado." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const company = member.company as any;
      if (company?.suspenso) {
        return new Response(JSON.stringify({ error: "Esta empresa está suspensa." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({
        valid: true,
        member_nome: member.nome,
        perfil: member.perfil,
        company: company,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1. Check attempt blocking - count failed attempts in last 15 minutes for this code
    const windowStart = new Date(Date.now() - ATTEMPT_WINDOW_MINUTES * 60 * 1000).toISOString();
    const { data: recentFailures } = await supabaseAdmin
      .from("access_attempts")
      .select("id, created_at")
      .eq("code_tried", codeStr)
      .eq("success", false)
      .gte("created_at", windowStart);

    if (recentFailures && recentFailures.length >= MAX_ATTEMPTS) {
      // Log this attempt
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

    // 2. Look up the code in team_members by hash
    const { data: member, error: lookupErr } = await supabaseAdmin
      .from("team_members")
      .select("id, company_id, user_id, nome, perfil, code, is_active, anulado_em, company:companies(id, nome, nif, suspenso, endereco, telefone, email, logotipo_url, created_at)")
      .eq("code_hash", codeHash)
      .is("anulado_em", null)
      .maybeSingle();

    // Record the attempt
    const attemptSuccess = !lookupErr && !!member && member.is_active && !member.anulado_em;
    await supabaseAdmin.from("access_attempts").insert({
      code_tried: codeStr,
      ip_address: clientIp,
      success: attemptSuccess,
    });

    if (lookupErr || !member) {
      // Check if this is a Super Admin code before rejecting — sign in directly
      // so the main login screen works for admin codes too.
      const { data: superAdmin } = await supabaseAdmin
        .from("super_admins")
        .select("id, email, user_id, must_change_password")
        .eq("code_hash", codeHash)
        .maybeSingle();

      if (superAdmin) {
        const adminPassword = codeStr + "FcA!2026";
        const first = await supabasePublic.auth.signInWithPassword({
          email: superAdmin.email,
          password: adminPassword,
        });
        let sessionData = first.data;
        const signInErr = first.error;

        // Self-heal: reset the account password via the Admin API and retry once
        // if the session fails despite a valid code.
        if ((signInErr || !sessionData.session) && superAdmin.user_id) {
          const { error: resetErr } = await supabaseAdmin.auth.admin.updateUserById(
            superAdmin.user_id,
            { password: adminPassword, email_confirm: true }
          );
          if (!resetErr) {
            const retry = await supabasePublic.auth.signInWithPassword({
              email: superAdmin.email,
              password: adminPassword,
            });
            sessionData = retry.data;
          }
        }

        if (!sessionData.session) {
          return new Response(JSON.stringify({ error: "Não foi possível iniciar sessão com este código." }), {
            status: 401,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({
          access_token: sessionData.session.access_token,
          refresh_token: sessionData.session.refresh_token,
          expires_at: sessionData.session.expires_at,
          user_id: sessionData.user.id,
          email: superAdmin.email,
          perfil: "super_admin",
          must_change_password: superAdmin.must_change_password ?? false,
          super_admin: true,
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: "Código de acesso inválido." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (member.anulado_em) {
      return new Response(JSON.stringify({ error: "Este código foi eliminado." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!member.is_active) {
      return new Response(JSON.stringify({ error: "Este código está desativado. Contacte o Responsável." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 3. Check if company is suspended
    const company = member.company as any;
    if (company?.suspenso) {
      return new Response(JSON.stringify({ error: "Esta empresa está suspensa. Contacte o administrador." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 4. Sign in with the synthetic auth user
    // Get the auth user's email
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(member.user_id);
    if (!authUser?.user?.email) {
      return new Response(JSON.stringify({ error: "Erro ao iniciar sessão." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: sessionData, error: signInErr } = await supabasePublic.auth.signInWithPassword({
      email: authUser.user.email,
      password: codeStr + "FcA!2026",
    });

    if (signInErr || !sessionData.session) {
      // Log failed login to access_log
      await supabaseAdmin.from("access_log").insert({
        company_id: member.company_id,
        member_id: member.id,
        perfil: member.perfil,
        success: false,
        ip_address: clientIp,
      });

      return new Response(JSON.stringify({ error: "Não foi possível iniciar sessão com este código." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 5. Update last_access on the member
    await supabaseAdmin
      .from("team_members")
      .update({ last_access: new Date().toISOString() })
      .eq("id", member.id);

    // 6. Log successful access
    await supabaseAdmin.from("access_log").insert({
      company_id: member.company_id,
      member_id: member.id,
      perfil: member.perfil,
      success: true,
      ip_address: clientIp,
    });

    // 7. Return session + company data
    return new Response(JSON.stringify({
      access_token: sessionData.session.access_token,
      refresh_token: sessionData.session.refresh_token,
      expires_at: sessionData.session.expires_at,
      user_id: sessionData.user.id,
      perfil: member.perfil,
      member_id: member.id,
      member_nome: member.nome,
      company: company,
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

