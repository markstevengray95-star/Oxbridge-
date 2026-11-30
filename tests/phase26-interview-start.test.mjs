import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {interviewQuickStarts,interviewQuickStartUrl,readInterviewLaunch} from "../lib/interview-launch.ts"
import {tools,workspaceTools,noAccess,visibleTools} from "../lib/navigation-directory.ts"

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")
const tracks=[{id:"physical",courses:["Physics","Engineering"]},{id:"law",courses:["Law"]}]

test("Three one-click sessions use real engines with validated mock lengths",()=>{
 assert.deepEqual(interviewQuickStarts.map(x=>x.id),["warmup","voice","mock"])
 assert.deepEqual(interviewQuickStarts.map(x=>x.duration),[10,10,25])
 for(const choice of interviewQuickStarts){
  const url=new URL(interviewQuickStartUrl(choice.id,"Physics"),"https://fellow.example")
  assert.equal(url.searchParams.get("course"),"Physics")
  assert.equal(url.searchParams.get("mock"),String(choice.duration))
  assert.equal(url.pathname,choice.engine==="voice"?"/gemini-live-next":"/reasoning-interview")
  assert.equal(readInterviewLaunch(url.search,tracks).mock,choice.duration)
 }
})

test("Course settings remain safe and no paid or external route is introduced",()=>{
 const url=new URL(interviewQuickStartUrl("warmup","  Engineering  "),"https://fellow.example")
 assert.equal(url.searchParams.get("course"),"Engineering")
 assert.equal(readInterviewLaunch(url.search,tracks).track,"physical")
 assert.equal(url.origin,"https://fellow.example")
 assert.equal(new URL(interviewQuickStartUrl("voice","Law"),"https://fellow.example").pathname,"/gemini-live-next")
})

test("Quick starts coexist with custom and advanced formats",()=>{
 const source=read("components/interview-launcher.tsx")
 assert.match(source,/interviewQuickStarts\.map/)
 assert.match(source,/interviewQuickStartUrl\(preset\.id,options\.course\)/)
 assert.match(source,/Advanced formats: panel and timed mocks/)
 assert.match(source,/defaultOpen=\{initialMode==="mock"\|\|initialMode==="panel"\}/)
 assert.match(source,/href="\/interview-insights"/)
 assert.match(source,/href="\/interview-academy"/)
 assert.match(source,/Continue to interview/)
 assert.match(read("app/full-mock-interview/page.tsx"),/initialMode="mock"/)
})

test("Navigation recommends a single interview hub but preserves every specialist URL",()=>{
 const relevant=visibleTools({...noAccess,signedIn:true})
 const interviewTools=tools.filter(item=>item.area==="interviews")
 assert.equal(interviewTools.filter(item=>item.featured).length,1)
 assert.equal(interviewTools.find(item=>item.featured)?.href,"/interviews")
 assert.equal(workspaceTools("interviews",relevant)[0].items[0]?.href,"/interviews")
 for(const url of ["/reasoning-interview","/live-interview","/full-mock-interview","/panel-interview","/ai-interview"]){
  assert.ok(interviewTools.some(item=>item.href===url),url+" must remain reachable")
 }
})
