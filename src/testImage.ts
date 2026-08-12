import { generateImage } from './services/imageService.js';
import fs from 'fs';

async function test() {
  try {
    const buffer = await generateImage({ prompt: 'A simple red apple', provider: 'gemini' });
    fs.writeFileSync('test-apple.png', buffer);
    console.log('Successfully generated test-apple.png');
  } catch (e) {
    console.error('Failed to generate image:', e);
  }
}

test();
