# FELLOW Phase 31 — release-safety and pilot acceptance

**Started:** 2 December 2026. **Decision:** NOT YET APPROVED for a wider school/pupil launch. The checks below are mandatory acceptance criteria, not evidence that live audio, safeguarding or data-protection controls have been independently verified.

## Changes proposed in this phase
- Owner School Overview analytics: use an explicit private, no-store response for successes and failures. Continue to limit results to the authenticated school owner and owner-scoped cohorts/assignments.
- Treat an actual recorded 0% preparation score as valid evidence and distinguish it from missing or corrupt evidence. Display "Not recorded" rather than 0% for absent scores.
- Use the existing tested spreadsheet-formula-safe CSV cell encoder for the School Overview download. Do not export tutor transcripts or free-text reflections from this overview.
- Register deterministic regression checks in GitHub Verify and the Vercel prebuild.

## Newly discovered dependency blocker
The 2 December locked production-dependency audit flagged ws 8.21.0 with GHSA-37g9-w4hg-h9qr. The proposed manifest override and locked resolution pin ws 8.23.1 (fixed series). The patch is **not verified or released** until `npm ci --legacy-peer-deps`, `npm audit --omit=dev --audit-level=high`, full browser tests and Vercel preview pass on the same commit. Do not use `npm audit fix --force` without reviewing the broad dependency changes.

## Release gates
1. **Source/CI:** Verify app, Security audit, Browser E2E, npm production dependency audit and a type-aware Next.js build all succeed on the precise PR head.
2. **Preview:** Vercel preview is READY on the exact validated commit, then inspect desktop/mobile teacher, student and admin journeys.
3. **Privacy/security:** Confirm branch protection and required review checks; validate two separate schools with an authorised teacher, unlinked teacher, expired account and shared pupil. Test API denial and audit recording without using real pupil data.
4. **Voice:** Run human-controlled real-microphone sessions in both voice rooms (10, 25 and long-form), including denied microphone, interruptions, reconnect, saving, and transcript visibility. Mock WebSockets are not proof of Gemini reliability.
5. **School data:** Test fresh student-to-teacher assignment and end-to-end saved work, cross-device persistence, CSV export, student privacy export and account deletion. Missing activity must never be presented as confirmed inactivity.
6. **Operations:** Verify live domain, correct deploy SHA, account-email flow, logging without sensitive content, backup and isolated restore test, and rollback to known READY.
7. **Legal/safeguarding:** Complete controller details, DPIA and Children's Code sign-off, DPA and vendor terms, retention, named safeguarding escalation, and external security assessment before real pupil rollout.

## Security PR #83
The 7 October PR is still draft and unmerged. The 1 December main branch already contains owner-scoped analytics and a dedicated isolation test. Do not merge the old security branch wholesale over newer authentication, packages and CI. Review each remaining PR #83 change separately; port missing fixes onto the current main with tests or close the superseded PR once an independent security review confirms parity.

## Current known limits
- The main branch was observed without GitHub branch protection during this audit. Configure required PR/review and CI checks in GitHub's repository settings; this change is **not** made by these code commits.
- Existing automated voice browser tests use synthetic audio/WebSockets. Real Gemini audio quality and longer sessions are unverified.
- No live student accounts, school agreements, independent penetration testing, or backup restore exercise were used in this phase.
- Do not enable paid or real-pupil rollout solely because a Vercel deployment is READY.
