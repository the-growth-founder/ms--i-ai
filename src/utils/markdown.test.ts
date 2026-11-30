import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeUrl, parseInline, parseMarkdown } from './markdown';

test('isSafeUrl permits http/https and rejects javascript/data protocols', () => {
  assert.equal(isSafeUrl('https://docs.ms-ai.dev'), true);
  assert.equal(isSafeUrl('http://localhost:3000'), true);
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,<h1>x</h1>'), false);
});

test('parseInline handles bold, code, italic, and sanitizes unsafe links', () => {
  const tokens = parseInline('Use **MS-@i** with `search` and [docs](https://ms-ai.dev) or [bad](javascript:void(0))');
  assert.equal(tokens.some((t) => t.type === 'bold' && t.text === 'MS-@i'), true);
  assert.equal(tokens.some((t) => t.type === 'code' && t.text === 'search'), true);
  assert.equal(tokens.some((t) => t.type === 'link' && t.url === 'https://ms-ai.dev'), true);
  assert.equal(tokens.some((t) => t.type === 'link' && t.text === 'bad'), false);
});

test('parseMarkdown parses headings, bullet lists, paragraphs, and fenced code blocks', () => {
  const md = [
    '## Overview',
    'MS-@i operates by:',
    '- Scanning live web sources',
    '- Extracting key facts',
    '```ts',
    'const x = 1;',
    '```',
  ].join('\n');

  const blocks = parseMarkdown(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'bullet-list');
  if (blocks[2].type === 'bullet-list') {
    assert.equal(blocks[2].items.length, 2);
  }
  assert.equal(blocks[3].type, 'code-block');
  if (blocks[3].type === 'code-block') {
    assert.equal(blocks[3].language, 'ts');
    assert.equal(blocks[3].code, 'const x = 1;');
  }
});
