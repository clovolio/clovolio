/** In-process scheduler on croner (doc 06 §10). One instance only; a downstream can swap it. */
import { Cron } from 'croner';
import type { Scheduler } from '../extensions.ts';

export class CronerScheduler implements Scheduler {
  private readonly jobs: Cron[] = [];
  private readonly tz: string;
  private readonly onError: (name: string, err: unknown) => void;
  constructor(tz: string, onError: (name: string, err: unknown) => void = () => {}) {
    this.tz = tz;
    this.onError = onError;
  }
  schedule(name: string, cron: string, job: () => Promise<void>) {
    // protect: a slow run is never overlapped by the next one.
    this.jobs.push(
      new Cron(
        cron,
        { name, timezone: this.tz, protect: true, catch: (e) => this.onError(name, e) },
        async () => {
          await job();
        },
      ),
    );
  }
  async stop() {
    for (const j of this.jobs) j.stop();
  }
}
