import cron from 'node-cron';
import { prisma } from '../db/prismaClient.js';
import { detectNewBlogsForDomain } from '../services/diffDetectorService.js';
import { extractCompetitorUrl, analyzeCompetitor, generateSubNiches } from '../services/orchestrator.js';

let activeJob: cron.ScheduledTask | null = null;
let currentCronExpression: string = '';

export async function startScheduler() {
  try {
    // For POC, keeping global cron expression here if needed. 
    // Usually it would come from a database.
    const cronExpression = '0 0 * * *';

    if (activeJob) {
      if (currentCronExpression === cronExpression) {
        return; // Already running with same schedule
      }
      activeJob.stop();
      console.log(`[Scheduler] Stopped old job. Restarting with new expression: ${cronExpression}`);
    }

    currentCronExpression = cronExpression;
    
    // Validate expression
    if (!cron.validate(cronExpression)) {
      console.error(`[Scheduler] Invalid cron expression in DB: ${cronExpression}. Defaulting to daily.`);
      currentCronExpression = '0 0 * * *';
    }

    activeJob = cron.schedule(currentCronExpression, runWorkerProcess);
    
    console.log(`[Scheduler] Started background worker with schedule: "${currentCronExpression}"`);
  } catch (error) {
    console.error(`[Scheduler] Failed to start scheduler:`, error);
  }
}

async function runWorkerProcess() {
  console.log(`\n======================================================`);
  console.log(`[Worker] Running scheduled diff detection at ${new Date().toISOString()}`);
  console.log(`======================================================`);
  
  try {
    const competitors = await prisma.competitor.findMany({ include: { project: true } });
    
    if (competitors.length === 0) {
      console.log(`[Worker] No competitors configured. Exiting worker.`);
      return;
    }

    for (const comp of competitors) {
      const domain = comp.domain || new URL(comp.url).hostname;
      const result = await detectNewBlogsForDomain(domain);
      if (!result) continue;

      let blogsToProcess = result.newBlogs;
      
      // If it's the first run, we process the 1 most recent blog as a proof of concept
      if (result.isFirstRun && result.newBlogs.length > 0) {
        console.log(`[Worker] First run for ${domain}. Automatically picking 1 most recent blog.`);
        blogsToProcess = result.newBlogs.slice(0, 1);
      } else if (result.newBlogs.length > 0) {
         console.log(`[Worker] Detected ${result.newBlogs.length} new blog(s) for ${domain}.`);
         blogsToProcess = result.newBlogs.slice(0, 2);
      }

      for (const blog of blogsToProcess) {
         console.log(`[Worker] Generating topics for new blog: ${blog.url}`);
         
         try {
           // Run Phase 1 & 2 only, saving TopicOpportunity as PENDING for manual triggering
           const extractResult = await extractCompetitorUrl(comp.projectId, blog.url);
           const analysisResult = await analyzeCompetitor(extractResult.competitorId, comp.projectId, extractResult.content);
           await generateSubNiches(analysisResult.analysisId, comp.projectId);
         } catch (err) {
           console.error(`[Worker] Extraction/Ideation failed for ${blog.url}:`, err);
         }
      }
    }
  } catch (error) {
    console.error(`[Worker] Unexpected error in worker process:`, error);
  }
}

// Call startScheduler on boot, but we can also re-check every minute manually 
// in case settings update, or we can just restart it via an API endpoint hook.
