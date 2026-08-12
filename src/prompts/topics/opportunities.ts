import { PromptPayload } from '../types.js';

export const generateOpportunitiesPrompt = (
  competitorAnalysis: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: `Return JSON only matching the schema:
{
  "content_gaps": [],
  "user_questions": [],
  "missing_entities": [],
  "unique_angles": [],
  "improvement_opportunities": [],
  "article_concepts": [
    {
      "title": "",
      "angle": "",
      "why_better": "",
      "sections": []
    }
  ]
}`,
    userPrompt: `You are an SEO content strategist.

We have analyzed a competitor article.

Based on the analysis below, identify opportunities to create a substantially more useful article targeting the same primary search intent.

Do NOT rewrite the competitor.

Instead identify:

1. Important information the competitor omitted
2. Sections that are too shallow
3. Questions users may still have
4. Comparisons that should be added
5. Practical examples that should be added
6. Data that should be updated
7. Important entities missing from the article
8. Alternative perspectives
9. Possible unique angles
10. Ways to make the article more useful to the reader

Then create 3 possible article concepts.

Each concept must preserve the underlying search intent while offering substantially more value.

COMPETITOR ANALYSIS:

${competitorAnalysis}
`
  };
};
