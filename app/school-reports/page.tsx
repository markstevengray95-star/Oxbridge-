"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, Download, Loader2, Printer, School } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { schoolReportCsv, schoolReportSummary, type TrialDetail } from "@/lib/school/trial-experience"

type OwnedDetail=TrialDetail & {cohort:TrialDetail["cohort"]&{id:string}}
type SchoolResponse={owned:OwnedDetail[];error?:string}

export default function SchoolReportsPage(){
  const[data,setData]=useState<{owned:OwnedDetail[]}|null>(null)
  const[activeId,setActiveId]=useState("")
  const[loading,setLoading]=useState(true)
  const[error,setError]=useState("")

  useEffect(()=>{
    let live=true
    fetch("/api/school",{cache:"no-store"}).then(async response=>{
      const payload=await response.json() as SchoolResponse
      if(!response.ok)throw new Error(payload.error||"Could not load School data")
      if(!live)return
      setData({owned:payload.owned||[]})
      setActiveId(payload.owned?.[0]?.cohort.id||"")
    }).catch(cause=>{if(live)setError(cause instanceof Error?cause.message:"Could not load School data")})
      .finally(()=>{if(live)setLoading(false)})
    return()=>{live=false}
  },[])

  const active=data?.owned.find(item=>item.cohort.id===activeId)??data?.owned[0]
  const summary=useMemo(()=>active?schoolReportSummary(active,Date.now()):null,[active])

  function exportCsv(){
    if(!active)return
    const content=schoolReportCsv(active,Date.now())
    const url=URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}))
    const anchor=document.createElement("a")
    anchor.href=url
    anchor.download=(active.cohort.name.replace(/[^a-z0-9]+/gi,"-").replace(/^-+|-+$/g,"").toLowerCase()||"cohort")+"-report.csv"
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(()=>URL.revokeObjectURL(url),1000)
  }

  return <main className="fellow-ui min-h-screen text-[#172b3a]">
    <header className="border-b bg-white print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <Button asChild variant="ghost"><Link href="/school-dashboard"><ArrowLeft/>School Dashboard</Link></Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={!active}><Download/>Export CSV</Button>
          <Button onClick={()=>window.print()} disabled={!active}><Printer/>Print / Save PDF</Button>
        </div>
      </div>
    </header>

    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 print:max-w-none print:p-0">
      <section className="fellow-page-header">
        <Badge variant="outline"><School className="size-3.5"/>School reports</Badge>
        <h1 className="fellow-page-title mt-3">Cohort preparation report</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          A concise school-safe report using saved preparation summaries and assignment status.
          It does not expose private Tutor conversations or interview transcripts. A missing preparation score is not a zero.
        </p>
      </section>

      {loading ? <Card><CardContent className="flex items-center gap-2 p-6"><Loader2 className="animate-spin"/>Loading…</CardContent></Card>
      : error ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">{error}</div>
      : active&&summary ? <>
        <div className="flex flex-wrap gap-2 print:hidden">{data?.owned.map(item=>
          <Button key={item.cohort.id} variant={item.cohort.id===active.cohort.id?"default":"outline"} onClick={()=>setActiveId(item.cohort.id)}>{item.cohort.name}</Button>
        )}</div>

        <Card className="fellow-hero border-0 text-white print:rounded-none">
          <CardHeader>
            <CardTitle className="font-serif text-3xl">{active.cohort.name}</CardTitle>
            <CardDescription className="text-white/60">
              {active.cohort.course||"University preparation"} · Report generated {new Date().toLocaleDateString("en-GB")}
            </CardDescription>
          </CardHeader>
        </Card>

        <section aria-label="Cohort report summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ["Students",String(summary.students)],
            ["Average preparation",summary.averagePreparation===null?"Not recorded":summary.averagePreparation+"%"],
            ["Interviews",String(summary.interviews)],
            ["Full papers",String(summary.papers)],
            ["Task completion",summary.completion===null?"Not assigned":summary.completion+"%"],
          ].map(([label,value])=><Card key={label} className="shadow-none"><CardHeader><CardDescription>{label}</CardDescription><CardTitle className="font-serif text-2xl">{value}</CardTitle></CardHeader></Card>)}
        </section>

        <section aria-label="Report evidence and deadlines" className="rounded-xl border bg-white p-4 text-sm">
          <p><strong>Recorded preparation:</strong> {summary.knownPreparation} of {summary.students} students. Average excludes students without a valid saved preparation score.</p>
          <p className="mt-1"><strong>Assignments:</strong> {summary.completed} of {summary.assigned} eligible student-task assignments complete. Individual tasks count only for the student assigned.</p>
          <p className="mt-1"><strong>Follow-up:</strong> {summary.overdue} overdue task{summary.overdue===1?"":"s"}; {summary.dueSoon} due within seven days.</p>
          <p className="mt-2 text-xs text-slate-500">These are formative preparation indicators, not university admissions predictions. An assignment marked complete does not by itself verify academic quality.</p>
        </section>

        <Card className="shadow-none">
          <CardHeader><CardTitle className="font-serif text-2xl">Student overview</CardTitle><CardDescription>Completion and overdue counts respect individual assignments. Export the CSV for detailed figures.</CardDescription></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="p-2">Student</th><th className="p-2">Course / target</th><th className="p-2">Preparation</th><th className="p-2">Recorded activity</th><th className="p-2">Assignments</th><th className="p-2">Priority</th>
              </tr></thead>
              <tbody>{summary.rows.map(row=>{
                const student=row.student
                const evidenced=Boolean(student.updatedAt && Number.isFinite(Date.parse(student.updatedAt)) && Number.isFinite(student.preparationScore) && student.preparationScore>=0 && student.preparationScore<=100)
                return <tr key={student.userId} className="border-b last:border-0">
                  <td className="p-2 font-semibold">{student.displayName}</td>
                  <td className="p-2 text-xs">{student.targetUniversity||"—"} · {student.targetCourse||active.cohort.course||"Not set"}</td>
                  <td className="p-2">{evidenced?<div className="flex items-center gap-2"><Progress className="w-20" value={student.preparationScore}/><strong>{student.preparationScore}%</strong></div>:<span className="text-slate-500">Not recorded</span>}</td>
                  <td className="p-2 text-xs">{student.interviewCount} interviews · {student.fullPaperCount} papers · {student.essayCount} essays</td>
                  <td className="p-2">
                    <span>{row.tasks.length?row.completed+"/"+row.tasks.length+" complete":"No tasks"}</span>
                    {row.overdue>0&&<p className="mt-1 text-xs font-semibold text-amber-800">{row.overdue} overdue</p>}
                    {row.dueSoon>0&&<p className="text-xs text-slate-600">{row.dueSoon} due soon</p>}
                  </td>
                  <td className="p-2 text-xs">{student.priority?.label||"No recorded priority"}</td>
                </tr>
              })}{!summary.rows.length&&<tr><td colSpan={6} className="p-4 text-slate-500">No students have joined this cohort yet. Share its join code from the School Dashboard.</td></tr>}</tbody>
            </table>
          </CardContent>
        </Card>
      </> : <Card><CardHeader><CardTitle>No owned cohorts yet</CardTitle><CardDescription>Create a cohort in School Dashboard to generate a report. Linked teachers can view their assigned students in Teacher Dashboard.</CardDescription></CardHeader><CardContent><Button asChild variant="outline"><Link href="/teacher-dashboard">Teacher Dashboard</Link></Button></CardContent></Card>}
    </div>
  </main>
}
