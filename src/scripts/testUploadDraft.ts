import fs from 'fs/promises';
import crypto from 'crypto';
import { createBlogPost, getProjectData } from '../services/sanityService.js';

const generateKey = () => crypto.randomBytes(6).toString('hex');

// A very basic markdown to Sanity Portable Text parser for our specific draft
function parseMarkdownToBlocks(markdown: string) {
  const blocks: any[] = [];
  const paragraphs = markdown.split('\n\n').filter(p => p.trim() !== '');

  for (const p of paragraphs) {
    if (p.startsWith('# ')) {
      // Ignore H1, we use it for the title
      continue;
    } else if (p.startsWith('## ')) {
      blocks.push({
        _key: generateKey(),
        _type: 'block',
        style: 'h2',
        children: [{ _key: generateKey(), _type: 'span', marks: [], text: p.replace('## ', '').trim() }],
      });
    } else if (p.startsWith('### ')) {
      blocks.push({
        _key: generateKey(),
        _type: 'block',
        style: 'h3',
        children: [{ _key: generateKey(), _type: 'span', marks: [], text: p.replace('### ', '').trim() }],
      });
    } else if (p.startsWith('- ') || p.match(/^\d+\./)) {
      // Very basic list support
      const lines = p.split('\n');
      for (const line of lines) {
        if (line.trim().length === 0) continue;
        const isBullet = line.trim().startsWith('-');
        blocks.push({
          _key: generateKey(),
          _type: 'block',
          style: 'normal',
          listItem: isBullet ? 'bullet' : 'number',
          level: 1,
          children: [{ _key: generateKey(), _type: 'span', marks: [], text: line.replace(/^-\s+|^\d+\.\s+/, '').trim() }],
        });
      }
    } else if (p.startsWith('```')) {
      // Code block approximation (rendered as normal text or a custom block if your schema supports it)
      blocks.push({
        _key: generateKey(),
        _type: 'block',
        style: 'blockquote', // using blockquote as fallback for code in default PT
        children: [{ _key: generateKey(), _type: 'span', marks: [], text: p.replace(/```(text)?/g, '').trim() }],
      });
    } else if (p === '---') {
      continue; // Skip dividers
    } else {
      // Normal paragraph
      blocks.push({
        _key: generateKey(),
        _type: 'block',
        style: 'normal',
        children: [{ _key: generateKey(), _type: 'span', marks: [], text: p.trim() }],
      });
    }
  }

  return blocks;
}

async function run() {
  try {
    const mdContent = await fs.readFile('draft-truemindlabs-ai-system.md', 'utf8');
    
    // Extract Title (first H1)
    const titleMatch = mdContent.match(/^#\s+(.+)/m);
    const title = titleMatch ? titleMatch[1] : 'The AI Content System';

    const blocks = parseMarkdownToBlocks(mdContent);

    // Fetch required dynamic data
    const projectId = 'bsplxesb';
    const projectData = await getProjectData(projectId);

    console.log(`Creating post: "${title}"...`);

    const post = await createBlogPost({
      title,
      slug: {
        _type: 'slug',
        current: 'truemindlabs-ai-system-' + Date.now()
      },
      domainName: projectData?.domainName || 'truemindlabs.com',
      category: projectData?.category || 'blog',
      tags: projectData?.tags || ['SEO', 'AI'],
      metaData: {
        metaTitle: title,
        metaDescription: 'Learn how to hit 5M impressions with a programmatic SEO and AI content system.'
      },
      content: blocks,
      publishedAt: new Date().toISOString(),
      author: 'TrueMindLabs',
    });

    console.log(`Success! Draft uploaded as post ID: ${post._id}`);
  } catch (err) {
    console.error('Error uploading draft:', err);
  }
}

run();
