import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { runPipeline, extractCompetitorUrl, analyzeCompetitor, generateSubNiches } from '../services/orchestrator.js';
import dotenv from 'dotenv';
import { ImageProvider, ImageStyle } from '../services/imageService.js';
import { authRouter } from './auth.js';
import { prisma } from '../db/prismaClient.js';
import { startScheduler, runWorkerProcess } from '../workers/scheduler.js';
import { detectNewBlogsForDomain } from '../services/diffDetectorService.js';
import { TelegramService } from '../services/telegramService.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_local_dev';

app.use(cors());
app.use(express.json());

// Routes
app.use('/api', authRouter);

// JWT Authentication Middleware
const authenticateToken = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Format: "Bearer TOKEN"

  if (!token) {
    res.status(401).json({ error: 'Access token is required' });
    return;
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      res.status(403).json({ error: 'Invalid or expired token' });
      return;
    }
    
    // User is authenticated, attach to request if needed
    req.user = user;
    next();
  });
};

// Projects endpoints
app.get('/api/projects', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = req.user.userId;
    const projects = await prisma.project.findMany({ where: { userId } });
    res.json(projects);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/debug/blogs', async (req, res) => {
  const blogs = await prisma.competitorBlog.findMany({ select: { url: true } });
  res.json(blogs);
});

