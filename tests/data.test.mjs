import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateNouns, validateVerbs } from '../js/data.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

test('名詞資料符合欄位規範且資料筆數保留', async () => {
  const nouns = await readJson('../data/nouns.json');
  assert.equal(nouns.length, 9);
  assert.deepEqual(validateNouns(nouns), []);
});

test('動詞資料保留十七筆並具備完整變位與搭配', async () => {
  const verbs = await readJson('../data/verbs.json');
  assert.equal(verbs.length, 17);
  assert.deepEqual(validateVerbs(verbs), []);
  const fahren = verbs.find(verb => verb.infinitive === 'fahren');
  assert.deepEqual(fahren.specialChanges.map(change => [change.person, change.highlight]), [['du', 'ä'], ['er/sie/es', 'ä']]);
  const sein = verbs.find(verb => verb.infinitive === 'sein');
  assert.deepEqual(sein.specialChanges.map(change => change.highlight), ['bin', 'bist', 'ist']);
  assert.ok(verbs.find(verb => verb.infinitive === 'geben').valency.length > 0);
});
