import { PromptPayload } from '../types.js';

export const generateMetadataPrompt = (
  article: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: `Return JSON only matching the schema:
{
  "title": "",
  "meta_description": "",
  "slug": "",
  "og_title": "",
  "og_description": "",
  "excerpt": [],
  "primary_keyword": "",
  "secondary_keywords": [],
  "suggested_internal_links": []
}`,
    userPrompt: `Generate SEO metadata for this article.

Do not keyword stuff.

The title and description must accurately represent the article.

ARTICLE:

${article}
`
  };
};
