/**
 * contentExtractor.ts
 *
 * Fetches and extracts structured content from a blog post URL.
 *
 * Extraction strategy (in priority order):
 *   1. JSON-LD structured data (Article / BlogPosting schema)
 *   2. OpenGraph / Twitter meta tags
 *   3. Standard HTML meta tags
 *   4. Heuristic main-content detection (article, main, [role=main], etc.)
 *   5. Full body text fallback
 *
 * Returns a typed ExtractedContent object with:
 *   - url, title, description, author, publishedAt, modifiedAt
 *   - bodyText (clean plain text)
 *   - wordCount, readingTimeMinutes
 *   - headings (h1–h3 list)
 *   - images (src + alt)
 *   - internalLinks, externalLinks
 *   - canonicalUrl, language
 */

import * as cheerio from "cheerio";
import puppeteer from "puppeteer";

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export interface ExtractedHeading {
  level: "h1" | "h2" | "h3";
  text: string;
}

export interface ExtractedImage {
  src: string;
  alt: string;
}

export interface ExtractedContent {
  url: string;
  canonicalUrl: string | null;
  language: string | null;

  // Article meta
  title: string | null;
  description: string | null;
  author: string | null;
  publishedAt: string | null;
  modifiedAt: string | null;

  // Body
  bodyText: string;
  wordCount: number;
  readingTimeMinutes: number;

  // Structure
  headings: ExtractedHeading[];
  images: ExtractedImage[];

  // Links (relative resolved to absolute)
  internalLinks: string[];
  externalLinks: string[];

  // Raw HTML of the best-guess content block (useful for further processing)
  contentHtml: string | null;

  // Extraction method used for body
  extractionMethod: "article-tag" | "main-tag" | "content-heuristic" | "body-fallback";

  // Any errors / warnings
  warnings: string[];
}

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────

const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

const FETCH_TIMEOUT_MS = 15_000;

/** CSS selectors tried in order to find the main content block */
const CONTENT_SELECTORS = [
  "article",
  "main",
  '[role="main"]',
  ".post-content",
  ".article-content",
  ".entry-content",
  ".blog-content",
  ".content-body",
  ".post-body",
  "#content",
  "#main-content",
  ".prose",
];

/** Tags to strip before extracting text (navigation, ads, etc.) */
const NOISE_SELECTORS = [
  "script",
  "style",
  "noscript",
  "nav",
  "header",
  "footer",
  "aside",
  ".sidebar",
  ".nav",
  ".menu",
  ".advertisement",
  ".ad",
  ".cookie-banner",
  ".newsletter-signup",
  ".related-posts",
  ".share-buttons",
  ".social-share",
  ".comments",
  "#comments",
];

// ─────────────────────────────────────────────
// Low-level fetch helper
// ─────────────────────────────────────────────

async function safeFetch(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<string | null> {
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();
    
    // Set a realistic User-Agent
    await page.setUserAgent(DEFAULT_HEADERS["User-Agent"]);
    
    // Abort requests for images, stylesheets, fonts to speed up fetching
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const type = req.resourceType();
      if (['image', 'stylesheet', 'font', 'media'].includes(type)) {
        req.abort();
      } else {
        req.continue();
      }
    });

    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    
    if (response && !response.ok()) {
      console.error(`Fetch failed with status ${response.status()} for URL: ${url}`);
      await browser.close();
      return null;
    }
    
    // Get full HTML after JS runs slightly
    const html = await page.content();
    await browser.close();
    return html;
  } catch (err: any) {
    console.error(`Fetch error: ${err.message}`);
    if (browser) await browser.close();
    return null;
  }
}

// ─────────────────────────────────────────────
// JSON-LD extraction
// ─────────────────────────────────────────────

interface JsonLdArticle {
  headline?: string;
  name?: string;
  description?: string;
  author?: { name?: string } | { name?: string }[];
  datePublished?: string;
  dateModified?: string;
}

function extractJsonLd($: cheerio.CheerioAPI): JsonLdArticle | null {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i++) {
    try {
      const raw = $(scripts[i]).html() ?? "";
      const parsed = JSON.parse(raw);
      // Handle both single object and @graph array
      const candidates = Array.isArray(parsed["@graph"])
        ? parsed["@graph"]
        : [parsed];
      for (const item of candidates) {
        const type: string = item["@type"] ?? "";
        if (/Article|BlogPosting|NewsArticle|TechArticle/i.test(type)) {
          return item as JsonLdArticle;
        }
      }
    } catch {
      // malformed JSON-LD – skip
    }
  }
  return null;
}

