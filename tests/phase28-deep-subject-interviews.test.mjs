import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {
 deepSubjectChallenges,subjectDeepChallengesForCourse,
 subjectDeepChallengeForCourse,deepSubjectProbeGuide,deepSubjectQuestionText,
} from "../lib/subject-deep-challenges.ts"

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")

test("All original Phase 28 challenges have distinct IDs, academically staged probes and internal solutions",()=>{
 assert.equal(deepSubjectChallenges.length,11)
 assert.equal(new Set(deepSubjectChallenges.map(q=>q.id)).size,deepSubjectChallenges.length)
 assert.deepEqual([...new Set(deepSubjectChallenges.map(q=>q.pathway))].sort(),
  ["engineering","history","law","literature","mathematics","medicine","physics"].sort())
 for(const question of deepSubjectChallenges){
  assert.equal(question.difficulty,"Challenge",question.id)
  assert.ok(question.prompt.length>95,question.id+" substantive opening")
  assert.ok(question.strongAnswer.length>260,question.id+" reference reasoning")
  assert.ok(question.probes.length>=4,question.id+" at least four connected challenge prompts")
  assert.equal(new Set(question.probes).size,question.probes.length,question.id+" unique probes")
  assert.ok(question.probes.every(p=>p.length>60),question.id+" meaningful prompts")
  assert.ok(question.concepts.length>=5,question.id+" disciplinary concepts")
  assert.ok(question.examinerChecks.length>=3,question.id+" independent evaluation criteria")
  assert.doesNotMatch(question.prompt,/Oxford (?:examiner|official)|actual (?:interview|past) question/i)
  assert.doesNotMatch(question.prompt,/(?:the correct answer is|strongAnswer|examinerChecks)/i)
 }
})

test("Challenge selection is course-specific, stable, repeatable and not confused by broad track",()=>{
 const cases=[
  ["Physics","physical","physics",2],
  ["Mathematics","maths","mathematics",2],
  ["Medicine","life","medicine",2],
  ["Law","law","law",2],
  ["History","humanities","history",1],
  ["English Literature","humanities","literature",1],
  ["Engineering","physical","engineering",1],
 ]
 for(const [course,track,pathway,count] of cases){
  const list=subjectDeepChallengesForCourse(course,track)
  assert.equal(list.length,count,course)
  assert.ok(list.every(q=>q.pathway===pathway&&q.track===track),course)
  assert.equal(subjectDeepChallengeForCourse(course,track)?.id,list[0].id)
  assert.equal(subjectDeepChallengeForCourse(course,track,count)?.id,list[0].id)
 }
 assert.equal(subjectDeepChallengeForCourse("Chemistry","physical"),null)
 assert.equal(subjectDeepChallengeForCourse("Biology","life"),null)
 assert.notEqual(subjectDeepChallengeForCourse("Medicine","life")?.id,subjectDeepChallengeForCourse("Biology","life")?.id)
 assert.equal(subjectDeepChallengeForCourse("Physics","physical",NaN)?.id,"deep28-physics-1")
})

test("Medicine screening challenge has a correct base-rate calculation and avoids diagnosis",()=>{
 const q=subjectDeepChallengeForCourse("Medicine","life",0)
 assert.ok(q)
 const tp=10000*0.01*0.9,fp=10000*0.99*0.05
 const value=100*tp/(tp+fp)
 assert.ok(Math.abs(value-15.3846153846)<0.0001)
 assert.match(q.strongAnswer,/90 true positives/)
 assert.match(q.strongAnswer,/495 false positives/)
 assert.match(q.strongAnswer,/15\.4%/)
 assert.match(q.strongAnswer,/81\.8%/)
 assert.match(q.probes.join(" "),/informed consent/i)
 assert.doesNotMatch(q.prompt,/you should take|prescribe|stop taking/i)
})

test("Mathematical conclusions are demonstrable and include decisive counterexamples",()=>{
 const squares=Array.from({length:1000},(_,i)=>i+1).filter(n=>Number.isInteger(Math.sqrt(n)))
 assert.equal(squares.length,31)
 assert.match(subjectDeepChallengeForCourse("Mathematics","maths",0).strongAnswer,/31 doors/)
 for(let N=1;N<=100;N++){
  let possible=false
  for(let a=0;a<=N+1&&!possible;a++)for(let b=0;b<a;b++)if(a*a-b*b===N)possible=true
  assert.equal(possible,N%4!==2,"difference of squares N="+N)
 }
 assert.match(subjectDeepChallengeForCourse("Mathematics","maths",1).strongAnswer,/2 mod 4/)
})

