import { GoogleGenerativeAI, Schema, SchemaType } from '@google/generative-ai';
import { z } from 'zod';
import dotenv from 'dotenv';
import pRetry from 'p-retry';
import { PromptPayload } from '../prompts/types.js';
dotenv.config();

// Initialize Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'MISSING_API_KEY');

export type LLMProvider = 'gemini' | 'openai' | 'claude';

export const GeneratedArticleSchema = z.object({
  title: z.string(),
  metaTitle: z.string().optional(),
  metaDescription: z.string().optional(),
  markdownContent: z.string()
});

export type GeneratedArticle = z.infer<typeof GeneratedArticleSchema>;

export interface GenerationOptions {
  promptPayload: PromptPayload;
  provider?: LLMProvider;
  modelOverride?: string;
  useSearchGrounding?: boolean;
  expectJson?: boolean;
}

export interface ObservabilityMetrics {
  requestId?: string;
  inputTokenCount: number;
  outputTokenCount: number;
  estimatedCost: number;
  latencyMs: number;
  retryCount: number;
}

export interface GenerationResult {
  data: any;
  metrics: ObservabilityMetrics;
}

// Basic static cost calculator based on public pricing (per 1M tokens)
function calculateEstimatedCost(model: string, inputTokens: number, outputTokens: number): number {
  let inputPricePerM = 0;
  let outputPricePerM = 0;

  if (model.includes('gemini-2.5-flash-lite')) {
    inputPricePerM = 0.075;
    outputPricePerM = 0.30;
  } else if (model.includes('gemini-2.5-flash')) {
    inputPricePerM = 0.075;
    outputPricePerM = 0.30;
  } else if (model.includes('claude-3-5-sonnet')) {
    inputPricePerM = 3.00;
    outputPricePerM = 15.00;
  } else if (model.includes('gpt-4o')) {
    inputPricePerM = 5.00;
    outputPricePerM = 15.00;
  }

  return (inputTokens / 1_000_000) * inputPricePerM + (outputTokens / 1_000_000) * outputPricePerM;
}

let lastRequestTime = 0;
const MIN_DELAY_MS = 30000; // 30 seconds between requests (2 per minute)
let rateLimitPromise = Promise.resolve();