function getAuthorFromJsonLd(jsonLd: JsonLdArticle): string | null {
  if (!jsonLd.author) return null;
  if (Array.isArray(jsonLd.author)) {
    return jsonLd.author.map((a) => a.name ?? "").filter(Boolean).join(", ") || null;
  }
  return jsonLd.author.name ?? null;
}

// ─────────────────────────────────────────────
// Meta tag helpers
// ─────────────────────────────────────────────

function metaContent($: cheerio.CheerioAPI, ...selectors: string[]): string | null {
  for (const sel of selectors) {
    const val = $(sel).attr("content")?.trim();
    if (val) return val;
  }
  return null;
}

// ─────────────────────────────────────────────
// Content-block selection heuristic
// ─────────────────────────────────────────────

type ExtractionMethod = ExtractedContent["extractionMethod"];

function findContentBlock($: cheerio.CheerioAPI): {
  html: string;
  method: ExtractionMethod;
} {
  for (const selector of CONTENT_SELECTORS) {
    const el = $(selector).first();
    if (el.length && el.text().trim().length > 200) {
      const method: ExtractionMethod =
        selector === "article"
          ? "article-tag"
          : selector === "main" || selector === '[role="main"]'
          ? "main-tag"
          : "content-heuristic";
      return { html: el.html() ?? "", method };
    }
  }
  // Final fallback: whole body
  return { html: $("body").html() ?? "", method: "body-fallback" };
}

// ─────────────────────────────────────────────
// Text cleaning
// ─────────────────────────────────────────────

function htmlToPlainText($: cheerio.CheerioAPI, html: string): string {
  const $fragment = cheerio.load(html);

  // Remove noise inside the content block too
  NOISE_SELECTORS.forEach((sel) => $fragment(sel).remove());

  // Replace block-level elements with newlines to preserve structure
  $fragment("p, div, br, li, h1, h2, h3, h4, h5, h6").each((_, el) => {
    $fragment(el).prepend("\n");
  });

  return $fragment.text()
    .replace(/\t/g, " ")
    .replace(/ {2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ─────────────────────────────────────────────
// Link extraction
// ─────────────────────────────────────────────

function extractLinks(
  $: cheerio.CheerioAPI,
  baseUrl: string
): { internal: string[]; external: string[] } {
  const origin = new URL(baseUrl).origin;
  const internal = new Set<string>();
  const external = new Set<string>();

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
      return;
    }
    try {
      const abs = new URL(href, baseUrl).toString();
      if (abs.startsWith(origin)) {
        internal.add(abs);
      } else {
        external.add(abs);
      }
    } catch {
      // skip malformed hrefs
    }
  });

  return { internal: [...internal], external: [...external] };
}

// ─────────────────────────────────────────────
// Image extraction
// ─────────────────────────────────────────────

function extractImages($: cheerio.CheerioAPI, baseUrl: string): ExtractedImage[] {
  const images: ExtractedImage[] = [];
  $("img[src]").each((_, el) => {
    const src = $(el).attr("src")?.trim() ?? "";
    const alt = $(el).attr("alt")?.trim() ?? "";
    try {
      const absSrc = new URL(src, baseUrl).toString();
      // Skip data URIs (tracking pixels, placeholders)
      if (!absSrc.startsWith("data:")) {
        images.push({ src: absSrc, alt });
      }
    } catch {
      // skip
    }
  });
  return images;
}

// ─────────────────────────────────────────────
// Heading extraction
// ─────────────────────────────────────────────

function extractHeadings($: cheerio.CheerioAPI): ExtractedHeading[] {
  const headings: ExtractedHeading[] = [];
  $("h1, h2, h3").each((_, el) => {
    const tag = (el as cheerio.Element).tagName as "h1" | "h2" | "h3";
    const text = $(el).text().trim();
    if (text) headings.push({ level: tag, text });
  });
  return headings;
}

// ─────────────────────────────────────────────
// Word count + reading time
// ─────────────────────────────────────────────

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function estimateReadingTime(words: number, wpm = 200): number {
  return Math.ceil(words / wpm);
}

// ─────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────

/**
 * Fetches a blog post URL and extracts structured content from it.
 *
 * @param url  The full URL of the blog post (e.g. "https://example.com/blog/my-post")
 * @returns    A populated ExtractedContent object, or null if the page could not be fetched.
 */
