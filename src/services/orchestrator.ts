import { getProjectData, createBlogPost, uploadImage } from './sanityService.js';
import { scrapeCompetitorBlog } from './scraperService.js';
import { generateContent, LLMProvider, ObservabilityMetrics } from './llmService.js';
import { generateImage, ImageStyle, ImageProvider } from './imageService.js';
import { parseMarkdownToBlocks } from '../utils/markdownToPortableText.js';
import pRetry from 'p-retry';
import { prisma } from '../db/prismaClient.js';

import { analyzeCompetitorPrompt } from '../prompts/competitor/analyze.js';
import { generateSubNichesPrompt } from '../prompts/topics/subniches.js';
import { deepResearchPrompt } from '../prompts/research/deepResearch.js';
import { articleWriterPrompt } from '../prompts/content/writer.js';

// ============================================================================
// COST CONTROL & ROUTING CONFIGURATION
// ============================================================================
export interface CostConfig {
  analysis: { provider: LLMProvider; model: string };
  ideation: { provider: LLMProvider; model: string };
  research: { provider: LLMProvider; model: string };
  writing: { provider: LLMProvider; model: string };
}

const DEFAULT_COST_CONFIG: CostConfig = {
  analysis: { provider: 'gemini', model: 'gemini-2.5-flash-lite' },
  ideation: { provider: 'gemini', model: 'gemini-2.5-flash-lite' },
  research: { provider: 'gemini', model: 'gemini-2.5-flash' },
  writing:  { provider: 'gemini', model: 'gemini-2.5-flash' }
};

// ============================================================================
// INDEPENDENT PHASE EXECUTION FUNCTIONS
// ============================================================================

export async function extractCompetitorUrl(projectId: string, competitorUrl: string) {
  const competitorId = `comp_${Date.now()}`;
  try {
    console.log(`[Phase: EXTRACT] Scraping competitor URL: ${competitorUrl}`);
    const scraped = await pRetry(() => scrapeCompetitorBlog(competitorUrl), { retries: 2 });
    
    // We already create Competitor in server.ts or we can upsert it here
    await updateDbModel('Competitor', competitorId, { status: 'COMPLETED' });

    return { competitorId, title: scraped.title, content: scraped.textContent.substring(0, 5000) };
  } catch (error: any) {
    console.error(`[EXTRACT FAILED] ${error.message}`);
    await updateDbModel('Competitor', competitorId, { status: 'FAILED', error: error.message });
    throw error;
  }
}

export async function analyzeCompetitor(competitorId: string, projectId: string, contentStr: string, config = DEFAULT_COST_CONFIG) {
  const analysisId = `analysis_${Date.now()}`;
  let aiJobId = `job_${Date.now()}`;
  try {
    console.log(`[Phase: ANALYSIS] Analyzing competitor structure and gaps for ${competitorId}...`);
    
    const promptPayload = analyzeCompetitorPrompt(contentStr);
    const { provider, model } = config.analysis;
    
    // Log PENDING AI Job
    await startAiJob(aiJobId, projectId, 'ANALYZE', provider, model, promptPayload.version, promptPayload.userPrompt);

    const { data, metrics } = await generateContent({
      promptPayload,
      provider,
      modelOverride: model, 
    });

    // Log COMPLETED AI Job with metrics
    await finishAiJob(aiJobId, metrics, JSON.stringify(data));

    try {
      await prisma.competitorAnalysis.create({
        data: {
          id: analysisId,
          competitorId,
          rawOutput: JSON.stringify(data),
          status: 'COMPLETED'
        }
      });
    } catch (e) {
      console.log('Skipping CompetitorAnalysis DB insert (probably mock competitorId used)');
    }

    return { analysisId, data, metrics, inputPrompt: promptPayload.userPrompt };
  } catch (error: any) {
    console.error(`[ANALYZE FAILED] ${error.message}`);
    await failAiJob(aiJobId, error.message);
    await updateDbModel('CompetitorAnalysis', analysisId, { status: 'FAILED', error: error.message });
    throw error;
  }
}

