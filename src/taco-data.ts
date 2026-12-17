import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Reads the gateway data TACO already fetched and cached, so the plugin stays a
 * thin display layer: no gateway client, no auth, no network.
 */
export interface GatewaySnapshot {
  totalSpend: number
  budgetLimit: number | null
  budgetResetAt: string | null
  teamName: string | null
  teamSpend: number | null
  teamBudgetLimit: number | null
  fetchedAt: number
  ttlMinutes: number
  endpoint: string
  todaySpend: number | null
  todayTokens: number | null
  todayRequests: number | null
}

interface LiveCacheEntry {
  fetchedAt: number
  ttlMinutes: number
  endpoint: string
  data: {
    totalSpend: number
    budgetLimit: number | null
    budgetResetAt: string | null
    teamSpend: number | null
    teamBudgetLimit: number | null
    teamName: string | null
    fetchedAt: number
  }
}

interface DailySnapshot {
  version?: number
  totalSpend?: number
  totalTokens?: number
  totalRequests?: number
}

export function tacoConfigPath(home = homedir()): string {
  return join(home, '.config', 'taco', 'config.json')
}

export function tacoCacheDir(home = homedir()): string {
  return join(home, '.cache', 'taco')
}

/** Files the sidebar depends on: config, live metrics and today's daily snapshot. */
export function tacoSnapshotPaths(home = homedir(), now = Date.now()): string[] {
  return [
    tacoConfigPath(home),
    join(tacoCacheDir(home), 'gateway-metrics.json'),
    join(tacoCacheDir(home), 'gateway-daily', `${localDate(now)}.json`),
  ]
}

function readJson<T>(path: string): T | null {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as T
  } catch {
    return null
  }
}

function localDate(now: number): string {
  const d = new Date(now)
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

export function readGatewaySnapshot(home = homedir(), now = Date.now()): GatewaySnapshot | null {
  const config = readJson<{ gateway?: { endpoint?: string } }>(tacoConfigPath(home))
  const endpoint = config?.gateway?.endpoint
  if (!endpoint) return null

  const entry = readJson<LiveCacheEntry>(join(tacoCacheDir(home), 'gateway-metrics.json'))
  // TACO invalidates its cache when the endpoint changes; mirror that here.
  if (!entry?.data || entry.endpoint !== endpoint) return null

  const daily = readJson<DailySnapshot>(
    join(tacoCacheDir(home), 'gateway-daily', `${localDate(now)}.json`)
  )

  return {
    totalSpend: entry.data.totalSpend,
    budgetLimit: entry.data.budgetLimit,
    budgetResetAt: entry.data.budgetResetAt,
    teamName: entry.data.teamName,
    teamSpend: entry.data.teamSpend,
    teamBudgetLimit: entry.data.teamBudgetLimit,
    fetchedAt: entry.data.fetchedAt ?? entry.fetchedAt,
    ttlMinutes: entry.ttlMinutes ?? 15,
    endpoint,
    todaySpend: daily?.version === 2 && typeof daily.totalSpend === 'number' ? daily.totalSpend : null,
    todayTokens:
      daily?.version === 2 && typeof daily.totalTokens === 'number' ? daily.totalTokens : null,
    todayRequests:
      daily?.version === 2 && typeof daily.totalRequests === 'number' ? daily.totalRequests : null,
  }
}

/** Sidebar lines that can be toggled; names follow the gateway key-info fields where they exist. */
export const FIELD_KEYS = ['spend', 'budget', 'team', 'today', 'tokens', 'reset', 'updated'] as const
export type FieldKey = (typeof FIELD_KEYS)[number]

const FIELD_ALIASES: Record<string, FieldKey> = {
  total_spend: 'spend',
  max_budget: 'budget',
  team_spend: 'team',
  total_tokens: 'tokens',
  budget_reset_at: 'reset',
}

function toFieldKeys(value: unknown): FieldKey[] | null {
  if (!Array.isArray(value)) return null
  const keys = new Set<FieldKey>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const key = (FIELD_KEYS as readonly string[]).includes(item)
      ? (item as FieldKey)
      : FIELD_ALIASES[item]
    if (key) keys.add(key)
  }
  return [...keys]
}

/**
 * Which lines to render, from the plugin options: `fields` picks, `hide` removes.
 * Example: ["@bulga138/taco-plugin", { "hide": ["team", "updated"] }]
 */
export function parseFields(options: unknown): Set<FieldKey> {
  const opts = (options ?? {}) as { fields?: unknown; hide?: unknown }
  const fields = toFieldKeys(opts.fields)
  if (fields) return new Set(fields)
  const all = new Set<FieldKey>(FIELD_KEYS)
  for (const key of toFieldKeys(opts.hide) ?? []) all.delete(key)
  return all
}
