import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(process.cwd(), '.env') });

import { prisma } from './src/db/prismaClient.js';

async function main() {
  const comps = await prisma.competitor.findMany({
    select: { domain: true, url: true }
  });
  console.log(comps);
}
main().catch(console.error);
