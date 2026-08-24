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
import { createContentBriefPrompt } from '../prompts/content/brief.js';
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
  research: { provider: 'gemini', model: 'gemini-2.5-flash-lite' },
  writing:  { provider: 'gemini', model: 'gemini-2.5-flash' }
};

// ============================================================================
// INDEPENDENT PHASE EXECUTION FUNCTIONS
// ============================================================================

export async function extractCompetitorUrl(projectId: string, competitorUrl: string) {
  try {
    console.log(`[Phase: EXTRACT] Scraping competitor URL: ${competitorUrl}`);
    const scraped = await pRetry(() => scrapeCompetitorBlog(competitorUrl), { retries: 2 });
    
    // Create actual Competitor record in DB
    const competitor = await prisma.competitor.create({
      data: {
        projectId,
        url: competitorUrl,
        title: scraped.title,
        extractedContent: scraped.textContent.substring(0, 5000),
        status: 'COMPLETED'
      }
    });

    return { competitorId: competitor.id, title: scraped.title, content: scraped.textContent.substring(0, 5000) };
  } catch (error: any) {
    console.error(`[EXTRACT FAILED] ${error.message}`);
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
    
    const analysis = await prisma.competitorAnalysis.findUnique({ where: { id: analysisId } });
    let mainTopic = domainNameOverride;
    
    if (analysis && analysis.rawOutput) {
      try {
        const analysisData = JSON.parse(analysis.rawOutput);
        mainTopic = analysisData.main_topic || mainTopic;
      } catch (e) {
        console.error("Failed to parse analysis rawOutput");
      }
    }

    const proj = await prisma.project.findUnique({ where: { id: projectId } });
    if (!mainTopic) {
      mainTopic = proj?.domain || "your-domain.com";
    }
    
    const businessContext = proj?.description || proj?.name || "Programmatic SEO and Content Generation";

    const promptPayload = generateSubNichesPrompt(mainTopic, businessContext);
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
          competitionScore: opp.competition_score || null,
          contentOpportunityScore: opp.content_opportunity_score || null,
          opportunityScore: opp.opportunity_score || null,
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

    const researchDataStr = JSON.stringify(data, null, 2);

    await finishAiJob(aiJobId, metrics, researchDataStr);

    await createDbModel('TopicResearch', {
      id: researchId,
      topicId,
      researchData: researchDataStr,
      status: 'COMPLETED'
    });

    return { researchId, researchData: researchDataStr };
  } catch (error: any) {
    console.error(`[RESEARCH FAILED] ${error.message}`);
    await failAiJob(aiJobId, error.message);
    await updateDbModel('TopicResearch', researchId, { status: 'FAILED', error: error.message });
    throw error;
  }
}

export async function generateContentBrief(topicId: string, projectId: string, config = DEFAULT_COST_CONFIG, researchDossier: string) {
  const briefId = `brief_${Date.now()}`;
  let aiJobId = `job_${Date.now()}`;
  try {
    console.log(`[Phase: BRIEF] Generating Content Brief for topic ${topicId}...`);
    
    const promptPayload = createContentBriefPrompt(researchDossier);
    const { provider, model } = config.research;

    await startAiJob(aiJobId, projectId, 'RESEARCH', provider, model, promptPayload.version, promptPayload.userPrompt);

    const { data, metrics } = await generateContent({
      promptPayload,
      provider,
      modelOverride: model,
      expectJson: false
    });

    const briefText = data;

    await finishAiJob(aiJobId, metrics, briefText);

    await createDbModel('ContentBrief', {
      id: briefId,
      topicId,
      outline: briefText,
      status: 'COMPLETED'
    });

    return { briefId, briefData: briefText };
  } catch (error: any) {
    console.error(`[BRIEF FAILED] ${error.message}`);
    await failAiJob(aiJobId, error.message);
    await updateDbModel('ContentBrief', briefId, { status: 'FAILED', error: error.message });
    throw error;
  }
}

export async function generateArticle(topicId: string, researchId: string, projectId: string, config = DEFAULT_COST_CONFIG, contentBrief: string, researchDossier: string, businessContextOverride?: string) {
  const articleId = `article_${Date.now()}`;
  let aiJobId = `job_${Date.now()}`;
  try {
    console.log(`[Phase: WRITE] Drafting original article using dossier ${researchId}...`);
    
    let businessContext = businessContextOverride;
    if (!businessContext) {
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      businessContext = proj?.description || proj?.name || "A specialized company in this industry.";
    }

    const promptPayload = articleWriterPrompt(contentBrief, researchDossier, businessContext);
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
  topicId?: string;
}

export async function runPipeline(args: PipelineArgs) {
  const { jobId, projectId, competitorUrl, imageStyle = 'photorealistic', imageProvider = 'gemini', topicOverride, sanityProjectId, topicId: providedTopicId } = args;
  
  console.log(`[Pipeline] Starting pipeline for job: ${jobId}, project: ${projectId}`);
  
  try {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    const businessContext = project?.description || project?.name || "Programmatic SEO and AI Content System";

    let finalTopic = topicOverride || "";
    let topicId = providedTopicId || `topic_${Date.now()}`;

    if (!topicOverride) {
      // Phase 1: Extract & Analyze
      console.log(`[Pipeline] Phase 1: Extract & Analyze`);
      const extractResult = await extractCompetitorUrl(projectId, competitorUrl);
      const analysisResult = await analyzeCompetitor(extractResult.competitorId, projectId, extractResult.content);

      // Phase 2: Ideate
      console.log(`[Pipeline] Phase 2: Ideate`);
      const subNichesResult = await generateSubNiches(analysisResult.analysisId, projectId);
      
      const opportunities = subNichesResult.topicData?.opportunities;
      if (!opportunities || opportunities.length === 0) throw new Error("No topics generated");
      
      finalTopic = opportunities[0].topic;
      topicId = subNichesResult.topicId;
    }

    console.log(`[Pipeline] Selected Topic: ${finalTopic}`);

    // Phase 2.5: Research, Brief & Write
    console.log(`[Pipeline] Phase 2.5: Research, Brief & Write`);
    const researchResult = await researchTopic(topicId, projectId, DEFAULT_COST_CONFIG, finalTopic, businessContext);
    
    const briefResult = await generateContentBrief(topicId, projectId, DEFAULT_COST_CONFIG, researchResult.researchData);

    const articleResult = await generateArticle(topicId, researchResult.researchId, projectId, DEFAULT_COST_CONFIG, briefResult.briefData, researchResult.researchData, businessContext);

    // Phase 3: Cover Image and Publishing
    console.log(`[Pipeline] Phase 3: Cover Image and Publishing`);
    
    const imagePrompt = `A high quality blog cover image representing: ${finalTopic}`;
    const imageBuffer = await generateImage({ prompt: imagePrompt, style: imageStyle, provider: imageProvider });
    const uploadedImage = await uploadImage(imageBuffer, `cover-${Date.now()}.png`, sanityProjectId);
    
    const title = articleResult.generatedArticle.title || finalTopic;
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
    
    if (providedTopicId) {
      await prisma.topicOpportunity.update({
        where: { id: providedTopicId },
        data: { status: 'BLOG_CREATED' }
      }).catch(e => console.error("Failed to update topic status:", e));
    }
    
    return post._id;
  } catch (error) {
    console.error(`[Pipeline] Failed:`, error);
    if (args.topicId) {
      await prisma.topicOpportunity.update({
        where: { id: args.topicId },
        data: { status: 'FAILED' }
      }).catch(e => console.error("Failed to update topic status to FAILED:", e));
    }
  }
}
