import cron from 'node-cron';
import { prisma } from '../db/prismaClient.js';
import { detectNewBlogsForDomain } from '../services/diffDetectorService.js';
import { TelegramService } from '../services/telegramService.js';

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

export async function runWorkerProcess() {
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

      // If we found new blogs, send a notification to the project owner
      if (result.newBlogs.length > 0) {
         console.log(`[Worker] Detected ${result.newBlogs.length} new blog(s) for ${domain}. Sending notification if configured.`);
         
         try {
           const user = await prisma.user.findUnique({ where: { id: comp.project.userId } });
           if (user?.telegramBotToken && user?.telegramChatId) {
             const message = `🔍 <b>Scheduled Scan: New Blogs Found for ${domain}</b>\n\n` + 
               result.newBlogs.map(b => `• <a href="${b.url}">${b.title || 'Link'}</a>`).join('\n');
             
             await TelegramService.sendMessage(user.telegramBotToken, user.telegramChatId, message);
           }
         } catch (err) {
           console.error(`[Worker] Failed to send notification for ${domain}:`, err);
         }
      }
    }
  } catch (error) {
    console.error(`[Worker] Unexpected error in worker process:`, error);
  }
}

// Call startScheduler on boot, but we can also re-check every minute manually 
// in case settings update, or we can just restart it via an API endpoint hook.
