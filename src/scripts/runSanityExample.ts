import { createBlogPost, getProjectData } from '../services/sanityService.js';
import crypto from 'crypto';

// Helper to generate unique keys for Portable Text blocks (Required by Sanity)
const generateKey = () => crypto.randomBytes(6).toString('hex');

async function runExample() {
  console.log('Running createBlogPost example...');

  try {
    const projectId = 'bsplxesb'; 
    const projectData = await getProjectData(projectId);
    console.log(`Fetched dynamic project data for ID: ${projectId}`);

    const newPost = await createBlogPost({
      title: 'TikTok vs YouTube Shorts for Beginners (2026)',
      slug: {
        _type: 'slug',
        current: 'tiktok-vs-youtube-shorts-2026'
      },
      domainName: projectData?.domainName || 'truemindlabs.com',
      category: projectData?.category || 'blog',
      tags: projectData?.tags || ['SEO'],
      metaData: projectData?.metaData || {
        metaTitle: 'TikTok vs YouTube Shorts',
        metaDescription: 'Which platform should you start with?'
      },
      
      // Building the content array with headings that match your TOC extractor
      content: [
        {
          _key: generateKey(),
          _type: 'block',
          style: 'normal',
          children: [
            { _key: generateKey(), _type: 'span', marks: [], text: "If you're brand new to short-form video, you're not really choosing between two apps..." },
          ],
        },
        // H2 HEADING - This will be picked up by your extractHeadings function!
        {
          _key: generateKey(),
          _type: 'block',
          style: 'h2', // Matches block.style === 'h2'
          children: [
            { _key: generateKey(), _type: 'span', marks: [], text: "The 5 Questions That Actually Decide This" },
          ],
        },
        // H3 HEADING - This will also be picked up by your TOC extractor
        {
          _key: generateKey(),
          _type: 'block',
          style: 'h3', // Matches block.style === 'h3'
          children: [
            { _key: generateKey(), _type: 'span', marks: [], text: "Video Length Limits (Verified Against Each Platform's Own Rules)" },
          ],
        },
        {
          _key: generateKey(),
          _type: 'block',
          style: 'normal',
          children: [
            { _key: generateKey(), _type: 'span', marks: [], text: "TikTok is built for fast discovery..." },
          ],
        },
      ],
      
      publishedAt: new Date().toISOString(),
      author: 'Rahul Goswami', // Dynamic Author Name
    });

    console.log('Success! Result:', newPost);
  } catch (error) {
    console.error('Error running example:', error);
  }
}

runExample();
