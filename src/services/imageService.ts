import dotenv from 'dotenv';
import OpenAI from 'openai';
dotenv.config();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || 'MISSING_OPENAI_API_KEY'
});

export type ImageStyle = 'handwritten' | 'structured-infographic' | 'photorealistic';
export type ImageProvider = 'gemini' | 'openai';

export interface ImageGenerationOptions {
  prompt: string;
  style?: ImageStyle;
  provider?: ImageProvider;
}

/**
 * Generates an image using the specified provider and returns a Buffer.
 */
export async function generateImage({ prompt, style = 'photorealistic', provider = 'openai' }: ImageGenerationOptions): Promise<Buffer> {
  console.log(`[ImageService] Generating ${style} image using ${provider} for prompt: "${prompt}"...`);
  
  if (provider === 'openai') {
    return generateWithOpenAI(prompt, style);
  } else if (provider === 'gemini') {
    return generateWithGemini(prompt, style);
  } else {
    throw new Error(`Unsupported image provider: ${provider}`);
  }
}

async function generateWithOpenAI(prompt: string, style: ImageStyle): Promise<Buffer> {
  try {
    const stylePrompt = style === 'handwritten' 
      ? `A handwritten sketch style: ${prompt}` 
      : style === 'structured-infographic'
      ? `A clean, structured infographic: ${prompt}`
      : `A photorealistic image: ${prompt}`;

    const response = await openai.images.generate({
      model: "dall-e-3",
      prompt: stylePrompt,
      n: 1,
      size: "1024x1024",
      response_format: "b64_json",
    });

    const b64 = response.data?.[0]?.b64_json;
    if (!b64) throw new Error("No image data returned from OpenAI");

    console.log(`[ImageService] Successfully generated image with OpenAI.`);
    return Buffer.from(b64, 'base64');
  } catch (error) {
    console.error('[ImageService] Failed to generate image with OpenAI:', error);
    throw error;
  }
}

async function generateWithGemini(prompt: string, style: ImageStyle): Promise<Buffer> {
  try {
    const stylePrompt = style === 'handwritten' 
      ? `A handwritten sketch style: ${prompt}` 
      : style === 'structured-infographic'
      ? `A clean, structured infographic: ${prompt}`
      : `A photorealistic image: ${prompt}`;

    // Using Pollinations.ai as a free fallback for the POC since Gemini Imagen 3 
    // Developer API requires Vertex AI authentication.
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(stylePrompt)}?width=1024&height=1024&nologo=true`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Image API Error: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    console.log(`[ImageService] Successfully generated image.`);
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error('[ImageService] Failed to generate image:', error);
    throw error;
  }
}
