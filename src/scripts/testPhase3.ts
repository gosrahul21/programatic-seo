import fs from 'fs/promises';
import path from 'path';
import { createBlogPost, getProjectData } from '../services/sanityService.js';
import { parseMarkdownToBlocks } from '../utils/markdownToPortableText.js';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTest() {
  console.log(`Starting Phase 3 Test (Publishing)...`);
  
  const phase2Path = path.join(process.cwd(), 'test-phase2-post-bridge-output.json');
  try {
    await fs.access(phase2Path);
  } catch (error) {
    console.error("Phase 2 output not found at", phase2Path);
    return;
  }
  
  const phase2DataStr = await fs.readFile(phase2Path, 'utf8');
  const phase2Data = JSON.parse(phase2DataStr);
  const projectId = phase2Data.projectId || 'test_project_123';
  const articleData = phase2Data.writing?.generatedArticle;
  
  if (!articleData || !articleData.markdownContent) {
    console.error("No generated article found in Phase 2 output");
    return;
  }

  try {
    const title = articleData.title || 'Generated Article';
    console.log(`Parsing markdown for: "${title}"...`);
    const blocks = parseMarkdownToBlocks(articleData.markdownContent);

    let domainName = 'post-bridge.com';
    let category = 'blog';
    let tags = ['Cross-Posting', 'Social Media'];
    
    try {
      const projectData = await getProjectData(projectId);
      if (projectData) {
        domainName = projectData.domainName || domainName;
        category = projectData.category || category;
        tags = projectData.tags || tags;
      }
    } catch (e) {
      console.log('Using default project data since DB fetch failed or is stubbed.');
    }

    console.log(`Uploading post to Sanity...`);

    const post = await createBlogPost({
      title,
      slug: {
        _type: 'slug',
        current: 'post-bridge-article-' + Date.now()
      },
      domainName,
      category,
      tags,
      metaData: {
        metaTitle: articleData.metaTitle || title,
        metaDescription: articleData.metaDescription || 'An article about ' + title
      },
      content: blocks,
      publishedAt: new Date().toISOString(),
      author: 'AI System',
    });

    console.log(`\nPhase 3 Success! Draft uploaded as post ID: ${post._id}`);
  } catch (error: any) {
    console.error(`\nTest Failed:`, error.message);
  }
}

runTest();
