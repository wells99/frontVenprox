import type { Client } from './client';

// Recheck wall time after suspension and before user actions; activity never
// changes the deadline. Native authorization remains the authority for writes.
export function watchTerminalSession(client: Client, options: {
  windowTarget?: EventTarget;
  documentTarget?: EventTarget;
  now?: () => number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
} = {}) {
  if (!client.local || !client.context) return () => {};
  const surface = options.windowTarget ?? window;
  const documentSurface = options.documentTarget ?? document;
  const now = options.now ?? Date.now;
  const setTimer = options.setTimer ?? setTimeout;
  const clearTimer = options.clearTimer ?? clearTimeout;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const check = (event?: Event) => {
    if (timer !== undefined) clearTimer(timer);
    if (stopped) return;
    if (client.expireSession(now())) {
      event?.preventDefault();
      event?.stopImmediatePropagation();
      return;
    }
    if (!client.context) return;
    const deadline = Math.min(Date.parse(client.sessionExpiresAt || client.context.expires_at), Date.parse(client.context.expires_at));
    if (Number.isFinite(deadline)) timer = setTimer(check, Math.min(60_000, Math.max(0, deadline - now())));
  };
  const events = ['focus', 'pageshow', 'pointerdown', 'keydown', 'click'];
  for (const name of events) surface.addEventListener(name, check, true);
  documentSurface.addEventListener('visibilitychange', check, true);
  check();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimer(timer);
    for (const name of events) surface.removeEventListener(name, check, true);
    documentSurface.removeEventListener('visibilitychange', check, true);
  };
}
