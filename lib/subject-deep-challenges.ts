/**
 * FELLOW Phase 28 — original, course-specific academic interview challenges.
 * All materials are synthetic practice exercises, not past interview questions,
 * official university assessment content or clinical/legal advice.
 */
import type {InterviewQuestion,TrackId} from "@/lib/oxbridge-data"
import {subjectInterviewPathway,type SubjectPathwayId} from "./subject-interview-pathways.ts"

export type DeepSubjectChallenge=InterviewQuestion & {
  pathway:SubjectPathwayId
  examinerChecks:readonly string[]
}

/** A full question contains a non-trivial opening, staged challenge, and an internal reasoning guide.
 * Never expose strongAnswer or examinerChecks to the candidate while an interview is in progress.
 */
export const deepSubjectChallenges:DeepSubjectChallenge[]=[
  {
    id:"deep28-physics-1",pathway:"physics",track:"physical",difficulty:"Challenge",time:13,
    title:"Two objects leave the same height",
    stimulus:"A ball is released from rest while a second ball is launched horizontally from the same height at the same instant. Ignore air resistance initially.",
    prompt:"Which ball reaches the ground first? Build your explanation from the independent components of motion, and say which measurable quantities would distinguish the two paths.",
    probes:[
      "Write vertical position as a function of time for each ball. Which initial condition matters?",
      "Does the horizontally launched ball land with the same speed or just the same vertical component? Derive both.",
      "Suppose one ball has a much larger mass. Which predictions change under the ideal assumptions?",
      "Air resistance is now significant for the launched ball. Which of your conclusions become model-dependent, and what experiment would check them?"
    ],
    concepts:["projectile","vertical acceleration","horizontal velocity","independent motion","energy","drag"],
    strongAnswer:"Both start with zero vertical speed and vertical acceleration g, so both fall through height h in time sqrt(2h/g) while air resistance is negligible. The horizontal launch has additional horizontal velocity u and impact speed sqrt(u^2+2gh); the dropped ball impacts at sqrt(2gh). Mass cancels in ideal free fall. Air resistance makes the equality of times model-dependent because drag affects the trajectories differently.",
    examinerChecks:["Separate vertical and horizontal components","Distinguish arrival time from total impact speed","Identify the model assumptions and design a drag test"]
  },
  {
    id:"deep28-physics-2",pathway:"physics",track:"physical",difficulty:"Challenge",time:14,
    title:"Where should the water jet emerge?",
    stimulus:"A tall open tank has water surface H metres above the ground. A small horizontal hole is made at height y above the ground, with 0 < y < H.",
    prompt:"Where should the hole be placed to make the water jet land as far from the tank as possible? Develop a model, identify the limiting cases, and justify your conclusion.",
    probes:[
      "What pressure difference determines the water's ideal exit speed? Express it in terms of H and y.",
      "How long will the jet fall from the hole to the ground, and what horizontal range follows?",
      "What symmetry or inequality lets you maximise the resulting range without calculus?",
      "Would a non-ideal nozzle, a falling water level or air drag necessarily preserve the optimal height?"
    ],
    concepts:["hydrostatic pressure","Bernoulli","Torricelli","horizontal projectile","range","optimisation"],
    strongAnswer:"Ignoring losses and assuming steady water level, exit speed is sqrt(2g(H-y)) from the head above the hole and flight time is sqrt(2y/g). Horizontal range is 2sqrt(y(H-y)), which is maximal for y=H/2 by completing the square or AM-GM; the ideal maximum is H. Both y→0 and y→H give zero range in this simple model. Real losses and varying water levels may shift measured behaviour.",
    examinerChecks:["Correct energy/head model","Range derivation with consistent units","Optimum and limiting-case analysis","Distinguish ideal model from measurements"]
  },
  {
    id:"deep28-maths-1",pathway:"mathematics",track:"maths",difficulty:"Challenge",time:13,
    title:"One thousand doors",
    prompt:"One thousand doors start closed. On pass k, you toggle every door whose number is a multiple of k, for k=1 through 1000. Which doors finish open? Prove your answer without simulating all one thousand passes.",
    probes:[
      "How many times is a numbered door toggled, and how is this related to its divisors?",
      "Why do divisors usually appear in pairs? What is exceptional about square numbers?",
      "What changes if you stop after pass 500? Give a precise way to decide for a chosen door.",
      "Generalise to N doors. About how many doors remain open as N becomes large?"
    ],
    concepts:["divisors","parity","perfect squares","pairing argument","proof","asymptotics"],
    strongAnswer:"Door n is toggled once for each positive divisor of n. Non-square divisors pair as d and n/d, so their count is even; for a perfect square the square-root divisor is unpaired, giving an odd count. Thus exactly the perfect-square doors remain open, 1^2 through floor(sqrt(1000))^2, or 31 doors. With only 500 passes the toggle count for door n is the number of divisors d of n with d≤500, so the simple square-only result need not hold. For N passes on N doors the open count is floor(sqrt(N)).",
    examinerChecks:["Prove the divisor pairing instead of guessing a pattern","Handle the altered pass limit correctly","State and justify the general case"]
  },
  {
    id:"deep28-maths-2",pathway:"mathematics",track:"maths",difficulty:"Challenge",time:12,
    title:"Can two squares differ by that much?",
    prompt:"A student claims that for every positive integer N, there are integers a and b with a² - b² = N. Decide whether this is true. Find an exact classification of the possible N values, not just some examples.",
    probes:[
      "Factor the difference of squares. What restrictions does this put on the parity of the two factors?",
      "Investigate N=6, N=9 and N=12 explicitly before trying to generalise the pattern.",
      "Can you construct a and b for every odd N? What about every multiple of four?",
      "What if a and b are required to be non-negative and distinct? Which cases still work?"
    ],
    concepts:["factorisation","difference of squares","modular arithmetic","parity","constructive proof","counterexample"],
    strongAnswer:"a²-b²=(a-b)(a+b). The two factors have the same parity, so N cannot be 2 mod 4. Every odd N is representable by a=(N+1)/2 and b=(N-1)/2, and every positive multiple N=4k is representable by a=k+1 and b=k-1 (non-negative for k≥1). Thus the positive integers representable are exactly the odd numbers and multiples of four; N congruent to 2 mod 4 is impossible.",
    examinerChecks:["Find a counterexample to the universal statement","Prove necessity using parity","Give constructive sufficiency for both allowed classes"]
  },
  {
    id:"deep28-medicine-1",pathway:"medicine",track:"life",difficulty:"Challenge",time:14,
    title:"A screening test that is mostly wrong?",
    stimulus:"In a hypothetical population, a condition affects 1% of people. A screening test correctly flags 90% of those with the condition and wrongly flags 5% of those without it.",
    prompt:"A person receives a positive test. How likely is it that they actually have the condition? Use a clear population-based calculation rather than intuition. What would you tell a policymaker about the screening programme?",
    probes:[
      "Imagine 10,000 people. How many true positives and false positives would you expect?",
      "Why is the probability of a positive test given disease different from the probability of disease given a positive test?",
      "Suppose prevalence increases to 20% in a high-risk group while the test characteristics stay fixed. Recalculate the positive predictive value.",
      "How should consequences of missed cases, follow-up testing, informed consent and overdiagnosis influence screening policy?"
    ],
    concepts:["prevalence","sensitivity","specificity","false positive","Bayes","screening","ethics"],
    strongAnswer:"Among 10,000 people at 1% prevalence, about 100 have the condition: 90 true positives; among 9,900 without it, 495 false positives. Among 585 positives, 90 are true, so positive predictive value is about 15.4%. In a 20% prevalence group, 180/1000 true positives and 40/1000 false positives imply 81.8% predictive value. This is a constructed reasoning task; policy needs assessment of harms, benefits, informed consent, follow-up confirmation and resource use, not an individual diagnosis.",
    examinerChecks:["Use base rates and a confusion matrix","Distinguish sensitivity from predictive value","Discuss benefits, harms and uncertainty without offering personal medical advice"]
  },
  {
    id:"deep28-medicine-2",pathway:"medicine",track:"life",difficulty:"Challenge",time:14,
    title:"A trial with a misleading headline",
    stimulus:"In an observational study, 80% of patients receiving treatment A recover, compared with 65% receiving treatment B. Treatment A is prescribed more often to younger patients and to people with milder illness.",
    prompt:"Is treatment A better? State exactly what the figures support, construct two possible explanations, and design a feasible ethical study to distinguish them.",
    probes:[
      "Which baseline variables might confound the comparison, and what causal direction would you expect from them?",
      "Suppose the treatment A group has lower recovery within every age-and-severity subgroup. How could the overall figure still be higher?",
      "What would random allocation, intention-to-treat analysis and clear primary outcomes add?",
      "If randomisation is not ethically possible, how would you use observational evidence without claiming it proves causation?"
    ],
    concepts:["selection bias","Simpson's paradox","confounding","randomisation","equipoise","outcomes"],
    strongAnswer:"The 80% versus 65% comparison is an association, not a causal treatment effect. Age and severity could explain it; aggregated results can reverse subgroup comparisons if group compositions differ (Simpson's paradox). A randomised comparison is preferable only where clinical equipoise and appropriate oversight allow it; otherwise consider measured-confounder adjustment and transparent residual uncertainty. Specify endpoints and harms as well as benefit. Do not suggest withholding established effective care.",
    examinerChecks:["Separate observation from treatment effect","Explain a plausible subgroup reversal","Propose ethically appropriate evidence and explicit uncertainty"]
  },
  {
    id:"deep28-law-1",pathway:"law",track:"law",difficulty:"Challenge",time:13,
    title:"A rule against filming",
    stimulus:"An invented museum rule says: ‘No visitor may record another visitor without permission.’ A student records a crowd to document a dangerous falling sign. Several people appear incidentally in the video.",
    prompt:"Apply the rule, then explain whether a fair rule ought to contain an exception. Make clear when you are interpreting the words and when you are proposing a policy change.",
    probes:[
      "What counts as recording another visitor if they are only in the background?",
      "Would your answer change if the sign merely looked old rather than presenting immediate danger?",
      "Suppose the student uploads the video publicly afterwards. Can the initial recording and later sharing be judged differently?",
      "Draft a narrow exception that allows genuine safety evidence but avoids creating a general permission to film people."
    ],
    concepts:["literal interpretation","purpose","consent","necessity","privacy","proportionality"],
    strongAnswer:"The literal text may cover incidental recordings, but a purposive reading could narrow its scope or motivate an explicit safety exception; these are different kinds of claims. A defensible rule should balance evidence of urgent danger, less intrusive alternatives, retention, onward sharing, reasonableness and foreseeable misuse. The hypothetical does not establish the applicable real-world law, and competing interpretations can be reasonable if consistently defended.",
    examinerChecks:["Distinguish literal interpretation from desired policy","Stress-test a narrowly defined exception","Separate capture from subsequent publication","Avoid inventing binding legal authority"]
  },
  {
    id:"deep28-law-2",pathway:"law",track:"law",difficulty:"Challenge",time:13,
    title:"The scholarship promise",
    stimulus:"A college emails an applicant: ‘We will provide a £2,000 award if you accept this place by Friday.’ The applicant accepts and declines another offer. The college then says the message was a drafting mistake.",
    prompt:"Construct an argument for enforcing the promise and an argument against. What principled rule would distinguish a binding assurance from an obvious error, using only the facts given?",
    probes:[
      "How relevant is the applicant's reliance, and which parts of that reliance can you establish from the facts?",
      "What if the email actually read £200,000? Does the answer change and why?",
      "What if the college promptly corrected the error before the applicant responded?",
      "How should your rule distinguish what the sender privately intended from what a reasonable recipient understood?"
    ],
    concepts:["promise","reasonable reliance","assurance","mistake","fairness","objectivity"],
    strongAnswer:"There is a serious argument from clear conditional wording, timely acceptance and foreseeable detrimental reliance; another argument concerns whether an objectively apparent mistake could defeat reasonable reliance. A principled approach distinguishes the reasonable recipient's understanding, timing of correction, obviousness of error and causation of detriment. This is invented legal reasoning practice, not a determination of contract law in a particular jurisdiction.",
    examinerChecks:["Give the strongest version of both sides","Apply a rule consistently to changed facts","Distinguish intention from objective appearance","Avoid unsupported legal certainty"]
  },
  {
    id:"deep28-history-1",pathway:"history",track:"humanities",difficulty:"Challenge",time:13,
    title:"Three accounts of a strike",
    stimulus:"Invented sources, 1911: A factory manager's diary says workers 'left peacefully'; a union circular calls their departure 'a forced expulsion'; a municipal log records 200 workers outside the gates and two arrests.",
    prompt:"What account of the event is justified by these three sources? Identify what each can and cannot establish, then design a search for evidence that could overturn your first explanation.",
    probes:[
      "How do audience, genre, incentives and proximity to the event affect the meaning of 'peacefully' and 'forced'?",
      "Can 200 people and two arrests establish whether the removal was voluntary?",
      "Suppose a payroll record shows the workers were paid the following week. Which hypotheses does that actually distinguish?",
      "Draft a provisional two-sentence historical account that preserves uncertainty and names one decisive missing source."
    ],
    concepts:["provenance","corroboration","bias","inference","primary source","historical uncertainty"],
    strongAnswer:"The sources agree that a group of workers gathered outside the factory, but neither the number nor the arrests establish the cause or character of the departure. Diary and circular use interested descriptions; the municipal log might corroborate attendance yet omit coercion. A qualified account distinguishes observations from contested claims, seeks labour correspondence or independent witness evidence, and revises when new evidence changes the likelihood of competing explanations.",
    examinerChecks:["Distinguish source observation from interpretation","Use provenance without dismissing a biased source","Retain uncertainty despite apparently precise records","Identify a discriminating missing source"]
  },
  {
    id:"deep28-literature-1",pathway:"literature",track:"humanities",difficulty:"Challenge",time:12,
    title:"The unfinished message",
    stimulus:"Original invented passage: ‘She folded the letter twice, then left it where the light could find it. By morning the ink was pale, though the words had not changed.’",
    prompt:"Offer two distinct close readings of the passage. Support each with its exact language and explain where you are inferring more than the text licenses.",
    probes:[
      "What work is being done by the phrase 'where the light could find it'?",
      "Does the tension between fading ink and unchanged words suggest memory, material change, or something else?",
      "An added sentence reads: ‘No one had entered the room.’ How should this alter each interpretation?",
      "Compare the effect of replacing 'could find it' with 'would fall on it'. What meaning is lost or gained?"
    ],
    concepts:["personification","material imagery","ambiguity","close reading","narrative voice","revision"],
    strongAnswer:"One reading treats light as hoped-for discovery, projecting a recipient onto the letter; another treats fading ink as the material erosion of evidence while the semantic content remains. 'Find' personifies light and creates agency or expectation; the unchanged words complicate a simple metaphor of forgetting. Neither motive nor reader can be asserted as fact. The additional sentence reduces some interpretations without settling all of them.",
    examinerChecks:["Anchor both readings in exact diction","Explore the tension between literal and figurative meaning","Revise when supplied context changes","Avoid inventing unstated plot facts"]
  },
  {
    id:"deep28-engineering-1",pathway:"engineering",track:"physical",difficulty:"Challenge",time:14,
    title:"A cantilever twice as long",
    stimulus:"Two uniform cantilever beams use the same material and cross-section. Both carry the same downward force at their free end; one beam is twice as long.",
    prompt:"Compare the bending moment, free-end deflection and likely failure risks. Make your assumptions explicit before using any formula.",
    probes:[
      "For a point load F on a cantilever of length L, how does the fixed-end moment scale with L?",
      "If the small-deflection Euler–Bernoulli result is proportional to FL³/(EI), what happens to the tip deflection when L doubles?",
      "Why can comparing deflections alone be a poor design decision when buckling, material yielding or vibration matter?",
      "You can only increase one geometric dimension. Which measurement or calculation would you request before optimising the design?"
    ],
    concepts:["cantilever","bending moment","deflection","second moment of area","load path","failure"],
    strongAnswer:"For the same end force, the fixed-end bending moment is FL and so doubles with length. With linear-elastic Euler–Bernoulli assumptions and unchanged E and I, tip deflection is FL³/(3EI) and becomes eight times larger. The maximum bending stress also scales with moment for unchanged section; instability, dynamic response and serviceability may control design separately. The small-deflection approximation itself may become questionable if the longer beam bends substantially.",
    examinerChecks:["Derive correct linear and cubic scaling","Check units and modelling assumptions","Distinguish stiffness from strength and stability","Request evidence for engineering trade-offs"]
  }
]

