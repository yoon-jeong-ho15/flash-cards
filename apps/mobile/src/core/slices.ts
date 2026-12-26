/**
 * Runs `steps` for about `ms`, at least one step, and returns the last one. Not `done` means there is more to do:
 * call again later, after giving touches and rendering their turn on the JS thread.
 */
export function runFor<P, R>(steps: Iterator<P, R>, ms: number, now: () => number = Date.now): IteratorResult<P, R> {
  const until = now() + ms;
  let step = steps.next();
  while (!step.done && now() < until) step = steps.next();
  return step;
}
