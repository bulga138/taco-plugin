import { Plugin } from '@opencode/plugin/tui'
import { createSignal } from 'solid-js'
import { readGatewaySnapshot, type GatewaySnapshot } from './taco-data.js'

const REFRESH_MS = 30_000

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

export function gatewayLines(snapshot: GatewaySnapshot, now: number): string[] {
  const lines = ['Gateway']
  const budget = snapshot.budgetLimit
  lines.push(
    budget === null || budget === undefined
      ? `${money(snapshot.totalSpend)} spent`
      : `${money(snapshot.totalSpend)} / ${money(budget)}`
  )
  if (budget) {
    lines.push(`${Math.min(100, Math.round((snapshot.totalSpend / budget) * 100))}% used`)
  }
  if (snapshot.teamName && snapshot.teamSpend !== null) {
    const teamBudget =
      snapshot.teamBudgetLimit !== null ? ` / ${money(snapshot.teamBudgetLimit)}` : ''
    lines.push(`${snapshot.teamName}: ${money(snapshot.teamSpend)}${teamBudget}`)
  }
  if (snapshot.todaySpend !== null) lines.push(`Today ${money(snapshot.todaySpend)}`)
  if (snapshot.budgetResetAt) lines.push(`Resets ${snapshot.budgetResetAt.slice(0, 10)}`)

  const age = now - snapshot.fetchedAt
  const stale = age > snapshot.ttlMinutes * 60_000
  lines.push(`Updated ${formatAge(age)}${stale ? ' (stale)' : ''}`)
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
    const [snapshot, setSnapshot] = createSignal(readGatewaySnapshot())
    const [now, setNow] = createSignal(Date.now())

    const timer = setInterval(() => {
      setSnapshot(readGatewaySnapshot())
      setNow(Date.now())
    }, REFRESH_MS)

    const unregister = context.ui.slot({
      append: 'sidebar.content',
      render: () => {
        const current = snapshot()
        if (!current) return null
        return <GatewayPanel lines={gatewayLines(current, now())} color={context.theme.text.base} />
      },
    })

    return () => {
      clearInterval(timer)
      unregister()
    }
  },
})
