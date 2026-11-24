import { validateVerbs } from '../data.js';
import { createTextElement } from '../utils.js';

// 動詞卡片以變位為主；完整用法與例句放在原生 dialog 詳情視窗。
export function initVerbs(loadJson) {
  const verbGrid = document.querySelector('.verb-grid');
  const verbCount = document.querySelector('.verb-count');
  const dialog = document.querySelector('.verb-dialog');
  const dialogContent = dialog.querySelector('.verb-dialog-content');
  const closeButton = dialog.querySelector('.verb-dialog-close');
  const people = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];
  let activeCard = null;

  function appendForm(form, text, change) {
    if (!change || !change.highlight) {
      form.textContent = text;
      return;
    }
    const start = change.mode === 'whole' ? 0 : text.indexOf(change.highlight);
    if (start < 0) {
      form.textContent = text;
      return;
    }
    form.append(document.createTextNode(text.slice(0, start)));
    const marked = createTextElement('span', 'special-highlight', text.slice(start, start + change.highlight.length));
    form.append(marked, document.createTextNode(text.slice(start + change.highlight.length)));
  }

  function createConjugationTable(verb) {
    const table = document.createElement('table');
    table.className = 'conjugation-table';
    table.setAttribute('aria-label', `${verb.infinitive} 的現在式變位`);
    const body = document.createElement('tbody');

    people.forEach(person => {
      const row = document.createElement('tr');
      const personCell = createTextElement('th', 'person-label', person);
      personCell.scope = 'row';
      const formCell = document.createElement('td');
      const form = createTextElement('strong', 'conjugated-form', '');
      form.lang = 'de';
      const change = verb.specialChanges.find(item => item.person === person);
      appendForm(form, verb.conjugation[person], change);
      formCell.append(form);
      row.append(personCell, formCell);
      body.append(row);
    });

    table.append(body);
    return table;
  }

  function renderCard(verb) {
    const meaningText = (verb.meanings || [verb.meaning]).join('；');
    const card = document.createElement('article');
    card.className = 'verb-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-haspopup', 'dialog');
    card.setAttribute('aria-label', `${verb.infinitive}，${meaningText}；開啟詳細用法`);

    const cardHeading = document.createElement('div');
    cardHeading.className = 'verb-card-heading';
    const word = createTextElement('h3', 'verb-word', verb.infinitive);
    word.lang = 'de';
    const meaning = createTextElement('p', 'verb-meaning', meaningText);
    const type = createTextElement('span', `verb-type verb-type-${verb.type === 'regelmäßig' ? 'regular' : 'irregular'}`, verb.type);
    cardHeading.append(word, type);

    const conjugation = createConjugationTable(verb);
    const hint = createTextElement('span', 'verb-card-hint', '點擊查看用法與例句 →');
    card.append(cardHeading, meaning, conjugation, hint);
    card.addEventListener('click', () => openDetails(verb, card));
    card.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      openDetails(verb, card);
    });
    return card;
  }

  function addSectionHeading(parent, text) {
    parent.append(createTextElement('h3', 'verb-detail-heading', text));
  }

  function renderDetails(verb) {
    dialogContent.replaceChildren();
    const meaningText = (verb.meanings || [verb.meaning]).join('；');

    const header = document.createElement('header');
    header.className = 'verb-detail-header';
    header.append(createTextElement('p', 'section-kicker', 'VERB · DETAIL'));
    const title = createTextElement('h2', 'verb-detail-title', verb.infinitive);
    title.id = 'verb-dialog-title';
    title.lang = 'de';
    header.append(title, createTextElement('p', 'verb-detail-meaning', meaningText));
    const type = createTextElement('span', `verb-type verb-type-${verb.type === 'regelmäßig' ? 'regular' : 'irregular'}`, verb.type);
    header.append(type);
    dialogContent.append(header);

    const conjugationSection = document.createElement('section');
    conjugationSection.className = 'verb-detail-section';
    addSectionHeading(conjugationSection, '六種人稱變位 · Präsens');
    conjugationSection.append(createConjugationTable(verb));
    dialogContent.append(conjugationSection);

    const noteSection = document.createElement('section');
    noteSection.className = 'verb-detail-section';
    addSectionHeading(noteSection, '特殊變位');
    const notes = [...new Set(verb.specialChanges.map(change => change.note).filter(Boolean))];
    noteSection.append(createTextElement('p', 'verb-special-note', notes.join('；') || '此動詞沒有特別標記的變位。'));
    dialogContent.append(noteSection);

    const valencySection = document.createElement('section');
    valencySection.className = 'verb-detail-section';
    addSectionHeading(valencySection, '用法與支配格 · Valency');
    const valencyList = document.createElement('div');
    valencyList.className = 'verb-valency-list';
    verb.valency.forEach(pattern => {
      const item = document.createElement('article');
      item.className = 'verb-valency-item';
      item.id = `valency-${pattern.id}`;
      const usage = createTextElement('h4', 'valency-usage', pattern.usage);
      usage.lang = 'de';
      item.append(usage);
      const labels = document.createElement('div');
      labels.className = 'valency-labels';
      labels.append(createTextElement('span', 'valency-label', pattern.type));
      if (pattern.case) labels.append(createTextElement('span', 'valency-label', pattern.case));
      if (pattern.preposition) labels.append(createTextElement('span', 'valency-label', `${pattern.preposition} + ${pattern.case || ''}`.trim()));
      item.append(labels, createTextElement('p', 'valency-meaning', pattern.meaning));
      if (pattern.grammarNote) item.append(createTextElement('p', 'grammar-note', pattern.grammarNote));
      valencyList.append(item);
    });
    valencySection.append(valencyList);
    dialogContent.append(valencySection);

    const examplesSection = document.createElement('section');
    examplesSection.className = 'verb-detail-section';
    addSectionHeading(examplesSection, '情境例句');
    const examplesList = document.createElement('div');
    examplesList.className = 'verb-examples-list';
    verb.examples.forEach((example, index) => {
      const item = document.createElement('article');
      item.className = 'verb-example-item';
      item.append(createTextElement('p', 'example-context', example.context || `例句 ${index + 1}`));
      const sentence = createTextElement('p', 'example-sentence', example.sentence);
      sentence.lang = 'de';
      item.append(sentence, createTextElement('p', 'example-translation', example.translation));
      if (example.grammarNote) item.append(createTextElement('p', 'grammar-note', example.grammarNote));
      const pattern = verb.valency.find(entry => entry.id === example.valencyId);
      if (pattern) item.append(createTextElement('p', 'example-valency', `搭配：${pattern.usage}`));
      examplesList.append(item);
    });
    examplesSection.append(examplesList);
    dialogContent.append(examplesSection);
  }

  function openDetails(verb, card) {
    activeCard = card;
    renderDetails(verb);
    dialog.showModal();
    document.body.classList.add('verb-modal-open');
    closeButton.focus();
  }

  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.body.classList.remove('verb-modal-open');
    if (activeCard?.isConnected) activeCard.focus();
    activeCard = null;
  });

  async function loadVerbs() {
    try {
      const verbs = await loadJson('data/verbs.json', validateVerbs);
      verbCount.textContent = String(verbs.length).padStart(2, '0');
      verbGrid.replaceChildren(...verbs.map(renderCard));
    } catch (error) {
      verbGrid.replaceChildren(createTextElement('p', 'load-error', '動詞資料載入失敗'));
      console.error('載入動詞資料失敗：', error);
    }
  }

  loadVerbs();
}
