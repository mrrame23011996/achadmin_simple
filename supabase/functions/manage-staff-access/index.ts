import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://achadmin-simple.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedRoles = ["admin", "reception", "billing", "hr", "facilities", "clinical", "staff"] as const;
type StaffRole = typeof allowedRoles[number];
const STAFF_EMAIL_DOMAIN = "staff.achadmin.invalid";

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeUsername(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function staffEmail(username: string) {
  return `${username}@${STAFF_EMAIL_DOMAIN}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const authorization = req.headers.get("Authorization");
    if (!url || !anonKey || !serviceKey || !authorization) {
      return respond({ error: "Staff access service is not configured." }, 500);
    }

    const token = authorization.replace(/^Bearer\s+/i, "");
    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
    if (callerError || !callerData.user) return respond({ error: "Please sign in again." }, 401);

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerProfile, error: profileError } = await admin
      .from("staff_profiles")
      .select("role,is_active")
      .eq("user_id", callerData.user.id)
      .maybeSingle();

    if (profileError) throw profileError;
    if (!callerProfile?.is_active || callerProfile.role !== "owner") {
      return respond({ error: "Only the active hospital owner can manage staff accounts." }, 403);
    }

    const payload = await req.json();
    const action = String(payload.action ?? "");

    if (action === "list") {
      const [{ data: profileRows, error: rowsError }, { data: authRows, error: usersError }] = await Promise.all([
        admin.from("staff_profiles").select("user_id,display_name,username,role,employee_id,is_active,mobile_access_approved,mobile_access_approved_at,mobile_access_approved_by,created_at,updated_at").order("created_at", { ascending: false }),
        admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);
      if (rowsError) throw rowsError;
      if (usersError) throw usersError;
      const userById = new Map((authRows.users ?? []).map((user) => [user.id, user]));
      return respond({
        users: (profileRows ?? []).map((profile) => {
          const authUser = userById.get(profile.user_id);
          return {
            ...profile,
            email: profile.username ? null : (authUser?.email ?? null),
            email_confirmed_at: authUser?.email_confirmed_at ?? null,
            last_sign_in_at: authUser?.last_sign_in_at ?? null,
          };
        }),
      });
    }

    if (action === "create") {
      const username = normalizeUsername(payload.username);
      const displayName = String(payload.displayName ?? "").trim();
      const password = String(payload.password ?? "");
      const role = String(payload.role ?? "") as StaffRole;
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) {
        return respond({ error: "Username must be 3–30 characters and use lowercase letters, numbers, dots, underscores or hyphens." }, 400);
      }
      if (!displayName || displayName.length > 100) return respond({ error: "Enter a staff name (maximum 100 characters)." }, 400);
      if (password.length < 12 || password.length > 72) return respond({ error: "Set a password between 12 and 72 characters." }, 400);
      if (!allowedRoles.includes(role)) return respond({ error: "Select a valid staff role." }, 400);

      const { data: existing, error: existingError } = await admin
        .from("staff_profiles").select("user_id").eq("username", username).maybeSingle();
      if (existingError) throw existingError;
      if (existing) return respond({ error: "That username is already in use. Choose another." }, 409);

      const email = staffEmail(username);
      const { data: authData, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName, username },
      });
      if (createError) return respond({ error: createError.message }, 400);
      if (!authData.user) return respond({ error: "Supabase did not return the new account." }, 500);

      const { error: profileInsertError } = await admin.from("staff_profiles").insert({
        user_id: authData.user.id,
        display_name: displayName,
        username,
        role,
        employee_id: null,
        is_active: true,
      });
      if (profileInsertError) {
        await admin.auth.admin.deleteUser(authData.user.id);
        if (profileInsertError.code === "23505") return respond({ error: "That username is already in use. Choose another." }, 409);
        throw profileInsertError;
      }
      return respond({ message: "Staff account created. Share the username and temporary password securely.", userId: authData.user.id });
    }

    if (action === "reset_password") {
      const userId = String(payload.userId ?? "");
      const password = String(payload.password ?? "");
      if (!userId) return respond({ error: "Choose a staff account." }, 400);
      if (password.length < 12 || password.length > 72) return respond({ error: "Set a password between 12 and 72 characters." }, 400);
      const { data: target, error: targetError } = await admin
        .from("staff_profiles").select("role,username").eq("user_id", userId).maybeSingle();
      if (targetError) throw targetError;
      if (!target || target.role === "owner") {
        return respond({ error: "Only staff accounts can be reset here." }, 403);
      }
      const { error: resetError } = await admin.auth.admin.updateUserById(userId, { password });
      if (resetError) return respond({ error: resetError.message }, 400);
      return respond({ message: "Staff password reset. Share the new password securely." });
    }

    if (action === "set_mobile_approval") {
      const userId = String(payload.userId ?? "");
      const approved = payload.approved;
      if (!userId || userId === callerData.user.id || typeof approved !== "boolean") {
        return respond({ error: "Choose a staff account and a valid approval state." }, 400);
      }
      const { data: target, error: targetError } = await admin
        .from("staff_profiles").select("role,is_active").eq("user_id", userId).maybeSingle();
      if (targetError) throw targetError;
      if (!target || target.role === "owner") return respond({ error: "Only staff accounts can receive mobile approval." }, 403);
      if (approved && !target.is_active) return respond({ error: "Activate this staff account before approving mobile access." }, 400);
      const { error } = await admin.from("staff_profiles").update({
        mobile_access_approved: approved,
        mobile_access_approved_at: approved ? new Date().toISOString() : null,
        mobile_access_approved_by: approved ? callerData.user.id : null,
      }).eq("user_id", userId);
      if (error) throw error;
      return respond({ message: approved ? "Staff mobile access approved." : "Staff mobile access approval revoked." });
    }

    if (action === "link_employee") {
      const userId = String(payload.userId ?? "");
      const employeeId = payload.employeeId ? String(payload.employeeId) : null;
      if (!userId || userId === callerData.user.id) return respond({ error: "Choose a staff account." }, 400);
      const { data: target, error: targetError } = await admin.from("staff_profiles")
        .select("role").eq("user_id", userId).maybeSingle();
      if (targetError) throw targetError;
      if (!target || target.role === "owner") return respond({ error: "Only staff accounts can be linked to employee records." }, 403);
      if (employeeId) {
        const { data: employee, error: employeeError } = await admin.from("employees")
          .select("id,employment_status").eq("id", employeeId).maybeSingle();
        if (employeeError) throw employeeError;
        if (!employee || employee.employment_status !== "active") return respond({ error: "Select an active employee record." }, 400);
        const { data: alreadyLinked, error: linkError } = await admin.from("staff_profiles")
          .select("user_id").eq("employee_id", employeeId).neq("user_id", userId).maybeSingle();
        if (linkError) throw linkError;
        if (alreadyLinked) return respond({ error: "That employee record is already linked to another staff login." }, 409);
      }
      const { error: updateError } = await admin.from("staff_profiles")
        .update({ employee_id: employeeId }).eq("user_id", userId);
      if (updateError) throw updateError;
      return respond({ message: employeeId ? "Staff login linked to employee record." : "Employee link removed." });
    }

    if (action === "update") {
      const userId = String(payload.userId ?? "");
      const role = String(payload.role ?? "") as StaffRole;
      const isActive = payload.isActive;
      if (!userId || userId === callerData.user.id) {
        return respond({ error: "You cannot change your own owner access." }, 400);
      }
      if (!allowedRoles.includes(role) || typeof isActive !== "boolean") {
        return respond({ error: "Choose a valid role and account status." }, 400);
      }
      const { data: target, error: targetError } = await admin
        .from("staff_profiles").select("role").eq("user_id", userId).maybeSingle();
      if (targetError) throw targetError;
      if (!target || target.role === "owner") return respond({ error: "Owner access cannot be changed here." }, 403);
      const { error } = await admin.from("staff_profiles")
        .update({ role, is_active: isActive })
        .eq("user_id", userId);
      if (error) throw error;
      return respond({ message: "Staff access updated." });
    }

    return respond({ error: "Unsupported action." }, 400);
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : "Unexpected staff access error." }, 500);
  }
});
