import { Plugin } from '@opencode/plugin'

/**
 * Server entrypoint exists only to give a clear hint when the plugin is
 * misconfigured in opencode.json instead of cli.json; the real UI is ./tui.
 */
export default Plugin.define({
  id: 'taco.gateway.hint',
  setup() {
    throw new Error(
      '[taco-plugin] This is a TUI-only plugin. Move "@bulga138/taco-plugin" ' +
        'from opencode.json to the plugins array in ~/.config/opencode/cli.json.'
    )
  },
})
