import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { QueueName } from "@connect/shared";

// Background jobs: later this runs the 15-minute lead reply timer, reminders and email digests.
const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  console.error("[worker] REDIS_URL is not set. Start local services with `pnpm services:up` and copy .env.example to .env.");
  process.exit(1);
}

const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

const worker = new Worker(
  QueueName.System,
  async (job) => {
    console.log(`[worker] ran job "${job.name}"`, job.data);
    return { done: true };
  },
  { connection },
);

worker.on("ready", async () => {
  console.log("[worker] connected to Redis, waiting for jobs");
  // Prove the pipeline works: queue one test job on startup.
  const queue = new Queue(QueueName.System, { connection });
  await queue.add("startup-check", { at: new Date().toISOString() }, { removeOnComplete: true });
});

const shutdown = async () => {
  await worker.close();
  await connection.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
