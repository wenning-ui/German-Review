import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateNouns, validateVerbs } from '../js/data.js';
import { structureOcrText } from '../js/modules/note-structurer.js';

test('依明確冠詞與欄位標籤分類名詞，完整資料符合既有 schema', () => {
  const source = [
    'Nomen: der Apfel',
    'Plural: Äpfel',
    'Meaning: 蘋果',
    'Topic: 食物',
    'Example: Der Apfel ist rot.',
    'ExampleMeaning: 蘋果是紅色的。',
    'PluralEnding: ¨e',
  ].join('\n');
  const [record] = structureOcrText(source);
  assert.equal(record.type, 'Noun');
  assert.equal(record.status, 'ready');
  assert.deepEqual(validateNouns([record.data]), []);
  assert.equal(record.sourceText, source);
  assert.equal(record.sourceDocument, source);
});

test('缺少冠詞或其他欄位時保留空值並列為待補，不猜測資料', () => {
  const source = 'Nomen: Apfel\nMeaning: 蘋果';
  const [record] = structureOcrText(source);
  assert.equal(record.type, 'Noun');
  assert.equal(record.status, 'incomplete');
  assert.equal(record.data.article, '');
  assert.equal(record.data.plural, '');
  assert.equal(record.missingFields.includes('article'), true);
  assert.equal(record.missingFields.includes('plural'), true);
  assert.deepEqual(validateNouns([record.data]).length > 0, true);
  assert.equal(record.sourceText, source);
});

test('辨識動詞並以明確提供的六種變位建立符合既有 schema 的草稿', () => {
  const source = [
    'Verb: warten',
    'Meaning: 等待',
    'Type: regelmäßig',
    'ich: warte', 'du: wartest', 'er/sie/es: wartet',
    'wir: warten', 'ihr: wartet', 'sie/Sie: warten',
    'SpecialChanges: 無',
    'Usage: auf den Bus warten', 'UsageType: vi', 'UsageMeaning: 等待某個對象。',
    'Preposition: auf', 'Case: Akkusativ',
    'Example: Wir warten auf den Bus.', 'Translation: 我們在等公車。',
    'Context: 等待交通工具', 'Topic: 日常生活',
  ].join('\n');
  const [record] = structureOcrText(source);
  assert.equal(record.type, 'Verb');
  assert.equal(record.status, 'ready');
  assert.deepEqual(validateVerbs([record.data]), []);
  assert.equal(record.data.conjugation.du, 'wartest');
  assert.equal(record.sourceText, source);
});

test('缺少動詞變位時標記待補且不推算變位', () => {
  const source = 'Verb: gehen\nMeaning: 去\nType: unregelmäßig';
  const [record] = structureOcrText(source);
  assert.equal(record.type, 'Verb');
  assert.equal(record.status, 'incomplete');
  assert.ok(record.missingFields.includes('conjugation'));
  assert.deepEqual(Object.values(record.data.conjugation), ['', '', '', '', '', '']);
  assert.ok(record.validationErrors.length > 0);
});

test('未明示支配類型、格位或特殊變化時不自行推導', () => {
  const [record] = structureOcrText('Verb: warten\nMeaning: 等待\nUsage: auf jemanden warten\nCase: Akkusativ');
  assert.equal(record.status, 'incomplete');
  assert.deepEqual(record.data.valency, []);
  assert.deepEqual(record.data.specialChanges, []);
  assert.ok(record.missingFields.includes('valency'));
  assert.ok(record.missingFields.includes('specialChanges'));
});

test('介系詞已知但格位未明示時，標記支配格資料待補', () => {
  const [record] = structureOcrText([
    'Verb: warten', 'Meaning: 等待', 'Type: regelmäßig',
    'Usage: auf jemanden warten', 'UsageType: vi', 'UsageMeaning: 等待某人。',
    'Preposition: auf',
  ].join('\n'));
  assert.equal(record.type, 'Verb');
  assert.equal(record.status, 'incomplete');
  assert.ok(record.missingFields.includes('valency'));
  assert.ok(record.validationErrors.length > 0);
});

test('辨識動詞片語並保留原片語；未知格位保持空白', () => {
  const [record] = structureOcrText('auf etwas warten');
  assert.equal(record.type, 'Verb Phrase');
  assert.equal(record.data.phrase, 'auf etwas warten');
  assert.equal(record.data.verb, 'warten');
  assert.equal(record.data.preposition, 'auf');
  assert.equal(record.data.case, '');
  assert.ok(record.missingFields.includes('case'));
});

