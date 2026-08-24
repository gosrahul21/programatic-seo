import puppeteer, { Browser, Page } from 'puppeteer';

class PuppeteerHelper {
  private browser: Browser | null = null;
  private page: Page | null = null;

  async init() {
    if (this.browser) return;
    this.browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    this.page = await this.browser.newPage();
    await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await this.page.setExtraHTTPHeaders({
      'Accept-Language': 'en-US,en;q=0.9',
    });
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }

  async fetchText(url: string, timeoutMs = 15000): Promise<string | null> {
    await this.init();
    if (!this.page) return null;
    
    try {
      // First, try navigating directly
      const response = await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      if (response && response.ok()) {
        return await response.text();
      }
      return null;
    } catch (err: any) {
      if (err.message && err.message.includes('ERR_ABORTED')) {
        // ERR_ABORTED often means Chrome tried to download the XML file instead of rendering it.
        // We can bypass this by executing a fetch inside the browser context.
        console.log(`[PuppeteerHelper] Navigation aborted for ${url}, attempting in-page fetch...`);
        try {
          // Extract origin to avoid CORS
          const origin = new URL(url).origin;
          await this.page.goto(origin, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
          // Now fetch the URL from within the page
          const text = await this.page.evaluate(async (targetUrl) => {
            const r = await fetch(targetUrl);
            if (!r.ok) return null;
            return await r.text();
          }, url);
          return text;
        } catch (innerErr) {
          console.error(`[PuppeteerHelper] In-page fetch failed for ${url}:`, innerErr);
          return null;
        }
      }
      console.error(`[PuppeteerHelper] Fetch failed for ${url}:`, err.message);
      return null;
    }
  }

  async fetchHtml(url: string, timeoutMs = 15000): Promise<string | null> {
    await this.init();
    if (!this.page) return null;
    
    try {
      const response = await this.page.goto(url, { waitUntil: 'networkidle2', timeout: timeoutMs });
      if (!response || response.status() >= 400) {
         if (response && response.status() !== 403 && response.status() !== 429) {
           return null;
         }
      }
      return await this.page.content();
    } catch (err: any) {
      console.error(`[PuppeteerHelper] Fetch HTML failed for ${url}:`, err.message);
      return null;
    }
  }
}

export const puppeteerHelper = new PuppeteerHelper();
