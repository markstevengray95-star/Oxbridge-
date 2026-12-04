/**
 * Rate-limit identity for unauthenticated AI callers.
 * Only use Vercel's forwarding identity on the Vercel platform.
 * Caller-supplied agents or alternate proxy headers must not change a budget.
 */
export async function anonymousAiActor(headers: Headers): Promise<string> {
  const forwarded = process.env.VERCEL === "1"
    ? headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? ""
    : ""
  // Invalid or unavailable platform identity shares a conservative bucket.
  const address = /^[0-9a-f:.]{3,45}$/i.test(forwarded) ? forwarded : "unidentified"
  const salt = process.env.AI_RATE_LIMIT_SALT || "scholarbridge-anonymous-rate-limit"
  const bytes = new TextEncoder().encode(`${salt}|${address}`)
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return "anon:" + Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("").slice(0, 32)
}
