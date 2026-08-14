/**
 * Normalizes the result of the Orca host `workspace.readContext` call into a
 * display-ready summary.
 *
 * The host returns `null` when no worktree is focused. This function also tolerates
 * malformed input, so a future host change degrades to "unavailable" instead of throwing
 * inside a command handler.
 *
 * `pluginApi` 1 exposes only these fields. There is no repository path, worktree path, or
 * remote URL available through any host method.
 */
export function summarizeWorkspaceContext(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { available: false, branch: null, displayName: null, terminalCount: 0 }
  }

  return {
    available: true,
    branch: typeof raw.branch === 'string' ? raw.branch : null,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : null,
    terminalCount: Array.isArray(raw.terminals) ? raw.terminals.length : 0
  }
}