test("Physics model conclusions have consistent limiting cases and dimensions",()=>{
 const water=subjectDeepChallengeForCourse("Physics","physical",1)
 assert.ok(water)
 const H=10
 const range=y=>2*Math.sqrt(y*(H-y))
 assert.equal(range(0),0)
 assert.equal(range(H),0)
 assert.equal(range(H/2),H)
 assert.ok(range(H/3)<range(H/2))
 assert.match(water.strongAnswer,/H\/2/)
 assert.match(water.strongAnswer,/sqrt\(y\(H-y\)\)/)
 const projectile=subjectDeepChallengeForCourse("Physics","physical",0)
 assert.match(projectile.strongAnswer,/sqrt\(2h\/g\)/)
 assert.match(projectile.strongAnswer,/air resistance/i)
})

test("Humanities, Law and Medicine permit provisional reasoning without inventing one authoritative judgement",()=>{
 for(const course of ["Law","History","English Literature","Medicine"]){
  const q=subjectDeepChallengeForCourse(course,undefined,0)
  assert.ok(q)
  assert.match(q.probes.join(" "),/what|why|how|which|would/i)
  assert.match(q.strongAnswer,/not|uncertain|may|could|rather than|multiple|if|neither|without|qualified/i)
 }
 const law=subjectDeepChallengeForCourse("Law","law",0)
 assert.match(law.strongAnswer,/literal|purposive/i)
 const lit=subjectDeepChallengeForCourse("English Literature","humanities",0)
 assert.match(lit.stimulus,/Original invented passage/)
 const history=subjectDeepChallengeForCourse("History","humanities",0)
 assert.match(history.stimulus,/Invented sources/)
})

test("Live interviewer gets staged probes but never receives a model answer in the facilitator guide",()=>{
 const q=subjectDeepChallengeForCourse("Physics","physical",1)
 const guide=deepSubjectProbeGuide(q)
 assert.match(guide,/Do not reveal/)
 assert.equal(q.probes.filter(probe=>guide.includes(probe)).length,q.probes.length)
 assert.ok(!guide.includes(q.strongAnswer))
 assert.ok(!guide.includes(q.examinerChecks[0]))
})

test("Students receive the complete scenario without the private answer guide",()=>{
 const medicine=subjectDeepChallengeForCourse("Medicine","life",0)
 const rendered=deepSubjectQuestionText(medicine)
 assert.ok(rendered.startsWith("Context: "))
 assert.ok(rendered.includes(medicine.stimulus))
 assert.ok(rendered.includes(medicine.prompt))
 assert.ok(!rendered.includes(medicine.strongAnswer))
 assert.ok(!rendered.includes(medicine.examinerChecks[0]))
 const maths=subjectDeepChallengeForCourse("Mathematics","maths",0)
 assert.equal(deepSubjectQuestionText(maths),maths.prompt)
})

test("Question IDs are registered for canonical difficulty and references in both interview APIs",()=>{
 for(const route of ["app/api/reasoning-interview-turn/route.ts","app/api/interview-turn/route.ts"]){
  const code=read(route)
  assert.match(code,/deepSubjectChallenges/)
  assert.match(code,/\.\.\.deepSubjectChallenges/)
  assert.match(code,/canonicalQuestion/)
 }
})

test("Advanced written and reasoning studios select subject-specific Challenge questions without replacing basic pathways",()=>{
 for(const file of ["components/advanced-interview-experience.tsx","components/reasoning-interview-experience-v2.tsx"]){
  const source=read(file)
  assert.match(source,/subjectInterviewStarter/)
  assert.match(source,/difficulty\s*===?\s*"Challenge"/)
  assert.match(source,/subjectDeepChallengesForCourse\(course,\s*track\)/)
  assert.match(source,/subjectDeepChallengeForCourse\(course,\s*track,\s*seed\+1\)/)
  if(file.includes("reasoning-interview")){
   assert.match(source,/deepSubjectQuestionText\(base\)/)
   assert.match(source,/deepSubjectQuestionText\(secondaryProblem\)/)
  }
 }
})

test("Timed formal mocks display the stimulus for the active problem, not the original question",()=>{
 const source=read("components/advanced-interview-experience.tsx")
 assert.match(source,/stimulus:.*activeProblem\.stimulus/)
 assert.match(source,/activeProblem\?\.stimulus/)
 assert.match(source,/\{activeProblem\.stimulus\}/)
 assert.doesNotMatch(source,/\{base\.stimulus\}/)
})

test("Long voice mocks get a course-specific second problem and staged follow-ups",()=>{
 const source=read("app/gemini-live-next/page.tsx")
 assert.match(source,/subjectDeepChallengeForCourse\(course,track\)/)
 assert.match(source,/deepSubjectProbeGuide\(secondDeepProblem\)/)
 assert.match(source,/deepSubjectQuestionText\(secondProblem\)/)
 assert.match(source,/second-problem/)
 assert.match(source,/do not supply|without supplying the solution/i)
})
