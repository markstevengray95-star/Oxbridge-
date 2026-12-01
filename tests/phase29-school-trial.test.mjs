import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {
  schoolTrialSteps,schoolTrialInvitation,trialTemplates,
  schoolReportSummary,schoolReportCsv,
} from "../lib/school/trial-experience.ts"

const now=Date.parse("2026-12-01T12:00:00Z")
const alice={userId:"alice",displayName:"=IMPORTXML(A1)",targetCourse:"Medicine",targetUniversity:"Oxford",
 preparationScore:70,interviewCount:2,fullPaperCount:1,essayCount:0,updatedAt:"2026-11-30T12:00:00Z",priority:{label:"Interview reasoning"}}
const bob={userId:"bob",displayName:"Bob",targetCourse:"Physics",targetUniversity:"Cambridge",
 preparationScore:30,interviewCount:1,fullPaperCount:0,essayCount:1,updatedAt:"2026-11-28T12:00:00Z"}
const charlie={userId:"charlie",displayName:"Charlie",targetCourse:"Law",targetUniversity:"Oxford",
 preparationScore:0,interviewCount:0,fullPaperCount:0,essayCount:0,updatedAt:null}
const fixtures={
 cohort:{name:"Year 12 trial",join_code:"Q2X5Z7C1",course:"Oxbridge"},
 students:[alice,bob,charlie],
 assignments:[
  {id:"whole-overdue",title:"Interview baseline",description:"",href:"/reasoning-interview",due_at:"2026-11-30T12:00:00Z"},
  {id:"whole-soon",title:"Exam preparation",description:"",href:"/full-papers",due_at:"2026-12-03T12:00:00Z"},
  {id:"personal",title:"Medicine follow-up",description:"",href:"/tutor",target_user_id:"alice",due_at:"2026-11-29T12:00:00Z"},
 ],
 progress:[
  {assignment_id:"whole-overdue",user_id:"alice",status:"completed"},
  {assignment_id:"whole-overdue",user_id:"bob",status:"in_progress"},
  {assignment_id:"whole-soon",user_id:"alice",status:"completed"},
  {assignment_id:"personal",user_id:"alice",status:"completed",note:"My corrected reasoning"},
  // These forged/obsolete rows must never increase the numerator:
  {assignment_id:"personal",user_id:"bob",status:"completed"},
  {assignment_id:"removed",user_id:"alice",status:"completed"},
 ],
}

test("A new school trial has a truthful, ordered four-step setup checklist",()=>{
 const empty=schoolTrialSteps(null,0,now)
 assert.deepEqual(empty.map(x=>x.id),["cohort","students","assignment","review"])
 assert.ok(empty.every(x=>x.complete===false))
 const created=schoolTrialSteps({...fixtures,students:[],assignments:[],progress:[]},1,now)
 assert.deepEqual(created.map(x=>x.complete),[true,false,false,false])
 const joined=schoolTrialSteps({...fixtures,assignments:[],progress:[]},1,now)
 assert.deepEqual(joined.map(x=>x.complete),[true,true,false,false])
 assert.deepEqual(schoolTrialSteps(fixtures,1,now).map(x=>x.complete),[true,true,true,true])
 const unfinished=schoolTrialSteps({...fixtures,progress:fixtures.progress.filter(x=>x.user_id==="bob")},1,now)
 assert.equal(unfinished[3].complete,false)
})

test("Invite text shows only a cohort join code, a real joining path, and no student details",()=>{
 const invitation=schoolTrialInvitation(fixtures.cohort)
 assert.match(invitation,/fellow\.orbitseducation\.com\/school-classroom/)
 assert.match(invitation,/Q2X5Z7C1/)
 assert.match(invitation,/Year 12 trial/)
 assert.doesNotMatch(invitation,/IMPORTXML|Bob|Charlie|test score|password:/i)
 assert.match(invitation,/do not share the cohort code publicly/i)
})

