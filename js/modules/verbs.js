import { validateVerbs } from '../data.js';
import { setPressedState } from '../utils.js';

// 動詞頁的載入、篩選、變位標示與卡片呈現。
export function initVerbs(loadJson) {
const verbGrid = document.querySelector('.verb-grid');
const verbFilters = document.querySelector('.verb-filter-groups');
const verbCount = document.querySelector('.verb-count');
const verbState = { type: null, valencyType: null, case: null, topic: null };
let allVerbs = [];
const verbPeople = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];

function renderVerbFilters() {
  const groups = [
    ['type', '動詞類型', [...new Set(allVerbs.map(verb => verb.type))]],
    ['valencyType', '及物性', [...new Set(allVerbs.flatMap(verb => verb.valency.map(pattern => pattern.type)))].filter(Boolean)],
    ['case', '受詞格', [...new Set(allVerbs.flatMap(verb => verb.valency.map(pattern => pattern.case).filter(Boolean).flatMap(value => value.split(' + '))))]],
    ['topic', '主題', [...new Set(allVerbs.flatMap(verb => verb.topic))]]
  ];
  verbFilters.replaceChildren();
  groups.forEach(([key, title, values]) => {
    const group = document.createElement('section'); group.className = 'filter-group';
    const heading = document.createElement('div'); heading.className = 'filter-title-row';
    const label = document.createElement('span'); label.className = 'filter-hint'; label.textContent = title; heading.append(label);
    const chips = document.createElement('div'); chips.className = 'chip-list';
    values.forEach(value => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'filter-chip';
      button.dataset.verbFilter = key; button.dataset.value = value; button.setAttribute('aria-pressed', 'false'); button.textContent = value; chips.append(button);
    });
    group.append(heading, chips); verbFilters.append(group);
  });
}

function filteredVerbs() {
  return allVerbs.filter(verb =>
    (!verbState.type || verb.type === verbState.type) &&
    (!verbState.topic || verb.topic.includes(verbState.topic)) &&
    (!verbState.valencyType || verb.valency.some(pattern => pattern.type === verbState.valencyType)) &&
    (!verbState.case || verb.valency.some(pattern => (pattern.case || '').split(' + ').includes(verbState.case)))
  );
}

function appendHighlighted(target, text, mark, mode) {
  // 僅依 JSON 指定的片段或整個形式標色，不從拼字推測。
  if (!mark) { target.textContent = text; return; }
  const start = mode === 'whole' ? 0 : text.indexOf(mark);
  if (start < 0) { target.textContent = text; return; }
  target.append(document.createTextNode(text.slice(0, start)));
  const highlight = document.createElement('span'); highlight.className = 'special-highlight'; highlight.textContent = text.slice(start, start + mark.length);
  target.append(highlight, document.createTextNode(text.slice(start + mark.length)));
}

function renderVerbs() {
  const list = filteredVerbs(); verbGrid.replaceChildren(); verbCount.textContent = String(list.length).padStart(2, '0');
  if (!list.length) { const empty = document.createElement('p'); empty.className = 'empty-message'; empty.textContent = '找不到符合條件的動詞'; verbGrid.append(empty); return; }
  list.forEach(verb => {
    const card = document.createElement('article'); card.className = 'verb-card';
    const meta = document.createElement('div'); meta.className = 'verb-meta';
    [verb.type, verb.valency.map(pattern => [pattern.type, pattern.preposition, pattern.case].filter(Boolean).join(' + ')).join('／'), verb.topic.join('、')].filter(Boolean).forEach(text => { const tag = document.createElement('span'); tag.textContent = text; meta.append(tag); });
    const title = document.createElement('h3'); title.className = 'verb-word'; title.lang = 'de'; title.textContent = verb.infinitive;
    const meaning = document.createElement('p'); meaning.className = 'verb-meaning'; meaning.textContent = verb.meaning;
    const table = document.createElement('div'); table.className = 'conjugation-grid';
    verbPeople.forEach(person => {
      const cell = document.createElement('div'); cell.className = 'conjugation-cell';
      const label = document.createElement('span'); label.className = 'person-label'; label.textContent = person;
      const form = document.createElement('strong'); form.lang = 'de';
      const change = verb.specialChanges.find(item => item.person === person);
      appendHighlighted(form, verb.conjugation[person], change && change.highlight, change && change.mode); cell.append(label, form); table.append(cell);
    });
    const notes = document.createElement('p'); notes.className = 'special-note';
    const descriptions = [...new Set(verb.specialChanges.map(item => item.note).filter(Boolean))];
    notes.textContent = descriptions.join('；') || '特殊變位：無';
    const exampleBox = document.createElement('div'); exampleBox.className = 'verb-example';
    verb.examples.forEach(example => { const sentence = document.createElement('p'); sentence.lang = 'de'; sentence.textContent = example.sentence; const translation = document.createElement('span'); translation.textContent = example.meaning; exampleBox.append(sentence, translation); });
    card.append(meta, title, meaning, table, notes, exampleBox); verbGrid.append(card);
  });
}

verbFilters.addEventListener('click', event => {
  const button = event.target.closest('button[data-verb-filter]'); if (!button) return;
  const key = button.dataset.verbFilter, value = button.dataset.value;
  verbState[key] = verbState[key] === value ? null : value;
  verbFilters.querySelectorAll('[data-verb-filter="' + key + '"]').forEach(option => {
    const active = option.dataset.value === verbState[key]; setPressedState(option, active);
  });
  renderVerbs();
});
document.querySelector('.verb-clear').addEventListener('click', () => {
  Object.keys(verbState).forEach(key => { verbState[key] = null; });
  verbFilters.querySelectorAll('button').forEach(button => { button.classList.remove('is-active'); button.setAttribute('aria-pressed', 'false'); }); renderVerbs();
});

async function loadVerbs() {
  try {
    allVerbs = await loadJson('data/verbs.json', validateVerbs);
    renderVerbFilters(); renderVerbs();
  } catch (error) {
    verbGrid.replaceChildren(); const message = document.createElement('p'); message.className = 'load-error'; message.textContent = '動詞資料載入失敗'; verbGrid.append(message); console.error('載入動詞資料失敗：', error);
  }
}

  loadVerbs();
}
