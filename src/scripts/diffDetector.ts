// diff-detector.js
import fs from "fs/promises";
import * as cheerio from "cheerio"; // npm install cheerio node-fetch
import { findBlogListingPage } from "./blogListSearch.js";

const domain = process.argv[2] || "postiz.com";
const STORAGE_FILE = `./${domain}_known_urls.json`;

// Step 2: Purani stored list load karo
async function loadKnownUrls() {
  try {
    const data = await fs.readFile(STORAGE_FILE, "utf-8");
    return new Set(JSON.parse(data));
  } catch {
    return new Set(); // pehli baar run ho raha hai
  }
}

// Step 3: Naye URLs save karo
async function saveKnownUrls(urlSet) {
  await fs.writeFile(STORAGE_FILE, JSON.stringify([...urlSet], null, 2));
}

// Step 4: Diff detection ka core logic
async function detectNewBlogs() {
  console.log(`Finding blog listing page for ${domain}...`);
  const listPageResult = await findBlogListingPage(domain);
  
  if (!listPageResult) {
    console.log(`Could not find a blog listing page for ${domain}`);
    return;
  }
  
  const BLOG_LIST_URL = listPageResult.pageUrl;
  console.log(`Found blog listing page: ${BLOG_LIST_URL}`);
  
  const currentBlogs = listPageResult.blogs;
  const currentUrls = new Set(currentBlogs.map((b) => b.url));

  const knownUrls = await loadKnownUrls();

  // Diff: current mein hai but known mein nahi
  const newBlogs = currentBlogs.filter((b) => !knownUrls.has(b.url));

  if (newBlogs.length === 0) {
    console.log("No new blogs found.");
  } else {
    console.log(`Found ${newBlogs.length} new blog(s):`);
    newBlogs.forEach((b) => console.log(`  → ${b.title}\n    ${b.url}`));
  }

  // Update storage (union of old + new)
  const updatedSet = new Set([...knownUrls, ...currentUrls]);
  await saveKnownUrls(updatedSet);

  return newBlogs; // ye array point 6 (fetch worker) ko pass karoge
}

// Run
detectNewBlogs().catch(console.error);