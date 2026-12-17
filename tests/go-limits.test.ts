import { beforeEach, describe, expect, it } from 'bun:test'
import { fetchGoLimits, resetGoLimitsCache } from '../src/go-limits'

const usage = {
  usage: {
    rolling: { status: 'ok', percent: 10, resetsAt: '2026-12-18T01:00:00.000Z' },
    weekly: { status: 'ok', percent: 20, resetsAt: '2026-12-21T00:00:00.000Z' },
    monthly: { status: 'ok', percent: 30, resetsAt: '2027-01-17T10:00:00.000Z' },
  },
}

const ok = async () => ({ ok: true, json: async () => usage })

beforeEach(() => resetGoLimitsCache())

describe('fetchGoLimits', () => {
  it('returns the three usage windows', async () => {
    const limits = await fetchGoLimits({ OPENCODE_ZEN_API_KEY: 'k' }, ok, 0)
    expect(limits).toEqual({
      rolling: { percent: 10, resetsAt: '2026-12-18T01:00:00.000Z' },
      weekly: { percent: 20, resetsAt: '2026-12-21T00:00:00.000Z' },
      monthly: { percent: 30, resetsAt: '2027-01-17T10:00:00.000Z' },
    })
  })

  it('falls back to the next credential when the first is rejected', async () => {
    const tried: string[] = []
    const limits = await fetchGoLimits(
      { OPENCODE_ZEN_API_KEY: 'zen', OPENCODE_API_KEY: 'go' },
      async credential => {
        tried.push(credential)
        return { ok: credential === 'go', json: async () => usage }
      },
      0
    )
    expect(tried).toEqual(['zen', 'go'])
    expect(limits?.rolling.percent).toBe(10)
  })

  it('returns null without any credential', async () => {
    expect(await fetchGoLimits({}, ok, 0)).toBeNull()
  })

  it('caches the result for a minute', async () => {
    let calls = 0
    const request = async () => {
      calls++
      return { ok: true, json: async () => usage }
    }
    await fetchGoLimits({ OPENCODE_ZEN_API_KEY: 'k' }, request, 0)
    await fetchGoLimits({ OPENCODE_ZEN_API_KEY: 'k' }, request, 30_000)
    expect(calls).toBe(1)
  })
})
