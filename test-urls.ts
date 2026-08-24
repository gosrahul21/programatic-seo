import { fetchBlogList } from './src/scripts/blogListSearch.js';

async function main() {
  console.log("Fetching for post-bridge.com...");
  const result = await fetchBlogList('post-bridge.com');
  console.log(result.urls);
}

main().catch(console.error);
