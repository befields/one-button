// Attract (demo) mode state, shared by the storage helper and the sound so a demo run never writes
// anything and stays quiet. The demo itself lives in ui/attract.ts and main.ts.
export const demoState = {
  /** A demo is playing: every write to localStorage is skipped. */
  active: false,
  /** Sound and music stay silent (?demo=1, or the player has not touched the page yet). */
  muted: false,
};
