import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = { "Access-Control-Allow-Origin":"https://achadmin-simple.vercel.app", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const webRoles = ["admin","reception","billing","hr","facilities","clinical","staff"] as const;
const appRoles = ["reception","nursing","clinical","billing","hr","facilities","general"] as const;
const domain = "staff.achadmin.invalid";
function respond(body:Record<string,unknown>,status=200){return new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}})}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return respond({error:"Method not allowed."},405);
 try{
  const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY"), secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), auth=req.headers.get("Authorization");
  if(!url||!anon||!secret||!auth)return respond({error:"Staff access service is not configured."},500);
  const token=auth.replace(/^Bearer\s+/i,""), caller=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:callerData,error:callerError}=await caller.auth.getUser(token);
  if(callerError||!callerData.user)return respond({error:"Please sign in again."},401);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:owner,error:ownerError}=await admin.from("staff_profiles").select("role,is_active").eq("user_id",callerData.user.id).maybeSingle();
  if(ownerError)throw ownerError;
  if(!owner?.is_active||owner.role!=="owner")return respond({error:"Only the active hospital owner can manage staff accounts."},403);
  const p=await req.json(), action=String(p.action??"");
  if(action==="list"){
   const [{data:rows,error:e1},{data:authRows,error:e2}]=await Promise.all([admin.from("staff_profiles").select("user_id,display_name,username,role,staff_app_role,web_access_enabled,employee_id,is_active,created_at,updated_at").order("created_at",{ascending:false}),admin.auth.admin.listUsers({page:1,perPage:1000})]);
   if(e1)throw e1;if(e2)throw e2;const byId=new Map((authRows.users??[]).map(u=>[u.id,u]));
   return respond({users:(rows??[]).map(x=>{const u=byId.get(x.user_id);return {...x,email:x.username?null:(u?.email??null),last_sign_in_at:u?.last_sign_in_at??null}})});
  }
  if(action==="create"){
   const username=String(p.username??"").trim().toLowerCase(), password=String(p.password??""), employeeId=String(p.employeeId??""), staffAppRole=String(p.staffAppRole??""), webAccess=p.webAccessEnabled===true, webRole=String(p.webRole??"staff");
   if(!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username))return respond({error:"Username must be 3–30 characters and use lowercase letters, numbers, dots, underscores or hyphens."},400);
   if(password.length<12||password.length>72)return respond({error:"Set a password between 12 and 72 characters."},400);
   if(!employeeId)return respond({error:"Select an employee from the Employee Directory."},400);
   if(!(appRoles as readonly string[]).includes(staffAppRole))return respond({error:"Select a Staff App role."},400);
   if(webAccess&&!(webRoles as readonly string[]).includes(webRole))return respond({error:"Select a valid Web App role."},400);
   const {data:employee,error:ee}=await admin.from("employees").select("id,full_name,employment_status").eq("id",employeeId).maybeSingle();if(ee)throw ee;
   if(!employee||employee.employment_status!=="active")return respond({error:"Select an active employee from the Employee Directory."},400);
   const {data:linked,error:le}=await admin.from("staff_profiles").select("user_id").eq("employee_id",employeeId).maybeSingle();if(le)throw le;if(linked)return respond({error:"This employee already has a login account."},409);
   const {data:existing,error:xe}=await admin.from("staff_profiles").select("user_id").eq("username",username).maybeSingle();if(xe)throw xe;if(existing)return respond({error:"That username is already in use."},409);
   const {data:created,error:ce}=await admin.auth.admin.createUser({email:username+"@"+domain,password,email_confirm:true,user_metadata:{display_name:employee.full_name,username}});
   if(ce)return respond({error:ce.message},400);if(!created.user)return respond({error:"Supabase did not return the new account."},500);
   const {error:ie}=await admin.from("staff_profiles").upsert({user_id:created.user.id,display_name:employee.full_name,username,role:webAccess?webRole:"staff",staff_app_role:staffAppRole,web_access_enabled:webAccess,employee_id:employeeId,is_active:true},{onConflict:"user_id"});
   if(ie){await admin.auth.admin.deleteUser(created.user.id);if(ie.code==="23505")return respond({error:"This employee or username is already linked to another account."},409);throw ie}
   return respond({message:"Account created for "+employee.full_name+". Staff App access is active"+(webAccess?" and Web App access is enabled.":"; Web App access is disabled."),userId:created.user.id});
  }
  if(action==="reset_password"){
   const userId=String(p.userId??""),password=String(p.password??"");if(!userId||password.length<12||password.length>72)return respond({error:"Choose an account and set a password between 12 and 72 characters."},400);
   const {data:t,error:e}=await admin.from("staff_profiles").select("role").eq("user_id",userId).maybeSingle();if(e)throw e;if(!t||t.role==="owner")return respond({error:"Only staff accounts can be reset here."},403);
   const {error}=await admin.auth.admin.updateUserById(userId,{password});if(error)return respond({error:error.message},400);return respond({message:"Staff password reset. Share the new password securely."});
  }
  if(action==="link_employee"){
   const userId=String(p.userId??""),employeeId=String(p.employeeId??"");
   if(!userId||!employeeId||userId===callerData.user.id)return respond({error:"Choose a staff account and employee record."},400);
   const {data:t,error:te}=await admin.from("staff_profiles").select("role,employee_id").eq("user_id",userId).maybeSingle();if(te)throw te;
   if(!t||t.role==="owner"||t.employee_id)return respond({error:"This account cannot be relinked here."},409);
   const {data:e,error:ee}=await admin.from("employees").select("id,employment_status").eq("id",employeeId).maybeSingle();if(ee)throw ee;
   if(!e||e.employment_status!=="active")return respond({error:"Select an active employee."},400);
   const {data:existing,error:xe}=await admin.from("staff_profiles").select("user_id").eq("employee_id",employeeId).maybeSingle();if(xe)throw xe;
   if(existing)return respond({error:"That employee already has a login account."},409);
   const {error}=await admin.from("staff_profiles").update({employee_id:employeeId}).eq("user_id",userId);if(error)throw error;
   return respond({message:"Existing account linked to the Employee Directory record."});
  }
  if(action==="update"){
   const userId=String(p.userId??""),isActive=p.isActive,staffAppRole=String(p.staffAppRole??""),webAccess=p.webAccessEnabled===true,webRole=String(p.webRole??"staff");
   if(!userId||userId===callerData.user.id)return respond({error:"You cannot change your own owner access."},400);
   if(typeof isActive!=="boolean"||!(appRoles as readonly string[]).includes(staffAppRole)||(webAccess&&!(webRoles as readonly string[]).includes(webRole)))return respond({error:"Choose valid staff and web access settings."},400);
   const {data:t,error:e}=await admin.from("staff_profiles").select("role").eq("user_id",userId).maybeSingle();if(e)throw e;if(!t||t.role==="owner")return respond({error:"Owner access cannot be changed here."},403);
   const {error}=await admin.from("staff_profiles").update({staff_app_role:staffAppRole,web_access_enabled:webAccess,role:webAccess?webRole:"staff",is_active:isActive}).eq("user_id",userId);if(error)throw error;
   return respond({message:"Staff and Web App access settings updated."});
  }
  return respond({error:"Unsupported action."},400);
 }catch(error){return respond({error:error instanceof Error?error.message:"Unexpected staff access error."},500)}
});
