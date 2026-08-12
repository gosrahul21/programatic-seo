import { findBlogListingPage } from '../scripts/blogListSearch.js';
import { prisma } from '../db/prismaClient.js';

export interface DiffResult {
  domain: string;
  isFirstRun: boolean;
  newBlogs: Array<{ url: string; title: string }>;
}

export async function detectNewBlogsForDomain(domain: string): Promise<DiffResult | null> {
  console.log(`[DiffDetector] Checking for new blogs on ${domain}...`);
  
  const listPageResult = await findBlogListingPage(domain);
  if (!listPageResult || !listPageResult.blogs) {
    console.log(`[DiffDetector] Could not find a blog listing page for ${domain}`);
    return null;
  }
  
  const currentBlogs = listPageResult.blogs;
  const currentUrls = new Set(currentBlogs.map((b: any) => b.url));
  
  const competitor = await prisma.competitor.findFirst({ where: { url: { contains: domain } } });
  
  const knownUrlsArray = competitor?.extractedContent ? JSON.parse(competitor.extractedContent) : [];
  const isFirstRun = knownUrlsArray.length === 0;
  const knownUrlsSet = new Set(knownUrlsArray);

  const newBlogs = currentBlogs.filter((b: any) => !knownUrlsSet.has(b.url));

  if (newBlogs.length === 0) {
    console.log(`[DiffDetector] No new blogs found for ${domain}.`);
  } else {
    console.log(`[DiffDetector] Found ${newBlogs.length} new blog(s) for ${domain}.`);
    // Update the database with the new total known URLs
    const updatedUrls = Array.from(new Set([...knownUrlsArray, ...Array.from(currentUrls)])) as string[];
    
    if (competitor) {
      await prisma.competitor.update({
        where: { id: competitor.id },
        data: { extractedContent: JSON.stringify(updatedUrls) }
      });
    }
  }

  return {
    domain,
    isFirstRun,
    newBlogs
  };
}