export async function generateSubNiches(analysisId: string, projectId: string, config = DEFAULT_COST_CONFIG, domainNameOverride?: string, weaknessesOverride?: string) {
  const topicId = `topic_${Date.now()}`;
  let aiJobId = `job_${Date.now()}`;
  try {
    console.log(`[Phase: IDEATE] Discovering sub-niches based on analysis ${analysisId}...`);
    
    let domainName = domainNameOverride;
    if (!domainName) {
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      domainName = proj?.domain || "your-domain.com";
    }
    const weaknesses = weaknessesOverride || "The competitor missed some core features and detailed explanations.";

    const promptPayload = generateSubNichesPrompt(domainName, weaknesses);
    const { provider, model } = config.ideation;

    await startAiJob(aiJobId, projectId, 'IDEATE', provider, model, promptPayload.version, promptPayload.userPrompt);

    const { data, metrics } = await generateContent({
      promptPayload,
      provider,
      modelOverride: model, 
    });

    await finishAiJob(aiJobId, metrics, JSON.stringify(data));

    const opportunities = data.opportunities || [];
    for (const opp of opportunities) {
      await prisma.topicOpportunity.create({
        data: {
          projectId,
          sourceAnalysisId: analysisId,
          topic: opp.topic,
          audience: opp.audience,
          searchIntent: opp.search_intent,
          businessRelevance: String(opp.business_relevance),
          status: 'PENDING'
        }
      });
    }

    return { topicId, topicData: data };
  } catch (error: any) {
    console.error(`[IDEATE FAILED] ${error.message}`);
    await failAiJob(aiJobId, error.message);
    throw error;
  }
}

export async function researchTopic(topicId: string, projectId: string, config = DEFAULT_COST_CONFIG, topicTitleOverride?: string, businessContextOverride?: string) {
  const researchId = `research_${Date.now()}`;
  let aiJobId = `job_${Date.now()}`;
  try {
    console.log(`[Phase: RESEARCH] Building Research Dossier with Google Search for topic ${topicId}...`);
    
    const topicTitle = topicTitleOverride || "A comprehensive guide to the topic";
    let businessContext = businessContextOverride;
    if (!businessContext) {
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      businessContext = proj?.description || proj?.name || "A specialized company in this industry.";
    }

    const promptPayload = deepResearchPrompt(topicTitle, businessContext);
    const { provider, model } = config.research;

    await startAiJob(aiJobId, projectId, 'RESEARCH', provider, model, promptPayload.version, promptPayload.userPrompt);

    const { data, metrics } = await generateContent({
      promptPayload,
      provider,
      modelOverride: model,
      useSearchGrounding: true, 
    });

    await finishAiJob(aiJobId, metrics, data.markdownContent);

    await createDbModel('TopicResearch', {
      id: researchId,
      topicId,
      researchData: data.markdownContent,
      status: 'COMPLETED'
    });

    return { researchId, researchData: data.markdownContent };
  } catch (error: any) {
    console.error(`[RESEARCH FAILED] ${error.message}`);
    await failAiJob(aiJobId, error.message);
    await updateDbModel('TopicResearch', researchId, { status: 'FAILED', error: error.message });
    throw error;
  }
}

export async function generateArticle(topicId: string, researchId: string, projectId: string, config = DEFAULT_COST_CONFIG, topicTitleOverride?: string, researchDossierOverride?: string, businessContextOverride?: string) {
  const articleId = `article_${Date.now()}`;
  let aiJobId = `job_${Date.now()}`;
  try {
    console.log(`[Phase: WRITE] Drafting original article using dossier ${researchId}...`);
    
    const topicTitle = topicTitleOverride || "Comprehensive Guide to the topic";
    const researchDossier = researchDossierOverride || "Fact 1: X is Y. Fact 2: A is B.";
    let businessContext = businessContextOverride;
    if (!businessContext) {
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      businessContext = proj?.description || proj?.name || "A specialized company in this industry.";
    }

    const promptPayload = articleWriterPrompt(topicTitle, researchDossier, businessContext);
    const { provider, model } = config.writing;

    await startAiJob(aiJobId, projectId, 'WRITE', provider, model, promptPayload.version, promptPayload.userPrompt);

    const { data, metrics } = await generateContent({
      promptPayload,
      provider, 
      modelOverride: model
    });

    await finishAiJob(aiJobId, metrics, data.markdownContent);

    await createDbModel('Article', {
      id: articleId,
      topicId,
      finalContent: data.markdownContent,
      status: 'COMPLETED'
    });

    return { articleId, generatedArticle: data };
  } catch (error: any) {
    console.error(`[WRITE FAILED] ${error.message}`);
    await failAiJob(aiJobId, error.message);
    await updateDbModel('Article', articleId, { status: 'FAILED', error: error.message });
    throw error;
  }
}

// ---- STUBS FOR DB OPERATIONS ----
async function createDbModel(modelName: string, data: any) {
  // console.log(`[DB Stub] Created ${modelName}`);
}

async function updateDbModel(modelName: string, id: string, data: any) {
  // console.log(`[DB Stub] Updated ${modelName}`);
}

async function startAiJob(id: string, projectId: string, phase: string, provider: string, model: string, promptVersion: string, input: string) {
  await createDbModel('AIJob', {
    id,
    projectId,
    phase,
    provider,
    model,
    promptVersion,
    input,
    status: 'PENDING',
    startedAt: new Date()
  });
}

