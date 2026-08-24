import puppeteer from 'puppeteer';

async function main() {
  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();
  
  const response = await page.goto('https://www.post-bridge.com/sitemap-0.xml', { waitUntil: 'domcontentloaded' });
  if (response) {
    const text = await response.text();
    console.log("Sitemap text length:", text.length);
    console.log("Start:", text.substring(0, 100));
  }
  
  await browser.close();
}

main().catch(console.error);
