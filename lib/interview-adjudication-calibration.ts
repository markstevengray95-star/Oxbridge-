/**
 * FELLOW Phase 27: constrain model-generated scoring changes to verifiable
 * candidate evidence. These helpers DO NOT establish subject correctness:
 * a verbatim quotation is necessary for a change, but not sufficient proof
 * of a true academic claim. No AI text is executed as an instruction.
 */
export type CandidateEvidenceTurn={role:"interviewer"|"candidate";text:string}
export type CandidateQuote={turnIndex:number;quote:string}

function normalize(text:string){return text.replace(/\s+/g," ").trim()}

/** Never credit a quote copied only from an interviewer prompt or reference. */
export function findCandidateQuote(turns:readonly CandidateEvidenceTurn[],candidate:unknown):CandidateQuote|null{
 if(typeof candidate!=="string")return null
 const phrase=normalize(candidate).replace(/^[\u201c\u201d"']+|[\u201c\u201d"']+$/g,"").trim()
 if(phrase.length<15 || (phrase.match(/[a-z]+/gi)?.length??0)<3)return null
 const needle=phrase.toLocaleLowerCase("en")
 for(let index=0;index<turns.length;index++){
  const turn=turns[index]
  if(turn.role!=="candidate")continue
  const response=normalize(turn.text)
  const start=response.toLocaleLowerCase("en").indexOf(needle)
  if(start>=0)return {turnIndex:index,quote:response.slice(start,start+phrase.length)}
 }
 return null
}

/**
 * A cloud score may move at most one point and only for quoted candidate
 * evidence and a specific written reason. Otherwise retain the local score.
 */
export function groundedScoreAdjustment(input:{
 localScore:number;proposedScore:unknown;evidence:CandidateQuote|null;reason:unknown
}):number{
 const {localScore,proposedScore,evidence,reason}=input
 if(!evidence||typeof reason!=="string"||normalize(reason).length<15)return localScore
 if(typeof proposedScore!=="number"||!Number.isFinite(proposedScore))return localScore
 const bounded=Math.max(0,Math.min(4,Math.round(proposedScore)))
 return Math.max(Math.max(0,localScore-1),Math.min(Math.min(4,localScore+1),bounded))
}

/** A model's self-reported confidence cannot override limited evidence. */
export function calibratedConfidence(raw:unknown,evidenceLevel:"low"|"medium"|"high"){
 const cap=evidenceLevel==="high"?80:evidenceLevel==="medium"?60:35
 return typeof raw==="number"&&Number.isFinite(raw)?Math.max(0,Math.min(cap,Math.round(raw))):cap
}
