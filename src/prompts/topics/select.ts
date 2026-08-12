import { PromptPayload } from '../types.js';

export const selectTopicPrompt = (
  businessContext: string,
  topicResearch: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return JSON only containing the top 5 ranked topics with their scores.',
    userPrompt: `You are the final topic selection strategist.

Using the opportunity data and research below, rank the topics for our business.

Score each topic from 1-10 on:

- Search intent clarity
- Audience relevance
- Business relevance
- Content opportunity
- Competition opportunity
- Ability to create genuinely useful content
- Potential for internal linking
- Potential to create a content cluster

Do NOT assume that high search volume automatically means a good topic.

Prefer topics where:

1. The audience is relevant.
2. We can provide genuinely useful information.
3. There is a clear content gap.
4. The topic connects naturally to our business.
5. We can create additional related content around it.

Return the top 10 topics ranked by overall opportunity score.

BUSINESS:

${businessContext}

RESEARCH:

${topicResearch}
`
  };
};
