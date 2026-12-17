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
  }
}
