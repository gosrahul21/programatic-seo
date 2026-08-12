import { sanityClient } from '../services/sanityService.js';

async function checkCategories() {
  const posts = await sanityClient.fetch(`*[_type == "post"] | order(_createdAt desc)[0...5]`);
  posts.forEach((p: any) => {
    console.log(`Post ID: ${p._id}`);
    console.log(`  category:`, p.category);
    console.log(`  Category:`, p.Category);
    console.log(`  categories:`, p.categories);
  });
}

checkCategories().catch(console.error);
