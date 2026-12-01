import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateNouns, validateVerbs, validateCountries, validateLanguages, validateNationalities, validatePrepositions, validateNumbers } from '../js/data.js';
import { filterNouns, sortNounsAlphabetically } from '../js/modules/nouns.js';
import { getActiveStudyPage } from '../js/modules/navigation.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

test('名詞資料符合欄位規範且資料筆數保留', async () => {
  const nouns = await readJson('../data/nouns.json');
  assert.equal(nouns.length, 11);
  assert.deepEqual(validateNouns(nouns), []);
});

test('topics 允許空陣列或非空字串陣列，不接受 null', () => {
  const noun = {
    id: 'noun-010', word: 'Tisch', article: 'der', plural: 'Tische',
    pluralEnding: '-e', meaning: '桌子', topics: ['家具'],
    autoFilled: { word: false, article: false, plural: true, pluralEnding: false, meaning: false, topics: true },
  };
  assert.deepEqual(validateNouns([noun]), []);
  assert.deepEqual(validateNouns([{ ...noun, topics: [] }]), []);
  assert.deepEqual(validateNouns([{ ...noun, topics: ['家具', '居家'] }]), []);
  assert.ok(validateNouns([{ ...noun, topics: null }]).some(error => error.includes('topics')));
  assert.ok(validateNouns([{ ...noun, autoFilled: { plural: 'yes' } }]).some(error => error.includes('autoFilled')));
});

test('動詞資料保留十七筆並具備完整變位與搭配', async () => {
  const verbs = await readJson('../data/verbs.json');
  assert.equal(verbs.length, 17);
  assert.deepEqual(validateVerbs(verbs), []);
  assert.ok(verbs.every(verb => verb.meanings.length > 0 && verb.examples.length >= 2));
  const fahren = verbs.find(verb => verb.infinitive === 'fahren');
  assert.deepEqual(fahren.specialChanges.map(change => [change.person, change.highlight]), [['du', 'ä'], ['er/sie/es', 'ä']]);
  const sein = verbs.find(verb => verb.infinitive === 'sein');
  assert.deepEqual(sein.specialChanges.map(change => change.highlight), ['bin', 'bist', 'ist']);
  assert.ok(verbs.find(verb => verb.infinitive === 'geben').valency.length > 0);
  assert.ok(verbs.every(verb => verb.examples.every(example => example.translation && example.context)));
  assert.ok(verbs.every(verb => verb.examples.every(example => verb.valency.some(pattern => pattern.id === example.valencyId))));
  const kaufen = verbs.find(verb => verb.infinitive === 'kaufen');
  assert.equal(kaufen.valency.length, 2);
  assert.equal(kaufen.examples.length, 4);
});

test('名詞關鍵字搜尋會查主題，並可與其他篩選組合', async () => {
  const nouns = await readJson('../data/nouns.json');
  const byTopic = filterNouns(nouns, { article: null, topic: null, pluralEnding: null, keyword: '學校' });
  assert.deepEqual(byTopic.map(noun => noun.word), ['Lehrer', 'Tisch', 'Schule', 'Buch']);
  const combined = filterNouns(nouns, { article: 'die', topic: '學校', pluralEnding: '-n', keyword: '' });
  assert.deepEqual(combined.map(noun => noun.word), ['Schule']);
  assert.equal(filterNouns(nouns, { article: null, topic: null, pluralEnding: null, keyword: '' }).length, 11);
});

test('德文排序回傳排序副本且不更動原始順序', async () => {
  const nouns = await readJson('../data/nouns.json');
  const originalOrder = nouns.map(noun => noun.word);
  const sorted = sortNounsAlphabetically(nouns);
  assert.deepEqual(sorted.map(noun => noun.word), ['Apfel', 'Banane', 'Brot', 'Buch', 'Frau', 'Herr', 'Kind', 'Lehrer', 'Person', 'Schule', 'Tisch']);
  assert.deepEqual(nouns.map(noun => noun.word), originalOrder);
});

