import { extractCompetitorUrl, analyzeCompetitor } from '../services/orchestrator.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTest() {
  const url = 'https://www.post-bridge.com/blog/how-to-cross-post-to-multiple-platforms';
  const projectId = 'test_project_123';
  
  console.log(`Starting Phase 1 Test for URL: ${url}`);
  
  const testResults: any = {
    url,
    projectId,
    extraction: null,
    analysis: null,
    error: null
  };

  try {
    // 1. EXTRACT
    console.log(`\n--- Step 1: Extraction ---`);
    const startTimeExtract = Date.now();
    const extractResult = await extractCompetitorUrl(projectId, url);
    const extractDuration = Date.now() - startTimeExtract;
    
    testResults.extraction = {
      durationMs: extractDuration,
      competitorId: extractResult.competitorId,
      title: extractResult.title,
      contentExtractedLength: extractResult.content.length
    };
    console.log(`Extraction Success: ${extractResult.title}`);

    // 2. ANALYZE
    console.log(`\n--- Step 2: Analysis ---`);
    const startTimeAnalyze = Date.now();
    const analyzeResult = await analyzeCompetitor(extractResult.competitorId, projectId, extractResult.content);
    const analyzeDuration = Date.now() - startTimeAnalyze;
    
    testResults.analysis = {
      durationMs: analyzeDuration,
      analysisId: analyzeResult.analysisId,
      inputPrompt: analyzeResult.inputPrompt,
      outputData: analyzeResult.data,
      metrics: analyzeResult.metrics
    };
    console.log(`Analysis Success. ID: ${analyzeResult.analysisId}`);

  } catch (error: any) {
    console.error(`\nTest Failed:`, error.message);
    testResults.error = error.message;
  } finally {
    // Write results to file
    const outputPath = path.join(process.cwd(), 'test-phase1-post-bridge-output.json');
    fs.writeFileSync(outputPath, JSON.stringify(testResults, null, 2));
    console.log(`\nTest results written to: ${outputPath}`);
  }
}

runTest();
