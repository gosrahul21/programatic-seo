import { PromptPayload } from '../types.js';

export const validateTopicsPrompt = (
  businessContext: string,
  top20Topics: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return structured JSON containing validation data and recommendations for each topic.',
    userPrompt: `You are an SEO opportunity researcher.

Evaluate the following content opportunities using current web information.

For each topic:

1. Determine whether people appear to actively search for this topic.
2. Identify the dominant search intent.
3. Identify the types of pages currently ranking.
4. Identify major competitors.
5. Identify recurring questions users have.
6. Identify content gaps among current results.
7. Determine whether the topic appears commercially relevant.
8. Determine whether the topic is sufficiently related to our business.
9. Identify whether the topic is too broad, too narrow, or appropriately focused.
10. Recommend whether we should create content for it.

Use Google Search to validate current information.

Do not invent search demand numbers.

If actual search volume is unavailable, say so.

BUSINESS CONTEXT:

${businessContext}

TOPIC OPPORTUNITIES:

${top20Topics}
`
  };
};