app.post('/api/projects', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user.userId;
    const { name, domain, description, sanityProjectId } = req.body;
    
    if (!name || !domain || !sanityProjectId) {
      res.status(400).json({ error: 'name, domain, and sanityProjectId are required' });
      return;
    }

    const project = await prisma.project.create({
      data: {
        name,
        domain,
        description,
        sanityProjectId,
        userId
      }
    });
    res.json(project);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/generate', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId, competitorUrl, imageStyle, imageProvider } = req.body;

    if (!projectId || !competitorUrl) {
      res.status(400).json({ error: 'projectId and competitorUrl are required fields.' });
      return;
    }

    console.log(`\n[API] Received generation request for project: ${projectId}, competitor: ${competitorUrl}`);

    // Instead of awaiting runPipeline, we start it in the background
    // In a full implementation, we would create a Job in the DB here.
    // For now, we simulate this async process.
    
    // Stubbing a Job ID (in real app, this comes from Prisma)
    const jobId = `job_${Date.now()}`;

    // Kick off background processing
    runPipeline({
      jobId,
      projectId,
      competitorUrl,
      imageStyle: imageStyle as ImageStyle,
      imageProvider: imageProvider as ImageProvider,
    }).catch(error => {
      console.error(`[Background Job] Pipeline failed for job ${jobId}:`, error);
    });

    // Immediately return 202 Accepted to the client
    res.status(202).json({ 
      message: 'Pipeline started asynchronously',
      jobId,
      statusEndpoint: `/api/jobs/${jobId}`
    });

  } catch (error: any) {
    console.error('[API] Error in /api/generate:', error);
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// New endpoint to check job status
app.get('/api/jobs/:jobId', authenticateToken, async (req: Request, res: Response) => {
  const { jobId } = req.params;
  // TODO: Fetch from Prisma database
  res.status(200).json({ 
    jobId, 
    status: 'IN_PROGRESS', 
    message: 'Job status fetching will be implemented with Prisma.'
  });
});

// Settings endpoints (Storing settings globally or per user for POC. Let's keep it simple for now)
let globalCronExpression = '0 0 * * *';

app.get('/api/settings', authenticateToken, async (req: Request, res: Response) => {
  try {
    res.json({ cronExpression: globalCronExpression });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/settings', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { cronExpression } = req.body;
    if (cronExpression) {
       globalCronExpression = cronExpression;
       await startScheduler(); // restart with new schedule
    }
    res.json({ message: 'Settings updated successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings/telegram', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user.userId;
    const { telegramBotToken, telegramChatId } = req.body;
    await prisma.user.update({
      where: { id: userId },
      data: { telegramBotToken, telegramChatId }
    });
    res.json({ message: 'Telegram settings updated' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Competitors endpoints
app.get('/api/projects/:projectId/competitors', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const comps = await prisma.competitor.findMany({ 
      where: { 
        projectId,
        domain: { not: null }
      } 
    });
    res.json(comps);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:projectId/competitors', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId } = req.params;
    const { domain, monitoredPaths } = req.body;
    if (!domain) {
      res.status(400).json({ error: 'domain is required' });
      return;
    }
    
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const competitor = await prisma.competitor.create({
      data: {
        projectId,
        url: `https://${domain}`,
        domain,
        monitoredPaths: monitoredPaths || undefined,
      }
    });

    // Trigger the background worker immediately for a better POC UX
    runWorkerProcess().catch(err => console.error('[Worker Trigger Failed]', err));

    res.json({ message: 'Competitor added successfully', competitor });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/projects/:projectId/competitors/:competitorId', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { competitorId } = req.params;
    const { monitoredPaths } = req.body;
    const competitor = await prisma.competitor.update({
      where: { id: competitorId },
      data: { monitoredPaths },
    });
    res.json({ message: 'Competitor updated successfully', competitor });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/projects/:projectId/competitors/:competitorId/blogs', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { competitorId } = req.params;
    const blogs = await prisma.competitorBlog.findMany({
      where: { competitorId },
      orderBy: { createdAt: 'desc' }
    });
    res.json(blogs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:projectId/competitors/:competitorId/search-blogs', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { competitorId } = req.params;
    const userId = req.user.userId;
    
    const competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
    if (!competitor) {
      res.status(404).json({ error: 'Competitor not found' });
      return;
    }
    
    const domain = competitor.domain || new URL(competitor.url).hostname;
    console.log(`[search-blogs] Calling detectNewBlogsForDomain with domain: ${domain}, competitorId: ${competitorId}`);
    const result = await detectNewBlogsForDomain(domain, competitorId);
    console.log(`[search-blogs] detectNewBlogsForDomain returned. result:`, result ? 'exists' : 'null');
    
    // Check if telegram notifications are configured
    console.log(`[search-blogs] Fetching user for telegram notification...`);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    console.log(`[search-blogs] User fetched. Telegram config: botToken=${!!user?.telegramBotToken}, chatId=${!!user?.telegramChatId}`);
    
    if (user?.telegramBotToken && user?.telegramChatId && result && result.newBlogs.length > 0) {
      console.log(`[search-blogs] Sending telegram notification for ${result.newBlogs.length} blogs...`);
      const message = `🔍 <b>New Blogs Found for ${domain}</b>\n\n` + 
        result.newBlogs.map(b => `• <a href="${b.url}">${b.title || 'Link'}</a>`).join('\n');
      
      await TelegramService.sendMessage(user.telegramBotToken, user.telegramChatId, message);
    }
    
    res.json({ message: 'Search complete', result });
  } catch (err: any) {
    console.error(`[search-blogs] FATAL ERROR:`, err);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

app.post('/api/projects/:projectId/competitors/:competitorId/blogs/:blogId/process', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId, blogId } = req.params;
    
    const blog = await prisma.competitorBlog.findUnique({ where: { id: blogId } });
    if (!blog) {
      res.status(404).json({ error: 'Blog not found' });
      return;
    }
    
    // Process asynchronously
    (async () => {
       try {
         const extractResult = await extractCompetitorUrl(projectId, blog.url);
         const analysisResult = await analyzeCompetitor(extractResult.competitorId, projectId, extractResult.content);
         await generateSubNiches(analysisResult.analysisId, projectId);
         
         await prisma.competitorBlog.update({
           where: { id: blogId },
           data: { isProcessed: true }
         });
       } catch (err) {
         console.error(`[Manual Process] Failed for ${blog.url}:`, err);
       }
    })();
    
    res.json({ message: 'Blog processing started' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Topics Endpoints
app.get('/api/projects/:projectId/topics', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const topics = await prisma.topicOpportunity.findMany({ 
      where: { projectId },
      orderBy: { opportunityScore: 'desc' }
    });
    res.json(topics);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:projectId/topics', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId } = req.params;
    const { topic, audience, searchIntent } = req.body;
    
    if (!topic) {
      res.status(400).json({ error: 'Topic is required' });
      return;
    }
    
    const newTopic = await prisma.topicOpportunity.create({
      data: {
        projectId,
        topic,
        audience: audience || 'General',
        searchIntent: searchIntent || 'Informational',
        status: 'PENDING',
        opportunityScore: 100 // Manual topics are high priority
      }
    });
    res.json(newTopic);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/topics/:topicId/generate', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { topicId } = req.params;
    const topic = await prisma.topicOpportunity.findUnique({ where: { id: topicId }, include: { project: true } });
    if (!topic.project) {
      res.status(404).json({ error: 'Project not found for this topic' });
      return;
    }
    
    if (!topic.project.sanityProjectId) {
      res.status(400).json({ error: 'Project must have a sanityProjectId to publish' });
      return;
    }

    // Fire & Forget: We kick off the pipeline asynchronously
    const jobId = `job_${Date.now()}`;
    runPipeline({
      jobId,
      projectId: topic.projectId,
      competitorUrl: topic.project.domain || '',
      imageStyle: 'photorealistic',
      imageProvider: 'gemini',
      topicOverride: topic.topic, 
      sanityProjectId: topic.project.sanityProjectId,
      topicId: topicId
    }).catch(console.error);

    await prisma.topicOpportunity.update({
      where: { id: topicId },
      data: { status: 'IN_PROGRESS' }
    });

    res.json({ message: 'Blog generation triggered for topic', jobId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Health check route
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' });
});

app.listen(PORT, async () => {
  console.log(`\n======================================`);
  console.log(`🚀 SEO Generation API running on port ${PORT}`);
  console.log(`======================================\n`);
  
  // Start the background worker scheduler
  await startScheduler();
});
