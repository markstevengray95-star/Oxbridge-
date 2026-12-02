import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { averageRecordedPreparation, recordedPreparationScore } from "../lib/school/analytics-evidence.ts"
import { csvCell } from "../lib/school/progress.ts"

const read = relative => readFileSync(new URL("../" + relative, import.meta.url), "utf8")

test("only genuinely recorded 0–100% numbers count as academic evidence", () => {
  assert.equal(recordedPreparationScore(0), 0)
  assert.equal(recordedPreparationScore(100), 100)
  assert.equal(recordedPreparationScore(68.6), 69)
  for (const bad of [null, undefined, "", "0", NaN, Infinity, -1, 101, {}, []])
    assert.equal(recordedPreparationScore(bad), null)
  assert.equal(averageRecordedPreparation([0, 50, null]), 25)
  assert.equal(averageRecordedPreparation([0]), 0)
  assert.equal(averageRecordedPreparation([null, null]), null)
  assert.equal(averageRecordedPreparation([null, 75, 150, -1]), 75)
})

test("production WebSocket client pins the patched ws release in manifest and lockfile", () => {
  const manifest = JSON.parse(read("package.json"))
  const lock = JSON.parse(read("package-lock.json"))
  assert.equal(manifest.overrides.ws, "8.23.1")
  assert.equal(lock.packages["node_modules/ws"].version, "8.23.1")
  assert.match(lock.packages["node_modules/ws"].integrity, /^sha512-/)
})

test("analytics returns private no-store responses on success and every denial", () => {
  const route = read("app/api/school/analytics/route.ts")
  assert.match(route, /dynamic = "force-dynamic"/)
  assert.match(route, /const privateJson =/)
  assert.match(route, /"Cache-Control": "private, no-store"/)
  assert.match(route, /NextResponse\.json\(body, \{ status, headers:/)
  assert.doesNotMatch(route, /return NextResponse\.json\(/)
  assert.match(route, /if \(!userId\) return privateJson\(\{ error: "Sign in required" \}, 401\)/)
  assert.match(route, /if \(!organization\) return privateJson\(\{ error: "School owner access required" \}, 403\)/)
  assert.match(route, /recordedPreparationScore\(snapshot.preparationScore\)/)
  assert.match(route, /averageRecordedPreparation\(memberRows\.map/)
})

test("school overview distinguishes missing evidence from a genuine 0%", () => {
  const page = read("app/school-overview/page.tsx")
  assert.match(page, /preparationScore: number \| null/)
  assert.match(page, /averagePreparation: number \| null/)
  assert.match(page, /data\.summary\.averagePreparation === null \? "Not recorded"/)
  assert.match(page, /member\.preparationScore === null \? "Not recorded"/)
  assert.match(page, /selected\.preparationScore === null \? "Not recorded"/)
})

test("owner CSV export uses tested formula-safe escaping for every cell", () => {
  const page = read("app/school-overview/page.tsx")
  assert.match(page, /import \{ csvCell \} from "@\/lib\/school\/progress"/)
  assert.match(page, /row\.map\(csvCell\)/)
  assert.doesNotMatch(page, /csvEscape/)
  for (const formula of ["=HYPERLINK(A1)", "+SUM(1,2)", "-2+3", "@cmd", " \t=1+2"]) {
    const escaped = csvCell(formula)
    assert.match(escaped, /^"'/)
    assert.ok(escaped.includes(formula))
  }
  assert.equal(csvCell("quoted \"value\""), '"quoted ""value"""')
})
