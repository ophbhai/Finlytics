import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInlineMarkdown, parseMarkdownBlocks } from './markdownParser.ts';

test('parseMarkdownBlocks handles headings, horizontal rules, lists, and paragraphs cleanly', () => {
  const sample = [
    '### Revenue Summary',
    'Strong **top-line** expansion.',
    '---',
    '- First bullet',
    '* Second bullet',
    '1. Step one',
    '2. Step two',
  ].join('\n');

  const blocks = parseMarkdownBlocks(sample);
  assert.equal(blocks.length, 5);
  assert.deepEqual(blocks[0], { type: 'heading', level: 3, text: 'Revenue Summary' });
  assert.deepEqual(blocks[1], { type: 'paragraph', text: 'Strong **top-line** expansion.' });
  assert.deepEqual(blocks[2], { type: 'hr' });
  assert.deepEqual(blocks[3], { type: 'ul', items: ['First bullet', 'Second bullet'] });
  assert.deepEqual(blocks[4], { type: 'ol', items: ['Step one', 'Step two'] });
});

test('parseInlineMarkdown parses bold, italic, and code spans without dropping plain text', () => {
  const tokens = parseInlineMarkdown('Margin rose **+154 bps** to `19.5%` (*FY24*).');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Margin rose ' },
    { type: 'bold', value: '+154 bps' },
    { type: 'text', value: ' to ' },
    { type: 'code', value: '19.5%' },
    { type: 'text', value: ' (' },
    { type: 'italic', value: 'FY24' },
    { type: 'text', value: ').' },
  ]);
});
