import { expect, test } from "@playwright/test"

async function expectAuthenticatedShell(page) {
  // This localhost CI fixture sets a server-only practice cookie, not a real
  // Supabase browser session. The Supabase-aware global navigation is therefore
  // covered by separate role-based tests, not by this synthetic login fixture.
  await expect(page.getByRole("main").first()).toBeVisible()
  await expect(page.getByLabel("Email")).toHaveCount(0)
}

async function expectProtectedAccess(page, pathname) {
  await expect(page).toHaveURL(new RegExp(`${pathname.replace("/", "\\/")}$`))
  await expect(page.getByLabel("Email")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0)
}

async function signInPractice(page) {
  const username = process.env.E2E_TEST_USERNAME
  const password = process.env.E2E_TEST_PASSWORD
  expect(username).toBeTruthy()
  expect(password?.length || 0).toBeGreaterThanOrEqual(16)
  await page.goto("/practice-login?next=/student-home")
  await page.getByLabel("Username").fill(username)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Start practising" }).click()
  await page.waitForURL(/\/student-home$/)
}

test.describe("public launch surfaces", () => {
  test("legal, support, status, indexing and recovery routes are public and working", async ({ page, request }) => {
    const publicPages = ["/privacy", "/terms", "/cookies", "/privacy-centre", "/safeguarding", "/support", "/status"]

    for (const pathname of publicPages) {
      const response = await page.goto(pathname)
      expect(response?.ok(), `${pathname} should return a successful response`).toBe(true)
      await expect(page).toHaveURL(new RegExp(`${pathname.replaceAll("/", "\\/")}$`))
      await expect(page.locator("main").first()).toBeVisible()
      await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0)
    }

    await expect(page.getByText(/Fellow web application is responding/i)).toBeVisible({ timeout: 10_000 })

    const health = await request.get("/api/health")
    expect(health.ok()).toBe(true)
    expect((await health.json()).status).toBe("ok")
    expect(health.headers()["cache-control"] || "").toMatch(/no-store/i)

    const socialImage = await request.get("/opengraph-image")
    expect(socialImage.ok()).toBe(true)
    expect(socialImage.headers()["content-type"] || "").toMatch(/image\/png/i)

    const robots = await request.get("/robots.txt")
    expect(robots.ok()).toBe(true)
    const robotsText = await robots.text()
    expect(robotsText).toContain("Disallow: /admin/")
    expect(robotsText).toContain("Sitemap:")

    const sitemap = await request.get("/sitemap.xml")
    expect(sitemap.ok()).toBe(true)
    const sitemapText = await sitemap.text()
    expect(sitemapText).toContain("/privacy")
    expect(sitemapText).toContain("/support")
    expect(sitemapText).toContain("/status")

    const missingPath = "/launch-check-page-that-does-not-exist"
    const loggedOutMissing = await request.get(missingPath, { maxRedirects: 0 })
    expect([307, 308]).toContain(loggedOutMissing.status())
    expect(loggedOutMissing.headers().location || "").toMatch(/\/login\?next=/)

    await signInPractice(page)
    const missing = await page.goto(missingPath)
    expect(missing?.status()).toBe(404)
    await expect(page.getByText("404 · Page not found")).toBeVisible()
    await expect(page.getByRole("main").getByRole("link", { name: "Support" })).toBeVisible()
  })
})

test.describe("public and protected navigation", () => {
  test("login and practice login render without browser errors", async ({ page }) => {
    const errors = []
    page.on("pageerror", error => errors.push(error.message))

    await page.goto("/login")
    await expect(page.getByLabel("Email")).toBeVisible()
    await expect(page.getByLabel("Password")).toBeVisible()
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
    await expect(page.getByRole("link", { name: /practice username/i })).toBeVisible()

    await page.goto("/practice-login")
    await expect(page.getByLabel("Username")).toBeVisible()
    await expect(page.getByLabel("Password")).toBeVisible()
    await expect(page.getByRole("button", { name: "Start practising" })).toBeVisible()
    expect(errors).toEqual([])
  })

  test("protected student route redirects to working sign in when logged out", async ({ page }) => {
    await page.goto("/student-home")
    await expect(page).toHaveURL(/\/login\?next=(%2F|\/)student-home/)
    await expect(page.getByLabel("Email")).toBeVisible()
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
  })

  test("protected school route redirects to sign in when logged out", async ({ page }) => {
    await page.goto("/school-dashboard")
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByLabel("Email")).toBeVisible()
  })

  test("mobile sign-in stays inside the viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/login")
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth)
    const viewportWidth = await page.evaluate(() => window.innerWidth)
    expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 1)
  })
})

