import { PromptPayload } from '../types.js';

export const analyzeCompetitorPrompt = (
  articleContent: string
): PromptPayload => {
  return {
    version: 'v1.1.0',
    systemInstruction: `Return ONLY valid JSON matching the requested schema.
{
  "main_topic": "",
  "primary_search_intent": "",
  "secondary_search_intents": [],
  "target_audience": [],
  "entities": [],
  "concepts": [],
  "questions_answered": [],
  "structure": [],
  "key_claims": [],
  "statistics": [],
  "products": [],
  "examples": [],
  "strengths": [],
  "weaknesses": [],
  "missing_information": [],
  "deep_dive_opportunities": [],
  "related_subtopics": [],
  "business_relevant_subniches": []
}`,
    userPrompt: `You are a content intelligence analyst.

Analyze the competitor article provided below.

Your job is NOT to rewrite the article.

Extract the underlying content structure and information.

Identify:

1. Main topic
2. Primary search intent
3. Secondary search intents
4. Target audience
5. Main entities mentioned
6. Important concepts
7. Main questions answered
8. Article structure
9. Headings and subheadings
10. Key claims
11. Statistics and factual claims
12. Products/services mentioned
13. Examples used
14. Strengths of the article
15. Weaknesses of the article
16. Missing information
17. Topics that deserve deeper coverage
18. Possible related subtopics
19. Possible business-relevant sub-niches

Do not copy sentences from the article.

COMPETITOR ARTICLE:

${articleContent}
`
  };
};
