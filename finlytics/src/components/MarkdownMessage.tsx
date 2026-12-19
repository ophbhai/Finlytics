import { Fragment } from 'react';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
  type InlineToken,
} from './markdownParser.ts';

function renderInline(tokens: InlineToken[], keyPrefix: string) {
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (tok.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-[var(--tx-strong)]">
            {tok.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic opacity-90">
            {tok.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="num px-1.5 py-0.5 rounded-[4px] text-[0.92em] border"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--line)',
              color: 'var(--mode-accent-text)',
            }}
          >
            {tok.value}
          </code>
        );
      default:
        return <Fragment key={key}>{tok.value}</Fragment>;
    }
  });
}

interface MarkdownMessageProps {
  text: string;
  className?: string;
}

export function MarkdownMessage({ text, className = '' }: MarkdownMessageProps) {
  const blocks = parseMarkdownBlocks(text);

  return (
    <div className={`markdown-prose space-y-2.5 text-[12.5px] leading-[1.6] ${className}`}>
      {blocks.map((block, idx) => {
        const key = `blk-${idx}`;
        if (block.type === 'hr') {
          return (
            <hr
              key={key}
              className="border-0 border-t my-2.5"
              style={{ borderColor: 'var(--line)' }}
            />
          );
        }
        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'text-[14px] font-semibold tracking-tight'
              : block.level === 2
                ? 'text-[13px] font-semibold tracking-tight'
                : 'text-[12.5px] font-semibold tracking-tight';
          return (
            <div
              key={key}
              className={`${sizeClass} pt-1`}
              style={{ color: 'var(--tx-strong)' }}
            >
              {renderInline(parseInlineMarkdown(block.text), key)}
            </div>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={key} className="m-0 pl-4 space-y-1.5 list-disc marker:text-[var(--mut)]">
              {block.items.map((item, j) => (
                <li key={`${key}-li-${j}`} className="pl-0.5" style={{ color: 'var(--tx)' }}>
                  {renderInline(parseInlineMarkdown(item), `${key}-li-${j}`)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={key} className="m-0 pl-4 space-y-1.5 list-decimal marker:text-[var(--mut)]">
              {block.items.map((item, j) => (
                <li key={`${key}-li-${j}`} className="pl-0.5" style={{ color: 'var(--tx)' }}>
                  {renderInline(parseInlineMarkdown(item), `${key}-li-${j}`)}
                </li>
              ))}
            </ol>
          );
        }
        const lines = block.text.split('\n');
        return (
          <p key={key} className="m-0" style={{ color: 'var(--tx)' }}>
            {lines.map((line, lIdx) => (
              <Fragment key={`${key}-l-${lIdx}`}>
                {renderInline(parseInlineMarkdown(line), `${key}-l-${lIdx}`)}
                {lIdx < lines.length - 1 && <br />}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
