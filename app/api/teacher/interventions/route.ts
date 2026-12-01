import { NextResponse } from "next/server"
import { createAdminClient, hasSupabaseAdminConfig } from "@/lib/supabase/admin"
import { currentSchoolUserId, loadStaffScope, uuidPattern } from "@/lib/school/teacher-access"
import { authorizeSchoolStudentDetail } from "@/lib/school/student-tracking-access"
import { interventionTemplate } from "@/lib/school/teacher-interventions"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const headers = { "Cache-Control":"private, no-store", "Vary":"Cookie" }

async function currentUserId() { return currentSchoolUserId() }

function fail(message:string,status:number) {
  return NextResponse.json({error:message},{status,headers})
}

/** A teacher can create only allowlisted work for a student they already
 * have permission to monitor, inside an active, same-school cohort.
 * This endpoint never accepts teacher IDs, school IDs, task URLs or text.
 */
export async function POST(request:Request) {
  const actorId = await currentUserId()
  if (!actorId) return fail("Sign in required.",401)
  if (!hasSupabaseAdminConfig()) return fail("School interventions are not configured.",503)
  if (request.headers.get("origin") !== new URL(request.url).origin) return fail("Invalid request origin.",403)

  let body: {studentId?:unknown;cohortId?:unknown;interventionId?:unknown;dueAt?:unknown}
  try {
    const raw = await request.text()
    if (raw.length > 3000) throw Error("body")
    body = JSON.parse(raw) as typeof body
    if (!body || typeof body !== "object" || Array.isArray(body)) throw Error("body")
  } catch { return fail("Invalid intervention request.",400) }
  const studentId = body.studentId
  const cohortId = body.cohortId
  const template = interventionTemplate(body.interventionId)
  if (typeof studentId !== "string" || !uuidPattern.test(studentId)
    || typeof cohortId !== "string" || !uuidPattern.test(cohortId)
    || !template || !template.assignable) return fail("Choose an authorised student, cohort and activity.",400)

  let dueAt:string|null = null
  if (body.dueAt != null && body.dueAt !== "") {
    if (typeof body.dueAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(body.dueAt))
      return fail("Choose a valid due date.",400)
    const timestamp = Date.parse(body.dueAt)
    if (!Number.isFinite(timestamp) || timestamp <= Date.now() || timestamp > Date.now()+366*86400000)
      return fail("Due dates must be in the future and within one year.",400)
    dueAt = new Date(timestamp).toISOString()
  }

  const admin = createAdminClient()
  try {
    const scope = await loadStaffScope(admin,actorId)
    if (!scope) return fail("Active school staff access is required.",403)
    const allowed = await authorizeSchoolStudentDetail(admin,scope,studentId)
    if (!allowed) return fail("This student is not assigned to your school view.",403)

    const [{data:cohort,error:cohortError},{data:membership,error:memberError}] = await Promise.all([
      admin.from("school_cohorts").select("id,owner_user_id").eq("id",cohortId).maybeSingle(),
      admin.from("school_memberships").select("role")
        .eq("cohort_id",cohortId).eq("user_id",studentId).maybeSingle(),
    ])
    if (cohortError || memberError) return fail("Could not verify cohort membership.",503)
    if (!cohort || membership?.role !== "student") return fail("Student is not enrolled in this school cohort.",403)

    const [{data:owner,error:ownerError},{data:staffRole,error:staffError},{data:ownerSeat,error:seatError}] = await Promise.all([
      admin.from("school_organization_members").select("user_id,role")
        .eq("organization_id",scope.organizationId).eq("user_id",cohort.owner_user_id).maybeSingle(),
      admin.from("school_staff_roles").select("role,active")
        .eq("organization_id",scope.organizationId).eq("user_id",cohort.owner_user_id).maybeSingle(),
      admin.from("school_seat_entitlements").select("active")
        .eq("organization_id",scope.organizationId).eq("user_id",cohort.owner_user_id).maybeSingle(),
    ])
    if (ownerError || staffError || seatError) return fail("Could not verify cohort owner.",503)
    const validOwner = owner?.role === "owner" ||
      (Boolean(owner?.user_id) && staffRole?.active === true
        && (staffRole.role === "teacher" || staffRole.role === "school_admin")
        && ownerSeat?.active === true)
    if (!validOwner) return fail("Cohort is not owned by active school staff.",403)

    const recentDate = new Date(Date.now()-7*86400000).toISOString()
    const {data:duplicate,error:duplicateError} = await admin.from("school_assignments")
      .select("id").eq("cohort_id",cohortId)
      .eq("target_user_id",studentId).eq("title",template.title)
      .gte("created_at",recentDate).limit(1).maybeSingle()
    if (duplicateError) return fail("Could not check existing interventions.",503)
    if (duplicate) return fail("This intervention is already assigned within the past seven days.",409)

    const {data:saved,error:saveError} = await admin.from("school_assignments").insert({
      cohort_id:cohortId,
      created_by:actorId,
      target_user_id:studentId,
      title:template.title,
      description:template.description,
      href:template.href,
      due_at:dueAt,
      task_type:template.taskType,
      submission_required:true,
    }).select("id").single()
    if (saveError || !saved) return fail("Could not create student intervention.",500)
    return NextResponse.json({
      ok:true,
      assignment:{id:saved.id,title:template.title,studentId,cohortId,dueAt},
    },{headers})
  } catch {
    return fail("Could not verify school intervention permissions.",503)
  }
}
