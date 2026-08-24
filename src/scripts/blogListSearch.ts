/**
 * blogListService.js
 *
 * Service to discover and fetch a website's blog listing.
 * Works for any domain (competitor SEO tracking use case).
 *
 * Strategy (in priority order):
 *   1. robots.txt -> look for "Sitemap:" entries
 *   2. Common sitemap paths (sitemap.xml, sitemap_index.xml, etc.)
 *   3. RSS/Atom feed paths
 *   4. Fallback: scrape a guessed blog listing page (/blog, /insights, etc.)
 *
 * Install deps:
 *   npm install cheerio node-fetch xml2js
 */

import * as cheerio from "cheerio";
import { parseStringPromise } from "xml2js";

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; SEOWorkerBot/1.0; +https://example.com/bot)",
};

const COMMON_SITEMAP_PATHS = [
  "/sitemap.xml",
  "/sitemap_index.xml",
  "/sitemap-index.xml",
  "/sitemap-0.xml",
  "/post-sitemap.xml",
  "/blog-sitemap.xml",
  "/blog/sitemap.xml",
];

const COMMON_FEED_PATHS = [
  "/feed",
  "/rss.xml",
  "/rss",
  "/atom.xml",
  "/blog/feed",
];

const COMMON_BLOG_PATHS = [
  "/blog",
  "/insights",
  "/journal",
  "/articles",
  "/resources",
  "/news",
];

import { puppeteerHelper } from './puppeteerHelper.js';

// ---------- Low level fetch helper ----------
async function safeFetchText(url: string, timeoutMs = 15000) {
  return await puppeteerHelper.fetchText(url, timeoutMs);
}

async function safeFetchHtml(url: string, timeoutMs = 15000) {
  return await puppeteerHelper.fetchHtml(url, timeoutMs);
}

// ---------- Step 1: robots.txt ----------
async function getSitemapsFromRobots(domain) {
  const text = await safeFetchText(`https://${domain}/robots.txt`);
  if (!text) return [];
  return text
    .split("\n")
    .filter((line) => line.toLowerCase().startsWith("sitemap:"))
    .map((line) => line.split(":").slice(1).join(":").trim())
    .filter(Boolean);
}

// ---------- Step 2: guess common sitemap paths ----------
async function guessSitemaps(domain) {
  const found = [];
  for (const path of COMMON_SITEMAP_PATHS) {
    const url = `https://${domain}${path}`;
    const text = await safeFetchText(url);
    if (text && (text.includes("<urlset") || text.includes("<sitemapindex"))) {
      found.push(url);
    }
  }
  return found;
}

// ---------- Step 3: parse sitemap (recursive for sitemap index) ----------
async function parseSitemapUrls(sitemapUrl, depth = 0) {
  if (depth > 3) return []; // safety limit against infinite recursion
  const xml = await safeFetchText(sitemapUrl);
  if (!xml) return [];

  let parsed;
  try {
    parsed = await parseStringPromise(xml);
  } catch {
    return [];
  }

  // Sitemap index -> recurse into each sub-sitemap
  if (parsed.sitemapindex?.sitemap) {
    const subSitemaps = parsed.sitemapindex.sitemap.map((s) => s.loc[0]);
    const nested = await Promise.all(
      subSitemaps.map((url) => parseSitemapUrls(url, depth + 1))
    );
    return nested.flat();
  }

  // Regular urlset -> extract <loc> entries
  if (parsed.urlset?.url) {
    return parsed.urlset.url.map((u) => u.loc[0]);
  }

  return [];
}

// ---------- Step 4: RSS/Atom feed check ----------
async function findFeed(domain) {
  for (const path of COMMON_FEED_PATHS) {
    const url = `https://${domain}${path}`;
    const text = await safeFetchText(url);
    if (text && (text.includes("<rss") || text.includes("<feed"))) {
      return url;
    }
  }
  return null;
}

// ---------- Step 5: fallback HTML scrape of a blog listing page ----------
async function scrapeBlogListingPage(url) {
  const html = await safeFetchHtml(url);
  if (!html) return null;

  const $ = cheerio.load(html);
  const blogs = new Map();

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    const title = $(el).text().trim();
    if (!href || !title) return;

    // heuristic: link path looks like a blog post, not a category/tag/pagination link
    const isBlogPost =
      /\/(blog|insights|journal|articles|news)\/[a-z0-9-]+$/i.test(href) &&
      !/\/(category|tags|tag|author|page)\b/i.test(href);

    if (isBlogPost) {
      const absoluteUrl = href.startsWith("http") ? href : new URL(href, url).toString();
      if (!blogs.has(absoluteUrl)) {
        blogs.set(absoluteUrl, { url: absoluteUrl, title });
      }
    }
  });

  return { pageUrl: url, blogs: [...blogs.values()] };
}

export async function findBlogListingPage(domain) {
  for (const path of COMMON_BLOG_PATHS) {
    const url = `https://${domain}${path}`;
    const result = await scrapeBlogListingPage(url);
    if (result && result.blogs.length > 0) {
      return result;
    }
  }
  return null;
}

// ---------- Public API: discover + fetch blog list for a domain ----------
export async function fetchBlogList(domain: string, pathsArray: string[] = ["/blog", "/insights", "/journal", "/articles", "/news", "/tools", "/apps", "/calculators", "/generators", "/free-tools"]) {
  domain = domain.replace(/^https?:\/\//, "").replace(/\/$/, "");

  // Build dynamic regex from pathsArray (e.g. ['/blog', '/tools'])
  // remove leading slashes for regex matching
  const regexPaths = pathsArray.map(p => p.replace(/^\//, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const contentRegex = new RegExp(`\\/(${regexPaths.join('|')})\\/`, 'i');

  try {
    // 1. Try robots.txt
    let sitemaps = await getSitemapsFromRobots(domain);

    // 2. Fall back to common sitemap paths
    if (sitemaps.length === 0) {
      sitemaps = await guessSitemaps(domain);
    }

    // 3. If a sitemap exists, parse it and filter blog-like URLs
    if (sitemaps.length > 0) {
      let allUrls = [];
      for (const s of sitemaps) {
        const urls = await parseSitemapUrls(s);
        allUrls.push(...urls);
      }

      const contentUrls = allUrls.filter((u) => contentRegex.test(u));

      if (contentUrls.length > 0) {
        return {
          method: "sitemap",
          source: sitemaps,
          count: contentUrls.length,
          urls: contentUrls,
        };
      }
    }

    // 4. Try RSS/Atom feed
    const feed = await findFeed(domain);
    if (feed) {
      return { method: "feed", source: feed, count: null, urls: [] };
      // Note: feed XML parsing for post entries can be added similarly to sitemap parsing
    }

    // 5. Fallback: scrape a guessed blog listing page
    const scraped = await findBlogListingPage(domain);
    if (scraped) {
      return {
        method: "scrape",
        source: scraped.pageUrl,
        count: scraped.blogs.length,
        urls: scraped.blogs.map((b) => b.url),
        titles: scraped.blogs, // { url, title } pairs
      };
    }

    return { method: "not_found", source: null, count: 0, urls: [] };
  } finally {
    await puppeteerHelper.close();
  }
}