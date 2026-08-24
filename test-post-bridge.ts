import { fetchBlogList } from './src/scripts/blogListSearch.js';
import { detectNewBlogsForDomain } from './src/services/diffDetectorService.js';

async function main() {
  console.log("Testing fetchBlogList('post-bridge.com')...");
  const result = await fetchBlogList('post-bridge.com');
  console.log(JSON.stringify(result, null, 2));
}

main().catch(console.error);
