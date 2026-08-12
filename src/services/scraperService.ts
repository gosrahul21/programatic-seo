import puppeteer from 'puppeteer';
import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';

export interface ScrapedArticle {
  title: string;
  textContent: string;
  sourceUrl: string;
}

/**
 * Production-ready scraper that uses Puppeteer to render JavaScript-heavy sites
 * and @mozilla/readability to cleanly extract the article text, ignoring ads/navs.
 */
export async function scrapeCompetitorBlog(url: string): Promise<ScrapedArticle> {
  // Validate URL
  try {
    new URL(url);
  } catch (e) {
    throw new Error(`[Scraper] Invalid URL provided: ${url}`);
  }

  console.log(`[Scraper] Launching Headless Chrome to fetch: ${url}`);
  
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    
    const page = await browser.newPage();
    
    // Set a normal user agent to avoid basic bot blocks
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // Set default navigation timeout
    page.setDefaultNavigationTimeout(45000); 

    // Navigate and wait for network to be idle to ensure SPA frameworks render
    const response = await page.goto(url, { waitUntil: 'networkidle2' });
    
    if (!response || !response.ok()) {
      throw new Error(`[Scraper] Failed to fetch page. Status: ${response?.status()}`);
    }

    const html = await page.content();
    
    // Pass the raw HTML into JSDOM so Readability can parse it
    const doc = new JSDOM(html, { url });
    
    const reader = new Readability(doc.window.document);
    const article = reader.parse();
    
    if (!article || !article.textContent) {
      throw new Error(`[Scraper] Readability failed to extract article content from ${url}`);
    }

    // Clean up excessive whitespace
    const cleanText = article.textContent.replace(/\n\s*\n/g, '\n\n').trim();

    if (cleanText.length < 100) {
      throw new Error(`[Scraper] Extracted content is too short (${cleanText.length} chars). Possible paywall or bot block.`);
    }

    console.log(`[Scraper] Successfully extracted ${cleanText.length} characters from "${article.title}"`);

    return {
      title: article.title,
      textContent: cleanText,
      sourceUrl: url
    };
  } catch (error) {
    console.error(`[Scraper] Error scraping ${url}:`, error);
    throw error;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
