import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { runPipeline } from '../services/orchestrator.js';
import dotenv from 'dotenv';
import { ImageProvider, ImageStyle } from '../services/imageService.js';
import { authRouter } from './auth.js';
import { prisma } from '../db/prismaClient.js';
import { startScheduler } from '../workers/scheduler.js';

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

// Competitors endpoints
app.get('/api/projects/:projectId/competitors', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const comps = await prisma.competitor.findMany({ where: { projectId } });
    res.json(comps);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:projectId/competitors', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { projectId } = req.params;
    const { domain } = req.body;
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
      }
    });
    res.json({ message: 'Competitor added successfully', competitor });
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
      sanityProjectId: topic.project.sanityProjectId
    }).catch(console.error);

    await prisma.topicOpportunity.update({
      where: { id: topicId },
      data: { status: 'BLOG_CREATED' }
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
