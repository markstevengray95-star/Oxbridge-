/**
 * Phase 30. Short, explainable recommendations based only on authorised,
 * already-recorded learner summaries — never a predicted admission outcome.
 *
 * The server selects the content by its allowlisted ID; browsers cannot
 * submit arbitrary URLs or write another student's private feedback.
 */
export type InterventionId =
  | "interview-baseline"
  | "exam-reasoning"
  | "review-existing-work"
  | "practice-check-in"
  | "academic-reasoning"
  | "advanced-challenge"

export type InterventionEvidence = {
  preparationScore: number | null
  interviewCount: number
  testsCompleted: number
  averageTestAccuracy: number | null
  assignmentCompleted: number
  assignmentTotal: number
  activeThisWeek: boolean
  currentPriority?: { label?: string } | null
}

export type InterventionTemplate = {
  id: InterventionId
  title: string
  reasonLabel: string
  description: string
  href: string
  taskType: "interview" | "paper" | "general"
  assignable: boolean
}

export const interventionTemplates: readonly InterventionTemplate[] = [
  {
    id: "interview-baseline",
    title: "Complete an academic interview baseline",
    reasonLabel: "No saved interview baseline yet",
    description: "Complete a course-appropriate academic interview. Explain each step of your thinking, respond to a follow-up challenge and review your feedback. Record one specific improvement for your next attempt.",
    href: "/reasoning-interview",
    taskType: "interview",
    assignable: true,
  },
  {
    id: "exam-reasoning",
    title: "Target an admissions-test reasoning gap",
    reasonLabel: "Recorded practice-test accuracy needs review",
    description: "Choose an appropriate admissions-test topic, complete fresh practice questions and explain the reasoning behind each correction. Identify the misconception or calculation step behind any error and test the revised method on a new question.",
    href: "/paper-intervention",
    taskType: "paper",
    assignable: true,
  },
  {
    id: "review-existing-work",
    title: "Review unfinished assigned work",
    reasonLabel: "Some existing school assignments remain incomplete",
    description: "Review the student's existing assignments with them before setting new work. Check whether they need clarification, an extension or a shorter initial task.",
    href: "/school-classroom",
    taskType: "general",
    assignable: false,
  },
  {
    id: "practice-check-in",
    title: "Complete a short return-to-practice check-in",
    reasonLabel: "No activity recorded in the past seven days",
    description: "Complete one short, course-relevant daily challenge and record what went well and where you need more practice. This follows up the absence of recorded platform activity, not a claim about independent study.",
    href: "/daily-challenge",
    taskType: "general",
    assignable: true,
  },
  {
    id: "academic-reasoning",
    title: "Strengthen explanation and justification",
    reasonLabel: "Develop the student's next academic reasoning step",
    description: "Revisit a challenging academic answer. State the assumptions, explain each inference and respond to an alternative explanation. Practise a new example before reviewing feedback with your teacher.",
    href: "/tutor#academic-coach",
    taskType: "general",
    assignable: true,
  },
  {
    id: "advanced-challenge",
    title: "Stretch with an unfamiliar interview problem",
    reasonLabel: "Recorded practice indicates readiness for additional challenge",
    description: "Attempt an unfamiliar, course-relevant Challenge-level interview question. Make your reasoning explicit, examine a counterexample and explain how you would revise an initial claim when challenged.",
    href: "/interview-room",
    taskType: "interview",
    assignable: true,
  },
] as const

export function interventionTemplate(id: unknown): InterventionTemplate | null {
  if (typeof id !== "string") return null
  return interventionTemplates.find(item => item.id === id) ?? null
}

export type RecommendedIntervention = InterventionTemplate & { evidence: string }
export function recommendTeacherInterventions(
  student: InterventionEvidence,
  limit = 4,
): RecommendedIntervention[] {
  const suggestions: { id: InterventionId; evidence: string }[] = []
  const hasBaseline = student.preparationScore !== null &&
    Number.isFinite(student.preparationScore) &&
    student.preparationScore >= 0 && student.preparationScore <= 100
  const tests = Number.isFinite(student.testsCompleted) ? Math.max(0,student.testsCompleted) : 0
  const accuracy = student.averageTestAccuracy
  const incomplete = Math.max(0,student.assignmentTotal-student.assignmentCompleted)

  if (!hasBaseline || student.interviewCount <= 0) {
    suggestions.push({id:"interview-baseline",evidence:!hasBaseline
      ? "No valid saved preparation score is available for this account."
      : "No completed interview is recorded in the school dashboard."})
  }
  if (tests > 0 && accuracy !== null && Number.isFinite(accuracy) && accuracy >= 0 && accuracy < 60) {
    suggestions.push({id:"exam-reasoning",evidence:`Average accuracy across ${tests} recorded practice test${tests === 1 ? "" : "s"} is ${Math.round(accuracy)}%.`})
  }
  if (incomplete > 0) {
    suggestions.push({id:"review-existing-work",evidence:`${incomplete} of ${student.assignmentTotal} assigned task${student.assignmentTotal === 1 ? "" : "s"} are not marked complete.`})
  }
  if (!student.activeThisWeek) {
    suggestions.push({id:"practice-check-in",evidence:"No saved activity was recorded within the past seven days. Usage tracking may be incomplete."})
  }
  if (hasBaseline && student.currentPriority?.label?.trim()) {
    suggestions.push({id:"academic-reasoning",evidence:"A next-step priority is recorded in the student's preparation summary."})
  }
  if (hasBaseline && student.preparationScore! >= 75 && tests > 0 && accuracy !== null && accuracy >= 70) {
    suggestions.push({id:"advanced-challenge",evidence:"The recorded preparation score and completed-test accuracy support offering a further challenge."})
  }
  if (!suggestions.length) {
    suggestions.push({id:"academic-reasoning",evidence:"A fresh explanation task offers a useful next practice opportunity; no specific concern is inferred."})
  }

  const safeLimit = Number.isFinite(limit) ? Math.max(0,Math.floor(limit)) : 4
  return suggestions.slice(0,safeLimit).flatMap(item => {
    const template = interventionTemplate(item.id)
    return template ? [{...template,evidence:item.evidence}] : []
  })
}

export function interventionQueue<T extends InterventionEvidence & {userId:string;displayName:string}>(
  students: T[],
  limit = 12,
): {student:T;recommendation:RecommendedIntervention}[] {
  const entries = students.flatMap(student => {
    const suggestion = recommendTeacherInterventions(student,5).find(item => item.assignable)
    return suggestion ? [{student,recommendation:suggestion}] : []
  })
  return entries.sort((a,b)=>{
    const urgency:Record<InterventionId,number>={
      "interview-baseline":0,"exam-reasoning":1,"practice-check-in":2,
      "academic-reasoning":3,"review-existing-work":4,"advanced-challenge":5,
    }
    return urgency[a.recommendation.id]-urgency[b.recommendation.id]
      || a.student.displayName.localeCompare(b.student.displayName,"en-GB")
  }).slice(0,Math.max(0,Math.floor(limit)))
}
