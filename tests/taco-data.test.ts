import { describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGatewaySnapshot } from '../src/taco-data.js'

function setupHome(files: Record<string, unknown>): string {
  const home = mkdtempSync(join(tmpdir(), 'taco-plugin-'))
  for (const [relative, content] of Object.entries(files)) {
    const path = join(home, relative)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, JSON.stringify(content))
  }
  return home
}

function localDate(now: number): string {
  const d = new Date(now)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const CONFIG = { gateway: { endpoint: 'https://gw.example/user/info' } }

const CACHE = {
  fetchedAt: 1000,
  ttlMinutes: 15,
  endpoint: 'https://gw.example/user/info',
  data: {
    totalSpend: 12.5,
    budgetLimit: 50,
    budgetResetAt: '2027-01-01T00:00:00Z',
    teamSpend: 3,
    teamBudgetLimit: 10,
    teamName: 'core',
    fetchedAt: 1000,
  },
}

describe('readGatewaySnapshot', () => {
  it('returns null when no gateway is configured', () => {
    const home = setupHome({})
    expect(readGatewaySnapshot(home, 2000)).toBeNull()
  })

  it('returns null when the cached endpoint no longer matches the config', () => {
    const home = setupHome({
      '.config/taco/config.json': { gateway: { endpoint: 'https://new.example' } },
      '.cache/taco/gateway-metrics.json': CACHE,
    })
    expect(readGatewaySnapshot(home, 2000)).toBeNull()
  })

  it('reads spend, budget and the current day snapshot', () => {
    const now = Date.UTC(2026, 11, 17, 12)
    const home = setupHome({
      '.config/taco/config.json': CONFIG,
      '.cache/taco/gateway-metrics.json': CACHE,
      [`.cache/taco/gateway-daily/${localDate(now)}.json`]: {
        version: 2,
        totalSpend: 1.25,
      },
    })
    expect(readGatewaySnapshot(home, now)).toEqual({
      totalSpend: 12.5,
      budgetLimit: 50,
      budgetResetAt: '2027-01-01T00:00:00Z',
      teamName: 'core',
      teamSpend: 3,
      teamBudgetLimit: 10,
      fetchedAt: 1000,
      ttlMinutes: 15,
      endpoint: 'https://gw.example/user/info',
      todaySpend: 1.25,
    })
  })

  it('ignores legacy version 1 daily snapshots', () => {
    const now = Date.UTC(2026, 11, 17, 12)
    const home = setupHome({
      '.config/taco/config.json': CONFIG,
      '.cache/taco/gateway-metrics.json': CACHE,
      [`.cache/taco/gateway-daily/${localDate(now)}.json`]: {
        version: 1,
        totalSpend: 99,
      },
    })
    expect(readGatewaySnapshot(home, now)?.todaySpend).toBeNull()
  })
})
