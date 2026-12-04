# FELLOW Phase 32 — stability and security release register

**Baseline:** Phase 31 merged via PR #139 on 4 December 2026 as commit `c8be8124011bc3e853604bbfab93a881f6a827ad` after three GitHub checks and an exact-SHA Vercel preview reported successful. A READY deployment is necessary but not evidence of safe pupil deployment.

## Scope of this security increment
1. Central AI request protection covers previously unbudgeted Gemini-backed PDF import, exam-question verification and targeted practice endpoints; reasoning-interview already had coverage.
2. Anonymous budget identity uses Vercel's platform-forwarded IP only on Vercel, never a caller-controlled user-agent or alternative proxy header. Missing/invalid identity falls back to a shared conservative bucket. Identity remains hashed with a server-side salt.
3. Provider error objects are no longer sent to production logs by the shared Orbits inbound-email webhook or the AI limiter.
4. A limited Content Security Policy adds `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests`, while retaining the existing framing and microphone headers. This does **not** claim a full script/style allowlist CSP.
5. GitHub verification, browser CI and Vercel builds use the committed lockfile with `npm ci`; Phase 32 regression checks run in verification and Vercel prebuild.
6. The repository ignores local .env credentials, dependencies, build output and browser traces by default. Existing Git history has not been independently scanned or rewritten.

## October security PR #83 reconciliation
- **Already present on main:** owner-filtered school cohort and assignment queries, explicit failure handling, private/no-store responses, tests for owner isolation and accurate completion. Do not overwrite this newer logic with the old PR.
- **Ported for review in Phase 32:** remaining AI route budgets, trustworthy anonymous identity, safer logging, basic CSP and locked installs.
- **Still separate and not proven:** CodeQL/static security history scanning, deeper authorisation tests, Supabase shared-project calendar migration impact, broader dependency/toolchain removal and an independent cross-product regression. PR #83 must not be blindly merged; retaining it as a draft is safer until full supersession review.
- The existing weekly production dependency audit passed at Phase 31. It does not cover all developmental build tooling or an independent penetration test.

## Required launch acceptance — operator/tester tasks
- [ ] Enable main-branch protection / ruleset in GitHub (required PR, required Verify app, Security audit and Browser E2E, no force-push); repository configuration is not modified by source commits.
- [ ] Review and reconcile PR #83; do not merge obsolete large-scale dependency changes.
- [ ] Run human real-microphone 10-minute, 25-minute and longer Gemini sessions on Windows and mobile; cover denied permissions, long pauses, poor connectivity, reconnect, transcript review and cross-device persistence.
- [ ] Use two isolated test-school organisations and disposable student + teacher logins to confirm cohort isolation, permission revocation, expiry, saved exams and interviews, audit records, export and deletion. No real pupil data required.
- [ ] Verify complete sign-in and password-reset emails, safeguarding escalation, owner-only analytics, real operator contact details, DPIA, Children's Code, school DPA and retention controls.
- [ ] Verify Supabase backups can restore to a separate environment without touching production and obtain an independent security assessment before wider rollout.

**Decision:** Phase 32 code and automated tests can be merged after green CI; broader school/under-18 launch remains NO-GO until independent human and governance checks are complete.

## Security follow-up — 4 December 2026
- Pinned audited fixes: cross-spawn 7.1.0 (Windows command injection), react-server-dom-webpack 19.2.9 (RSC remote code execution), Vite 8.3.3 (launch-editor related path), undici 7.30.1 (EventSource resource exhaustion). Updated React and React DOM to matching 19.2.9 versions, Rolldown to 1.2.11 and **all** optional native bindings to the same release.
- All tarball SRI digests were obtained from the official npm registry metadata, with signature-bearing registry package records. No dependency vulnerability was waived.
- Added a blocking high/critical audit for the **entire** dependency tree, retaining a non-blocking view of moderate advisories. Merge only after locked install, all three workflows and exact preview succeed.
- Branch protection remains unconfigured: GitHub reported `main.protected=false` and the connected integration returned 403 to the branch protection API. Needs manual repository settings access or a different authorized admin integration; source commits cannot enforce it.
- No claim of full PR #83 supersession, real-audio reliability, backup restoration, independent pen testing or Children's Code/DPIA sign-off.
