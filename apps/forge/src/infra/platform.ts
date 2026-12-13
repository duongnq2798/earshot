import { Queue } from '@forge/events';
import { publishGlobal } from '@forge/realtime';
import { QUEUES, REALTIME_CHANNEL } from '../keys';
import type { ConfirmJob, LiveEvent, Logger, QueuePort, RealtimePort } from '../ports';
import { errorName } from '../services/errors';

/** One JSON line per log entry; never note text, names or emails. */
export const consoleLog: Logger = {
  info: (message, data) => console.log(JSON.stringify({ level: 'info', message, ...data })),
  warn: (message, data) => console.warn(JSON.stringify({ level: 'warn', message, ...data })),
};

export class ForgeQueue implements QueuePort {
  private readonly queue = new Queue({ key: QUEUES.confirm });

  async pushConfirm(job: ConfirmJob): Promise<void> {
    // One job at a time per request, so two notes on one request never race.
    await this.queue.push({ body: { ...job }, concurrency: { key: job.issueKey, limit: 1 } });
  }
}

export class ForgeRealtime implements RealtimePort {
  constructor(private readonly log: Logger) {}

  /** A failed publish never stops the work: panels also refresh on open and on demand. */
  async publish(event: LiveEvent): Promise<void> {
    try {
      const result = await publishGlobal(REALTIME_CHANNEL, { ...event });
      if ((result as { errors?: unknown }).errors) this.log.warn('realtime publish failed');
    } catch (error) {
      this.log.warn('realtime publish failed', { error: errorName(error) });
    }
  }
}
