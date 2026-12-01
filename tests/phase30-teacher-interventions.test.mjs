import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {
  interventionTemplate,interventionTemplates,
  recommendTeacherInterventions,interventionQueue,
} from "../lib/school/teacher-interventions.ts"
import {schoolStudentMayReadDetails} from "../lib/school/student-tracking-policy.ts"

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")
const base={
 userId:"student-1",displayName:"Test Student",preparationScore:68,
 interviewCount:2,testsCompleted:2,averageTestAccuracy:71,
 assignmentCompleted:1,assignmentTotal:1,activeThisWeek:true,currentPriority:null,
}

test("Phase 30 task templates are allowlisted, pedagogically substantive and never arbitrary URLs",()=>{
 assert.equal(interventionTemplates.length,6)
 assert.equal(new Set(interventionTemplates.map(x=>x.id)).size,6)
 for(const template of interventionTemplates){
   assert.ok(template.title.length>15 && template.title.length<=160,template.id)
   assert.ok(template.description.length>130 && template.description.length<=2500,template.id)
   assert.match(template.href,/^\/[a-z0-9-]+(?:#[a-z0-9-]+)?$/)
   assert.ok(["interview","paper","general"].includes(template.taskType))
   assert.equal(interventionTemplate(template.id)?.id,template.id)
 }
 assert.equal(interventionTemplate("__proto__"),null)
 assert.equal(interventionTemplate("../admin"),null)
 assert.equal(interventionTemplate({id:"exam-reasoning"}),null)
 assert.equal(interventionTemplate(null),null)
 assert.equal(interventionTemplate("review-existing-work")?.assignable,false)
})

test("No baseline is distinguished from genuinely saved 0%; missing interview evidence still gets a baseline",()=>{
 const missing=recommendTeacherInterventions({...base,preparationScore:null,interviewCount:0})
 assert.equal(missing[0].id,"interview-baseline")
 assert.match(missing[0].evidence,/No valid saved preparation score/)
 const zero=recommendTeacherInterventions({...base,preparationScore:0,interviewCount:2})
 assert.notEqual(zero[0]?.id,"interview-baseline")
 const noInterview=recommendTeacherInterventions({...base,interviewCount:0})
 assert.equal(noInterview[0].id,"interview-baseline")
 assert.match(noInterview[0].evidence,/No completed interview is recorded/)
})

test("Low recorded test accuracy prompts exam reasoning, never makes medical or admissions predictions",()=>{
 const low=recommendTeacherInterventions({...base,testsCompleted:3,averageTestAccuracy:43})
 assert.equal(low[0]?.id,"exam-reasoning")
 assert.match(low[0].evidence,/43%/)
 assert.ok(!low[0].description.toLowerCase().includes("admission chance"))
 assert.equal(recommendTeacherInterventions({...base,testsCompleted:3,averageTestAccuracy:60}).some(x=>x.id==="exam-reasoning"),false)
 assert.equal(recommendTeacherInterventions({...base,testsCompleted:0,averageTestAccuracy:0}).some(x=>x.id==="exam-reasoning"),false)
 assert.equal(recommendTeacherInterventions({...base,testsCompleted:3,averageTestAccuracy:null}).some(x=>x.id==="exam-reasoning"),false)
 assert.equal(recommendTeacherInterventions({...base,testsCompleted:3,averageTestAccuracy:NaN}).some(x=>x.id==="exam-reasoning"),false)
})

test("Outstanding work is a review prompt rather than a new duplicate assignment",()=>{
 const output=recommendTeacherInterventions({...base,assignmentTotal:5,assignmentCompleted:2})
 assert.equal(output[0].id,"review-existing-work")
 assert.equal(output[0].assignable,false)
 assert.match(output[0].evidence,/3 of 5 assigned tasks/)
 assert.equal(interventionTemplate("review-existing-work")?.assignable,false)
})

test("Inactivity is described as unavailable recorded platform activity, not lack of learning",()=>{
 const output=recommendTeacherInterventions({...base,activeThisWeek:false})
 const suggestion=output.find(x=>x.id==="practice-check-in")
 assert.ok(suggestion)
 assert.match(suggestion.evidence,/Usage tracking may be incomplete/)
 assert.match(suggestion.description,/not a claim about independent study/)
})

test("Advanced challenge requires both saved preparation and completed-test evidence",()=>{
 const high=recommendTeacherInterventions({...base,preparationScore:88,averageTestAccuracy:86})
 assert.ok(high.some(x=>x.id==="advanced-challenge"))
 const noTests=recommendTeacherInterventions({...base,preparationScore:88,testsCompleted:0,averageTestAccuracy:86})
 assert.ok(!noTests.some(x=>x.id==="advanced-challenge"))
 assert.deepEqual(recommendTeacherInterventions(base,0),[])
 assert.ok(recommendTeacherInterventions(base,99).length<=6)
})

test("Priority queue is deterministic, bounded, and uses only already-authorised students",()=>{
 const students=[
  {...base,userId:"c",displayName:"Charlie",preparationScore:86,averageTestAccuracy:90},
  {...base,userId:"a",displayName:"Alice",preparationScore:null},
  {...base,userId:"b",displayName:"Bob",averageTestAccuracy:45},
 ]
 const queue=interventionQueue(students)
 assert.deepEqual(queue.map(x=>x.student.userId),["a","b","c"])
 assert.deepEqual(interventionQueue(students,1).map(x=>x.student.userId),["a"])
 assert.deepEqual(interventionQueue([],6),[])
 assert.equal(interventionQueue(students,0).length,0)
})

test("School access policy denies unlinked, wrong-school, staff, self and inactive student accounts",()=>{
 const allowed={
   viewerId:"teacher-1",studentId:"student-1",scopeOrganizationId:"school-1",
   scopeRole:"teacher",activeOrganizationId:"school-1",organizationActive:true,
   organizationOwnerId:"owner-1",studentMemberUserId:"student-1",studentMemberRole:"member",
   studentSeatUserId:"student-1",studentSeatActive:true,studentStaffActive:false,
   linkedStudentId:"student-1",
 }
 assert.equal(schoolStudentMayReadDetails(allowed),true)
 for(const change of [
   {linkedStudentId:null},{activeOrganizationId:"school-2"},{organizationActive:false},
   {studentStaffActive:true},{studentSeatActive:false},{studentMemberRole:"owner"},
   {viewerId:"student-1"},{studentMemberUserId:"unrelated-student"},
 ]){
   assert.equal(schoolStudentMayReadDetails({...allowed,...change}),false,JSON.stringify(change))
 }
 assert.equal(schoolStudentMayReadDetails({...allowed,scopeRole:"school_admin",linkedStudentId:null}),true)
})

test("Mutation verifies scope, same-school cohort, student membership, owner role and no duplicates before write",()=>{
 const route=read("app/api/teacher/interventions/route.ts")
 for(const part of [
  "currentSchoolUserId()","loadStaffScope(admin,actorId)",
  "authorizeSchoolStudentDetail(admin,scope,studentId)",
  'admin.from("school_memberships")','membership?.role !== "student"',
  'admin.from("school_organization_members")','admin.from("school_staff_roles")',
  'admin.from("school_seat_entitlements")','staffRole?.active === true',
  'admin.from("school_assignments")','cohort_id:cohortId','created_by:actorId',
  'target_user_id:studentId','submission_required:true','duplicate',
  'request.headers.get("origin")','interventionTemplate(body.interventionId)',
 ]){
  assert.ok(route.includes(part),part)
 }
 const canReadIndex=route.indexOf("authorizeSchoolStudentDetail(admin,scope,studentId)")
 const insertIndex=route.indexOf("admin.from(\"school_assignments\").insert")
 assert.ok(canReadIndex>0 && insertIndex>canReadIndex,"An unauthorised actor cannot create work")
 assert.ok(route.includes("if (!validOwner)"),"Inactive or foreign-school cohort owner must be rejected")
 assert.ok(route.includes('if (!template || !template.assignable') ||
  route.includes('|| !template || !template.assignable'),"Review-only recommendations cannot be assigned")
 assert.doesNotMatch(route,/body\.(?:href|description|title|organizationId|teacherId)/)
 assert.doesNotMatch(route,/service_role/i)
})

test("Teacher UI renders evidence and does not auto-submit recommendations or open another student's cohort",()=>{
 const ui=read("app/teacher-dashboard/page.tsx")
 const progress=read("app/api/teacher/progress/route.ts")
 assert.match(ui,/recommendTeacherInterventions\(selected\)/)
 assert.match(ui,/interventionQueue\(data\?\.students\?\?\[\],6\)/)
 assert.match(ui,/fetch\("\/api\/teacher\/interventions"/)
 assert.match(ui,/onClick=\{\(\)=>void createIntervention\(\)\}/)
 assert.match(ui,/eligibleCohorts/)
 assert.match(ui,/pickedCohort/)
 assert.match(ui,/disabled=\{interventionBusy\|\|!pickedIntervention\|\|!pickedCohort\}/)
 assert.match(progress,/schoolStaffCanSeeWholeRoster\(scope\)/)
 assert.match(progress,/school_teacher_student_links/)
 assert.match(progress,/row\.role === "student"/)
 assert.match(progress,/eligibleCohorts:/)
 assert.doesNotMatch(progress,/\.select\("id,name,join_code/)
 assert.doesNotMatch(progress,/transcript|conversation|overall_feedback/)
})

test("Saved zero preparation is not discarded and accuracy without a score is not assumed 0%",()=>{
 const route=read("app/api/teacher/progress/route.ts")
 assert.match(route,/preparationScore:validScore \? Math\.round\(score\) : null/)
 assert.match(route,/typeof score === "number" && Number\.isFinite\(score\)/)
 assert.match(route,/testScores\.length \? Math\.round\(/)
 assert.match(route,/value >= 0 && value <= 100/)
})
