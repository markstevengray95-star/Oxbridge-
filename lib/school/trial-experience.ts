/**
 * Phase 29 school trial onboarding and accurate, privacy-conscious cohort reporting.
 *
 * Pure presentation logic; cohort access remains enforced by the existing
 * server-side school endpoints. No client-supplied student IDs are trusted.
 */
import {
  csvCell, cohortAssignmentSummary, studentSummary,
  type SchoolDetail, type SchoolStudent,
} from "./progress.ts"

export type TrialDetail = SchoolDetail & {
  cohort: { name: string; join_code?: string; course?: string | null }
}

export type TrialStep = {
  id: "cohort" | "students" | "assignment" | "review"
  title: string
  description: string
  complete: boolean
  link: string
}

export type TrialTemplate = {
  id: "baseline" | "paper" | "reflection"
  title: string
  description: string
  href: string
}

export const trialTemplates: readonly TrialTemplate[] = [
  {
    id: "baseline",
    title: "Trial 1 · Academic interview baseline",
    description: "Complete one course-relevant academic interview. Explain the reasons behind your answers, respond to at least one challenge and then review the feedback. Note one strength and one specific improvement.",
    href: "/reasoning-interview",
  },
  {
    id: "paper",
    title: "Trial 2 · Admissions-test practice",
    description: "Complete a subject-appropriate admissions-test practice activity. Review the explanations for incorrect answers, identify the topic or reasoning error and set a specific next-practice target.",
    href: "/full-papers",
  },
  {
    id: "reflection",
    title: "Trial 3 · Reflect and improve",
    description: "Return to an earlier difficult problem. Explain what you initially misunderstood, try a fresh example independently and record how your reasoning has improved. Include one remaining question for your teacher.",
    href: "/tutor#academic-coach",
  },
] as const

export function schoolTrialSteps(detail: TrialDetail | null, ownedCount: number, now = Date.now()): TrialStep[] {
  const cohortExists = ownedCount > 0 && detail !== null
  const studentsJoined = Boolean(detail?.students.length)
  const hasAssignment = Boolean(detail?.assignments.length)
  const completedTasks = detail ? cohortAssignmentSummary(detail, now).completed : 0
  return [
    {
      id: "cohort", title: "Create a cohort",
      description: "Create a group for your trial students and choose its subject focus.",
      complete: cohortExists, link: "#create-cohort",
    },
    {
      id: "students", title: "Invite students",
      description: "Share the cohort join code privately; students must sign in before joining.",
      complete: studentsJoined, link: "#trial-join-code",
    },
    {
      id: "assignment", title: "Set a first task",
      description: "Use a suggested baseline interview or select your own activity.",
      complete: hasAssignment, link: "#trial-assignments",
    },
    {
      id: "review", title: "Review first results",
      description: "See assignment completion and the preparation evidence available so far.",
      complete: completedTasks > 0, link: "/school-reports",
    },
  ]
}

export function schoolTrialInvitation(cohort: { name: string; join_code: string }) {
  // This deliberately contains no student's name or private performance data.
  return [
    "FELLOW · School preparation trial",
    "",
    "You have been invited to join the " + cohort.name + " preparation group.",
    "1. Sign in to FELLOW using your existing account or the login details provided by your school.",
    "2. Open https://fellow.orbitseducation.com/school-classroom",
    "3. Enter your cohort code: " + cohort.join_code,
    "4. Open your assigned activity, complete it and save any requested reflection.",
    "",
    "If you cannot access your account, contact your teacher. Please do not share the cohort code publicly.",
  ].join("\n")
}

function hasPreparationEvidence(student: SchoolStudent) {
  const score = Number(student.preparationScore)
  return Boolean(student.updatedAt && Number.isFinite(Date.parse(student.updatedAt)) &&
    Number.isFinite(score) && score >= 0 && score <= 100)
}

export function schoolReportSummary(detail: TrialDetail, now: number) {
  const rows = detail.students.map(student => studentSummary(detail, student, now))
  const known = rows.map(row => row.student).filter(hasPreparationEvidence)
  const assignment = cohortAssignmentSummary(detail, now)
  const overdue = rows.reduce((total, row) => total + row.overdue, 0)
  const dueSoon = rows.reduce((total, row) => total + row.dueSoon, 0)
  const interviewCount = detail.students.reduce((total, s) => total + (Number.isFinite(s.interviewCount) ? Math.max(0, s.interviewCount) : 0), 0)
  const paperCount = detail.students.reduce((total, s) => total + (Number.isFinite(s.fullPaperCount) ? Math.max(0, s.fullPaperCount) : 0), 0)
  const essayCount = detail.students.reduce((total, s) => total + (Number.isFinite(s.essayCount) ? Math.max(0, s.essayCount) : 0), 0)
  return {
    students: rows.length,
    knownPreparation: known.length,
    averagePreparation: known.length ? Math.round(known.reduce((total, student) => total + student.preparationScore, 0) / known.length) : null,
    interviews: interviewCount,
    papers: paperCount,
    essays: essayCount,
    assigned: assignment.assigned,
    completed: assignment.completed,
    completion: assignment.percent,
    overdue,
    dueSoon,
    rows,
  }
}

export function schoolReportCsv(detail: TrialDetail, now: number) {
  const summary = schoolReportSummary(detail, now)
  const rows: unknown[][] = [
    ["Student", "University", "Course", "Preparation score", "Evidence status", "Interviews", "Full papers", "Essays", "Assigned tasks", "Tasks complete", "Completion", "Overdue", "Due next 7 days", "Current priority", "Snapshot updated"],
    ...summary.rows.map(row => {
      const student = row.student
      const evidenced = hasPreparationEvidence(student)
      return [
        student.displayName, student.targetUniversity, student.targetCourse || detail.cohort.course,
        evidenced ? student.preparationScore : "",
        evidenced ? "Recorded" : "Not yet recorded",
        student.interviewCount, student.fullPaperCount, student.essayCount,
        row.tasks.length, row.completed, row.percent === null ? "" : row.percent + "%",
        row.overdue, row.dueSoon, student.priority?.label || "",
        evidenced ? student.updatedAt : "",
      ]
    }),
  ]
  // UTF-8 BOM plus spreadsheet-formula escaping protects imported student names,
  // cohort fields and feedback labels while preserving international characters.
  return "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n")
}
