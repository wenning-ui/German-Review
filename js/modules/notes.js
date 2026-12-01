import { PLURAL_ENDINGS, validateNouns, validateVerbs } from '../data.js';

// 筆記匯入以本機草稿審閱，確認名詞時再交給後端寫入。
const STORAGE_KEY = 'deutsch-lernen-notes-v1';
const IMPORTED_KEY = 'deutsch-lernen-imported-v1';
const CATEGORIES = [
  ['Nomen', 'Nomen（名詞）'], ['Verben', 'Verben（動詞）'],
  ['Konjugation', 'Konjugation（動詞變位）'], ['Valenz', 'Valenz（動詞支配格）'],
  ['Beispiele', 'Beispiele（例句）'], ['Grammatik', 'Grammatik（文法）'],
  ['Uncategorized', 'Uncategorized（未分類）'],
];
const VERB_KEYS = ['id', 'infinitive', 'meaning', 'type', 'conjugation', 'specialChanges', 'valency', 'examples', 'topic', 'meanings'];

const STRUCTURED_TYPES = ['Noun', 'Verb', 'Verb Phrase', 'Grammar', 'Example', 'Unknown'];
const VERB_PEOPLE = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];

function categoryForType(type) {
  return ({ Noun: 'Nomen', Verb: 'Verben', Grammar: 'Grammatik', Example: 'Beispiele' })[type] || 'Uncategorized';
}

function blankStructuredData(type) {
  if (type === 'Noun') return { id: '', word: '', article: '', plural: '', pluralEnding: '', meaning: '', topics: [] };
  if (type === 'Verb') return {
    id: '', infinitive: '', meaning: '', type: '', conjugation: Object.fromEntries(VERB_PEOPLE.map(person => [person, ''])),
    specialChanges: [], valency: [], examples: [], topic: [], meanings: [],
  };
  if (type === 'Verb Phrase') return { phrase: '', verb: '', preposition: '', case: '', meaning: '' };
  if (type === 'Example') return { sentence: '', translation: '' };
  return { title: '', content: '' };
}

function missingValue(value) {
  return Array.isArray(value) ? value.length === 0 : !String(value ?? '').trim();
}

export function createManualNounData(values, id) {
  const word = String(values.word ?? '').trim();
  const plural = String(values.plural ?? '').trim();
  const meaning = String(values.meaning ?? '').trim();
  const article = values.article;
  const pluralEnding = values.pluralEnding;
  if (!word || !plural || !meaning) throw new Error('德文名詞、完整複數形式與中文解釋不可空白。');
  if (!['der', 'die', 'das'].includes(article)) throw new Error('冠詞必須選擇 der、die 或 das。');
  if (!PLURAL_ENDINGS.includes(pluralEnding)) throw new Error('請選擇有效的複數變化類型。');
  if (!Array.isArray(values.topics) || values.topics.some(topic => typeof topic !== 'string' || !topic.trim())) {
    throw new Error('主題必須是沒有空白項目的字串陣列。');
  }
  const topics = values.topics.map(topic => topic.trim());
  if (new Set(topics).size !== topics.length) throw new Error('主題不可重複。');
  return { id, word, article, plural, pluralEnding, meaning, topics };
}

