// The fixed-timestep loop ("Fix Your Timestep"). JavaScript timers fire late
// and drift, so instead of trusting setTimeout(50) we measure real time and run
// as many 50 ms ticks as we owe. The simulation itself only ever sees the
// constant DT, which keeps it deterministic.

import { DT_MS } from "@upperworld/shared";

/** If the server falls this many ticks behind (say, a long GC pause), skip ahead instead of fast-forwarding. */
const MAX_CATCH_UP = 5;

export function startLoop(tick: () => void): () => void {
  let last = performance.now();
  let acc = 0;
  let timer: NodeJS.Timeout;
  let running = true;

  const step = () => {
    if (!running) return;
    const now = performance.now();
    acc += now - last;
    last = now;

    let steps = 0;
    while (acc >= DT_MS && steps < MAX_CATCH_UP) {
      tick();
      acc -= DT_MS;
      steps++;
    }
    if (steps === MAX_CATCH_UP) acc = 0;

    // Sleep until the next tick is due. Node has no blocking sleep, and a
    // busy-wait would burn a whole CPU core.
    timer = setTimeout(step, Math.max(1, DT_MS - acc));
  };
  timer = setTimeout(step, DT_MS);

  return () => {
    running = false;
    clearTimeout(timer);
  };
}
