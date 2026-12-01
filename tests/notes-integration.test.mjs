import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGeminiDrafts, createManualNounData, generatePlural, loadNotesDrafts, nounCommitPayload, removeNoteDraft,
  updateManualPlural, successfullyAddedDraftUids,
  revalidateStructuredDraft, saveNotesDrafts, structuredDraftSummary,
} from '../js/modules/notes.js';
import { validateNouns } from '../js/data.js';

const sampleNote = {
  word: 'Tisch', article: 'der', plural: 'Tische', pluralEnding: '-e',
  meaning: '桌子', topics: ['家具'],
  autoFilled: { word: false, article: false, plural: true, pluralEnding: false, meaning: false, topics: true },
};

test('Gemini 名詞格式轉成現有可編輯草稿並保留欄位級推測標記', () => {
  const [draft] = createGeminiDrafts([sampleNote], 'notiz.jpg');
  assert.equal(draft.category, 'Nomen');
  assert.equal(draft.structuredType, 'Noun');
  assert.equal(draft.data.word, 'Tisch');
  assert.equal(draft.data.plural, 'Tische');
  assert.equal(draft.sourceFileName, 'notiz.jpg');
  assert.equal(draft.autoFilled.plural, true);
  assert.equal(draft.autoFilled.topics, true);
  assert.equal(draft.data.example, undefined);
  assert.equal(draft.structureStatus, 'ready');
  assert.deepEqual(structuredDraftSummary(draft).missingFields, []);
  assert.deepEqual(validateNouns([draft.data]), []);
});

test('Gemini 草稿保留零個、一個或多個主題，拒絕 null', () => {
  for (const topics of [[], ['家具'], ['家具', '居家']]) {
    const [draft] = createGeminiDrafts([{ ...sampleNote, topics }]);
    assert.deepEqual(draft.data.topics, topics);
    assert.equal(draft.structureStatus, 'ready');
  }
  assert.throws(() => createGeminiDrafts([{ ...sampleNote, topics: null }]), /topics 必須是字串陣列/);
});

test('編輯欄位後重新驗證，並保留其他欄位的 AI 推測標記', () => {
  const [draft] = createGeminiDrafts([sampleNote]);
  draft.data.word = '';
  revalidateStructuredDraft(draft);
  assert.equal(draft.structureStatus, 'incomplete');
  assert.ok(draft.missingFields.includes('word'));
  assert.equal(draft.autoFilled.plural, true);
});

test('commit payload 不含草稿 id 或例句，保留自動補充欄位旗標', () => {
  const [draft] = createGeminiDrafts([sampleNote]);
  const payload = nounCommitPayload(draft);
  assert.deepEqual(payload, {
    word: 'Tisch', article: 'der', plural: 'Tische', pluralEnding: '-e',
    meaning: '桌子', topics: ['家具'], autoFilled: sampleNote.autoFilled,
  });
  assert.equal('id' in payload, false);
  assert.equal('example' in payload, false);
});

test('手動名詞五個核心欄位完整時建立可匯入資料，topics 可空或多筆', () => {
  const values = { word: '  Stuhl ', article: 'der', plural: ' Stühle ', pluralEnding: '¨', meaning: ' 椅子 ', topics: [] };
  const noun = createManualNounData(values, 'noun-012');
  assert.deepEqual(noun, { id: 'noun-012', word: 'Stuhl', article: 'der', plural: 'Stühle', pluralEnding: '¨', meaning: '椅子', topics: [] });
  const multiple = createManualNounData({ ...values, topics: [' 家具 ', '居家'] }, 'noun-013');
  assert.deepEqual(multiple.topics, ['家具', '居家']);
  assert.deepEqual(validateNouns([noun, multiple]), []);
  const entry = { data: noun };
  assert.deepEqual(nounCommitPayload(entry), { word: 'Stuhl', article: 'der', plural: 'Stühle', pluralEnding: '¨', meaning: '椅子', topics: [] });
});

test('手動名詞拒絕全空白核心欄位、無效冠詞或 pluralEnding', () => {
  const values = { word: 'Tisch', article: 'der', plural: 'Tische', pluralEnding: '-e', meaning: '桌子', topics: [] };
  for (const field of ['word', 'plural', 'meaning']) {
    assert.throws(() => createManualNounData({ ...values, [field]: '   ' }, 'noun-001'), /不可空白/);
  }
  assert.throws(() => createManualNounData({ ...values, article: 'die/e' }, 'noun-001'), /冠詞/);
  assert.throws(() => createManualNounData({ ...values, pluralEnding: '-XYZ' }, 'noun-001'), /複數變化/);
  assert.throws(() => createManualNounData({ ...values, topics: ['  '] }, 'noun-001'), /主題/);
  assert.throws(() => createManualNounData({ ...values, topics: ['家具', '家具'] }, 'noun-001'), /不可重複/);
});

