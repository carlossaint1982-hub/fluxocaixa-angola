import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const FORBIDDEN_CODES = ["000000", "123456", "111111"];
const VALID_PERFIS = ["admin_empresa", "contabilista", "caixa", "visualizador"];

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
    const hash = await hashCode(code);
    const { data: tm } = await supabaseAdmin.from("team_members").select("id").eq("code_hash", hash).maybeSingle();
    if (tm) continue;
    const { data: ac } = await supabaseAdmin.from("access_codes").select("code").eq("code", code).maybeSingle();
    if (ac) continue;
    return code;
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function verifyCompanyAdmin(supabaseAuthed: any, supabaseAdmin: any, companyId: string) {
  const { data: { user }, error } = await supabaseAuthed.auth.getUser();
  if (error || !user) return { error: "Sessão inválida.", status: 401 };

  const { data: member } = await supabaseAdmin
    .from("team_members")
    .select("id, perfil, is_active, anulado_em")
    .eq("user_id", user.id)
    .eq("company_id", companyId)
    .is("anulado_em", null)
    .maybeSingle();

  if (!member || !member.is_active) {
    return { error: "Membro não encontrado ou inativo.", status: 403 };
  }

  if (member.perfil !== "admin_empresa") {
    return { error: "Apenas o Responsável pode gerir a equipa.", status: 403 };
  }

  return { user, member };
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

    const body = await req.json();
    const { action, company_id } = body;

    if (!company_id) {
      return new Response(JSON.stringify({ error: "ID da empresa é obrigatório." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify the caller is admin_empresa of this company
    const verification = await verifyCompanyAdmin(supabaseAuthed, supabaseAdmin, company_id);
    if ("error" in verification) {
      return new Response(JSON.stringify({ error: verification.error }), {
        status: verification.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ACTION: LIST - list all team members of this company
    if (action === "list") {
      const { data: members, error } = await supabaseAdmin
        .from("team_members")
        .select("id, nome, perfil, telefone, email, code, is_active, observacoes, last_access, created_at, anulado_em")
        .eq("company_id", company_id)
        .order("created_at", { ascending: true });

      if (error) {
        return new Response(JSON.stringify({ error: "Erro ao listar membros: " + error.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ members: members || [] }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ACTION: CREATE - create a new team member
    if (action === "create") {
      const { nome, perfil, telefone, email: memberEmail, observacoes } = body;

      if (!nome || !perfil) {
        return new Response(JSON.stringify({ error: "Nome e perfil são obrigatórios." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (!VALID_PERFIS.includes(perfil)) {
        return new Response(JSON.stringify({ error: "Perfil inválido." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Prevent creating another admin_empresa if one already exists active
      if (perfil === "admin_empresa") {
        const { data: existingAdmin } = await supabaseAdmin
          .from("team_members")
          .select("id")
          .eq("company_id", company_id)
          .eq("perfil", "admin_empresa")
          .eq("is_active", true)
          .is("anulado_em", null)
          .maybeSingle();

        if (existingAdmin) {
          return new Response(JSON.stringify({ error: "Já existe um Responsável ativo para esta empresa." }), {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      const newCode = await generateUniqueCode(supabaseAdmin);
      const codeHash = await hashCode(newCode);

      // Get company slug for synthetic email
      const { data: company } = await supabaseAdmin
        .from("companies")
        .select("nome")
        .eq("id", company_id)
        .single();

      const companySlug = (company?.nome || "empresa").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "empresa";
      const perfilSuffix = perfil === "admin_empresa" ? "admin" : perfil === "contabilista" ? "cont" : perfil === "caixa" ? "caixa" : "view";
      const authEmail = `${companySlug}.${perfilSuffix}.${Date.now().toString(36)}@fluxocaixa.ao`;
      const authPassword = newCode + "FcA!2026";

      const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        password: authPassword,
        email_confirm: true,
      });

      if (authErr || !authUser.user) {
        return new Response(JSON.stringify({ error: "Erro ao criar utilizador: " + authErr?.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const authUserId = authUser.user.id;

      const { data: newMember, error: memberErr } = await supabaseAdmin
        .from("team_members")
        .insert({
          company_id,
          user_id: authUserId,
          nome: String(nome).trim(),
          perfil,
          telefone: telefone || null,
          email: memberEmail || null,
          code: newCode,
          code_hash: codeHash,
          is_active: true,
          observacoes: observacoes || null,
        })
        .select("id, nome, perfil, telefone, email, code, is_active, observacoes, created_at")
        .single();

      if (memberErr) {
        // Rollback: delete the synthetic auth user
        await supabaseAdmin.auth.admin.deleteUser(authUserId);
        return new Response(JSON.stringify({ error: "Erro ao criar membro: " + memberErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Also add to company_members for RLS
      const { error: cmErr } = await supabaseAdmin.from("company_members").insert({
        company_id,
        user_id: authUserId,
        perfil,
        is_active: true,
      });

      if (cmErr) {
        // Rollback: delete team_member and auth user
        await supabaseAdmin.from("team_members").delete().eq("id", newMember.id);
        await supabaseAdmin.auth.admin.deleteUser(authUserId);
        return new Response(JSON.stringify({ error: "Erro ao criar membro: " + cmErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({
        member: newMember,
        code: newCode,
        message: "Membro criado com sucesso.",
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ACTION: REGENERATE - regenerate code for a member
    if (action === "regenerate") {
      const { member_id } = body;
      if (!member_id) {
        return new Response(JSON.stringify({ error: "ID do membro é obrigatório." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const newCode = await generateUniqueCode(supabaseAdmin);
      const codeHash = await hashCode(newCode);

      const { data: member } = await supabaseAdmin
        .from("team_members")
        .select("id, user_id, perfil")
        .eq("id", member_id)
        .eq("company_id", company_id)
        .is("anulado_em", null)
        .maybeSingle();

      if (!member) {
        return new Response(JSON.stringify({ error: "Membro não encontrado." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Update auth user password
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(member.user_id);
      if (authUser?.user?.email) {
        await supabaseAdmin.auth.admin.updateUserById(member.user_id, {
          password: newCode + "FcA!2026",
        });
      }

      const { error: updateErr } = await supabaseAdmin
        .from("team_members")
        .update({ code: newCode, code_hash: codeHash })
        .eq("id", member_id);

      if (updateErr) {
        return new Response(JSON.stringify({ error: "Erro ao regenerar código: " + updateErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({
        code: newCode,
        message: "Código regenerado com sucesso.",
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ACTION: TOGGLE - activate/deactivate a member
    if (action === "toggle") {
      const { member_id } = body;
      if (!member_id) {
        return new Response(JSON.stringify({ error: "ID do membro é obrigatório." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: member } = await supabaseAdmin
        .from("team_members")
        .select("id, is_active, perfil, user_id")
        .eq("id", member_id)
        .eq("company_id", company_id)
        .is("anulado_em", null)
        .maybeSingle();

      if (!member) {
        return new Response(JSON.stringify({ error: "Membro não encontrado." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Prevent deactivating yourself (the only admin)
      if (member.perfil === "admin_empresa" && member.is_active) {
        const { data: activeAdmins } = await supabaseAdmin
          .from("team_members")
          .select("id")
          .eq("company_id", company_id)
          .eq("perfil", "admin_empresa")
          .eq("is_active", true)
          .is("anulado_em", null);
        if (activeAdmins && activeAdmins.length <= 1) {
          return new Response(JSON.stringify({ error: "Não pode desativar o único Responsável da empresa." }), {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      const newActive = !member.is_active;

      const { error: updateErr } = await supabaseAdmin
        .from("team_members")
        .update({ is_active: newActive })
        .eq("id", member_id);

      if (updateErr) {
        return new Response(JSON.stringify({ error: "Erro ao atualizar membro: " + updateErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Update company_members too
      await supabaseAdmin
        .from("company_members")
        .update({ is_active: newActive })
        .eq("user_id", member.user_id)
        .eq("company_id", company_id);

      return new Response(JSON.stringify({
        is_active: newActive,
        message: newActive ? "Membro ativado." : "Membro desativado.",
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ACTION: DELETE - soft-delete a member (anulado_em)
    if (action === "delete") {
      const { member_id } = body;
      if (!member_id) {
        return new Response(JSON.stringify({ error: "ID do membro é obrigatório." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: member } = await supabaseAdmin
        .from("team_members")
        .select("id, perfil, user_id")
        .eq("id", member_id)
        .eq("company_id", company_id)
        .is("anulado_em", null)
        .maybeSingle();

      if (!member) {
        return new Response(JSON.stringify({ error: "Membro não encontrado." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Prevent deleting the only admin
      if (member.perfil === "admin_empresa") {
        const { data: activeAdmins } = await supabaseAdmin
          .from("team_members")
          .select("id")
          .eq("company_id", company_id)
          .eq("perfil", "admin_empresa")
          .is("anulado_em", null);
        if (activeAdmins && activeAdmins.length <= 1) {
          return new Response(JSON.stringify({ error: "Não pode eliminar o único Responsável da empresa." }), {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      const { error: updateErr } = await supabaseAdmin
        .from("team_members")
        .update({ anulado_em: new Date().toISOString(), is_active: false })
        .eq("id", member_id);

      if (updateErr) {
        return new Response(JSON.stringify({ error: "Erro ao eliminar membro: " + updateErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Also deactivate in company_members
      await supabaseAdmin
        .from("company_members")
        .update({ is_active: false })
        .eq("user_id", member.user_id)
        .eq("company_id", company_id);

      return new Response(JSON.stringify({
        message: "Membro eliminado com sucesso.",
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Ação desconhecida." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

