import { config } from 'dotenv';
import { resolve } from 'path';

// Force dotenv to load from poc/.env
config({ path: resolve(process.cwd(), '.env') });

import { detectNewBlogsForDomain } from './src/services/diffDetectorService.js';

async function main() {
  console.log("Testing detectNewBlogsForDomain('post-bridge.com')...");
  console.log("DB URL:", process.env.DATABASE_URL?.substring(0, 30) + "...");
  const result = await detectNewBlogsForDomain('post-bridge.com');
  console.log("RESULT", result);
}
main().catch(console.error);
