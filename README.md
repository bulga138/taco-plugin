# taco-plugin

OpenCode TUI plugin that shows your TACO gateway spend and budget in the sidebar.

It is a thin display layer: it reads the gateway data TACO already fetched and cached
(`~/.cache/taco/gateway-metrics.json`, `~/.cache/taco/gateway-daily/YYYY-MM-DD.json`) and the
gateway endpoint from `~/.config/taco/config.json`. It never talks to the gateway itself, so
your gateway credentials stay in one place.

## Requirements

- OpenCode 2.x
- TACO CLI with a configured gateway (`taco config gateway --setup`)

## Install

TUI-only plugins are configured in `cli.json` (not `opencode.json`):

```json
{
  "plugins": ["@bulga138/taco-plugin"]
}
```

Then restart OpenCode. `cli.json` is OpenCode's global TUI config - there is no project-level TUI config.

## What it shows

- Spend / budget and percentage used
- Team spend (when the gateway reports it)
- Today's spend and tokens/requests (when a daily snapshot exists)
- Budget reset date
- Data age, marked stale after TACO's cache TTL (15 minutes by default)

A toast warns once when spend crosses 80% and 100% of the budget.

Run any gateway-enabled TACO command (for example `taco month`) to refresh the cache. The sidebar watches the cache files and updates within a couple of seconds of a rewrite.

## OpenCode Go limits

When an OpenCode Go/Zen credential is available, the sidebar also shows the subscription usage as `Go 5h 0% · 7d 0% · 30d 0%`, refreshed at most once a minute from OpenCode's usage endpoint. Credentials are looked up in order: environment (`OPENCODE_ZEN_API_KEY`, then `OPENCODE_API_KEY`), the OpenCode database (`credential` table - **experimental**: it is an internal schema that may change), then `auth.json`. No credential or no subscription means the line simply does not appear.

## Choosing what to show

Pass plugin options as the second element of the entry:

```json
{
  "plugins": [
    ["@bulga138/taco-plugin", { "hide": ["team", "updated"] }]
  ]
}
```

- `fields`: show only these lines (wins over `hide`).
- `hide`: drop these lines from the full set.
- Line names: `spend`, `budget` (amount shown in the spend line plus the percentage), `team`, `today`, `tokens`, `reset`, `updated`.
- Gateway key-info names are accepted too: `total_spend` → `spend`, `max_budget` → `budget`, `team_spend` → `team`, `total_tokens` → `tokens`, `budget_reset_at` → `reset`.

Everything is shown by default.

## Development

```sh
bun install
bun run typecheck
bun test
```
