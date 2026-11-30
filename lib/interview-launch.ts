export const interviewModes=["voice","written","panel","mock"] as const
export type LaunchMode=typeof interviewModes[number]
export const mockEngines=["written","formal","voice"] as const
export type LaunchEngine=typeof mockEngines[number]
export const launchDurations=[5,10,15,20,25,30,40,45,60] as const
export const launchDifficulties=["Foundation","Stretch","Challenge"] as const
export const launchStyles=["balanced","supportive","challenging","quiet"] as const
export type LaunchOptions={mode:LaunchMode;engine:LaunchEngine;course:string;duration:number;difficulty:typeof launchDifficulties[number];style:typeof launchStyles[number]}
export function interviewLaunchUrl(options:LaunchOptions){
 const engine=options.mode==="mock"?options.engine:options.mode==="voice"?"voice":"written"
 const path=engine==="voice"?"/gemini-live-next":engine==="formal"?"/interview-room":"/reasoning-interview"
 const params=new URLSearchParams()
 if(options.course.trim())params.set("course",options.course.trim().slice(0,120))
 if(options.mode==="mock"&&launchDurations.some(n=>n===options.duration))params.set("mock",String(options.duration))
 if(engine==="written"){params.set("difficulty",options.difficulty);params.set("style",options.style);if(options.mode==="panel")params.set("panel","1")}
 return path+"?"+params.toString()
}
export function readInterviewLaunch(search:string,tracks:readonly {id:string;courses:readonly string[]}[]){
 const params=new URLSearchParams(search),course=params.get("course")
 const track=tracks.find(t=>t.courses.includes(course??""))
 const difficulty=launchDifficulties.find(x=>x===params.get("difficulty"))
 const style=launchStyles.find(x=>x===params.get("style"))
 const mock=launchDurations.find(x=>String(x)===params.get("mock"))
 return {course:track?course:null,track:track?.id??null,difficulty,style,mock,panel:params.get("panel")==="1"}
}

/** Clear starting points; each uses the existing interview engine and stored-history flow. */
export const interviewQuickStarts=[
 {id:"warmup",label:"10-minute written warm-up",detail:"Reason through an unfamiliar problem with follow-up questions.",engine:"written",duration:10},
 {id:"voice",label:"10-minute voice practice",detail:"Speak your thinking aloud with a live interviewer. Microphone needed.",engine:"voice",duration:10},
 {id:"mock",label:"25-minute timed mock",detail:"A longer written interview with a realistic progression.",engine:"written",duration:25},
] as const
export type InterviewQuickStartId=typeof interviewQuickStarts[number]["id"]
export function interviewQuickStartUrl(id:InterviewQuickStartId,course:string){
 const preset=interviewQuickStarts.find(item=>item.id===id)??interviewQuickStarts[0]
 return interviewLaunchUrl({
  mode:"mock",engine:preset.engine,course,duration:preset.duration,
  difficulty:"Stretch",style:"balanced",
 })
}