// 只對唯一且明確的 a/o/u/au 候選套用 Umlaut；其他情況要求人工輸入。
export function generatePlural(word, pluralEnding) {
  const base = String(word ?? '').trim();
  if (!base || !PLURAL_ENDINGS.includes(pluralEnding)) return null;
  if (pluralEnding === '-') return base;
  if (!pluralEnding.startsWith('¨')) return base + pluralEnding.slice(1);
  const matches = [...base.matchAll(/au|[aou]/gi)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  const original = match[0];
  const umlaut = /^au$/i.test(original)
    ? (original === 'AU' ? 'ÄU' : original[0] === 'A' ? 'Äu' : 'äu')
    : ({ a: 'ä', o: 'ö', u: 'ü' })[original.toLowerCase()];
  const changed = base.slice(0, match.index) + umlaut + base.slice(match.index + original.length);
  return changed + (pluralEnding === '¨' ? '' : pluralEnding.slice(1));
}

// 使用者手動調整過 plural 時保留；否則根據目前 word 與詞尾更新預覽。
export function updateManualPlural(word, pluralEnding, currentPlural = '', manuallyEdited = false) {
  if (manuallyEdited) return { plural: currentPlural, manuallyEdited: true, generated: false };
  const plural = generatePlural(word, pluralEnding);
  return { plural: plural || '', manuallyEdited: false, generated: plural !== null };
}

// Gemini 草稿與手動筆記沿用同一份 localStorage 清單。
export function loadNotesDrafts(storage = localStorage, key = STORAGE_KEY) {
  try {
    const value = JSON.parse(storage.getItem(key) || '[]');
    // 舊版「已確認」代表已審閱，讀取時轉為新狀態以延續草稿。
    return Array.isArray(value) ? value.map(entry => ({
      ...entry,
      ...(entry.reviewStatus === 'confirmed' ? { reviewStatus: 'reviewed' } : {}),
    })) : [];
  } catch { return []; }
}

export function saveNotesDrafts(entries, storage = localStorage, key = STORAGE_KEY) {
  storage.setItem(key, JSON.stringify(entries));
}

// 將 API 名詞轉為現有逐筆編輯的草稿格式；AI 推測旗標留在草稿中。
export function createGeminiDrafts(notes, fileName = '') {
  return notes.map((note, index) => {
    if (!Array.isArray(note.topics) || note.topics.some(topic => typeof topic !== 'string')) {
      throw new TypeError('Gemini 回傳的 topics 必須是字串陣列。');
    }
    const uid = `note-${Date.now()}-${Math.random().toString(16).slice(2)}-${index}`;
    const data = {
      id: `draft-noun-${uid}`,
      word: note.word || '', article: note.article || '', plural: note.plural || '',
      pluralEnding: note.pluralEnding || '', meaning: note.meaning || '',
      topics: note.topics,
    };
    const entry = {
      uid, category: 'Nomen', structuredType: 'Noun', structured: true, data,
      autoFilled: { ...(note.autoFilled || {}) }, status: 'pending',
      reviewStatus: 'pending', sourceFileName: fileName, sourceText: '',
      sourceData: note, touchedFields: [], editErrors: {},
    };
    return revalidateStructuredDraft(entry);
  });
}

// 只傳正式名詞欄位；草稿 id 不會取代後端分配的資料 id。
export function nounCommitPayload(entry) {
  const { word, article, plural, pluralEnding, meaning, topics, example, exampleMeaning } = entry.data;
  const noun = {
    word, article, plural, pluralEnding, meaning, topics,
  };
  if (entry.autoFilled) noun.autoFilled = Object.fromEntries(
      ['word', 'article', 'plural', 'pluralEnding', 'meaning', 'topics']
        .map(key => [key, Boolean(entry.autoFilled?.[key])]),
    );
  if (example) noun.example = example;
  if (exampleMeaning) noun.exampleMeaning = exampleMeaning;
  return noun;
}

// 編輯後重新驗證資料；原始辨識結果只作參考，不覆蓋使用者修改。
export function revalidateStructuredDraft(entry) {
  if (!entry?.structured) return entry;
  const type = entry.structuredType;
  const data = entry.data || {};
  let missingFields = [];
  let validationErrors = [];
  if (type === 'Noun') {
    missingFields = ['word', 'article', 'plural', 'pluralEnding', 'meaning'].filter(key => missingValue(data[key]));
    validationErrors = validateNouns([data]);
  } else if (type === 'Verb') {
    missingFields = ['infinitive', 'meaning', 'type', 'conjugation', 'specialChanges', 'valency', 'examples', 'topic', 'meanings'].filter(key => missingValue(data[key]));
    if (entry.missingFields?.includes('specialChanges') && !entry.touchedFields?.includes('specialChanges') && !missingFields.includes('specialChanges')) missingFields.push('specialChanges');
    if (!data.conjugation || VERB_PEOPLE.some(person => missingValue(data.conjugation[person]))) missingFields.push('conjugation');
    validationErrors = validateVerbs([data]);
    if (validationErrors.some(error => error.includes('valency')) && !missingFields.includes('valency')) missingFields.push('valency');
    if (validationErrors.some(error => error.includes('examples')) && !missingFields.includes('examples')) missingFields.push('examples');
  } else if (type === 'Verb Phrase') {
    missingFields = ['phrase', 'verb', 'preposition', 'case', 'meaning'].filter(key => missingValue(data[key]));
  } else if (type === 'Grammar') {
    missingFields = ['title', 'content'].filter(key => missingValue(data[key]));
  } else if (type === 'Unknown') {
    missingFields = ['classification'];
  } else if (type === 'Example') {
    missingFields = ['sentence', 'translation'].filter(key => missingValue(data[key]));
  }
  entry.missingFields = [...new Set(missingFields)];
  entry.validationErrors = [...validationErrors, ...Object.values(entry.editErrors || {})];
  entry.structureStatus = type === 'Unknown' ? 'pending'
    : entry.missingFields.length || entry.validationErrors.length ? 'incomplete' : 'ready';
  return entry;
}

export function removeNoteDraft(entries, uid) {
  return entries.filter(entry => entry.uid !== uid);
}

// 只有伺服器實際回傳新增的單字與冠詞組合，才移除對應草稿。
export function successfullyAddedDraftUids(entries, addedNouns) {
  const addedKeys = new Set(addedNouns.map(noun => `${String(noun.word).toLocaleLowerCase()}\u0000${noun.article}`));
  return new Set(entries
    .filter(entry => entry.category === 'Nomen' && addedKeys.has(`${String(entry.data?.word).toLocaleLowerCase()}\u0000${entry.data?.article}`))
    .map(entry => entry.uid));
}

export function structuredDraftSummary(entry) {
  return {
    type: entry.structuredType,
    sourceText: entry.sourceText,
    data: entry.data,
    missingFields: entry.missingFields || [],
    validationErrors: entry.validationErrors || [],
    status: entry.structureStatus || 'incomplete',
  };
}

export function initNotes(loadJson) {
  const fileInput = document.querySelector('#notes-file');
  const preview = document.querySelector('.notes-preview');
  const fileName = document.querySelector('.notes-file-name');
  const categorySelect = document.querySelector('#note-category');
  const fieldHost = document.querySelector('#note-fields');
  const form = document.querySelector('#notes-form');
  const listHost = document.querySelector('#notes-list');
  const count = document.querySelector('#notes-count');
  const status = document.querySelector('.notes-status');
  const geminiStatus = document.querySelector('#gemini-status');
  const geminiProgress = document.querySelector('#gemini-progress');
  const confirmImportButton = document.querySelector('#notes-confirm');
  let entries = loadNotesDrafts(localStorage, STORAGE_KEY);
  let editingId = null;
  let previewUrl = null;
  let nounData = [];
  let verbData = [];
  let parseRequestId = 0;
  let parseController = null;
  let committing = false;

  CATEGORIES.forEach(([value, label]) => categorySelect.add(new Option(label, value)));
  Promise.all([
    loadJson('data/nouns.json', data => Array.isArray(data) ? [] : ['名詞資料格式不正確']),
    loadJson('data/verbs.json', data => Array.isArray(data) ? [] : ['動詞資料格式不正確']),
  ]).then(([nouns, verbs]) => { nounData = nouns; verbData = verbs; }).catch(error => {
    status.textContent = `讀取現有資料格式失敗：${error.message}`;
  });

  function addField(label, name, placeholder = '', value = '', textarea = false, required = true) {
    const fieldLabel = document.createElement('label');
    fieldLabel.htmlFor = `note-${name}`;
    fieldLabel.textContent = label;
    const input = document.createElement(textarea ? 'textarea' : 'input');
    input.id = `note-${name}`;
    input.name = name;
    input.placeholder = placeholder;
    input.value = value;
    input.required = required;
    if (!textarea) input.type = 'text';
    fieldHost.append(fieldLabel, input);
  }

  function renderFields(category, data = {}) {
    fieldHost.replaceChildren();
    if (category === 'Nomen') {
      addField('德文名詞（word）', 'word', 'Apfel', data.word || '');
      const label = document.createElement('label'); label.htmlFor = 'note-article'; label.textContent = '定冠詞（article）';
      const select = document.createElement('select'); select.id = 'note-article'; select.name = 'article';
      select.required = true;
      select.add(new Option('請選擇', ''));
      ['der', 'die', 'das'].forEach(value => select.add(new Option(value, value)));
      if (data.article) select.value = data.article;
      fieldHost.append(label, select);
      addField('中文解釋（meaning）', 'meaning', '蘋果', data.meaning || '');
      const topicLabel = document.createElement('label'); topicLabel.htmlFor = 'note-topic-input'; topicLabel.textContent = '主題分類（topics，可留空）';
      const topicControls = document.createElement('div'); topicControls.className = 'note-topic-controls';
      const topicInput = document.createElement('input'); topicInput.id = 'note-topic-input'; topicInput.type = 'text'; topicInput.placeholder = '輸入主題後按新增';
      const topicAdd = document.createElement('button'); topicAdd.type = 'button'; topicAdd.textContent = '新增主題';
      const topicList = document.createElement('div'); topicList.className = 'note-topic-list'; topicList.setAttribute('aria-live', 'polite');
      const renderTopics = topicItems => {
        topicList.replaceChildren();
        topicItems.forEach(topic => {
          const chip = document.createElement('span'); chip.className = 'note-topic-chip'; chip.dataset.topicValue = topic;
          const text = document.createElement('span'); text.textContent = topic;
          const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '移除'; remove.setAttribute('aria-label', `移除主題 ${topic}`);
          remove.addEventListener('click', () => { topics = topics.filter(value => value !== topic); renderTopics(topics); });
          chip.append(text, remove); topicList.append(chip);
        });
      };
      let topics = Array.isArray(data.topics) ? [...data.topics] : [];
      renderTopics(topics);
      topicAdd.addEventListener('click', () => {
        const value = topicInput.value.trim();
        if (!value) { status.textContent = '主題不可空白。'; return; }
        if (topics.includes(value)) { status.textContent = '此主題已新增。'; return; }
        topics = [...topics, value]; topicInput.value = ''; status.textContent = ''; renderTopics(topics);
      });
      topicInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); topicAdd.click(); } });
      topicControls.append(topicInput, topicAdd);
      fieldHost.append(topicLabel, topicControls, topicList);
      const endingLabel = document.createElement('label'); endingLabel.htmlFor = 'note-pluralEnding'; endingLabel.textContent = '複數變化（pluralEnding）';
      const endingSelect = document.createElement('select'); endingSelect.id = 'note-pluralEnding'; endingSelect.name = 'pluralEnding'; endingSelect.required = true;
      endingSelect.add(new Option('請選擇', ''));
      PLURAL_ENDINGS.forEach(value => endingSelect.add(new Option(value, value)));
      endingSelect.value = data.pluralEnding || '';
      fieldHost.append(endingLabel, endingSelect);
      addField('完整複數（plural）', 'plural', '例如：Tische', data.plural || '');
      const pluralInput = fieldHost.querySelector('[name="plural"]');
      const pluralHelp = document.createElement('p'); pluralHelp.className = 'notes-help'; pluralHelp.setAttribute('aria-live', 'polite');
      let manuallyEdited = Boolean(data.plural);
      let lastGenerated = '';
      const refreshPlural = () => {
        if (!manuallyEdited) {
          const result = updateManualPlural(fieldHost.querySelector('[name="word"]').value, endingSelect.value, pluralInput.value);
          pluralInput.value = result.plural;
          lastGenerated = result.generated ? result.plural : '';
          pluralHelp.textContent = result.generated
            ? `自動產生：${result.plural}（可手動修正）`
            : '無法可靠自動產生複數，請手動輸入正確形式。';
        } else {
          pluralHelp.textContent = '已使用手動修正的複數；如需重新自動產生，請先清空此欄位。';
        }
      };
      pluralInput.addEventListener('input', () => {
        manuallyEdited = pluralInput.value !== lastGenerated;
        if (!manuallyEdited) refreshPlural();
        else pluralHelp.textContent = '已使用手動修正的複數；如需重新自動產生，請先清空此欄位。';
      });
      fieldHost.querySelector('[name="word"]').addEventListener('input', refreshPlural);
      endingSelect.addEventListener('change', refreshPlural);
      refreshPlural();
      fieldHost.append(pluralHelp);
      if (data.example || data.exampleMeaning) {
        const hint = document.createElement('p'); hint.className = 'notes-help';
        hint.textContent = '舊名詞的例句欄位會保留；Gemini 新增名詞不需要例句。'; fieldHost.append(hint);
      }
    } else if (category === 'Verben') {
      const starter = data && data.infinitive ? JSON.stringify(data, null, 2) : JSON.stringify({
        id: '由系統產生', infinitive: '', meaning: '', type: 'regelmäßig',
        conjugation: { ich: '', du: '', 'er/sie/es': '', wir: '', ihr: '', 'sie/Sie': '' },
        specialChanges: [], valency: [], examples: [], topic: [], meanings: [],
      }, null, 2);
      addField('動詞資料（完整 JSON，欄位依 verbs.json）', 'verbJson', '', starter, true);
      fieldHost.lastChild.removeAttribute('required');
      const hint = document.createElement('p'); hint.className = 'notes-help';
      hint.textContent = '請保留 verbs.json 的欄位與巢狀結構；新增時 id 會自動編號。'; fieldHost.append(hint);
    } else {
      addField('筆記標題', 'title', '例如：Dativ 用法', data.title || '');
      addField('筆記內容', 'content', '整理文字、例句或規則⋯⋯', data.content || '', true);
      const hint = document.createElement('p'); hint.className = 'notes-help';
      hint.textContent = '此類別目前只保存在筆記匯入區的 localStorage，不會寫入名詞或動詞資料庫。'; fieldHost.append(hint);
    }
  }

  categorySelect.addEventListener('change', () => renderFields(categorySelect.value));
  renderFields(categorySelect.value);

  function nextId(prefix, source) {
    const pattern = new RegExp(`^${prefix}-(\\d+)$`);
    const max = source.reduce((value, item) => Math.max(value, Number(item.id?.match(pattern)?.[1] || 0)), 0);
    return `${prefix}-${String(max + 1).padStart(3, '0')}`;
  }

  function formData(category) {
    const values = new FormData(form);
    if (category === 'Nomen') {
      const noun = {
        id: nextId('noun', [...nounData, ...entries.filter(item => item.category === 'Nomen').map(item => item.data)]), word: values.get('word').trim(), article: values.get('article'),
        plural: values.get('plural').trim(), meaning: values.get('meaning').trim(),
        topics: [...fieldHost.querySelectorAll('[data-topic-value]')].map(item => item.dataset.topicValue),
        pluralEnding: values.get('pluralEnding'),
      };
      return createManualNounData(noun, noun.id);
    }
    if (category === 'Verben') {
      let verb;
      try { verb = JSON.parse(values.get('verbJson')); }
      catch { throw new Error('動詞資料不是有效的 JSON。'); }
      if (!verb || typeof verb !== 'object' || Array.isArray(verb) || VERB_KEYS.some(key => !(key in verb))) {
        throw new Error(`動詞資料需包含 verbs.json 的所有欄位：${VERB_KEYS.join(', ')}`);
      }
      const id = nextId('verb', [...verbData, ...entries.filter(item => item.category === 'Verben').map(item => item.data)]);
      const result = { ...verb, id };
      const errors = validateVerbs([result]);
      if (errors.length) throw new Error(errors.join(' '));
      return result;
    }
    return { title: values.get('title').trim(), content: values.get('content').trim() };
  }

  function displayName(entry) {
    return entry.category === 'Nomen' ? `${entry.data.article} ${entry.data.word}`
      : entry.category === 'Verben' ? entry.data.infinitive
        : entry.data.title;
  }

  function renderList() {
    listHost.replaceChildren();
    count.textContent = `${entries.length} 筆`;
    if (!entries.length) {
      const empty = document.createElement('p'); empty.className = 'notes-empty'; empty.textContent = '清單目前是空的，新增筆記後會在這裡預覽。'; listHost.append(empty); return;
    }
    entries.forEach(entry => {
      if (entry.structured) {
        listHost.append(renderStructuredCard(entry));
        return;
      }
      const card = document.createElement('article'); card.className = 'note-card';
      const copy = document.createElement('div'); copy.className = 'note-card-copy';
      const heading = document.createElement('h3'); heading.textContent = displayName(entry) || '未命名筆記';
      const sub = document.createElement('p');
      sub.textContent = `${CATEGORIES.find(([key]) => key === entry.category)?.[1] || entry.category} · ${entry.status === 'imported' ? '已確認' : entry.category === 'Nomen' ? (entry.reviewStatus === 'reviewed' ? '已審閱，待匯入' : '待審閱') : '待匯入'}`;
      const dataPreview = document.createElement('pre');
      dataPreview.textContent = JSON.stringify(entry.data, null, 2);
      copy.append(heading, sub, dataPreview);
      const actions = document.createElement('div'); actions.className = 'note-card-actions';
      const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = '編輯／分類'; edit.addEventListener('click', () => {
        editingId = entry.uid; categorySelect.value = entry.category; renderFields(entry.category, entry.data);
        categorySelect.focus(); form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '刪除'; remove.addEventListener('click', () => {
        entries = entries.filter(item => item.uid !== entry.uid); saveDrafts(); renderList();
      });
      actions.append(edit);
      if (entry.category === 'Nomen') {
        const review = document.createElement('button'); review.type = 'button';
        review.textContent = entry.reviewStatus === 'reviewed' ? '已審閱' : '確認草稿（不匯入）';
        review.disabled = entry.reviewStatus === 'reviewed' || validateNouns([entry.data]).length > 0;
        review.addEventListener('click', () => {
          if (validateNouns([entry.data]).length) { status.textContent = '名詞欄位尚未通過驗證，請先編輯修正。'; return; }
          entry.reviewStatus = 'reviewed'; saveDrafts(); renderList();
        });
        actions.append(review);
      }
      actions.append(remove); card.append(copy, actions); listHost.append(card);
    });
  }

  function saveDrafts() { saveNotesDrafts(entries, localStorage, STORAGE_KEY); }

  function updateStructuredIndicators(entry, card) {
    revalidateStructuredDraft(entry);
    const status = card.querySelector('.structured-status');
    const missing = card.querySelector('.structured-missing');
    const errors = card.querySelector('.structured-errors');
    const confirm = card.querySelector('.structured-confirm');
    status.textContent = `資料狀態：${entry.structureStatus} · 草稿：${entry.reviewStatus === 'reviewed' ? '已審閱，尚未匯入' : '待審閱'}`;
    missing.textContent = entry.missingFields.length ? `待補欄位：${entry.missingFields.join('、')}` : '待補欄位：無';
    errors.replaceChildren();
    entry.validationErrors.forEach(message => {
      const item = document.createElement('li'); item.textContent = message; errors.append(item);
    });
    confirm.disabled = entry.structureStatus !== 'ready';
    saveDrafts();
  }

  function structuredField(host, entry, labelText, key, value, options = {}) {
    const label = document.createElement('label'); label.className = 'structured-field';
    const caption = document.createElement('span');
    caption.textContent = `${labelText}${entry.autoFilled?.[key] ? ' · AI 推測/補充' : ''}`;
    label.append(caption);
    const input = document.createElement(options.multiline || options.json ? 'textarea' : 'input');
    input.value = options.json ? (entry.editBuffer?.[key] ?? JSON.stringify(value ?? [], null, 2)) : value ?? '';
    if (options.readonly) input.readOnly = true;
    if (options.multiline || options.json) input.rows = options.json ? 5 : 2;
    if (options.select) {
      const select = document.createElement('select');
      [['', '請選擇'], ...options.select.map(item => [item, item])].forEach(([optionValue, text]) => {
        const option = document.createElement('option'); option.value = optionValue; option.textContent = text; select.append(option);
      });
      select.value = value || '';
      select.addEventListener('change', () => {
        entry.data[key] = select.value; entry.touchedFields ||= [];
        if (entry.autoFilled) entry.autoFilled[key] = false;
        caption.textContent = labelText;
        if (!entry.touchedFields.includes(key)) entry.touchedFields.push(key);
        entry.reviewStatus = 'pending'; updateStructuredIndicators(entry, host.closest('.structured-note-card'));
      });
      label.append(select); host.append(label); return;
    }
    input.addEventListener(options.json ? 'input' : 'input', () => {
      entry.editErrors ||= {};
      if (options.json) {
        entry.editBuffer ||= {}; entry.editBuffer[key] = input.value;
        try { entry.data[key] = JSON.parse(input.value); delete entry.editErrors[key]; }
        catch { entry.editErrors[key] = `${labelText}必須是有效的 JSON。`; }
      } else if (options.comma) {
        entry.data[key] = input.value.split(/[,，、]/).map(value => value.trim()).filter(Boolean);
      } else {
        entry.data[key] = input.value;
      }
      entry.touchedFields ||= [];
      if (!entry.touchedFields.includes(key)) entry.touchedFields.push(key);
      if (entry.autoFilled) entry.autoFilled[key] = false;
      caption.textContent = labelText;
      entry.reviewStatus = 'pending';
      updateStructuredIndicators(entry, host.closest('.structured-note-card'));
    });
    label.append(input); host.append(label);
  }

  function renderStructuredCard(entry) {
    revalidateStructuredDraft(entry);
    const draftSummary = structuredDraftSummary(entry);
    const card = document.createElement('article'); card.className = 'note-card structured-note-card';
    const heading = document.createElement('div'); heading.className = 'structured-card-heading';
    const title = document.createElement('h3'); title.textContent = `${entry.sourceFileName ? `${entry.sourceFileName} · ` : ''}${draftSummary.type} 草稿`;
    const typeLabel = document.createElement('label'); typeLabel.textContent = '分類';
    const typeSelect = document.createElement('select'); typeSelect.className = 'structured-type-select';
    STRUCTURED_TYPES.forEach(type => { const option = document.createElement('option'); option.value = type; option.textContent = type; typeSelect.append(option); });
    typeSelect.value = draftSummary.type;
    typeSelect.addEventListener('change', () => {
      entry.structuredType = typeSelect.value; entry.category = categoryForType(entry.structuredType);
      entry.data = blankStructuredData(entry.structuredType);
      if (entry.structuredType === 'Noun' || entry.structuredType === 'Verb') entry.data.id = `draft-${entry.structuredType.toLowerCase()}-${Date.now()}`;
      entry.touchedFields = []; entry.editErrors = {}; entry.editBuffer = {}; entry.reviewStatus = 'pending';
      entry.missingFields = entry.structuredType === 'Verb' ? ['specialChanges'] : [];
      renderList(); saveDrafts();
    });
    typeLabel.append(typeSelect); heading.append(title, typeLabel);

    const status = document.createElement('p'); status.className = 'structured-status';
    const missing = document.createElement('p'); missing.className = 'structured-missing';
    const errors = document.createElement('ul'); errors.className = 'structured-errors';
    const fields = document.createElement('div'); fields.className = 'structured-fields';
    const data = draftSummary.data || {};
    if (entry.structuredType === 'Noun') {
      structuredField(fields, entry, '草稿識別碼（id）', 'id', data.id, { readonly: true });
      structuredField(fields, entry, '單字（word）', 'word', data.word);
      structuredField(fields, entry, '冠詞（article）', 'article', data.article, { select: ['der', 'die', 'das'] });
      structuredField(fields, entry, '複數（plural）', 'plural', data.plural);
      structuredField(fields, entry, '中文意思（meaning）', 'meaning', data.meaning);
      structuredField(fields, entry, '主題（topics，以逗號分隔）', 'topics', (data.topics || []).join(', '), { comma: true });
      structuredField(fields, entry, '複數變化（pluralEnding）', 'pluralEnding', data.pluralEnding);
    } else if (entry.structuredType === 'Verb') {
      structuredField(fields, entry, '草稿識別碼（id）', 'id', data.id, { readonly: true });
      structuredField(fields, entry, '原形（infinitive）', 'infinitive', data.infinitive);
      structuredField(fields, entry, '主要意思（meaning）', 'meaning', data.meaning);
      structuredField(fields, entry, '動詞類型（type）', 'type', data.type);
      VERB_PEOPLE.forEach(person => {
        const label = document.createElement('label'); label.className = 'structured-field'; label.textContent = `變位 ${person}`;
        const input = document.createElement('input'); input.value = data.conjugation?.[person] || '';
        input.addEventListener('input', () => {
          entry.data.conjugation ||= {}; entry.data.conjugation[person] = input.value;
          entry.touchedFields ||= []; if (!entry.touchedFields.includes('conjugation')) entry.touchedFields.push('conjugation');
          entry.reviewStatus = 'pending'; updateStructuredIndicators(entry, card);
        });
        label.append(input); fields.append(label);
      });
      structuredField(fields, entry, '特殊變化（specialChanges JSON）', 'specialChanges', data.specialChanges || [], { json: true });
      structuredField(fields, entry, '支配格／用法（valency JSON）', 'valency', data.valency || [], { json: true });
      structuredField(fields, entry, '例句（examples JSON）', 'examples', data.examples || [], { json: true });
      structuredField(fields, entry, '主題（topic，以逗號分隔）', 'topic', (data.topic || []).join(', '), { comma: true });
      structuredField(fields, entry, '多種意思（meanings，以逗號分隔）', 'meanings', (data.meanings || []).join(', '), { comma: true });
    } else if (entry.structuredType === 'Verb Phrase') {
      ['phrase', 'verb', 'preposition', 'case', 'meaning'].forEach(key => structuredField(fields, entry, ({ phrase: '完整片語', verb: '動詞', preposition: '介系詞', case: '格', meaning: '中文意思' })[key], key, data[key]));
    } else if (entry.structuredType === 'Example') {
      structuredField(fields, entry, '德文原句（sentence）', 'sentence', data.sentence, { multiline: true });
      structuredField(fields, entry, '中文翻譯（translation）', 'translation', data.translation, { multiline: true });
    } else {
      structuredField(fields, entry, '標題（title）', 'title', data.title);
      structuredField(fields, entry, '內容（content）', 'content', data.content, { multiline: true });
    }

    const source = document.createElement('details'); source.className = 'structured-source';
    const summary = document.createElement('summary'); summary.textContent = entry.sourceData ? '查看 Gemini 回傳欄位與推測標記' : '查看原始筆記內容';
    const sourceText = document.createElement('pre'); sourceText.textContent = entry.sourceData
      ? JSON.stringify(entry.sourceData, null, 2) : draftSummary.sourceText || '';
    source.append(summary, sourceText);
    const actions = document.createElement('div'); actions.className = 'note-card-actions';
    const confirm = document.createElement('button'); confirm.type = 'button'; confirm.className = 'structured-confirm'; confirm.textContent = '確認草稿（不匯入）';
    confirm.disabled = entry.structureStatus !== 'ready';
    confirm.addEventListener('click', () => {
      revalidateStructuredDraft(entry);
      if (entry.structureStatus !== 'ready') { updateStructuredIndicators(entry, card); return; }
      entry.reviewStatus = 'reviewed'; entry.status = 'pending'; saveDrafts(); updateStructuredIndicators(entry, card);
    });
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '刪除草稿';
    remove.addEventListener('click', () => { entries = removeNoteDraft(entries, entry.uid); saveDrafts(); renderList(); });
    actions.append(confirm, remove);
    card.append(heading, status, missing, errors, fields, source, actions);
    updateStructuredIndicators(entry, card);
    return card;
  }

  form.addEventListener('submit', event => {
    event.preventDefault(); status.textContent = '';
    try {
      const category = categorySelect.value;
      const data = formData(category);
      const current = editingId && entries.find(item => item.uid === editingId);
      if (category === 'Nomen' && current?.data) {
        if (current.data.example && !data.example) data.example = current.data.example;
        if (current.data.exampleMeaning && !data.exampleMeaning) data.exampleMeaning = current.data.exampleMeaning;
      }
      let entry;
      if (current?.structured && current.structuredType === 'Noun' && category === 'Nomen') {
        const autoFilled = { ...(current.autoFilled || {}) };
        ['word', 'article', 'plural', 'pluralEnding', 'meaning', 'topics'].forEach(key => {
          if (JSON.stringify(current.data[key]) !== JSON.stringify(data[key])) autoFilled[key] = false;
        });
        data.id = current.data.id;
        entry = { ...current, data: { ...current.data, ...data }, autoFilled, status: 'pending', reviewStatus: 'pending' };
      } else {
        entry = { uid: current?.uid || `note-${Date.now()}-${Math.random().toString(16).slice(2)}`, category, data, status: 'pending', ...(category === 'Nomen' ? { reviewStatus: 'pending' } : {}) };
      }
      if (current) entries = entries.map(item => item.uid === editingId ? entry : item);
      else entries.push(entry);
      editingId = null; saveDrafts(); renderList(); form.reset(); categorySelect.value = 'Nomen'; renderFields('Nomen');
      status.textContent = '筆記已加入預覽清單。';
    } catch (error) { status.textContent = error.message; }
  });

  if (!confirmImportButton) console.error('[notes-import] 找不到 #notes-confirm，無法綁定匯入事件。');
  else console.log('[notes-import] 已綁定「確認匯入並儲存」按鈕。');
  confirmImportButton?.addEventListener('click', async event => {
    console.log('[notes-import] 收到匯入按鈕點擊。');
    if (committing) return;
    if (!entries.length) { console.log('[notes-import] 草稿清單為空。'); status.textContent = '請先新增至少一筆資料。'; return; }
    const button = event.currentTarget;
    const nounEntries = entries.filter(entry => entry.category === 'Nomen' && entry.status !== 'imported');
    const reviewedEntries = nounEntries.filter(entry => entry.reviewStatus === 'reviewed');
    console.log('[notes-import] 草稿篩選結果。', {
      total: entries.length,
      nouns: nounEntries.length,
      reviewed: reviewedEntries.length,
      reviewStatuses: nounEntries.map(entry => ({ uid: entry.uid, reviewStatus: entry.reviewStatus })),
    });
    const readyNouns = [];
    const invalidNouns = [];
    reviewedEntries.forEach(entry => {
      if (entry.structured) {
        revalidateStructuredDraft(entry);
        if (entry.structuredType === 'Noun' && entry.structureStatus === 'ready') readyNouns.push(entry);
        else invalidNouns.push({ uid: entry.uid, errors: entry.validationErrors, missing: entry.missingFields });
      } else {
        const errors = validateNouns([entry.data]);
        if (!errors.length) readyNouns.push(entry);
        else invalidNouns.push({ uid: entry.uid, errors });
      }
    });
    console.log('[notes-import] 欄位驗證完成。', { ready: readyNouns.length, invalid: invalidNouns });
    if (nounEntries.length && !reviewedEntries.length) {
      console.warn('[notes-import] 沒有已審閱的名詞，略過 API 呼叫。');
      status.textContent = '目前沒有已審閱的名詞草稿；請先逐筆確認草稿。';
      return;
    }
    if (reviewedEntries.length && !readyNouns.length) {
      console.warn('[notes-import] 已審閱名詞未通過欄位驗證，略過 API 呼叫。', invalidNouns);
      saveDrafts(); renderList();
      status.textContent = '名詞尚未符合必填欄位；請修正待補欄位後再確認。草稿仍保留。';
      return;
    }

    committing = true;
    button.disabled = true;
    status.textContent = readyNouns.length ? '正在將已審閱的名詞送往伺服器…' : '正在保存本機筆記確認狀態…';
    try {
      let added = 0;
      let addedKeys = new Set();
      if (readyNouns.length) {
        const payload = readyNouns.map(nounCommitPayload);
        console.log('[notes-import] 呼叫 /api/notes/commit。', { count: payload.length, payload });
        const response = await fetch('/api/notes/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const responseText = await response.text();
        let result = {};
        try { result = JSON.parse(responseText); }
        catch { throw new Error(`伺服器回應無法解析（HTTP ${response.status}）：${responseText || '空白回應'}`); }
        console.log('[notes-import] 收到 API 回應。', { status: response.status, ok: response.ok, result });
        if (!response.ok) throw new Error(result.detail || `HTTP ${response.status}`);
        if (!Number.isInteger(result.added) || !Array.isArray(result.nouns)) {
          throw new Error('伺服器提交回應格式不正確');
        }
        added = Number(result.added) || 0;
        addedKeys = successfullyAddedDraftUids(readyNouns, result.nouns);
        console.log('[notes-import] 實際新增與待移除草稿。', { added, removedDraftUids: [...addedKeys] });
      }

      const nextEntries = entries
        .filter(entry => !addedKeys.has(entry.uid))
        .map(entry => entry.category === 'Nomen' ? entry : { ...entry, status: 'imported' });
      localStorage.setItem(IMPORTED_KEY, JSON.stringify(nextEntries.filter(entry => !entry.structured)));
      saveNotesDrafts(nextEntries, localStorage, STORAGE_KEY);
      entries = nextEntries;
      renderList();
      console.log('[notes-import] localStorage 與畫面已更新。', { remainingDrafts: entries.length });
      status.textContent = readyNouns.length
        ? `伺服器已處理 ${readyNouns.length} 筆名詞，新增 ${added} 筆（重複項目由伺服器略過）；其餘草稿仍保留。`
        : '其他筆記確認狀態已保存在此瀏覽器；名詞資料尚未送出。';
    } catch (error) {
      // API 失敗時不移除草稿，欄位編輯仍留在 localStorage。
      console.error('[notes-import] 匯入流程失敗。', error);
      saveDrafts();
      status.textContent = `名詞儲存失敗：${error.message}。草稿與已編輯內容已保留，修復連線後可重試。`;
    } finally {
      committing = false;
      button.disabled = false;
    }
  });
  document.querySelector('#notes-export').addEventListener('click', () => {
    // 名詞與動詞各自匯出為既有資料陣列；其他類別保留在本機筆記區。
    const exported = {
      nouns: entries.filter(entry => entry.category === 'Nomen').map(entry => entry.data),
      verbs: entries.filter(entry => entry.category === 'Verben').map(entry => entry.data),
      notes: entries.filter(entry => !['Nomen', 'Verben'].includes(entry.category)).map(entry => ({ category: entry.category, ...entry.data })),
    };
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = 'deutsch-lernen-notizen.json'; link.click(); URL.revokeObjectURL(url);
    status.textContent = 'JSON 匯出已開始。';
  });

  async function parseImageWithGemini(file) {
    const requestId = ++parseRequestId;
    parseController = new AbortController();
    const controller = parseController;
    const formData = new FormData();
    formData.append('image', file, file.name);
    geminiProgress.hidden = false;
    geminiStatus.textContent = '正在上傳圖片並由 Gemini 辨識名詞…';
    try {
      const response = await fetch('/api/notes/parse', {
        method: 'POST', body: formData, signal: controller.signal,
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error(`伺服器回傳無法解析的內容（HTTP ${response.status}）。`); }
      if (!response.ok) throw new Error(result.detail || `HTTP ${response.status}`);
      if (!Array.isArray(result)) throw new Error('辨識 API 回傳格式不是名詞陣列。');
      if (requestId !== parseRequestId) return;
      const drafts = createGeminiDrafts(result, file.name);
      entries.push(...drafts);
      saveDrafts(); renderList();
      geminiStatus.textContent = drafts.length
        ? `Gemini 辨識完成：${drafts.length} 筆名詞已加入待確認清單；請逐筆檢查推測欄位。`
        : 'Gemini 沒有辨識到名詞，尚未新增草稿。';
    } catch (error) {
      if (error.name !== 'AbortError' && requestId === parseRequestId) {
        geminiStatus.textContent = `Gemini 辨識失敗：${error.message}。現有草稿未受影響。`;
      }
    } finally {
      if (requestId === parseRequestId) {
        geminiProgress.hidden = true;
        parseController = null;
        fileInput.value = '';
      }
    }
  }

  fileInput.addEventListener('change', () => {
    parseRequestId += 1;
    parseController?.abort();
    parseController = null;
    geminiProgress.hidden = true;
    const file = fileInput.files?.[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null; preview.replaceChildren(); preview.hidden = true;
    if (!file) { fileName.textContent = '尚未選擇檔案'; geminiStatus.textContent = ''; return; }
    const extension = file.name.split('.').pop().toLowerCase();
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
      fileInput.value = ''; fileName.textContent = '不支援的檔案格式';
      geminiStatus.textContent = 'Gemini 名詞辨識目前只支援 JPG、JPEG、PNG、WEBP 圖片。'; return;
    }
    fileName.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
    previewUrl = URL.createObjectURL(file); preview.hidden = false;
    const image = document.createElement('img'); image.src = previewUrl; image.alt = '上傳筆記圖片預覽'; preview.append(image);
    parseImageWithGemini(file);
  });
  window.addEventListener('pagehide', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    parseController?.abort();
  });

  renderList();
}

