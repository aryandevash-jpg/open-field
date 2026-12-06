import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { runClaimMaintenance } from "../modules/assignments/assignment.service.js";

// Background jobs. With REDIS_URL they run on BullMQ: one repeatable
// "claim-maintenance" job every MAINTENANCE_EVERY_MS. BullMQ hands each run to
// a single worker even when several backend processes are up. Without Redis
// (local dev, tests) a plain interval runs the same function in-process.

const QUEUE = "maintenance";
const MAINTENANCE_EVERY_MS = 5 * 60 * 1000;

let stop: (() => Promise<void>) | undefined;

const run = async () => {
  const result = await runClaimMaintenance();
  if (result.expired || result.reminded) console.log(`Claim maintenance: ${result.expired} expired, ${result.reminded} reminded`);
};

export const startJobs = async () => {
  if (!env.REDIS_URL) {
    const timer = setInterval(() => void run().catch((error: unknown) => console.error("Claim maintenance failed", error)), MAINTENANCE_EVERY_MS);
    stop = async () => clearInterval(timer);
    console.warn("Jobs: REDIS_URL not set, running claim maintenance on an in-process timer");
    return;
  }

  // BullMQ requires maxRetriesPerRequest: null on the worker's connection.
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const queue = new Queue(QUEUE, { connection });
  await queue.upsertJobScheduler("claim-maintenance", { every: MAINTENANCE_EVERY_MS }, { name: "claim-maintenance" });
  const worker = new Worker(QUEUE, run, { connection });
  worker.on("failed", (_job, error) => console.error("Claim maintenance failed", error));
  stop = async () => {
    await worker.close();
    await queue.close();
    connection.disconnect();
  };
  console.log("Jobs: BullMQ claim maintenance every 5 minutes");
};

export const stopJobs = async () => {
  await stop?.();
  stop = undefined;
};
