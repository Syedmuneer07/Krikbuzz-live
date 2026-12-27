import type { BallEvent, PredictionSettlement } from "@krikbuzz/shared";
type Attempt = {
  settlement?: PredictionSettlement;
  ball: BallEvent | null;
  delay: number;
  generationMs: number;
  transactionMs: number;
};
export function schedule(
  step: () => Promise<Attempt>,
  publish: (ball: BallEvent, settlement?: PredictionSettlement) => void,
  report: (stats: object, failed: boolean) => void,
  clock = () => performance.now(),
) {
  let stopped = false,
    deadline = clock(),
    failures = 0,
    failedAttempts = 0,
    lastSeq = 0;
  let timer: NodeJS.Timeout;
  let active: Promise<void> | undefined;
  async function tick() {
    const start = clock(),
      lag = Math.max(0, start - deadline);
    try {
      const { ball, settlement, delay, transactionMs, generationMs } =
        await step();
      failures = 0;
      deadline = start + delay;
      if (ball) {
        lastSeq = ball.seq;
        publish(ball, settlement);
        report(
          { lag, transactionMs, generationMs, lastSeq, failedAttempts },
          false,
        );
      }
    } catch {
      failedAttempts++;
      const retryMs = Math.min(30000, 500 * 2 ** Math.min(++failures, 6));
      deadline = clock() + retryMs;
      report({ failedAttempts, lastSeq, retryMs }, true);
    }
    if (!stopped)
      timer = setTimeout(run, Math.max(20, Math.ceil(deadline - clock())));
  }
  function run() {
    active = tick();
  }
  run();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await active;
  };
}
