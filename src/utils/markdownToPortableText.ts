import { marked } from 'marked';
import crypto from 'crypto';

const generateKey = () => crypto.randomBytes(6).toString('hex');

/**
 * Robustly converts Markdown to Sanity Portable Text using `marked` AST.
 */
export function parseMarkdownToBlocks(markdown: string): any[] {
  const tokens = marked.lexer(markdown);
  const blocks: any[] = [];

  for (const token of tokens) {
    if (token.type === 'heading') {
      blocks.push({
        _key: generateKey(),
        _type: 'block',
        style: `h${token.depth}`,
        children: parseInlineTokens(token.tokens)
      });
    } else if (token.type === 'paragraph') {
      // Check if it's an inline image placeholder
      if (token.raw.includes('[INLINE_IMAGE]')) {
        blocks.push({ _type: 'INLINE_IMAGE_PLACEHOLDER', _key: generateKey() });
      } else {
        blocks.push({
          _key: generateKey(),
          _type: 'block',
          style: 'normal',
          children: parseInlineTokens(token.tokens)
        });
      }
    } else if (token.type === 'list') {
      const parseList = (listToken: marked.Tokens.List, currentLevel: number) => {
        const listItemType = listToken.ordered ? 'number' : 'bullet';
        for (const item of listToken.items) {
          let textTokens: any[] = [];
          for (const childToken of (item.tokens || [])) {
            if (childToken.type === 'text' || childToken.type === 'paragraph') {
               textTokens = textTokens.concat((childToken as any).tokens || []);
            } else if (childToken.type === 'list') {
               // Nested list found, parse it at a deeper level
               parseList(childToken as marked.Tokens.List, currentLevel + 1);
            }
          }
          
          if (textTokens.length > 0 || (item.tokens && item.tokens.length > 0)) {
            blocks.push({
              _key: generateKey(),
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
    } else if (token.type === 'blockquote') {
        blocks.push({
          _key: generateKey(),
          _type: 'block',
          style: 'blockquote',
          children: parseInlineTokens(token.tokens)
        });
    }
    // Note: Can be expanded to support Code blocks, HTML, etc.
  }

  return blocks;
}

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
