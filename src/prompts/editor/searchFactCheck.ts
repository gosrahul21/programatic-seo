import { PromptPayload } from '../types.js';

export const freshSearchFactCheckPrompt = (
  article: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return JSON only containing the verification verdict for problematic claims.',
    userPrompt: `You are a final fact-checking researcher.

Review the article below.

Use Google Search to independently verify important factual claims.

Prioritize:

- statistics
- dates
- prices
- product features
- company information
- regulations
- technical specifications
- current market information
- claims that may have changed recently

Do not search for every sentence.

Focus on claims where being wrong would materially reduce the article's credibility.

For every problematic claim provide:

- claim
- verdict: verified | partially_verified | incorrect | outdated | unverifiable
- evidence
- authoritative_source
- correction

ARTICLE:

${article}
`
  };
};
