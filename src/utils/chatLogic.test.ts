import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemInstruction,
  deduplicateSources,
  deriveConversationTitle,
  extractDomain,
  extractUrls,
  formatFileSize,
  formatRelativeDate,
  partitionAndFilterConversations,
  validateAttachment,
  DEFAULT_SETTINGS,
} from './chatLogic';
import type { Conversation } from '../types';

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(1.8 * 1024 * 1024), '1.8 MB');
});

test('validateAttachment enforces Mini text-only restriction and 10MB cap', () => {
  const miniResult = validateAttachment(
    { name: 'report.pdf', type: 'application/pdf', size: 1024 },
    'mini',
    0
  );
  assert.equal(miniResult.ok, false);

  const ultraPdf = validateAttachment(
    { name: 'report.pdf', type: 'application/pdf', size: 1024 },
    'ultra',
    0
  );
  assert.deepEqual(ultraPdf, { ok: true, kind: 'file' });

  const ultraImg = validateAttachment(
    { name: 'design.png', type: 'image/png', size: 500000 },
    'ultra',
    0
  );
  assert.deepEqual(ultraImg, { ok: true, kind: 'image' });

  const tooBig = validateAttachment(
    { name: 'huge.pdf', type: 'application/pdf', size: 12 * 1024 * 1024 },
    'ultra',
    0
  );
  assert.equal(tooBig.ok, false);
});

test('formatRelativeDate groups Today, Yesterday, N days ago, and Last week', () => {
  const now = 1_750_000_000_000;
  const day = 24 * 60 * 60 * 1000;
  assert.equal(formatRelativeDate(now - 1000, now), 'Today');
  assert.equal(formatRelativeDate(now - day - 5000, now), 'Yesterday');
  assert.equal(formatRelativeDate(now - 3 * day - 5000, now), '3 days ago');
  assert.equal(formatRelativeDate(now - 8 * day, now), 'Last week');
});

test('partitionAndFilterConversations splits pinned vs recent and filters by query', () => {
  const convs: Conversation[] = [
    {
      id: 'c1',
      title: 'Pinned Thread',
      pinned: true,
      updatedAt: 200,
      modelId: 'ultra',
      messages: [],
    },
    {
      id: 'c2',
      title: 'Recent Architecture',
      pinned: false,
      updatedAt: 100,
      modelId: 'fast',
      messages: [],
    },
  ];
  const all = partitionAndFilterConversations(convs, '');
  assert.equal(all.pinned.length, 1);
  assert.equal(all.pinned[0].title, 'Pinned Thread');
  assert.equal(all.recent.length, 1);

  const filtered = partitionAndFilterConversations(convs, 'architecture');
  assert.equal(filtered.pinned.length, 0);
  assert.equal(filtered.recent.length, 1);
  assert.equal(filtered.recent[0].title, 'Recent Architecture');
});

test('extractUrls and deduplicateSources reject unsafe schemes and deduplicate', () => {
  const urls = extractUrls('Check https://example.com/docs, and https://example.com/docs.');
  assert.deepEqual(urls, ['https://example.com/docs']);

  const sources = deduplicateSources([
    { title: 'A', url: 'https://docs.ms-ai.dev/guide', domain: '' },
    { title: 'Dup', url: 'https://docs.ms-ai.dev/guide', domain: 'docs.ms-ai.dev' },
    { title: 'Bad', url: 'javascript:alert(1)', domain: 'bad' },
  ]);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].domain, 'docs.ms-ai.dev');
  assert.equal(extractDomain('https://www.techreview.org/ai'), 'techreview.org');
});

test('deriveConversationTitle and buildSystemInstruction produce expected output', () => {
  assert.equal(deriveConversationTitle('   Explain MS-@i architecture   '), 'Explain MS-@i architecture');
  const instruction = buildSystemInstruction({ ...DEFAULT_SETTINGS, language: 'bn', responseStyle: 'concise' });
  assert.match(instruction, /concise/i);
  assert.match(instruction, /Bengali/);
});
