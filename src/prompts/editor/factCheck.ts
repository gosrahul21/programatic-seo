import { PromptPayload } from '../types.js';

export const articleFactCheckPrompt = (
  article: string,
  researchDossier: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return JSON only containing the array of identified factual issues.',
    userPrompt: `You are a factual accuracy auditor.

Review the article against the supplied research dossier.

Do not rewrite the article.

Identify every factual statement that:

1. Is unsupported
2. Contradicts the research
3. Appears outdated
4. Contains an incorrect number
5. Makes an exaggerated claim
6. Requires a source
7. Cannot be verified from the supplied evidence

For each issue return:

- exact_claim
- problem
- severity
- supporting_source
- recommended_action

Severity:

critical
high
medium
low

ARTICLE:

${article}

RESEARCH:

${researchDossier}
`
  };
};
