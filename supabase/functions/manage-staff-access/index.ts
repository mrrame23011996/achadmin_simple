import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://achadmin-simple.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedRoles = ["admin", "reception", "billing", "hr", "facilities", "clinical", "staff"] as const;
type StaffRole = typeof allowedRoles[number];

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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
        admin.from("staff_profiles").select("user_id,display_name,role,employee_id,is_active,created_at,updated_at").order("created_at", { ascending: false }),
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
            email: authUser?.email ?? "",
            email_confirmed_at: authUser?.email_confirmed_at ?? null,
            last_sign_in_at: authUser?.last_sign_in_at ?? null,
          };
        }),
      });
    }

    if (action === "invite") {
      const email = String(payload.email ?? "").trim().toLowerCase();
      const displayName = String(payload.displayName ?? "").trim();
      const role = String(payload.role ?? "") as StaffRole;
      const employeeId = payload.employeeId ? String(payload.employeeId) : null;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName) {
        return respond({ error: "Enter a valid email address and staff name." }, 400);
      }
      if (!allowedRoles.includes(role)) return respond({ error: "Select a valid staff role." }, 400);

      const redirectTo = "https://achadmin-simple.vercel.app/auth/callback?next=%2Fauth%2Fupdate-password";
      const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo,
        data: { display_name: displayName },
      });
      if (inviteError) return respond({ error: inviteError.message }, 400);
      if (!inviteData.user) return respond({ error: "Supabase did not return the invited user." }, 500);

      const { error: upsertError } = await admin.from("staff_profiles").upsert({
        user_id: inviteData.user.id,
        display_name: displayName,
        role,
        employee_id: employeeId,
        is_active: true,
      }, { onConflict: "user_id" });
      if (upsertError) throw upsertError;

      return respond({ message: "Invitation email sent.", userId: inviteData.user.id });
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