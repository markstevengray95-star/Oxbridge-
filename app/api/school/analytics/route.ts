import { NextResponse } from "next/server"
import { createAdminClient, hasSupabaseAdminConfig } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { monthStartIso } from "@/lib/billing/plans"
import { averageRecordedPreparation, recordedPreparationScore } from "@/lib/school/analytics-evidence"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// All responses, including denials, may relate to a private school account.
const privateJson = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })

type Skill = { label?: string; score?: number; status?: string }

function numberValue(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function latestIso(values: Array<string | null | undefined>) {
  const valid = values.filter((value): value is string => Boolean(value))
  if (!valid.length) return null
  return valid.sort((a, b) => Date.parse(b) - Date.parse(a))[0]
}

export async function GET() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : ""
  if (!userId) return privateJson({ error: "Sign in required" }, 401)
  if (!hasSupabaseAdminConfig()) return privateJson({ error: "School analytics is not configured" }, 503)

  const admin = createAdminClient()
  const { data: organization } = await admin
    .from("school_organizations")
    .select("id,name,owner_user_id,join_code,seat_limit,status,created_at")
    .eq("owner_user_id", userId)
    .maybeSingle()

  if (!organization) return privateJson({ error: "School owner access required" }, 403)

  const { data: members } = await admin
    .from("school_organization_members")
    .select("user_id,role,joined_at")
    .eq("organization_id", organization.id)
    .order("joined_at", { ascending: true })

  const userIds = (members ?? []).map(member => member.user_id)
  if (!userIds.length) {
    return privateJson({ organization, summary: { seatsUsed: 0, seatsRemaining: organization.seat_limit, extraSeats: Math.max(0, organization.seat_limit - 5), averagePreparation: null, activeThisWeek: 0, assignmentCompletion: 0, geminiMinutesThisMonth: 0 }, members: [] })
  }

  // A learner can join cohorts at multiple schools. Service-role analytics
  // must never derive school scope from every cohort the learner belongs to.
  const {data:ownedCohorts,error:cohortError}=await admin.from("school_cohorts")
    .select("id").eq("owner_user_id",organization.owner_user_id)
  if(cohortError)return privateJson({error:"School scope could not be verified"}, 503)
  const cohortIds=(ownedCohorts??[]).map(row=>row.id)
  const assignmentLookup=cohortIds.length
    ?await admin.from("school_assignments").select("id,cohort_id,target_user_id").in("cohort_id",cohortIds)
    :{data:[] as Array<{id:string;cohort_id:string;target_user_id:string|null}>,error:null}
  if(assignmentLookup.error)return privateJson({error:"Assignment scope could not be verified"}, 503)
  const assignmentRows=assignmentLookup.data??[]
  const assignmentIds=assignmentRows.map(row=>row.id)

  const [profilesResult, intelligenceResult, usageResult, cohortMembershipResult, progressResult] = await Promise.all([
    admin.from("profiles").select("id,display_name,target_university,target_course,application_year,updated_at").in("id", userIds),
    admin.from("student_intelligence").select("user_id,snapshot,updated_at").in("user_id", userIds),
    admin.from("usage_events").select("user_id,event_type,quantity,created_at").in("user_id", userIds).gte("created_at", monthStartIso()),
    cohortIds.length
      ?admin.from("school_memberships").select("user_id,cohort_id,role,joined_at").in("user_id",userIds).in("cohort_id",cohortIds)
      :Promise.resolve({data:[] as Array<{user_id:string;cohort_id:string;role:string;joined_at:string}>,error:null}),
    assignmentIds.length
      ?admin.from("school_assignment_progress").select("user_id,assignment_id,status,updated_at").in("user_id",userIds).in("assignment_id",assignmentIds)
      :Promise.resolve({data:[] as Array<{user_id:string;assignment_id:string;status:string;updated_at:string}>,error:null}),
  ])

  if(profilesResult.error||intelligenceResult.error||usageResult.error||cohortMembershipResult.error||progressResult.error)
    return privateJson({error:"School records could not be verified"}, 503)
  const profiles = profilesResult.data ?? []
  const intelligenceRows = intelligenceResult.data ?? []
  const usageRows = usageResult.data ?? []
  const cohortMemberships = cohortMembershipResult.data ?? []
  const progressRows = progressResult.data ?? []

  const profileById = new Map(profiles.map(profile => [profile.id, profile]))
  const intelById = new Map(intelligenceRows.map(row => [row.user_id, row]))

  const now = Date.now()
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000

  const memberRows = await Promise.all((members ?? []).map(async member => {
    const profile = profileById.get(member.user_id)
    const intelligence = intelById.get(member.user_id)
    const snapshot = intelligence?.snapshot && typeof intelligence.snapshot === "object" ? intelligence.snapshot as Record<string, unknown> : {}
    const userUsage = usageRows.filter(row => row.user_id === member.user_id)
    const userCohorts = cohortMemberships.filter(row => row.user_id === member.user_id)
    const userProgress = progressRows.filter(row => row.user_id === member.user_id)
    const cohortSet = new Set(userCohorts.map(row => row.cohort_id))
    const assignmentTotal = assignmentRows.filter(assignment => cohortSet.has(assignment.cohort_id) && (!assignment.target_user_id || assignment.target_user_id === member.user_id)).length
    const eligibleIds=new Set(assignmentRows.filter(assignment=>cohortSet.has(assignment.cohort_id)&&(!assignment.target_user_id||assignment.target_user_id===member.user_id)).map(row=>row.id))
    const assignmentCompleted = userProgress.filter(row => row.status === "completed"&&eligibleIds.has(row.assignment_id)).length
    const geminiMinutes = userUsage
      .filter(row => row.event_type === "gemini_live_reserved_minutes")
      .reduce((total, row) => total + numberValue(row.quantity), 0)
    const latestUsage = latestIso(userUsage.map(row => row.created_at))
    const latestProgress = latestIso(userProgress.map(row => row.updated_at))
    const lastActiveAt = latestIso([intelligence?.updated_at, profile?.updated_at, latestUsage, latestProgress])
    const authUser = await admin.auth.admin.getUserById(member.user_id)
    const preparationScore = recordedPreparationScore(snapshot.preparationScore)

    return {
      userId: member.user_id,
      role: member.role as "owner" | "member",
      joinedAt: member.joined_at,
      displayName: profile?.display_name || authUser.data.user?.user_metadata?.display_name || "Member",
      email: authUser.data.user?.email || "",
      targetUniversity: profile?.target_university || null,
      targetCourse: profile?.target_course || null,
      applicationYear: profile?.application_year || null,
      preparationScore,
      interviewCount: numberValue(snapshot.interviewCount),
      fullPaperCount: numberValue(snapshot.fullPaperCount),
      essayCount: numberValue(snapshot.essayCount),
      priority: (snapshot.priority ?? null) as Skill | null,
      strongest: (snapshot.strongest ?? null) as Skill | null,
      cohortCount: cohortSet.size,
      assignmentCompleted,
      assignmentTotal,
      assignmentCompletion: assignmentTotal ? Math.round(assignmentCompleted / assignmentTotal * 100) : 0,
      geminiMinutesThisMonth: Math.round(geminiMinutes),
      lastActiveAt,
      activeThisWeek: Boolean(lastActiveAt && Date.parse(lastActiveAt) >= weekAgo),
    }
  }))

  const totalAssignments = memberRows.reduce((total, member) => total + member.assignmentTotal, 0)
  const completedAssignments = memberRows.reduce((total, member) => total + member.assignmentCompleted, 0)

  return privateJson({
    organization,
    summary: {
      seatsUsed: memberRows.length,
      seatsRemaining: Math.max(0, organization.seat_limit - memberRows.length),
      extraSeats: Math.max(0, organization.seat_limit - 5),
      averagePreparation: averageRecordedPreparation(memberRows.map(member => member.preparationScore)),
      activeThisWeek: memberRows.filter(member => member.activeThisWeek).length,
      assignmentCompletion: totalAssignments ? Math.round(completedAssignments / totalAssignments * 100) : 0,
      geminiMinutesThisMonth: memberRows.reduce((total, member) => total + member.geminiMinutesThisMonth, 0),
    },
    members: memberRows,
  })
}
