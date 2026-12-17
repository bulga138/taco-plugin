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

Then restart OpenCode.

## What it shows

- Spend / budget and percentage used
- Team spend (when the gateway reports it)
- Today's spend (when a daily snapshot exists)
- Budget reset date
- Data age, marked stale after TACO's cache TTL (15 minutes by default)

Run any gateway-enabled TACO command (for example `taco month`) to refresh the cache.

## Development

```sh
bun install
bun run typecheck
bun test
```
