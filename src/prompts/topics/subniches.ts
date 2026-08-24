import { PromptPayload } from '../types.js';

export const generateSubNichesPrompt = (
  mainTopic: string,
  businessContext: string
): PromptPayload => {
  return {
    version: 'v1.1.0',
    systemInstruction: `Return JSON only matching the schema:
{
  "opportunities": [
    {
      "topic": "",
      "audience": "",
      "relationship_to_parent": "",
      "user_problem": "",
      "business_relevance": 0,
      "search_intent": "",
      "content_type": "",
      "competition_score": 0,
      "content_opportunity_score": 0,
      "opportunity_score": 0,
      "reason": ""
    }
  ]
}`,
    userPrompt: `You are a content opportunity discovery engine.

We are building content around this parent topic:

${mainTopic}

Our business context is:

${businessContext}

Generate related sub-niche topics that could attract people who may eventually become relevant to our business.

A sub-niche does NOT need to directly promote our business. It should be specific, not generalized but relatable for the target audience. 

However, it must have a logical relationship to our business, audience, product, problem space, or industry.

For every opportunity provide:

- topic
- target audience
- relationship to parent topic
- user problem
- business relevance from 1-10
- competition score (1-10, where 10 is lowest competition)
- content opportunity score (1-10)
- overall opportunity score (1-100)
- likely search intent
- suggested content type
- why the topic could be valuable

Avoid irrelevant topics merely because they are broadly related to the internet. 

Generate 10 opportunities.
`
  };
};
