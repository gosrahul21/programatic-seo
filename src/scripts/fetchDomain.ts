import { sanityClient } from '../services/sanityService.js';

async function getDomain() {
  const domain = await sanityClient.fetch(`*[_type == "domain"][0]`);
  console.log('Domain document:', JSON.stringify(domain, null, 2));
}

getDomain().catch(console.error);
