import { createServer } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { startJobs } from "./lib/jobs.js";
import { startRealtime } from "./lib/realtime.js";
import { assertCanViewReport } from "./modules/reports/report.service.js";

console.log("Starting server...");

const server = createServer(app);

await startRealtime(server, async (userId, reportId) => {
  await assertCanViewReport(userId, reportId);
  return true;
});

await startJobs();

server.listen(env.PORT, () => {
  console.log(`OpenField API running on port ${env.PORT}`);
});
