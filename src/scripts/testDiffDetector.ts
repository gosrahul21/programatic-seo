import dotenv from 'dotenv';
dotenv.config();
import { prisma } from '../db/prismaClient.js';
import { detectNewBlogsForDomain } from '../services/diffDetectorService.js';

async function run() {
  try {
    console.log('Starting test...');
    // test one of the urls
    const comp = await prisma.competitor.findFirst({ where: { domain: 'vegavid.com' } });
    console.log('Comp ID:', comp?.id);
  } catch (err) {
    console.error('ERROR OCCURRED:', err);
  }
}

run();