test('辨識文法筆記並保留標題與原始內容', () => {
  const source = 'Grammatik: Wechselpräpositionen\nWo? + Dativ；Wohin? + Akkusativ.';
  const [record] = structureOcrText(source);
  assert.equal(record.type, 'Grammar');
  assert.equal(record.data.title, 'Wechselpräpositionen');
  assert.equal(record.data.content, 'Wo? + Dativ；Wohin? + Akkusativ.');
  assert.equal(record.status, 'ready');
  assert.equal(record.sourceText, source);
});

test('辨識例句，沒有翻譯時列為待補', () => {
  const [withTranslation] = structureOcrText('Beispiel: Ich lerne Deutsch. | 我在學德文。');
  assert.equal(withTranslation.type, 'Example');
  assert.equal(withTranslation.status, 'ready');
  assert.equal(withTranslation.data.translation, '我在學德文。');
  const [withoutTranslation] = structureOcrText('Beispiel: Ich lerne Deutsch.');
  assert.equal(withoutTranslation.status, 'incomplete');
  assert.ok(withoutTranslation.missingFields.includes('translation'));
});

test('無法判斷的內容保留原文並標記 Unknown', () => {
  const source = 'abc 123 ???';
  const [record] = structureOcrText(source);
  assert.equal(record.type, 'Unknown');
  assert.equal(record.status, 'pending');
  assert.equal(record.data.content, source);
  assert.equal(record.sourceText, source);
});

test('依空白行分段，所有草稿都保留完整 OCR 文件來源', () => {
  const source = 'Nomen: das Buch\nMeaning: 書本\n\nGrammatik: Dativ\nmit + Dativ';
  const records = structureOcrText(source);
  assert.equal(records.length, 2);
  assert.ok(records.every(record => record.sourceDocument === source));
});

test('解析德文冠詞縮寫與保留原始複數字尾', () => {
  const cases = [
    ['r. Tisch, -e 桌子', 'Tisch', 'der', '-e', '桌子'],
    ['e. Lampe, -n 燈', 'Lampe', 'die', '-n', '燈'],
    ['s. Buch, -¨er 書', 'Buch', 'das', '-¨er', '書'],
  ];
  for (const [text, word, article, ending, meaning] of cases) {
    const [record] = structureOcrText(text);
    assert.equal(record.type, 'Noun');
    assert.equal(record.data.word, word);
    assert.equal(record.data.article, article);
    assert.equal(record.data.pluralEnding, ending);
    assert.equal(record.data.meaning, meaning);
    assert.equal(record.parsedFields.pluralEnding.raw, ending);
    assert.equal(record.data.plural, '');
    assert.deepEqual(record.derivedFields, {});
  }
});

test('支援常見複數字尾及省略字尾，不自動補完整複數', () => {
  const cases = [
    ['r. Tag, -e 日', '-e'], ['e. Lampe, -n 燈', '-n'], ['e. Frau, -en 女士', '-en'],
    ['s. Kind, -er 孩子', '-er'], ['s. Auto, -s 汽車', '-s'], ['r. Apfel, -¨e 蘋果', '-¨e'],
    ['s. Buch, -¨er 書', '-¨er'], ['r. Mann, -¨ 男人', '-¨'], ['r. Lehrer, - 教師', '-'],
    ['r. Student 學生', ''],
  ];
  for (const [text, ending] of cases) {
    const [record] = structureOcrText(text);
    assert.equal(record.type, 'Noun', text);
    assert.equal(record.data.pluralEnding, ending, text);
    assert.equal(record.data.plural, '', text);
    assert.deepEqual(record.derivedFields, {}, text);
  }
});

test('完整冠詞名詞及無冠詞名詞行可辨識，未知欄位仍待補', () => {
  const [withArticle] = structureOcrText('der Tisch 桌子');
  assert.equal(withArticle.type, 'Noun');
  assert.equal(withArticle.data.article, 'der');
  assert.equal(withArticle.data.word, 'Tisch');
  assert.equal(withArticle.data.meaning, '桌子');
  const [withoutArticle] = structureOcrText('Tisch 桌子');
  assert.equal(withoutArticle.type, 'Noun');
  assert.equal(withoutArticle.data.article, '');
  assert.ok(withoutArticle.missingFields.includes('article'));
  assert.ok(withoutArticle.missingFields.includes('plural'));
});

