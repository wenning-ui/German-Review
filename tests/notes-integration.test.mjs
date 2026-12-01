import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOcrDrafts, loadNotesDrafts, removeNoteDraft, revalidateStructuredDraft,
  saveNotesDrafts, structuredDraftSummary,
} from '../js/modules/notes.js';

test('OCR callback 使用結構整理器，保留分類、原文並產生未匯入草稿', () => {
  const source = [
    'Nomen: der Apfel\nPlural: Äpfel\nMeaning: 蘋果\nTopic: 食物\nExample: Der Apfel ist rot.\nExampleMeaning: 蘋果是紅色的。\nPluralEnding: ¨e',
    'Verb: warten\nMeaning: 等待\nType: regelmäßig',
    'auf etwas warten',
    'Grammatik: Dativ\nmit + Dativ',
    'Beispiel: Ich lerne Deutsch. | 我在學德文。',
    'abc 123 ???',
  ].join('\n\n');
  const drafts = createOcrDrafts(source, 'notiz.jpg');
  assert.deepEqual(drafts.map(draft => draft.structuredType), ['Noun', 'Verb', 'Verb Phrase', 'Grammar', 'Example', 'Unknown']);
  assert.ok(drafts.every(draft => draft.structured && draft.status === 'pending'));
  assert.ok(drafts.every(draft => draft.sourceDocument === source));
  assert.ok(drafts.every(draft => draft.sourceText));
  assert.ok(drafts.every(draft => Number.isInteger(draft.sourceLineStart) && Number.isInteger(draft.sourceLineEnd)));
  assert.ok(drafts.every(draft => draft.parsedFields && typeof draft.confidence === 'number'));
  assert.ok(drafts.every(draft => draft.classificationReason && draft.derivedFields && draft.derivationSources));
  assert.ok(drafts.every(draft => draft.sourceFileName === 'notiz.jpg'));
  assert.ok(drafts.every(draft => structuredDraftSummary(draft).type === draft.structuredType));
});

test('修改欄位後重跑現有 schema 驗證，並更新待補狀態', () => {
  const [draft] = createOcrDrafts('Nomen: Apfel\nMeaning: 蘋果');
  const originalSource = draft.sourceText;
  Object.assign(draft.data, {
    article: 'der', plural: 'Äpfel', topics: ['食物'], example: 'Der Apfel ist rot.',
    exampleMeaning: '蘋果是紅色的。', pluralEnding: '¨e',
  });
  revalidateStructuredDraft(draft);
  assert.equal(draft.structureStatus, 'ready');
  assert.deepEqual(draft.missingFields, []);
  assert.deepEqual(draft.validationErrors, []);
  assert.equal(draft.sourceText, originalSource);
  draft.data.article = '';
  revalidateStructuredDraft(draft);
  assert.equal(draft.structureStatus, 'incomplete');
  assert.ok(draft.missingFields.includes('article'));
  assert.ok(draft.validationErrors.length > 0);
});

test('移除草稿只刪除指定項目', () => {
  const drafts = createOcrDrafts('Grammatik: Dativ\nmit + Dativ\n\nBeispiel: Ich lerne Deutsch.');
  const remaining = removeNoteDraft(drafts, drafts[0].uid);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].structuredType, 'Example');
  assert.equal(drafts.length, 2);
});

test('結構化草稿可經 localStorage 格式保存及讀回，未正式匯入', () => {
  const memory = new Map();
  const storage = {
    getItem(key) { return memory.get(key) ?? null; },
    setItem(key, value) { memory.set(key, String(value)); },
  };
  const [draft] = createOcrDrafts('Grammatik: Dativ\nmit + Dativ');
  draft.reviewStatus = 'confirmed';
  saveNotesDrafts([draft], storage);
  const [restored] = loadNotesDrafts(storage);
  assert.equal(restored.sourceText, draft.sourceText);
  assert.equal(restored.sourceDocument, draft.sourceDocument);
  assert.equal(restored.sourceLineStart, draft.sourceLineStart);
  assert.deepEqual(restored.parsedFields, draft.parsedFields);
  assert.equal(restored.status, 'pending');
  assert.equal(restored.reviewStatus, 'confirmed');
  assert.equal(restored.structured, true);
});
