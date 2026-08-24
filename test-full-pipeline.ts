import { detectNewBlogsForDomain } from './src/services/diffDetectorService.js';

async function main() {
  console.log("Testing detectNewBlogsForDomain('post-bridge.com')...");
  const result = await detectNewBlogsForDomain('post-bridge.com');
  console.log(JSON.stringify(result, null, 2));
}

main().catch(console.error);