test("Starter template selection is deliberate, educationally meaningful and never auto-submits",()=>{
 assert.deepEqual(trialTemplates.map(x=>x.id),["baseline","paper","reflection"])
 assert.deepEqual(trialTemplates.map(x=>x.href),["/reasoning-interview","/full-papers","/tutor#academic-coach"])
 for(const task of trialTemplates){assert.ok(task.title.length>=12);assert.ok(task.description.length>115)}
 const source=readFileSync(new URL("../app/school-dashboard/page.tsx",import.meta.url),"utf8")
 assert.match(source,/useTrialTemplate\(template\)/)
 assert.match(source,/setTargetId\(""\)/)
 assert.match(source,/Starter task filled in for the whole cohort/)
 assert.match(source,/Create assignment/)
 assert.match(source,/copyStudentInvitation/)
 assert.match(source,/setActiveId\(result\.cohort\.id\)/)
 assert.match(source,/schoolTrialSteps\(/)
})

test("Reports use only eligible student-task pairs, including private targeted tasks",()=>{
 const stats=schoolReportSummary(fixtures,now)
 assert.equal(stats.students,3)
 assert.equal(stats.assigned,7) // 2 group tasks × 3 students + 1 individual task
 assert.equal(stats.completed,3) // only authorised member-task pairs
 assert.equal(stats.completion,43)
 assert.equal(stats.overdue,2)
 assert.equal(stats.dueSoon,2)
 const result=Object.fromEntries(stats.rows.map(row=>[row.student.userId,row]))
 assert.equal(result.alice.tasks.length,3)
 assert.equal(result.alice.completed,3)
 assert.equal(result.alice.overdue,0)
 assert.equal(result.bob.tasks.length,2)
 assert.equal(result.bob.completed,0)
 assert.equal(result.bob.overdue,1)
 assert.equal(result.charlie.tasks.length,2)
 assert.equal(result.charlie.overdue,1)
})

test("Missing preparation is excluded from averages but genuine recorded zero is retained",()=>{
 const stats=schoolReportSummary(fixtures,now)
 assert.equal(stats.knownPreparation,2)
 assert.equal(stats.averagePreparation,50)
 assert.equal(stats.interviews,3)
 assert.equal(stats.papers,1)
 assert.equal(stats.essays,1)
 const empty=schoolReportSummary({...fixtures,students:[charlie],assignments:[],progress:[]},now)
 assert.equal(empty.knownPreparation,0)
 assert.equal(empty.averagePreparation,null)
 assert.equal(empty.completion,null)
 assert.equal(empty.assigned,0)
 const realZero=schoolReportSummary({...fixtures,students:[{...charlie,updatedAt:"2026-11-30T12:00:00Z"}],assignments:[],progress:[]},now)
 assert.equal(realZero.averagePreparation,0)
})

test("CSV includes task completion, omits missing scores and escapes spreadsheet injection",()=>{
 const csv=schoolReportCsv(fixtures,now)
 assert.ok(csv.startsWith("\uFEFF"))
 assert.match(csv,/Tasks complete/)
 assert.match(csv,/Due next 7 days/)
 assert.match(csv,/Not yet recorded/)
 assert.match(csv,/'=IMPORTXML\(A1\)/)
 assert.match(csv,/Interview reasoning/)
 assert.match(csv,/,"3","3","100%"/)
 assert.ok(!csv.includes("My corrected reasoning"))
})

test("Printable report delegates counts and CSV escaping to shared, tested logic",()=>{
 const source=readFileSync(new URL("../app/school-reports/page.tsx",import.meta.url),"utf8")
 assert.match(source,/schoolReportSummary\(active,Date\.now\(\)\)/)
 assert.match(source,/schoolReportCsv\(active,Date\.now\(\)\)/)
 assert.match(source,/summary\.knownPreparation/)
 assert.match(source,/summary\.assigned/)
 assert.match(source,/summary\.overdue/)
 assert.match(source,/Print \/ Save PDF/)
 assert.doesNotMatch(source,/active\.students\.length\s*\*\s*active\.assignments\.length/)
 const teacher=readFileSync(new URL("../app/teacher-dashboard/page.tsx",import.meta.url),"utf8")
 assert.match(teacher,/import \{csvCell\} from "@\/lib\/school\/progress"/)
 assert.doesNotMatch(teacher,/function csvCell\(/)
})
