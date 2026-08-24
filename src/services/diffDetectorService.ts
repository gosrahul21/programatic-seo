import { fetchBlogList } from '../scripts/blogListSearch.js';
import { prisma } from '../db/prismaClient.js';
import * as cheerio from "cheerio";
import { puppeteerHelper } from '../scripts/puppeteerHelper.js';

export interface DiffResult {
  domain: string;
  isFirstRun: boolean;
  newBlogs: Array<{ url: string; title: string }>;
}

export async function detectNewBlogsForDomain(domain: string, competitorId?: string): Promise<DiffResult | null> {
  console.log(`[DiffDetector] Checking for new blogs on ${domain}...`);
  
  let competitor;
  if (competitorId) {
    competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
  } else {
    competitor = await prisma.competitor.findFirst({ where: { url: { contains: domain } } });
  }

  const monitoredPaths = competitor?.monitoredPaths || "/blog,/insights,/journal,/articles,/news,/tools,/apps,/calculators,/generators,/free-tools";
  const pathsArray = monitoredPaths.split(',').map(p => p.trim()).filter(Boolean);

  const listPageResult = await fetchBlogList(domain, pathsArray);
  if (!listPageResult || listPageResult.method === "not_found" || !listPageResult.urls) {
    console.log(`[DiffDetector] Could not find a blog listing page or sitemap for ${domain}`);
    return null;
  }
  
  // Normalize currentBlogs into { url, title } format
  const currentBlogs: Array<{ url: string; title: string }> = [];
  if (listPageResult.titles && listPageResult.titles.length > 0) {
    currentBlogs.push(...listPageResult.titles);
  } else if (listPageResult.urls.length > 0) {
    // Sitemaps only provide URLs, so we generate a fallback title
    for (const url of listPageResult.urls) {
      // Basic fallback: use the last segment of the URL path, capitalized
      let fallbackTitle = url.split('/').filter(Boolean).pop()?.replace(/-/g, ' ') || 'Untitled Page';
      fallbackTitle = fallbackTitle.charAt(0).toUpperCase() + fallbackTitle.slice(1);
      currentBlogs.push({ url, title: fallbackTitle });
    }
  }
  
  const currentUrls = new Set(currentBlogs.map(b => b.url));
  
  // Competitor is already fetched above
  
  // Robust Diffing: Instead of relying on extractedContent JSON, query the DB directly
  const existingBlogs = competitor 
    ? await prisma.competitorBlog.findMany({ where: { competitorId: competitor.id }, select: { url: true } })
    : [];
  
  const knownUrlsSet = new Set(existingBlogs.map(b => b.url));

  // Determine if it's the first run to prevent notification spam in the background worker
  let isFirstRun = false;
  if (competitor && existingBlogs.length === 0) {
    // If they have no blogs but they DO have a JSON array in extractedContent, it's not a first run
    // (This handles the case where the previous bug saved JSON but failed to save blogs)
    const hasJsonArray = competitor.extractedContent && competitor.extractedContent.trim().startsWith('[');
    isFirstRun = !hasJsonArray;
  }

  const newBlogs = currentBlogs.filter((b: any) => !knownUrlsSet.has(b.url));

  if (newBlogs.length === 0) {
    console.log(`[DiffDetector] No new blogs found for ${domain}.`);
  } else {
    console.log(`[DiffDetector] Found ${newBlogs.length} new blog(s) for ${domain}.`);
    
    if (competitor) {
      // Optional: keep extractedContent updated for legacy logic if needed
      const updatedUrls = Array.from(new Set([...Array.from(knownUrlsSet), ...currentUrls])) as string[];
      try {
        await prisma.competitor.update({
          where: { id: competitor.id },
          data: { extractedContent: JSON.stringify(updatedUrls) }
        });
      } catch (e) {
        console.error(`[DiffDetector] Failed to update extractedContent`, e);
      }
      
      // Bulk save new blogs to CompetitorBlog for much faster insertion
      const bulkData = newBlogs.map(blog => ({
        competitorId: competitor.id,
        url: blog.url,
        title: blog.title ? blog.title.replace(/\0/g, '') : null,
      }));

      try {
        await prisma.competitorBlog.createMany({
          data: bulkData,
          skipDuplicates: true,
        });
      } catch (e) {
        console.error(`[DiffDetector] Failed to bulk save blogs to DB`, e);
      }
    }
  }

  return {
    domain,
    isFirstRun,
    newBlogs
  };
}