export function subjectDeepChallengesForCourse(course:string,track?:string):DeepSubjectChallenge[]{
 const pathway=subjectInterviewPathway(course,track).id
 return deepSubjectChallenges.filter(item=>item.pathway===pathway)
}

export function subjectDeepChallengeForCourse(course:string,track?:string,index=0):DeepSubjectChallenge|null{
 const list=subjectDeepChallengesForCourse(course,track)
 if(!list.length)return null
 const safe=Number.isFinite(index)?Math.max(0,Math.floor(index)):0
 return list[safe%list.length]
}

/** For private interviewer instructions: never render the exemplar during a live session. */
export function deepSubjectProbeGuide(question:DeepSubjectChallenge):string{
 return [
  "Stay with this same academic problem unless the session explicitly changes questions.",
  "Do not reveal the model answer or examiner criteria.",
  "Use only one staged probe at a time, in response to the candidate's actual reasoning:",
  ...question.probes.map((probe,index)=>String(index+1)+". "+probe)
 ].join("\n")
}

/** Supply the full invented scenario to candidates; keep internal model answers private. */
export function deepSubjectQuestionText(question:Pick<InterviewQuestion,"prompt"|"stimulus">):string{
 const context=(question.stimulus??"").trim()
 return context ? "Context: "+context+"\n\n"+question.prompt.trim() : question.prompt.trim()
}