test('辨識單行動詞與動詞片語，保留中文原文且不由句中介系詞誤判', () => {
  const [verb] = structureOcrText('aufstehen 起床');
  assert.equal(verb.type, 'Verb');
  assert.equal(verb.data.infinitive, 'aufstehen');
  assert.equal(verb.data.meaning, '起床');
  const [waitPhrase] = structureOcrText('warten auf 等待');
  assert.equal(waitPhrase.type, 'Verb Phrase');
  assert.equal(waitPhrase.data.verb, 'warten');
  assert.equal(waitPhrase.data.preposition, 'auf');
  const [reflexive] = structureOcrText('sich interessieren für 對……感興趣');
  assert.equal(reflexive.type, 'Verb Phrase');
  assert.equal(reflexive.data.verb, 'interessieren');
  assert.equal(reflexive.data.preposition, 'für');
  assert.equal(reflexive.data.meaning, '對……感興趣');
  const [sentence] = structureOcrText('Ich warte auf den Bus.');
  assert.equal(sentence.type, 'Example');
});

test('一頁十個單字會逐行輸出十筆名詞', () => {
  const words = [
    'r. Tisch, -e 桌子', 'e. Lampe, -n 燈', 's. Buch, -¨er 書',
    'r. Apfel, -¨e 蘋果', 'e. Schule, -n 學校', 's. Kind, -er 孩子',
    'r. Lehrer, - 教師', 'e. Frau, -en 女士', 's. Brot, -e 麵包', 'r. Stuhl, -¨e 椅子',
  ];
  const records = structureOcrText(words.join('\n'));
  assert.equal(records.length, 10);
  assert.ok(records.every(record => record.type === 'Noun'));
  assert.deepEqual(records.map(record => record.sourceLineStart), Array.from({ length: 10 }, (_, index) => index + 1));
  assert.deepEqual(records.map(record => record.sourceLineEnd), Array.from({ length: 10 }, (_, index) => index + 1));
});

test('只在明確的拆字型態合併兩行，並記錄原始行號和原文', () => {
  const source = 'r. Ti\nsch, -e 桌子\nabc 123';
  const records = structureOcrText(source);
  assert.equal(records.length, 2);
  assert.equal(records[0].type, 'Noun');
  assert.equal(records[0].data.word, 'Tisch');
  assert.equal(records[0].sourceText, 'r. Ti\nsch, -e 桌子');
  assert.equal(records[0].sourceLineStart, 1);
  assert.equal(records[0].sourceLineEnd, 2);
  assert.equal(records[1].type, 'Unknown');
  assert.equal(records[1].sourceLineStart, 3);
});

test('句中或其他位置的字母 e. 不會被當成縮寫冠詞', () => {
  const [record] = structureOcrText('Tisch e. bedeutet Tischchen');
  assert.equal(record.type, 'Unknown');
  const [noun] = structureOcrText('Energie 能量');
  assert.equal(noun.type, 'Noun');
  assert.equal(noun.data.article, '');
});

test('明確標籤格式仍支援多行例句與文法筆記', () => {
  const [example] = structureOcrText('Example: Ich lerne Deutsch.\nTranslation: 我在學德文。');
  assert.equal(example.type, 'Example');
  assert.equal(example.data.translation, '我在學德文。');
  assert.equal(example.sourceLineStart, 1);
  assert.equal(example.sourceLineEnd, 2);
  const [grammar] = structureOcrText('Grammar: Wechselpräpositionen\nWo? + Dativ\nWohin? + Akkusativ');
  assert.equal(grammar.type, 'Grammar');
  assert.equal(grammar.data.content, 'Wo? + Dativ\nWohin? + Akkusativ');
  assert.equal(grammar.sourceLineEnd, 3);
  const [untaggedGrammar] = structureOcrText('Wechselpräpositionen\nWo? + Dativ\nWohin? + Akkusativ');
  assert.equal(untaggedGrammar.type, 'Grammar');
  assert.equal(untaggedGrammar.data.title, 'Wechselpräpositionen');
  assert.equal(untaggedGrammar.sourceLineEnd, 3);
});
