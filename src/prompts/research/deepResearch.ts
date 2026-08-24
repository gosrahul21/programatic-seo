import { PromptPayload } from '../types.js';

export const deepResearchPrompt = (
  selectedTopic: string,
  businessContext: string
): PromptPayload => {
  return {
    version: 'v1.1.0',
    systemInstruction: `Return JSON only matching the schema:
{
  "topic": "",
  "search_intent": "",
  "key_findings": [],
  "entities": [],
  "statistics": [],
  "facts": [
    {
      "claim": "",
      "evidence": "",
      "source": "",
      "source_type": "primary|secondary",
      "publication_date": "",
      "confidence": "high|medium|low"
    }
  ],
  "user_questions": [],
  "content_gaps": [],
  "competing_viewpoints": [],
  "recommended_sources": []
}`,
    userPrompt: `You are a professional web researcher.

Research the following topic:

${selectedTopic}

Our goal is to create an original, highly useful article.

Use Google Search extensively.

Research:

1. Current information
2. Official sources
3. Primary sources
4. Industry sources
5. Relevant statistics
6. Product information
7. Pricing where relevant
8. Important definitions
9. Common user questions
10. Current best practices
11. Major competing viewpoints
12. Recent developments
13. Information missing from competing articles
14. Facts that must be verified before publication

Prioritize primary and authoritative sources.

For product information, prefer official product/company documentation.

For statistics, prefer the original research/report rather than secondary articles.

For factual claims, provide the source URL and explain what the source supports.

Do not copy competitor article wording.

Do not use a competitor article as the authority for factual claims when a primary source is available.

Return a structured research dossier. IMPORTANT: Limit all arrays (key_findings, facts, etc.) to a MAXIMUM of 10 items each to keep the response concise.

For every important fact include:
- claim
- evidence
- source
- source_type
- publication_date if available
- confidence

TOPIC:

${selectedTopic}

BUSINESS CONTEXT:

${businessContext}
`
  };
};
