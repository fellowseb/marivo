import { InternalServerError } from "../shared/error.ts";
import { getConfig } from "./config.ts";
import { Queue } from "bullmq";
import { Redis } from "ioredis";

type MarivoJob = "process-script-text-files" | "render-play-tts";

let instance: MessageBroker;

export class MessageBroker {
  constructor() {
    const { redis } = getConfig();
    const connection = {
      host: redis.host,
      port: redis.port,
    };
    this.jobsQueue = new Queue("marivo-jobs", { connection });
    // Dedicated lightweight client for the readiness probe
    // (bullmq v6 does not expose the queue's client)
    this.healthClient = new Redis({ ...connection, lazyConnect: true, maxRetriesPerRequest: 1 });
  }

  async publish(queueName: MarivoJob, message: unknown, opts?: { jobId?: string }) {
    await this.jobsQueue.add(queueName, message, {
      // Retry transient failures (API/storage/LLM hiccups) with exponential
      // backoff; keep recent completed/failed jobs in Redis for tracking.
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 100,
      // optional dedup: while a job with this id is retained, re-adding is a no-op
      ...(opts?.jobId ? { jobId: opts.jobId } : {}),
    });
  }

  /** Readiness probe: can we reach Redis? */
  async ping(): Promise<boolean> {
    try {
      // lazyConnect clients must be connected explicitly before commands
      await this.healthClient.connect();
      return (await this.healthClient.ping()) === "PONG";
    } catch {
      return false;
    } finally {
      this.healthClient.disconnect();
    }
  }

  private jobsQueue: Queue;
  private healthClient: Redis;
}

export function initMessageBroker() {
  instance = new MessageBroker();
}

export function getMessageBroker() {
  if (!instance) {
    throw new InternalServerError("MessageBroker not initialized");
  }
  return instance;
}
