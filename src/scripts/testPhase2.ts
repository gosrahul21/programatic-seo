import { generateSubNiches, researchTopic, generateArticle } from '../services/orchestrator.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTest() {
  console.log(`Starting Phase 2 Test...`);
  
  const phase1Path = path.join(process.cwd(), 'test-phase1-post-bridge-output.json');
  if (!fs.existsSync(phase1Path)) {
    console.error("Phase 1 output not found at", phase1Path);
    return;
  }
  
  const phase1Data = JSON.parse(fs.readFileSync(phase1Path, 'utf8'));
  const projectId = phase1Data.projectId;
  const analysisId = phase1Data.analysis?.analysisId;
  const weaknesses = phase1Data.analysis?.outputData?.weaknesses?.join(', ') || "No weaknesses found.";
  const domainName = "post-bridge.com";
  const businessContext = "Post Bridge is a platform for seamless cross-posting to multiple social media channels natively.";
  
  if (!analysisId) {
    console.error("No analysisId found in Phase 1 output");
    return;
  }

  const testResults: any = {
    projectId,
    analysisId,
    ideation: null,
    research: null,
    writing: null,
    error: null
  };

  try {
    // 1. IDEATE
    console.log(`\n--- Step 1: Ideation (Sub-niches) ---`);
    const startTimeIdeate = Date.now();
    const ideateResult = await generateSubNiches(analysisId, projectId, undefined, domainName, weaknesses);
    const ideateDuration = Date.now() - startTimeIdeate;
    testResults.ideation = { ...ideateResult, durationMs: ideateDuration };
    console.log(`Ideation Success. Topic: ${ideateResult.topicData?.title}`);
    
    // 2. RESEARCH
    console.log(`\n--- Step 2: Research ---`);
    const startTimeResearch = Date.now();
    const topicTitle = ideateResult.topicData?.title || "Cross Posting Best Practices";
    const researchResult = await researchTopic(ideateResult.topicId, projectId, undefined, topicTitle, businessContext);
    const researchDuration = Date.now() - startTimeResearch;
    testResults.research = { ...researchResult, durationMs: researchDuration };
    console.log(`Research Success. Research ID: ${researchResult.researchId}`);
    
    // 3. WRITE
    console.log(`\n--- Step 3: Write Article ---`);
    const startTimeWrite = Date.now();
    const writeResult = await generateArticle(
      ideateResult.topicId, 
      researchResult.researchId, 
      projectId, 
      undefined, 
      topicTitle, 
      researchResult.researchData
    );
    const writeDuration = Date.now() - startTimeWrite;
    testResults.writing = { ...writeResult, durationMs: writeDuration };
    console.log(`Write Success. Article ID: ${writeResult.articleId}`);

  } catch (error: any) {
    console.error(`\nTest Failed:`, error.message);
    testResults.error = error.message;
  } finally {
    const outputPath = path.join(process.cwd(), 'test-phase2-post-bridge-output.json');
    fs.writeFileSync(outputPath, JSON.stringify(testResults, null, 2));
    console.log(`\nTest results written to: ${outputPath}`);
  }
}

runTest();
