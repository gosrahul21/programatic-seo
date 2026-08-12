import { PromptPayload } from '../types.js';

export const createContentBriefPrompt = (
  researchDossier: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return JSON only containing the structured content brief.',
    userPrompt: `You are a senior SEO content strategist.

Create a detailed original content brief using the research dossier below.

The article must satisfy the user's search intent better than existing competing pages.

Do not imitate any competitor's wording or structure unnecessarily.

Design an original structure.

Include:

1. Recommended title
2. Search intent
3. Target audience
4. Primary topic
5. Secondary topics
6. Recommended H1
7. H2 sections
8. H3 sections
9. Questions to answer
10. Important entities to mention
11. Facts that must be included
12. Sources supporting those facts
13. Unique angle
14. What makes this article more useful than existing results
15. Internal linking opportunities
16. Suggested CTA
17. Things the writer must NOT claim
18. Content that should NOT be included because it is irrelevant

Every factual claim must be traceable to the research dossier.

RESEARCH DOSSIER:

${researchDossier}
`
  };
};
