import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {findCandidateQuote,groundedScoreAdjustment,calibratedConfidence} from "../lib/interview-adjudication-calibration.ts"
import {buildInterviewEvidenceProfile} from "../lib/interview-evidence-rubric.ts"
import {evaluateInterviewAnswerLocally} from "../lib/interview-answer-quality.ts"

const record=(answer,classification="responsive")=>({
 question:"Explain your reasoning.",answer,classification,issue:"none",directness:85,
 reasoning:classification==="responsive"?22:8,accuracy:classification==="responsive"?17:7,
 responsiveness:classification==="responsive"?13:5,evidence:9,communication:4,
 supportLevel:0,notes:[],
})
const marking=turnAssessments=>({
 total:68,reasoning:20,accuracy:15,responsiveness:12,adaptability:14,
 evidence:10,communication:4,typedAnswers:turnAssessments.length,turnAssessments,
 rubricVersion:"2026.3",band:"Promising",error:"",strengths:[],next:[],
})
const score=(profile,key)=>profile.dimensions.find(item=>item.key===key)
const evaluate=(turns,answers)=>buildInterviewEvidenceProfile({turns,marking:marking(answers)})

test("An unchallenged single answer receives no invented adaptability or recovery evidence",()=>{
 const turns=[
  {role:"interviewer",text:"Explain why the metal feels colder."},
  {role:"candidate",text:"The metal conducts heat away faster because it has higher thermal conductivity."},
 ]
 const profile=evaluate(turns,[record(turns[1].text)])
 assert.equal(score(profile,"responseToChallenge").score,0)
 assert.equal(score(profile,"recoveryAfterDifficulty").score,0)
 assert.equal(score(profile,"responseToChallenge").evidence.length,0)
 assert.equal(score(profile,"recoveryAfterDifficulty").evidence.length,0)
})

test("A genuine weak-to-strong revision is anchored to the later candidate turn",()=>{
 const turns=[
  {role:"interviewer",text:"Does a correlation prove causation?"},
  {role:"candidate",text:"Yes, a correlation proves that one caused the other."},
  {role:"interviewer",text:"What if both were affected by caffeine use?"},
  {role:"candidate",text:"On reflection that is a confounding variable. I would compare the groups while controlling for caffeine because the association alone cannot prove causation."},
 ]
 const profile=evaluate(turns,[record(turns[1].text,"incorrect"),record(turns[3].text,"responsive")])
 assert.ok(score(profile,"responseToChallenge").score>0)
 assert.ok(score(profile,"recoveryAfterDifficulty").score>0)
 const evidence=score(profile,"recoveryAfterDifficulty").evidence
 assert.equal(evidence[0].turnIndex,3)
 assert.equal(evidence[0].quote,turns[3].text)
 assert.ok(!evidence[0].quote.includes("What if both"))
})

test("No intervening interviewer turn means no demonstrated recovery",()=>{
 const turns=[
  {role:"interviewer",text:"Explain the mechanism."},
  {role:"candidate",text:"I don't know."},
  {role:"candidate",text:"On reflection I would measure the force because acceleration should vary with it."},
 ]
 const profile=evaluate(turns,[record(turns[1].text,"vague"),record(turns[2].text,"responsive")])
 assert.equal(score(profile,"recoveryAfterDifficulty").score,0)
 assert.equal(score(profile,"responseToChallenge").score,0)
 assert.equal(score(profile,"recoveryAfterDifficulty").evidence.length,0)
})

test("Two accurate answers without an earlier weakness do not prove recovery",()=>{
 const turns=[
  {role:"interviewer",text:"Explain the initial force."},
  {role:"candidate",text:"Acceleration depends on net force because the mass is constant."},
  {role:"interviewer",text:"What happens if the force is doubled?"},
  {role:"candidate",text:"The acceleration would double because the mass stays the same."},
 ]
 const profile=evaluate(turns,[record(turns[1].text),record(turns[3].text)])
 assert.equal(score(profile,"recoveryAfterDifficulty").score,0)
})

test("Cloud evidence must be quoted verbatim from candidate, not interviewer or an AI fabrication",()=>{
 const turns=[
  {role:"interviewer",text:"The correct response is that resistance decreases with increased area."},
  {role:"candidate",text:"Resistance increases because the conductor is larger than before."},
  {role:"interviewer",text:"Can you check which variable is held constant?"},
 ]
 assert.equal(findCandidateQuote(turns,"resistance decreases with increased area"),null)
 assert.equal(findCandidateQuote(turns,"the candidate gave a compelling proof"),null)
 assert.equal(findCandidateQuote(turns,"resistance increases because the conductor is larger than before.")?.turnIndex,1)
 assert.equal(findCandidateQuote(turns,"because"),null)
 assert.equal(findCandidateQuote(turns,"  Resistance  increases because the conductor  is larger than before.  ")?.turnIndex,1)
})

test("No validated quotation or reason means the adjudicator cannot move a score",()=>{
 const turns=[{role:"candidate",text:"If force doubles while mass stays constant, acceleration doubles."}]
 const quote=findCandidateQuote(turns,"force doubles while mass stays constant")
 assert.ok(quote)
 assert.equal(groundedScoreAdjustment({localScore:2,proposedScore:4,evidence:null,reason:"The response uses a correct relationship."}),2)
 assert.equal(groundedScoreAdjustment({localScore:2,proposedScore:4,evidence:quote,reason:"fine"}),2)
 assert.equal(groundedScoreAdjustment({localScore:2,proposedScore:4,evidence:quote,reason:"The candidate applies the fixed-mass proportionality."}),3)
 assert.equal(groundedScoreAdjustment({localScore:3,proposedScore:0,evidence:quote,reason:"The condition might not be satisfied."}),2)
 assert.equal(groundedScoreAdjustment({localScore:2,proposedScore:"4",evidence:quote,reason:"The candidate applies the fixed-mass proportionality."}),2)
})

test("Reported model confidence is capped by observable evidence coverage",()=>{
 assert.equal(calibratedConfidence(100,"low"),35)
 assert.equal(calibratedConfidence(100,"medium"),60)
 assert.equal(calibratedConfidence(100,"high"),80)
 assert.equal(calibratedConfidence(-50,"high"),0)
 assert.equal(calibratedConfidence(Number.NaN,"low"),35)
})

test("Numerical errors and revision are assessed on content, not answer length alone",()=>{
 const wrong=evaluateInterviewAnswerLocally({
  question:"Calculate speed and give a unit.",answer:"The result is 5 m because distance divided by time gives speed.",
  referenceAnswer:"The result is 5 m/s, using distance divided by time.",concepts:["speed","distance","time"],
 })
 const corrected=evaluateInterviewAnswerLocally({
  question:"How does resistance change when wire cross-sectional area increases?",
  answer:"I first thought it increases, but actually it decreases because it is inversely proportional to area.",
  referenceAnswer:"Resistance decreases because it is inversely proportional to cross-sectional area.",concepts:["resistance","area"],
 })
 assert.equal(wrong.classification,"incorrect")
 assert.notEqual(corrected.classification,"incorrect")
})

test("Adjudication route only applies calibrated and transcript-grounded scores",()=>{
 const source=readFileSync(new URL("../app/api/interview-adjudicate/route.ts",import.meta.url),"utf8")
 assert.match(source,/findCandidateQuote\(turns, judged\.evidenceQuote\)/)
 assert.match(source,/groundedScoreAdjustment\(/)
 assert.match(source,/calibratedConfidence\(reportedConfidence, localProfile\.confidence\)/)
 assert.match(source,/turnIndex: quote\.turnIndex/)
})
