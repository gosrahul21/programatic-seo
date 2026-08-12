import { marked } from 'marked';

import crypto from 'crypto';

const generateKey = () => crypto.randomBytes(6).toString('hex');

const markdown = `1.  **Tailor, Don't Duplicate:** This is arguably the most critical practice.
    *   **Example:** A blog post about a new product.`;

const tokens = marked.lexer(markdown);

function parseInlineTokens(tokens?: marked.Token[], currentMarks: string[] = []): any[] {
  if (!tokens) return [{ _key: generateKey(), _type: 'span', marks: currentMarks, text: '' }];
  
  const children: any[] = [];
  
  for (const token of tokens) {
    if ((token as any).tokens && (token as any).tokens.length > 0) {
       let marks = [...currentMarks];
       if (token.type === 'strong') marks.push('strong');
       if (token.type === 'em') marks.push('em');
       if (token.type === 'codespan') marks.push('code');
       children.push(...parseInlineTokens((token as any).tokens, marks));
    } else {
       if (token.type === 'text') {
         children.push({ _key: generateKey(), _type: 'span', marks: [...currentMarks], text: (token as any).text || token.raw });
       } else if (token.type === 'escape' || token.type === 'html') {
         children.push({ _key: generateKey(), _type: 'span', marks: [...currentMarks], text: token.raw });
       } else if (token.type === 'strong') {
         children.push({ _key: generateKey(), _type: 'span', marks: [...currentMarks, 'strong'], text: (token as any).text });
       } else if (token.type === 'em') {
         children.push({ _key: generateKey(), _type: 'span', marks: [...currentMarks, 'em'], text: (token as any).text });
       } else if (token.type === 'codespan') {
         children.push({ _key: generateKey(), _type: 'span', marks: [...currentMarks, 'code'], text: (token as any).text });
       } else if (token.type === 'link') {
         children.push({ _key: generateKey(), _type: 'span', marks: [...currentMarks, 'underline'], text: `${(token as any).text} (${(token as any).href})` });
       }
    }
  }
  return children.length > 0 ? children : [{ _key: generateKey(), _type: 'span', marks: currentMarks, text: '' }];
}

let result: any[] = [];
for (const token of tokens) {
  if (token.type === 'list') {
      const parseList = (listToken: marked.Tokens.List, currentLevel: number) => {
        const listItemType = listToken.ordered ? 'number' : 'bullet';
        for (const item of listToken.items) {
          let textTokens: any[] = [];
          for (const childToken of (item.tokens || [])) {
            if (childToken.type === 'text' || childToken.type === 'paragraph') {
               textTokens = textTokens.concat((childToken as any).tokens || []);
            } else if (childToken.type === 'list') {
               parseList(childToken as marked.Tokens.List, currentLevel + 1);
            }
          }
          
          if (textTokens.length > 0 || (item.tokens && item.tokens.length > 0)) {
            result.push({
              _type: 'block',
              style: 'normal',
              listItem: listItemType,
              level: currentLevel,
              children: parseInlineTokens(textTokens)
            });
          }
        }
      };
      parseList(token, 1);
    }
}

console.log(JSON.stringify(result, null, 2));