async function finishAiJob(id: string, metrics: ObservabilityMetrics, output: string) {
  await updateDbModel('AIJob', id, {
    output,
    inputTokenCount: metrics.inputTokenCount,
    outputTokenCount: metrics.outputTokenCount,
    estimatedCost: metrics.estimatedCost,
    latencyMs: metrics.latencyMs,
    retryCount: metrics.retryCount,
    status: 'COMPLETED',
    completedAt: new Date()
  });
  console.log(`[Observability] Job ${id} completed in ${metrics.latencyMs}ms. Cost: $${metrics.estimatedCost.toFixed(5)}`);
}

async function failAiJob(id: string, error: string) {
  await updateDbModel('AIJob', id, {
    error,
    status: 'FAILED',
    completedAt: new Date()
  });
}
// ============================================================================
// PIPELINE RUNNER (End-to-End)
// ============================================================================

export interface PipelineArgs {
  jobId: string;
  projectId: string;
  competitorUrl: string;
  imageStyle?: ImageStyle;
  imageProvider?: ImageProvider;
  topicOverride?: string;
  sanityProjectId: string;
}

export async function runPipeline(args: PipelineArgs) {
  const { jobId, projectId, competitorUrl, imageStyle = 'photorealistic', imageProvider = 'gemini', topicOverride, sanityProjectId } = args;
  
  console.log(`[Pipeline] Starting pipeline for job: ${jobId}, project: ${projectId}`);
  
  try {
    // Phase 1: Extract & Analyze
    console.log(`[Pipeline] Phase 1: Extract & Analyze`);
    const extractResult = await extractCompetitorUrl(projectId, competitorUrl);
    const analysisResult = await analyzeCompetitor(extractResult.competitorId, projectId, extractResult.content);

    // Phase 2: Ideate, Research, Write
    console.log(`[Pipeline] Phase 2: Ideate, Research, Write`);
    const subNichesResult = await generateSubNiches(analysisResult.analysisId, projectId);
    
    const opportunities = subNichesResult.topicData?.opportunities;
    if (!opportunities || opportunities.length === 0) throw new Error("No topics generated");
    
    const selectedTopic = opportunities[0];
    console.log(`[Pipeline] Selected Topic: ${selectedTopic.topic}`);

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    const businessContext = project?.description || project?.name || "Programmatic SEO and AI Content System";

    const researchResult = await researchTopic(subNichesResult.topicId, projectId, DEFAULT_COST_CONFIG, selectedTopic.topic, businessContext);
    
    const articleResult = await generateArticle(subNichesResult.topicId, researchResult.researchId, projectId, DEFAULT_COST_CONFIG, selectedTopic.topic, researchResult.researchData, businessContext);

    // Phase 3: Cover Image and Publishing
    console.log(`[Pipeline] Phase 3: Cover Image and Publishing`);
    
    const imagePrompt = `A high quality blog cover image representing: ${selectedTopic.topic}`;
    const imageBuffer = await generateImage({ prompt: imagePrompt, style: imageStyle, provider: imageProvider });
    const uploadedImage = await uploadImage(imageBuffer, `cover-${Date.now()}.png`, sanityProjectId);
    
    const title = articleResult.generatedArticle.title || selectedTopic.topic;
    console.log(`[Pipeline] Parsing markdown for: "${title}"...`);
    const blocks = parseMarkdownToBlocks(articleResult.generatedArticle.markdownContent);

    let domainName = project?.domain || 'your-domain.com';
    let category = 'blog';
    let tags = ['SEO', 'AI'];
    
    try {
      const projectData = await getProjectData(projectId, sanityProjectId);
      if (projectData) {
        domainName = projectData.domainName || domainName;
        category = projectData.category || category;
        tags = projectData.tags || tags;
      }
    } catch (e) {
      console.log('[Pipeline] Using default project data since DB fetch failed or is stubbed.');
    }

    const slugString = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const post = await createBlogPost({
      title,
      slug: {
        _type: 'slug',
        current: slugString
      },
      coverImage: {
        _type: 'image',
        asset: {
          _type: 'reference',
          _ref: uploadedImage._id
        }
      },
      domainName,
      category,
      tags,
      metaData: {
        metaTitle: articleResult.generatedArticle.metaTitle || title,
        metaDescription: articleResult.generatedArticle.metaDescription || `An article about ${title}`
      },
      content: blocks,
      publishedAt: new Date().toISOString(),
      author: 'AI System',
    }, sanityProjectId);

    console.log(`\n[Pipeline] Success! Draft uploaded as post ID: ${post._id}`);
    return post._id;
  } catch (error) {
    console.error(`[Pipeline] Failed:`, error);
  }
}