export async function extractContent(url: string): Promise<ExtractedContent | null> {
  const warnings: string[] = [];

  // ── Fetch ─────────────────────────────────
  const html = await safeFetch(url);
  if (!html) {
    return null;
  }

  // ── Parse ─────────────────────────────────
  const $ = cheerio.load(html);

  // ── Strip global noise from the DOM ───────
  NOISE_SELECTORS.forEach((sel) => $(sel).remove());

  // ── JSON-LD ───────────────────────────────
  const jsonLd = extractJsonLd($);

  // ── Title ─────────────────────────────────
  const title =
    jsonLd?.headline ??
    jsonLd?.name ??
    metaContent($, 'meta[property="og:title"]', 'meta[name="twitter:title"]') ??
    $("title").first().text().trim() ??
    null;

  // ── Description ───────────────────────────
  const description =
    jsonLd?.description ??
    metaContent(
      $,
      'meta[name="description"]',
      'meta[property="og:description"]',
      'meta[name="twitter:description"]'
    ) ??
    null;

  // ── Author ────────────────────────────────
  const author =
    getAuthorFromJsonLd(jsonLd ?? {}) ??
    metaContent($, 'meta[name="author"]', 'meta[property="article:author"]') ??
    ($('[rel="author"]').first().text().trim() ||
      $(".author-name, .post-author, .byline").first().text().trim() ||
      null);

  // ── Dates ─────────────────────────────────
  const publishedAt =
    jsonLd?.datePublished ??
    metaContent($, 'meta[property="article:published_time"]') ??
    $("time[datetime]").first().attr("datetime") ??
    null;

  const modifiedAt =
    jsonLd?.dateModified ??
    metaContent($, 'meta[property="article:modified_time"]') ??
    null;

  // ── Canonical ─────────────────────────────
  const canonicalUrl =
    $('link[rel="canonical"]').attr("href")?.trim() ?? null;

  // ── Language ──────────────────────────────
  const language =
    $("html").attr("lang")?.trim() ??
    metaContent($, 'meta[http-equiv="content-language"]') ??
    null;

  // ── Main content block ────────────────────
  const { html: contentHtml, method: extractionMethod } = findContentBlock($);

  if (extractionMethod === "body-fallback") {
    warnings.push("Could not detect a specific content block; fell back to full body.");
  }

  // ── Plain text ────────────────────────────
  const bodyText = htmlToPlainText($, contentHtml);

  const wc = countWords(bodyText);
  if (wc < 100) {
    warnings.push(`Low word count (${wc}); content extraction may be incomplete.`);
  }

  // ── Structure ─────────────────────────────
  const headings = extractHeadings($);
  const images = extractImages($, url);
  const { internal: internalLinks, external: externalLinks } = extractLinks($, url);

  return {
    url,
    canonicalUrl,
    language,
    title,
    description,
    author,
    publishedAt,
    modifiedAt,
    bodyText,
    wordCount: wc,
    readingTimeMinutes: estimateReadingTime(wc),
    headings,
    images,
    internalLinks,
    externalLinks,
    contentHtml,
    extractionMethod,
    warnings,
  };
}

// ─────────────────────────────────────────────
// CLI runner  (tsx contentExtractor.ts <url>)
// ─────────────────────────────────────────────

const isCli =
  process.argv[1]?.endsWith("contentExtractor.ts") ||
  process.argv[1]?.endsWith("contentExtractor.js");

if (isCli) {
  const targetUrl = process.argv[2];
  if (!targetUrl) {
    console.error("Usage: tsx contentExtractor.ts <blog-url>");
    process.exit(1);
  }

  console.log(`\nExtracting content from: ${targetUrl}\n`);
  extractContent(targetUrl).then((result) => {
    if (!result) {
      console.error("Failed to fetch or parse the URL.");
      process.exit(1);
    }

    console.log("=== Extracted Content ===");
    console.log(`Title            : ${result.title}`);
    console.log(`Author           : ${result.author}`);
    console.log(`Published        : ${result.publishedAt}`);
    console.log(`Modified         : ${result.modifiedAt}`);
    console.log(`Language         : ${result.language}`);
    console.log(`Canonical URL    : ${result.canonicalUrl}`);
    console.log(`Description      : ${result.description}`);
    console.log(`Word Count       : ${result.wordCount}`);
    console.log(`Reading Time     : ~${result.readingTimeMinutes} min`);
    console.log(`Extraction Method: ${result.extractionMethod}`);

    console.log(`\nHeadings (${result.headings.length}):`);
    result.headings.forEach((h) => console.log(`  [${h.level}] ${h.text}`));

    console.log(`\nImages (${result.images.length}):`);
    result.images.slice(0, 5).forEach((img) =>
      console.log(`  ${img.src}  [alt: ${img.alt || "(none)"}]`)
    );

    console.log(`\nInternal Links: ${result.internalLinks.length}`);
    console.log(`External Links: ${result.externalLinks.length}`);

    if (result.warnings.length) {
      console.log(`\n⚠ Warnings:`);
      result.warnings.forEach((w) => console.log(`  - ${w}`));
    }

    console.log("\n=== Body Text Preview (first 600 chars) ===");
    console.log(result.bodyText);
  });
}
