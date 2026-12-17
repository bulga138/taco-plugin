import { Plugin } from '@opencode/plugin/tui'
import { createSignal } from 'solid-js'
import { unwatchFile, watchFile } from 'node:fs'
import { readGatewaySnapshot, parseFields, tacoSnapshotPaths, type FieldKey, type GatewaySnapshot } from './taco-data'
import { fetchGoLimits, type GoLimits } from './go-limits'

const REFRESH_MS = 30_000
// fs.watchFile polls stat(), so it survives TACO replacing files atomically.
const WATCH_INTERVAL_MS = 2_000

function money(value: number): string {
  return `$${value.toFixed(2)}`
}

function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function compact(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(value)
}

function goLimitLines(limits: GoLimits): string[] {
  return [
    `Go 5h ${limits.rolling.percent}% · 7d ${limits.weekly.percent}% · 30d ${limits.monthly.percent}%`,
  ]
}

export function gatewayLines(
  snapshot: GatewaySnapshot,
  now: number,
  fields: Set<FieldKey>
): string[] {
  const lines = ['Gateway']
  const budget = snapshot.budgetLimit
  if (fields.has('spend')) {
    lines.push(
      budget === null || budget === undefined || !fields.has('budget')
        ? `${money(snapshot.totalSpend)} spent`
        : `${money(snapshot.totalSpend)} / ${money(budget)}`
    )
  }
  if (fields.has('budget') && budget) {
    lines.push(`${Math.min(100, Math.round((snapshot.totalSpend / budget) * 100))}% used`)
  }
  if (fields.has('team') && snapshot.teamName && snapshot.teamSpend !== null) {
    const teamBudget =
      snapshot.teamBudgetLimit !== null ? ` / ${money(snapshot.teamBudgetLimit)}` : ''
    lines.push(`${snapshot.teamName}: ${money(snapshot.teamSpend)}${teamBudget}`)
  }
  if (fields.has('today') && snapshot.todaySpend !== null) {
    lines.push(`Today ${money(snapshot.todaySpend)}`)
  }
  if (fields.has('tokens') && snapshot.todayTokens !== null) {
    const requests = snapshot.todayRequests !== null ? ` · ${snapshot.todayRequests} req` : ''
    lines.push(`Today ${compact(snapshot.todayTokens)} tok${requests}`)
  }
  if (fields.has('reset') && snapshot.budgetResetAt) {
    lines.push(`Resets ${snapshot.budgetResetAt.slice(0, 10)}`)
  }

  if (fields.has('updated')) {
    const age = now - snapshot.fetchedAt
    const stale = age > snapshot.ttlMinutes * 60_000
    lines.push(`Updated ${formatAge(age)}${stale ? ' (stale)' : ''}`)
  }
  return lines
}

function GatewayPanel(props: { lines: string[]; color: string }) {
  return (
    <box flexDirection="column" paddingTop={1}>
      {props.lines.map((line, i) => (
        <text fg={props.color}>{i === 0 ? line : `  ${line}`}</text>
      ))}
    </box>
  )
}

export default Plugin.define({
  id: 'taco.gateway',
  setup(context) {
    const fields = parseFields(context.options)
    const [snapshot, setSnapshot] = createSignal(readGatewaySnapshot())
    const [goLimits, setGoLimits] = createSignal<GoLimits | null>(null)
    const [now, setNow] = createSignal(Date.now())

    const warned = new Set<number>()
    const checkBudget = (next: GatewaySnapshot | null) => {
      if (!next || next.budgetLimit === null || next.budgetLimit <= 0 || !fields.has('budget')) return
      const pct = (next.totalSpend / next.budgetLimit) * 100
      for (const threshold of [80, 100]) {
        if (pct < threshold || warned.has(threshold)) continue
        warned.add(threshold)
        context.ui.toast.show({
          title: threshold >= 100 ? 'Gateway budget exhausted' : 'Gateway budget warning',
          message: `${money(next.totalSpend)} of ${money(next.budgetLimit)} used (${Math.round(pct)}%)`,
          variant: threshold >= 100 ? 'error' : 'warning',
          duration: 8000,
        })
      }
    }
    checkBudget(snapshot())

    const refreshGoLimits = () => {
      void fetchGoLimits().then(setGoLimits)
    }

    const refresh = () => {
      const next = readGatewaySnapshot()
      setSnapshot(next)
      setNow(Date.now())
      checkBudget(next)
      refreshGoLimits()
    }
    refreshGoLimits()

    const timer = setInterval(refresh, REFRESH_MS)
    // React as soon as TACO rewrites its config/cache instead of waiting for the interval.
    // The watched daily file is resolved once: after midnight the interval keeps things fresh.
    const watched = tacoSnapshotPaths()
    for (const path of watched) watchFile(path, { interval: WATCH_INTERVAL_MS }, refresh)

    const unregister = context.ui.slot({
      append: 'sidebar.content',
      render: () => {
        const current = snapshot()
        const go = goLimits()
        const lines = current ? gatewayLines(current, now(), fields) : []
        if (go) lines.push(...goLimitLines(go))
        if (lines.length === 0) return null
        return <GatewayPanel lines={lines} color={context.theme.text.base} />
      },
    })

    return () => {
      clearInterval(timer)
      for (const path of watched) unwatchFile(path, refresh)
      unregister()
    }
  },
})
