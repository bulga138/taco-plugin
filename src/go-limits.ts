import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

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
const AUTH_PROVIDERS = ['opencode-go', 'opencode-zen', 'opencode'] as const
const CACHE_TTL_MS = 60_000
const CREDENTIAL_SQL =
  "SELECT value FROM credential WHERE integration_id IN ('opencode-go', 'opencode-zen') " +
  'AND active = 1 ORDER BY CASE integration_id WHEN \'opencode-go\' THEN 0 ELSE 1 END LIMIT 1'

export type CredentialSource = () => string | null | Promise<string | null>
type Request = (credential: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>

const defaultRequest: Request = credential =>
  fetch(ENDPOINT, { headers: { authorization: `Bearer ${credential}` } })

let cached: { at: number; limits: GoLimits | null } | null = null

export function envCredentials(
  env: Record<string, string | undefined> = process.env
): CredentialSource[] {
  return CREDENTIAL_ENV_VARS.map(name => () => env[name] ?? null)
}

/**
 * EXPERIMENTAL: OpenCode 2.x stores credentials added in its UI in the
 * `credential` table of its SQLite database. That schema is internal and may
 * change in any release; this only reads it, and silently gives up on errors.
 */
export function dbCredential(dbPath: string): CredentialSource {
  return async () => {
    if (!existsSync(dbPath)) return null
    try {
      const db = await openReadonly(dbPath)
      try {
        const statement = db.query ? db.query(CREDENTIAL_SQL) : db.prepare!(CREDENTIAL_SQL)
        const row = statement.get() as { value?: unknown } | undefined
        return typeof row?.value === 'string' ? parseCredentialValue(row.value) : null
      } finally {
        db.close?.()
      }
    } catch {
      return null
    }
  }
}

/** Fallback for the plain auth.json store used by older OpenCode versions. */
export function authFileCredential(authPath: string): CredentialSource {
  return () => {
    if (!existsSync(authPath)) return null
    try {
      const auth = JSON.parse(readFileSync(authPath, 'utf-8')) as Record<string, { key?: unknown }>
      for (const provider of AUTH_PROVIDERS) {
        const key = auth[provider]?.key
        if (typeof key === 'string' && key) return key
      }
    } catch {
      // malformed file: no credential
    }
    return null
  }
}

/** Env vars first, then the OpenCode DB (experimental), then auth.json. */
export function defaultCredentials(
  home = homedir(),
  env: Record<string, string | undefined> = process.env
): CredentialSource[] {
  const dataDir =
    env.OPENCODE_DATA_DIR ?? join(env.XDG_DATA_HOME ?? join(home, '.local', 'share'), 'opencode')
  return [
    ...envCredentials(env),
    dbCredential(join(dataDir, 'opencode.db')),
    authFileCredential(join(dataDir, 'auth.json')),
  ]
}

function parseCredentialValue(value: string): string | null {
  try {
    const parsed = JSON.parse(value) as { key?: unknown }
    return typeof parsed.key === 'string' ? parsed.key : null
  } catch {
    return value || null
  }
}

interface SqliteDriver {
  query?: (sql: string) => { get(): unknown }
  prepare?: (sql: string) => { get(): unknown }
  close?: () => void
}

async function openReadonly(path: string): Promise<SqliteDriver> {
  if (typeof Bun !== 'undefined') {
    const { Database } = await import('bun:sqlite')
    return new Database(path, { readonly: true }) as unknown as SqliteDriver
  }
  // node:sqlite is built in since Node 22.5; the computed specifier keeps
  // bundlers from resolving a module that only exists in Node.
  const specifier = 'node:sqlite'
  const { DatabaseSync } = (await import(specifier)) as {
    DatabaseSync: new (path: string, options: object) => SqliteDriver
  }
  return new DatabaseSync(path, { readOnly: true })
}

function toWindow(value: unknown): GoWindow | null {
  if (!value || typeof value !== 'object') return null
  const { percent, resetsAt } = value as { percent?: unknown; resetsAt?: unknown }
  if (typeof percent !== 'number' || typeof resetsAt !== 'string') return null
  return { percent, resetsAt }
}

export async function fetchGoLimits(
  sources: CredentialSource[] = defaultCredentials(),
  request: Request = defaultRequest,
  now = Date.now()
): Promise<GoLimits | null> {
  if (cached && now - cached.at < CACHE_TTL_MS) return cached.limits

  const tried = new Set<string>()
  for (const source of sources) {
    let credential: string | null
    try {
      credential = await source()
    } catch {
      continue
    }
    if (!credential || tried.has(credential)) continue
    tried.add(credential)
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