async function enforceRateLimit() {
  const waitPromise = rateLimitPromise.then(async () => {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    if (timeSinceLastRequest < MIN_DELAY_MS && lastRequestTime !== 0) {
      const waitTime = MIN_DELAY_MS - timeSinceLastRequest;
      console.log(`[Rate Limit] Pausing for ${waitTime}ms to respect 2 requests/min quota...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    lastRequestTime = Date.now();
  });
  
  rateLimitPromise = waitPromise.catch(() => {});
  await waitPromise;
}

/**
 * Main content generation orchestration function with automatic retries and observability tracking.
 */
export async function generateContent(options: GenerationOptions): Promise<GenerationResult> {
  await enforceRateLimit();
  
  const provider = options.provider || 'gemini';
  let retryCount = 0;

  const executeGeneration = async () => {
    switch (provider) {
      case 'gemini':
        return await generateWithGemini(options);
      case 'openai':
        return await generateWithOpenAI(options);
      case 'claude':
        return await generateWithClaude(options);
      default:
        throw new Error(`Unsupported provider: ${provider}`);
    }
  };

  const result = await pRetry(executeGeneration, {
    retries: 3,
    factor: 2,
    minTimeout: 2000,
    maxTimeout: 10000,
    onFailedAttempt: error => {
      retryCount++;
      console.warn(`[LLMService] Attempt ${error.attemptNumber} failed. Error: ${error.message}. Retrying...`);
    },
  });

  // Inject retry count into final metrics
  result.metrics.retryCount = retryCount;
  return result;
}

/**
 * Gemini Integration using Structured JSON Output, Grounding, and Observability
 */
async function generateWithGemini(options: GenerationOptions): Promise<GenerationResult> {
  const { promptPayload, modelOverride, useSearchGrounding } = options;
  const modelName = modelOverride || 'gemini-1.5-pro';
  
  const modelOptions: any = {
    model: modelName,
    generationConfig: {
      maxOutputTokens: 8192,
    },
  };

  if (!useSearchGrounding && options.expectJson !== false) {
    modelOptions.generationConfig.responseMimeType = "application/json";
  }

  if (promptPayload.systemInstruction) {
    modelOptions.systemInstruction = promptPayload.systemInstruction;
  }

  if (useSearchGrounding) {
    modelOptions.tools = [{ googleSearch: {} }];
  }

  const model = genAI.getGenerativeModel(modelOptions);
  
  const startTime = Date.now();
  
  try {
    console.log(`\n--- [LLM Request] ---`);
    console.log(`Model: ${modelName}`);
    console.log(`Prompt Preview: ${promptPayload.userPrompt.substring(0, 300)}...`);
    console.log(`---------------------\n`);

    const result = await model.generateContent(promptPayload.userPrompt);
    const latencyMs = Date.now() - startTime;
    
    // Extract metadata
    const candidate = result.response.candidates?.[0];
    const usage = result.response.usageMetadata;
    const inputTokenCount = usage?.promptTokenCount || 0;
    const outputTokenCount = usage?.candidatesTokenCount || 0;
    
    const estimatedCost = calculateEstimatedCost(modelName, inputTokenCount, outputTokenCount);

    let text = result.response.text();
    
    console.log(`\n--- [LLM Response] ---`);
    console.log(`Tokens: ${inputTokenCount} in, ${outputTokenCount} out`);
    console.log(`Text Preview: ${text.substring(0, 300)}...`);
    console.log(`----------------------\n`);

    if (options.expectJson === false) {
      return {
        data: text,
        metrics: {
          inputTokenCount,
          outputTokenCount,
          estimatedCost,
          latencyMs,
          retryCount: 0
        }
      };
    }

    text = text.replace(/^```(json)?\n?/, '').replace(/\n?```$/, '').trim();
    
    try {
      const data = JSON.parse(text);
      
      return {
        data,
        metrics: {
          inputTokenCount,
          outputTokenCount,
          estimatedCost,
          latencyMs,
          retryCount: 0 // Will be updated by pRetry wrapper
        }
      };
    } catch (parseError: any) {
      throw new Error(`[LLM Validation Error] Failed to parse JSON. Details: ${parseError.message}`);
    }
  } catch (apiError: any) {
    throw new Error(`[LLM API Error] Model ${modelName} failed: ${apiError.message}`);
  }
}

/**
 * OpenAI Provider (Stub for Premium Writing Phase)
 */
async function generateWithOpenAI(options: GenerationOptions): Promise<GenerationResult> {
  const modelName = options.modelOverride || 'gpt-4o';
  return {
    data: {
      title: "OpenAI Generated Article",
      markdownContent: "# Hello from OpenAI\nThis is a premium stub."
    },
    metrics: {
      inputTokenCount: 100,
      outputTokenCount: 500,
      estimatedCost: calculateEstimatedCost(modelName, 100, 500),
      latencyMs: 1500,
      retryCount: 0
    }
  };
}

/**
 * Claude Provider (Stub for Premium Writing Phase)
 */
async function generateWithClaude(options: GenerationOptions): Promise<GenerationResult> {
  const modelName = options.modelOverride || 'claude-3-5-sonnet';
  return {
    data: {
      title: "Claude Generated Article",
      markdownContent: "# Hello from Claude\nThis is a premium stub."
    },
    metrics: {
      inputTokenCount: 100,
      outputTokenCount: 500,
      estimatedCost: calculateEstimatedCost(modelName, 100, 500),
      latencyMs: 1500,
      retryCount: 0
    }
  };
}