test.describe("authenticated CI practice smoke", () => {
  test("practice sign in opens protected routes and persists the session", async ({ page, context }) => {
    await signInPractice(page)
    await expectAuthenticatedShell(page)

    await expect.poll(async () => {
      const cookies = await context.cookies()
      return cookies.some(cookie => cookie.name === "__sb_e2e_session" && cookie.httpOnly)
    }, { timeout: 5000 }).toBe(true)

    await page.goto("/tutor")
    await expectProtectedAccess(page, "/tutor")

    const secondPage = await context.newPage()
    await secondPage.goto("/student-home")
    await expectProtectedAccess(secondPage, "/student-home")
    await secondPage.close()

    await context.clearCookies()
    await page.goto("/student-home")
    await expect(page).toHaveURL(/\/login\?next=(%2F|\/)student-home/)
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
  })

  test("student preparation surfaces render and preserve real working state", async ({ page }) => {
    await signInPractice(page)

    await page.goto("/interviews")
    await expectProtectedAccess(page, "/interviews")
    await expect(page.getByRole("heading", { name: /start an academic interview/i })).toBeVisible()
    await expect(page.getByRole("radio", { name: /written academic interview/i })).toBeVisible()
    await expect(page.getByRole("radio", { name: /live voice interview/i })).toBeVisible()
    await expect(page.getByRole("link", { name: /continue to interview/i })).toBeVisible()

    await page.goto("/essay-tutor")
    await expectProtectedAccess(page, "/essay-tutor")
    await expect(page.getByRole("heading", { name: "Essay analysis", exact: true })).toBeVisible()
    const essayDraft = page.getByLabel("Your draft")
    const draftText = "A strong answer should define its assumptions, compare competing explanations, test the quality of the evidence, and respond directly to the strongest counterargument before reaching a proportionate conclusion."
    await essayDraft.fill(draftText)
    await expect(essayDraft).toHaveValue(draftText)
    await expect(page.getByText(/words ·/)).toBeVisible()

    await page.goto("/written-work-defence")
    await expectProtectedAccess(page, "/written-work-defence")
    await expect(page.getByRole("heading", { name: /know what you wrote well enough to be challenged on it/i })).toBeVisible()
    await page.getByPlaceholder(/limits of nuclear fusion/i).fill("E2E written work")
    const writtenWork = page.getByPlaceholder(/paste the written work here/i)
    const defenceText = "This argument begins from a clearly stated claim and then tests it against evidence. It explains why the evidence matters, identifies a plausible limitation, considers an alternative interpretation, and reaches a conclusion that is no stronger than the evidence allows."
    await writtenWork.fill(defenceText)
    await expect(writtenWork).toHaveValue(defenceText)
    await expect(page.getByRole("button", { name: "Build defence" })).toBeEnabled()
  })

  test("interview quick starts preserve the chosen course and keep advanced modes accessible", async ({ page }) => {
    await signInPractice(page)
    await page.goto("/study/interviews")
    await expect(page.getByRole("heading", { name: /start an academic interview/i })).toBeVisible()

    const warmup = page.getByRole("link", { name: /10-minute written warm-up/i })
    const voice = page.getByRole("link", { name: /10-minute voice practice/i })
    const mock = page.getByRole("link", { name: /25-minute timed mock/i })
    await expect(warmup).toBeVisible()
    await expect(voice).toBeVisible()
    await expect(mock).toBeVisible()

    const writtenUrl = new URL(await warmup.getAttribute("href"), "http://127.0.0.1:3000")
    const voiceUrl = new URL(await voice.getAttribute("href"), "http://127.0.0.1:3000")
    const mockUrl = new URL(await mock.getAttribute("href"), "http://127.0.0.1:3000")
    expect(writtenUrl.pathname).toBe("/reasoning-interview")
    expect(writtenUrl.searchParams.get("mock")).toBe("10")
    expect(voiceUrl.pathname).toBe("/gemini-live-next")
    expect(voiceUrl.searchParams.get("mock")).toBe("10")
    expect(mockUrl.searchParams.get("mock")).toBe("25")
    expect(new Set([writtenUrl.searchParams.get("course"), voiceUrl.searchParams.get("course"), mockUrl.searchParams.get("course")]).size).toBe(1)

    await expect(page.getByRole("radio", { name: /written academic interview/i })).toBeVisible()
    await expect(page.getByRole("radio", { name: /live voice interview/i })).toBeVisible()
    await page.getByText("Advanced formats: panel and timed mocks").click()
    await expect(page.getByRole("radio", { name: /two-academic panel/i })).toBeVisible()
    await expect(page.getByRole("radio", { name: /timed mock interview/i })).toBeVisible()
  })

  test("teacher trial checklist, editable starter task and report render safely with mocked owned cohort", async ({ page }) => {
    await signInPractice(page)
    const cohort = {
      id: "cohort-fixture",name: "Year 12 applicants",course: "Physics",join_code: "SCHOOL12",
      created_at: "2026-11-30T12:00:00Z",
    }
    const owned = [{
      cohort,
      students: [
        {userId:"alice",displayName:"Alice",targetCourse:"Physics",targetUniversity:"Oxford",preparationScore:62,updatedAt:"2026-11-30T12:00:00Z",interviewCount:1,fullPaperCount:0,essayCount:0},
        {userId:"bob",displayName:"Bob",targetCourse:"Physics",targetUniversity:"Cambridge",preparationScore:0,updatedAt:null,interviewCount:0,fullPaperCount:0,essayCount:0},
      ],
      assignments: [
        {id:"group-task",title:"Practice interview",description:"Reason through an unfamiliar problem",href:"/reasoning-interview",created_at:"2026-11-30T12:00:00Z"},
        {id:"alice-only",title:"Targeted follow-up",description:"Independent transfer problem",href:"/tutor",created_at:"2026-11-30T12:00:00Z",target_user_id:"alice"},
      ],
      progress: [
        {assignment_id:"group-task",user_id:"alice",status:"completed"},
        {assignment_id:"alice-only",user_id:"alice",status:"completed"},
        {assignment_id:"alice-only",user_id:"bob",status:"completed"},
      ],
    }]
    let posts=0
    await page.route("**/api/school", async route => {
      if(route.request().method()!=="GET"){
        posts++
        return route.fulfill({status:403,contentType:"application/json",body:JSON.stringify({error:"Mock denies writes"})})
      }
      return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({tier:"school",owned,joined:[]})})
    })
    await page.goto("/school-dashboard")
    await expect(page.getByRole("heading",{name:"Your school trial, step by step"})).toBeVisible()
    await expect(page.getByText("SCHOOL12")).toBeVisible()
    await expect(page.getByRole("button",{name:"Copy invitation"})).toBeVisible()
    await page.getByRole("button",{name:/Choose a starter task/}).click()
    await expect(page.locator("#trial-assignments")).toHaveAttribute("open","")
    await page.getByRole("button",{name:/Trial 1 · Academic interview baseline/}).click()
    await expect(page.getByPlaceholder("Assignment title")).toHaveValue("Trial 1 · Academic interview baseline")
    await expect(page.getByPlaceholder("What should students focus on?")).toHaveValue(/reason/)
    expect(posts).toBe(0)

    await page.goto("/school-reports")
    await expect(page.getByRole("heading",{name:"Cohort preparation report"})).toBeVisible()
    await expect(page.getByText("62%",{exact:true}).first()).toBeVisible()
    await expect(page.getByText("2 of 3 eligible student-task assignments complete.")).toBeVisible()
    await expect(page.getByText("Not recorded")).toBeVisible()
    expect(posts).toBe(0)
  })

  test("teacher recommendations select a linked student's intervention without silent creation", async ({ page, request }) => {
    await signInPractice(page)
    const studentId="11111111-1111-4111-8111-111111111111"
    const cohortId="22222222-2222-4222-8222-222222222222"
    const submissions=[]
    const progress={
      organization:{name:"Trial school",role:"teacher"},
      summary:{assigned:1,activeThisWeek:0,averagePreparation:null,needsFollowUp:1,testsCompleted:0},
      telemetryStatus:"Recorded platform activity may be incomplete.",
      students:[{
        userId:studentId,displayName:"Ava",targetCourse:"Physics",targetUniversity:"Oxford",
        applicationYear:2027,preparationScore:null,interviewCount:0,fullPaperCount:0,
        essayCount:0,testsCompleted:0,averageTestAccuracy:null,
        assignmentCompleted:0,assignmentTotal:0,assignmentPercent:null,
        currentPriority:null,strongestArea:null,lastActiveAt:null,activeThisWeek:false,
        recordedActiveSeconds:0,usageSessions:0,
        eligibleCohorts:[{id:cohortId,name:"Year 12 Physics"}],
      }],
    }
    await page.route("**/api/teacher/progress",route=>route.fulfill({
      status:200,contentType:"application/json",body:JSON.stringify(progress),
    }))
    await page.route("**/api/teacher/interventions",async route=>{
      submissions.push(JSON.parse(route.request().postData()||"{}"))
      await route.fulfill({status:403,contentType:"application/json",body:JSON.stringify({error:"Intervention not authorised for this test account."})})
    })
    await page.goto("/teacher-dashboard")
    await expect(page.getByRole("heading",{name:"Your students' preparation progress"})).toBeVisible()
    await expect(page.getByLabel("Recommended teacher follow-up queue")).toBeVisible()
    await expect(page.getByText("No valid saved preparation score is available for this account.")).toBeVisible()
    await expect(page.getByRole("combobox",{name:"Assign within cohort"})).toHaveValue(cohortId)
    expect(submissions).toHaveLength(0)
    await page.getByRole("button",{name:"Assign selected intervention"}).click()
    await expect(page.locator("#teacher-interventions [role=alert]")).toContainText("not authorised")
    expect(submissions).toHaveLength(1)
    expect(submissions[0]).toEqual({
      studentId,cohortId,interventionId:"interview-baseline",dueAt:null,
    })

    // A synthetic practice cookie does not create a Supabase staff identity.
    // Browser route mocks must never be mistaken for real write access.
    const realWrite=await request.post("/api/teacher/interventions",{data:{
      studentId,cohortId,interventionId:"interview-baseline",
    }})
    expect(realWrite.status()).toBe(401)
  })

  test("practice access reaches Pro preparation but cannot cross School or admin boundaries", async ({ page, context }) => {
    await signInPractice(page)

    await page.goto("/full-papers")
    await expectProtectedAccess(page, "/full-papers")

    // Free access intentionally exposes the school page shell. The School API
    // must still reject this synthetic session, which is not a Supabase identity.
    const schoolGate = await context.request.get("/api/school")
    expect(schoolGate.status()).toBe(401)
    expect((await schoolGate.json()).error).toMatch(/sign in required/i)

    const adminGate = await context.request.get("/admin", { maxRedirects: 0 })
    expect([307, 308]).toContain(adminGate.status())
    const adminLocation = adminGate.headers().location || ""
    expect(adminLocation).toMatch(/\/admin\/login\?.*error=not-authorized/)

    const schoolApi = await page.evaluate(async () => {
      const response = await fetch('/api/school', { credentials: 'include' })
      return { status: response.status, body: await response.json().catch(() => ({})) }
    })
    expect(schoolApi.status).toBe(401)
    expect(schoolApi.body?.error).toMatch(/sign in required/i)
  })
})