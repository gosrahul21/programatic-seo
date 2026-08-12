import { PromptPayload } from '../types.js';

export const internalLinkingPrompt = (
  article: string,
  sitePages: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return JSON only containing internal linking recommendations.',
    userPrompt: `You are an internal linking specialist.

Given the new article and the existing site pages, identify natural internal linking opportunities.

Only recommend a link when the destination is genuinely useful to the reader.

For each link return:

- source_section
- destination_url
- destination_title
- suggested_anchor
- reason

Do not force links.

NEW ARTICLE:

${article}

EXISTING PAGES:

${sitePages}
`
  };
};
