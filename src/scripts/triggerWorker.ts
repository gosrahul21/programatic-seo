import dotenv from 'dotenv';
dotenv.config();
import { runWorkerProcess } from '../workers/scheduler.js';

async function main() {
  console.log("Manually triggering the background worker...");
  await runWorkerProcess();
  console.log("Worker process finished successfully!");
  process.exit(0);
}

main().catch(err => {
  console.error("Failed to run worker:", err);
  process.exit(1);
});
