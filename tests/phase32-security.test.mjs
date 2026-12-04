import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { anonymousAiActor } from "../lib/ai/guard-identity.ts"

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8")

test("anonymous AI budgeting uses only trusted Vercel IP identity", async () => {
  const original = process.env.VERCEL
  const originalSalt = process.env.AI_RATE_LIMIT_SALT
  try {
    process.env.VERCEL = "1"
    process.env.AI_RATE_LIMIT_SALT = "test-only-identity-salt"
    const base = { "x-vercel-forwarded-for": "203.0.113.9" }
    const first = await anonymousAiActor(new Headers({ ...base, "user-agent": "one", "x-forwarded-for": "1.1.1.1" }))
    const forged = await anonymousAiActor(new Headers({ ...base, "user-agent": "another", "x-forwarded-for": "6.6.6.6", "x-real-ip": "4.4.4.4", "cf-connecting-ip": "3.3.3.3" }))
    assert.equal(first, forged)
    assert.match(first, /^anon:[0-9a-f]{32}$/)
    assert.notEqual(first, await anonymousAiActor(new Headers({ "x-vercel-forwarded-for": "203.0.113.10" })))
    assert.equal(await anonymousAiActor(new Headers({ "x-vercel-forwarded-for": "invalid-not-an-ip" })),
      await anonymousAiActor(new Headers()))
    delete process.env.VERCEL
    const local = await anonymousAiActor(new Headers({ "x-vercel-forwarded-for": "203.0.113.9" }))
    const localForged = await anonymousAiActor(new Headers({ "x-forwarded-for": "8.8.8.8", "user-agent": "spoof" }))
    assert.equal(local, localForged)
  } finally {
    if (original === undefined) delete process.env.VERCEL
    else process.env.VERCEL = original
    if (originalSalt === undefined) delete process.env.AI_RATE_LIMIT_SALT
    else process.env.AI_RATE_LIMIT_SALT = originalSalt
  }
})

test("all known Gemini document, question and practice routes have request budgets", () => {
  const guard = read("lib/ai/request-guard.ts")
  const proxy = read("lib/supabase/proxy.ts")
  for (const endpoint of [
    "/api/reasoning-interview-turn",
    "/api/extract-written-work",
    "/api/question-verify",
    "/api/targeted-practice",
  ]) assert.ok(guard.includes(`"${endpoint}"`), endpoint)
  assert.match(proxy, /guardAiRequest\(\{pathname,headers:request\.headers,userId,tier:aiTier\}\)/)
  assert.doesNotMatch(guard, /message: error\.message/)
})

test("inbound email webhook verifies signed events but never logs provider exception objects", () => {
  const source = read("app/api/orbits-email/inbound/route.ts")
  assert.match(source, /resend\.webhooks\.verify\(/)
  assert.match(source, /svix-signature/)
  assert.match(source, /Unable to retrieve inbound email"\)/)
  assert.match(source, /Orbits inbound email webhook failed"\)/)
  assert.doesNotMatch(source, /console\.error\([^\n]*receiveError/)
  assert.doesNotMatch(source, /console\.error\([^\n]*, error\)/)
})

test("baseline security headers mitigate framing and plugin embedding without restricting AI media", () => {
  const config = read("next.config.ts")
  assert.match(config, /Content-Security-Policy/)
  assert.match(config, /frame-ancestors 'none'/)
  assert.match(config, /object-src 'none'/)
  assert.match(config, /base-uri 'self'/)
  assert.match(config, /X-Frame-Options/)
  assert.match(config, /microphone=\(self\)/)
  assert.doesNotMatch(config, /script-src 'none'/)
})

test("verification and browser jobs use deterministic locked installs", () => {
  const verify = read(".github/workflows/verify.yml")
  const browser = read(".github/workflows/e2e-browser.yml")
  assert.match(verify, /run: npm ci --legacy-peer-deps/)
  assert.match(browser, /run: npm ci --legacy-peer-deps/)
  const vercel = JSON.parse(read("vercel.json"))
  assert.equal(vercel.installCommand, "npm ci --legacy-peer-deps")
  assert.doesNotMatch(verify, /run: npm install --legacy-peer-deps/)
  assert.match(verify, /npm run test:phase32-security/)
  assert.match(read("package.json"), /"test:phase32-security"/)
})

test("repository ignores local credentials, temporary build files and browser artifacts", () => {
  const ignore = read(".gitignore")
  for (const rule of [".env*", "!.env.example", "node_modules/", ".next/", ".vercel/", "test-results/", "playwright-report/"]) {
    assert.ok(ignore.split(/\r?\n/).includes(rule), `Missing ignore rule ${rule}`)
  }
})
