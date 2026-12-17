import { beforeEach, describe, expect, it } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  authFileCredential,
  dbCredential,
  envCredentials,
  fetchGoLimits,
  resetGoLimitsCache,
} from '../src/go-limits'

const usage = {
  usage: {
    rolling: { status: 'ok', percent: 10, resetsAt: '2026-12-18T01:00:00.000Z' },
    weekly: { status: 'ok', percent: 20, resetsAt: '2026-12-21T00:00:00.000Z' },
    monthly: { status: 'ok', percent: 30, resetsAt: '2027-01-17T10:00:00.000Z' },
  },
}

const ok = async () => ({ ok: true, json: async () => usage })

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'taco-go-limits-'))
}

beforeEach(() => resetGoLimitsCache())

describe('envCredentials', () => {
  it('prefers the Zen key and skips unset vars', async () => {
    const sources = envCredentials({ OPENCODE_API_KEY: 'go' })
    expect(await sources[0]!()).toBeNull()
    expect(await sources[1]!()).toBe('go')
  })
})

describe('dbCredential (experimental)', () => {
  it('reads the active opencode-go key from the credential table', async () => {
    const path = join(tempDir(), 'opencode.db')
    const db = new Database(path)
    db.run('CREATE TABLE credential (integration_id TEXT, active INTEGER, value TEXT)')
    db.run(`INSERT INTO credential VALUES ('opencode-zen', 1, '{"type":"api","key":"zen-key"}')`)
    db.run(`INSERT INTO credential VALUES ('opencode-go', 1, '{"type":"api","key":"go-key"}')`)
    db.run(`INSERT INTO credential VALUES ('opencode-go', 0, '{"type":"api","key":"inactive"}')`)
    db.close()
    expect(await dbCredential(path)()).toBe('go-key')
  })

  it('returns null when the database is missing', async () => {
    expect(await dbCredential(join(tempDir(), 'nope.db'))()).toBeNull()
  })
})

describe('authFileCredential', () => {
  it('reads the key from auth.json', async () => {
    const path = join(tempDir(), 'auth.json')
    writeFileSync(path, JSON.stringify({ 'opencode-go': { type: 'api', key: 'file-key' } }))
    expect(await authFileCredential(path)()).toBe('file-key')
  })
})

describe('fetchGoLimits', () => {
  it('returns the three usage windows', async () => {
    const limits = await fetchGoLimits(envCredentials({ OPENCODE_ZEN_API_KEY: 'k' }), ok, 0)
    expect(limits).toEqual({
      rolling: { percent: 10, resetsAt: '2026-12-18T01:00:00.000Z' },
      weekly: { percent: 20, resetsAt: '2026-12-21T00:00:00.000Z' },
      monthly: { percent: 30, resetsAt: '2027-01-17T10:00:00.000Z' },
    })
  })

  it('falls back to the next credential when the first is rejected', async () => {
    const tried: string[] = []
    const limits = await fetchGoLimits(
      envCredentials({ OPENCODE_ZEN_API_KEY: 'zen', OPENCODE_API_KEY: 'go' }),
      async credential => {
        tried.push(credential)
        return { ok: credential === 'go', json: async () => usage }
      },
      0
    )
    expect(tried).toEqual(['zen', 'go'])
    expect(limits?.rolling.percent).toBe(10)
  })

  it('tries each distinct credential only once', async () => {
    let calls = 0
    await fetchGoLimits(
      [() => 'same', () => 'same'],
      async () => {
        calls++
        return { ok: false, json: async () => usage }
      },
      0
    )
    expect(calls).toBe(1)
  })

  it('returns null without any credential', async () => {
    expect(await fetchGoLimits([], ok, 0)).toBeNull()
  })

  it('caches the result for a minute', async () => {
    let calls = 0
    const request = async () => {
      calls++
      return { ok: true, json: async () => usage }
    }
    await fetchGoLimits(envCredentials({ OPENCODE_ZEN_API_KEY: 'k' }), request, 0)
    await fetchGoLimits(envCredentials({ OPENCODE_ZEN_API_KEY: 'k' }), request, 30_000)
    expect(calls).toBe(1)
  })
})
