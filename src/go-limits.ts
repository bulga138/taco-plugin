/**
 * OpenCode Go / Zen subscription usage, read straight from the usage endpoint.
 * Optional: returns null (and the sidebar renders nothing) when no credential works.
 */
export interface GoWindow {
  percent: number
  resetsAt: string
}

export interface GoLimits {
  rolling: GoWindow
  weekly: GoWindow
  monthly: GoWindow
}

const ENDPOINT = 'https://opencode.ai/zen/go/v1/usage'
// The Go endpoint accepts the Zen key; the plain OpenCode key is the fallback.
const CREDENTIAL_ENV_VARS = ['OPENCODE_ZEN_API_KEY', 'OPENCODE_API_KEY'] as const
const CACHE_TTL_MS = 60_000

type Request = (credential: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>

const defaultRequest: Request = credential =>
  fetch(ENDPOINT, { headers: { authorization: `Bearer ${credential}` } })

let cached: { at: number; limits: GoLimits | null } | null = null

function toWindow(value: unknown): GoWindow | null {
  if (!value || typeof value !== 'object') return null
  const { percent, resetsAt } = value as { percent?: unknown; resetsAt?: unknown }
  if (typeof percent !== 'number' || typeof resetsAt !== 'string') return null
  return { percent, resetsAt }
}

export async function fetchGoLimits(
  env: Record<string, string | undefined> = process.env,
  request: Request = defaultRequest,
  now = Date.now()
): Promise<GoLimits | null> {
  if (cached && now - cached.at < CACHE_TTL_MS) return cached.limits

  for (const name of CREDENTIAL_ENV_VARS) {
    const credential = env[name]
    if (!credential) continue
    try {
      const response = await request(credential)
      if (!response.ok) continue
      const usage = ((await response.json()) as { usage?: Record<string, unknown> })?.usage
      const rolling = toWindow(usage?.rolling)
      const weekly = toWindow(usage?.weekly)
      const monthly = toWindow(usage?.monthly)
      if (!rolling || !weekly || !monthly) continue
      cached = { at: now, limits: { rolling, weekly, monthly } }
      return cached.limits
    } catch {
      // network or parse failure: try the next credential
    }
  }

  cached = { at: now, limits: null }
  return null
}

/** Test helper: forget the cached result. */
export function resetGoLimitsCache(): void {
  cached = null
}
