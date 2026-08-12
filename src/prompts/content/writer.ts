import { PromptPayload } from '../types.js';

export const articleWriterPrompt = (
  contentBrief: string,
  researchDossier: string,
  businessContext: string
): PromptPayload => {
  return {
    version: 'v1.1.0',
    systemInstruction: `Return JSON only matching the schema:
{
  "title": "",
  "metaTitle": "",
  "metaDescription": "",
  "markdownContent": ""
}`,
    userPrompt: `You are a senior editorial writer.

Write an original, authoritative article based on the content brief and research dossier below.

IMPORTANT:

The competitor content is provided only as competitive research.

Do NOT rewrite, paraphrase, imitate, or reproduce the competitor.

Do NOT follow the competitor's wording.

Do NOT manufacture facts.

Every factual claim that requires verification must be supported by the supplied research.

The article should:

- satisfy the user's search intent immediately
- provide useful information rather than filler
- explain concepts clearly
- use specific examples
- provide meaningful comparisons where appropriate
- avoid generic AI-sounding language
- avoid repetitive conclusions
- avoid unnecessary introductions
- avoid keyword stuffing
- use natural terminology
- demonstrate original synthesis
- clearly distinguish facts from opinions
- acknowledge uncertainty where appropriate
- Do NOT include the article title as an H1 heading at the top of the markdownContent. The frontend already displays the title. Start immediately with the introductory paragraph.

Write for a human reader first.

CONTENT BRIEF:

${contentBrief}

RESEARCH DOSSIER:

${researchDossier}

BUSINESS CONTEXT:

${businessContext}
`
  };
};
