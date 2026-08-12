import { sanityClient } from '../services/sanityService.js';

async function investigate() {
  console.log('Fetching document types...');
  // Query to find all distinct document types in the dataset
  const types = await sanityClient.fetch(`array::unique(*._type)`);
  console.log('Available Document Types:', types);

  // If there's a domain or project type, let's fetch one to see its structure
  const possibleProjectTypes = types.filter((t: string) => 
    t.toLowerCase().includes('domain') || 
    t.toLowerCase().includes('project') ||
    t.toLowerCase() === 'post'
  );

  for (const type of possibleProjectTypes) {
    console.log(`\n--- Sample document for type: ${type} ---`);
    const sample = await sanityClient.fetch(`*[_type == $type][0]`, { type });
    console.log(JSON.stringify(sample, null, 2));
  }
}

investigate().catch(console.error);
