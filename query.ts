import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(process.cwd(), '.env') });

import { prisma } from './src/db/prismaClient.js';

async function main() {
  const blogs = await prisma.competitorBlog.findMany({
    where: { url: { contains: 'post-bridge' } },
    select: { url: true }
  });
  console.log("DB Blogs count:", blogs.length);
  console.log("DB Blogs tools count:", blogs.filter(b => b.url.includes('tools')).length);
}
main().catch(console.error);