test('國家、語言、國籍與介系詞資料結構完整且關聯有效', async () => {
  const countries = await readJson('../data/countries.json');
  const languages = await readJson('../data/languages.json');
  const nationalities = await readJson('../data/nationalities.json');
  const prepositions = await readJson('../data/prepositions.json');
  assert.deepEqual(validateCountries(countries), []);
  assert.deepEqual(validateLanguages(languages), []);
  assert.deepEqual(validateNationalities(nationalities), []);
  assert.deepEqual(validatePrepositions(prepositions), []);
  const languageIds = new Set(languages.map(language => language.id));
  const countryIds = new Set(countries.map(country => country.id));
  const patternIds = new Set(prepositions.map(pattern => pattern.id));
  assert.ok(countries.every(country => country.languageIds.every(id => languageIds.has(id))));
  assert.ok(nationalities.every(person => countryIds.has(person.countryId)));
  assert.ok(countries.every(country => country.exampleSentences.every(example => patternIds.has(example.patternId))));
  assert.equal(countries.find(country => country.id === 'usa').prepositions.location, 'in den USA');
  assert.equal(countries.find(country => country.id === 'usa').prepositions.destinationWithIn, 'in die USA');
  assert.equal(countries.find(country => country.id === 'schweiz').prepositions.aus, 'aus der Schweiz');
});

test('四個主學習區域可由網址片段獨立選取', () => {
  assert.equal(getActiveStudyPage('#nomen'), '#nomen');
  assert.equal(getActiveStudyPage('#verben'), '#verben');
  assert.equal(getActiveStudyPage('#laender'), '#laender');
  assert.equal(getActiveStudyPage('#zahlen'), '#zahlen');
  assert.equal(getActiveStudyPage('#top'), '#nomen');
});

test('數字 JSON 涵蓋指定區間與局部特殊拼字標記', async () => {
  const data = await readJson('../data/numbers.json');
  assert.deepEqual(validateNumbers(data), []);
  const sections = new Map(data.categories.map(category => [category.id, category]));
  const basics = sections.get('grundzahlen').items;
  assert.deepEqual(basics.filter(item => typeof item.value === 'number' && item.value <= 20).map(item => item.value), Array.from({ length: 21 }, (_, index) => index));
  assert.deepEqual(sections.get('zehnerzahlen').items.map(item => item.value), [30, 40, 50, 60, 70, 80, 90]);
  const compoundValues = sections.get('zusammengesetzte_zahlen').items.map(item => item.value);
  assert.ok([...Array.from({ length: 9 }, (_, index) => index + 21), ...Array.from({ length: 9 }, (_, index) => index + 31), 46, 57].every(value => compoundValues.includes(value)));
  const all = data.categories.flatMap(category => category.items);
  const byValue = value => all.find(item => item.value === value);
  for (const [value, german] of [[16, 'sechzehn'], [17, 'siebzehn'], [30, 'dreißig'], [60, 'sechzig'], [70, 'siebzig'], [100, 'hundert'], [1000, 'tausend'], [21, 'einundzwanzig'], [35, 'fünfunddreißig'], [46, 'sechsundvierzig'], [57, 'siebenundfünfzig']]) {
    assert.equal(byValue(value).german, german);
  }
  const specialText = data.categories.flatMap(category => category.items).concat(data.specialRules.flatMap(rule => rule.forms));
  for (const entry of specialText) {
    for (const change of entry.specialChanges) {
      assert.equal(entry.german.slice(change.start, change.start + change.highlight.length), change.highlight);
    }
  }
  assert.deepEqual(sections.get('ordnungszahlen').items.map(item => item.german), ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte']);
  assert.deepEqual(data.specialRules.map(rule => rule.source), ['sechs', 'sieben', 'eins', 'drei']);
});
