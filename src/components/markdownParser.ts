export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'hr' }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; text: string };

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string };

export function parseInlineMarkdown(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}

export function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  // Structured JSON LLM outputs occasionally flatten newlines around headings or "- "/"• " bullets
  let normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.includes('\n') && (normalized.includes(' - ') || normalized.includes(' • ') || normalized.includes('### '))) {
    normalized = normalized
      .replace(/\s+(#{1,4}\s+)/g, '\n\n$1')
      .replace(/:\s+([-•]\s+)/g, ':\n$1')
      .replace(/\.\s+([-•]\s+)/g, '.\n$1')
      .replace(/\s+•\s+/g, '\n- ')
      .replace(/\s+-\s+(?=\*\*[A-Za-z])/g, '\n- ');
  }
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let paragraphBuf: string[] = [];
  let ulBuf: string[] = [];
  let olBuf: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuf.length > 0) {
      blocks.push({ type: 'paragraph', text: paragraphBuf.join('\n').trim() });
      paragraphBuf = [];
    }
  };
  const flushUl = () => {
    if (ulBuf.length > 0) {
      blocks.push({ type: 'ul', items: [...ulBuf] });
      ulBuf = [];
    }
  };
  const flushOl = () => {
    if (olBuf.length > 0) {
      blocks.push({ type: 'ol', items: [...olBuf] });
      olBuf = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushUl();
    flushOl();
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushAll();
      continue;
    }

    if (/^([-*_]){3,}$/.test(trimmed)) {
      flushAll();
      blocks.push({ type: 'hr' });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      flushAll();
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      continue;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (ulMatch) {
      flushParagraph();
      flushOl();
      ulBuf.push(ulMatch[1].trim());
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (olMatch) {
      flushParagraph();
      flushUl();
      olBuf.push(olMatch[1].trim());
      continue;
    }

    flushUl();
    flushOl();
    paragraphBuf.push(trimmed);
  }

  flushAll();
  return blocks;
}
