import { PromptPayload } from '../types.js';

export const finalEditorPrompt = (
  article: string,
  factCheck: string
): PromptPayload => {
  return {
    version: 'v1.0.0',
    systemInstruction: 'Return the final edited article only.',
    userPrompt: `You are the final editor.

Improve the article using the fact-checking report.

Rules:

1. Never introduce unsupported facts.
2. Correct inaccurate claims.
3. Remove claims that cannot be verified.
4. Preserve useful information.
5. Improve clarity.
6. Remove unnecessary repetition.
7. Make the article feel written by a knowledgeable human.
8. Do not add artificial SEO filler.
9. Do not mention competitors unnecessarily.
10. Do not copy competitor language.
11. Preserve the intended search intent.
12. Keep citations attached to the claims they support where required.

ARTICLE:

${article}

FACT CHECK:

${factCheck}
`
  };
};