test('複數產生器處理字尾與指定 Umlaut 範例', () => {
  for (const [word, ending, plural] of [
    ['Tisch', '-e', 'Tische'], ['Lehrer', '-', 'Lehrer'], ['Auto', '-s', 'Autos'],
    ['Vater', '¨', 'Väter'], ['Buch', '¨er', 'Bücher'], ['Stuhl', '¨e', 'Stühle'],
  ]) assert.equal(generatePlural(word, ending), plural);
  assert.equal(generatePlural('Tisch', '¨e'), null);
  assert.equal(generatePlural('Hausaufgabe', '¨e'), null);
});

test('複數欄位保留人工修正；未手動修正時會依單字與詞尾重新產生', () => {
  let state = updateManualPlural('Tisch', '-e');
  assert.deepEqual(state, { plural: 'Tische', manuallyEdited: false, generated: true });
  state = updateManualPlural('Tisch', '-en', state.plural, state.manuallyEdited);
  assert.equal(state.plural, 'Tischen');
  state = updateManualPlural('Tisch', '-en', 'Tischleute', true);
  assert.deepEqual(state, { plural: 'Tischleute', manuallyEdited: true, generated: false });
});

test('非法 pluralEnding 被 validateNouns 阻擋，合法 Gemini 舊標記仍可建立草稿', () => {
  assert.ok(validateNouns([{ id: 'noun-001', word: 'Tisch', article: 'der', plural: 'Tische', pluralEnding: '-foo', meaning: '桌子', topics: [] }]).some(error => error.includes('pluralEnding')));
  for (const pluralEnding of ['-e + Umlaut', '-er + Umlaut', 'Umlaut', '不規則', '¨', '¨e', '¨er']) {
    assert.deepEqual(validateNouns([{ id: 'noun-001', word: 'Tisch', article: 'der', plural: 'Tische', pluralEnding, meaning: '桌子', topics: [] }]), []);
  }
  const [draft] = createGeminiDrafts([{ ...sampleNote, pluralEnding: '¨e' }]);
  assert.equal(draft.structureStatus, 'ready');
  assert.equal(draft.data.pluralEnding, '¨e');
  assert.equal(draft.data.plural, sampleNote.plural);
});

test('API 轉換前仍可經 localStorage 格式保存、讀回及刪除單筆草稿', () => {
  const memory = new Map();
  const storage = {
    getItem(key) { return memory.get(key) ?? null; },
    setItem(key, value) { memory.set(key, String(value)); },
  };
  const drafts = createGeminiDrafts([sampleNote, { ...sampleNote, word: 'Stuhl' }], 'notiz.jpg');
  saveNotesDrafts(drafts, storage);
  const restored = loadNotesDrafts(storage);
  assert.equal(restored.length, 2);
  assert.deepEqual(restored[0].autoFilled, sampleNote.autoFilled);
  assert.equal(restored[0].data.word, 'Tisch');
  assert.equal(removeNoteDraft(restored, restored[0].uid).length, 1);
});

test('只有 API 實際新增的名詞會從草稿清單移除，重複項目與未審閱項目保留', () => {
  const drafts = [
    { uid: 'added', category: 'Nomen', data: { word: 'Tisch', article: 'der' } },
    { uid: 'duplicate', category: 'Nomen', data: { word: 'Buch', article: 'das' } },
    { uid: 'unreviewed', category: 'Nomen', reviewStatus: 'pending', data: { word: 'Stuhl', article: 'der' } },
  ];
  const removed = successfullyAddedDraftUids(drafts, [{ word: 'Tisch', article: 'der' }]);
  assert.deepEqual([...removed], ['added']);
  assert.deepEqual(drafts.filter(entry => !removed.has(entry.uid)).map(entry => entry.uid), ['duplicate', 'unreviewed']);
});

test('localStorage 會保存審閱狀態，並將舊版 confirmed 草稿相容為 reviewed', () => {
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)) };
  saveNotesDrafts([{ uid: 'reviewed', reviewStatus: 'reviewed' }], storage);
  assert.equal(loadNotesDrafts(storage)[0].reviewStatus, 'reviewed');
  memory.set('deutsch-lernen-notes-v1', JSON.stringify([{ uid: 'legacy', reviewStatus: 'confirmed' }]));
  assert.equal(loadNotesDrafts(storage)[0].reviewStatus, 'reviewed');
});
