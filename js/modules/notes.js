import { validateNouns, validateVerbs } from '../data.js';
import { initOcr } from './ocr.js';
import { structureOcrText } from './note-structurer.js';

// 筆記匯入獨立模組：只使用瀏覽器儲存，不連接 OCR 或後端。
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
  if (type === 'Noun') return { id: '', word: '', article: '', plural: '', meaning: '', topics: [], example: '', exampleMeaning: '', pluralEnding: '' };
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

// OCR 草稿與舊手動筆記共用同一份 localStorage 清單。
export function loadNotesDrafts(storage = localStorage, key = STORAGE_KEY) {
  try {
    const value = JSON.parse(storage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

export function saveNotesDrafts(entries, storage = localStorage, key = STORAGE_KEY) {
  storage.setItem(key, JSON.stringify(entries));
}

// OCR 整理結果以草稿狀態保存，不代表正式匯入。
export function createOcrDrafts(text, fileName = '') {
  return structureOcrText(text).map(record => ({
    uid: `note-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    category: categoryForType(record.type), structuredType: record.type, structured: true,
    data: record.data, status: 'pending', structureStatus: record.status,
    reviewStatus: 'pending', missingFields: record.missingFields,
    validationErrors: record.validationErrors, sourceText: record.sourceText,
    sourceDocument: record.sourceDocument, sourceFileName: fileName,
    sourceLineStart: record.sourceLineStart, sourceLineEnd: record.sourceLineEnd,
    parsedFields: record.parsedFields, confidence: record.confidence,
    classificationReason: record.classificationReason,
    derivedFields: record.derivedFields, derivationSources: record.derivationSources,
    touchedFields: [], editErrors: {},
  }));
}

// 編輯後重新驗證資料；原始 OCR 欄位不參與或遭到覆寫。
export function revalidateStructuredDraft(entry) {
  if (!entry?.structured) return entry;
  const type = entry.structuredType;
  const data = entry.data || {};
  let missingFields = [];
  let validationErrors = [];
  if (type === 'Noun') {
    missingFields = ['word', 'article', 'plural', 'meaning', 'topics', 'example', 'exampleMeaning', 'pluralEnding'].filter(key => missingValue(data[key]));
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
  let entries = loadNotesDrafts(localStorage, STORAGE_KEY);
  let editingId = null;
  let previewUrl = null;
  let nounData = [];
  let verbData = [];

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
      ['der', 'die', 'das'].forEach(value => select.add(new Option(value, value)));
      if (data.article) select.value = data.article;
      fieldHost.append(label, select);
      addField('複數（plural）', 'plural', 'Äpfel', data.plural || '');
      addField('中文解釋（meaning）', 'meaning', '蘋果', data.meaning || '');
      addField('主題分類（topics，以逗號分隔）', 'topics', '食物, 學校', (data.topics || []).join(', '));
      addField('德文例句（example）', 'example', 'Der Apfel ist rot.', data.example || '');
      addField('例句中文（exampleMeaning）', 'exampleMeaning', '這顆蘋果是紅色的。', data.exampleMeaning || '');
      addField('複數變化（pluralEnding）', 'pluralEnding', '¨、-、-e、-en、-er、-s、¨e、¨er', data.pluralEnding || '');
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
      return {
        id: nextId('noun', [...nounData, ...entries.filter(item => item.category === 'Nomen').map(item => item.data)]), word: values.get('word').trim(), article: values.get('article'),
        plural: values.get('plural').trim(), meaning: values.get('meaning').trim(),
        topics: values.get('topics').split(',').map(value => value.trim()).filter(Boolean),
        example: values.get('example').trim(), exampleMeaning: values.get('exampleMeaning').trim(),
        pluralEnding: values.get('pluralEnding').trim(),
      };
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
      sub.textContent = `${CATEGORIES.find(([key]) => key === entry.category)?.[1] || entry.category} · ${entry.status === 'imported' ? '已確認' : '待匯入'}`;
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
      actions.append(edit, remove); card.append(copy, actions); listHost.append(card);
    });
  }

  function saveDrafts() { saveNotesDrafts(entries, localStorage, STORAGE_KEY); }

  function updateStructuredIndicators(entry, card) {
    revalidateStructuredDraft(entry);
    const status = card.querySelector('.structured-status');
    const missing = card.querySelector('.structured-missing');
    const errors = card.querySelector('.structured-errors');
    const confirm = card.querySelector('.structured-confirm');
    status.textContent = `資料狀態：${entry.structureStatus} · 草稿：${entry.reviewStatus === 'confirmed' ? '已確認，尚未匯入' : '待確認'}`;
    missing.textContent = entry.missingFields.length ? `待補欄位：${entry.missingFields.join('、')}` : '待補欄位：無';
    errors.replaceChildren();
    entry.validationErrors.forEach(message => {
      const item = document.createElement('li'); item.textContent = message; errors.append(item);
    });
    confirm.disabled = entry.structureStatus !== 'ready';
    saveDrafts();
  }

  function structuredField(host, entry, labelText, key, value, options = {}) {
    const label = document.createElement('label'); label.className = 'structured-field'; label.textContent = labelText;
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
      structuredField(fields, entry, '德文例句（example）', 'example', data.example);
      structuredField(fields, entry, '例句翻譯（exampleMeaning）', 'exampleMeaning', data.exampleMeaning);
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
    const summary = document.createElement('summary'); summary.textContent = '查看原始 OCR 分段';
    const sourceText = document.createElement('pre'); sourceText.textContent = draftSummary.sourceText || '';
    source.append(summary, sourceText);
    const actions = document.createElement('div'); actions.className = 'note-card-actions';
    const confirm = document.createElement('button'); confirm.type = 'button'; confirm.className = 'structured-confirm'; confirm.textContent = '確認草稿（不匯入）';
    confirm.disabled = entry.structureStatus !== 'ready';
    confirm.addEventListener('click', () => {
      revalidateStructuredDraft(entry);
      if (entry.structureStatus !== 'ready') { updateStructuredIndicators(entry, card); return; }
      entry.reviewStatus = 'confirmed'; entry.status = 'pending'; saveDrafts(); updateStructuredIndicators(entry, card);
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
      if (category === 'Nomen' && !data.topics.length) throw new Error('名詞 topics 至少需要一個分類。');
      const current = editingId && entries.find(item => item.uid === editingId);
      const entry = { uid: current?.uid || `note-${Date.now()}-${Math.random().toString(16).slice(2)}`, category, data, status: 'pending' };
      if (current) entries = entries.map(item => item.uid === editingId ? entry : item);
      else entries.push(entry);
      editingId = null; saveDrafts(); renderList(); form.reset(); categorySelect.value = 'Nomen'; renderFields('Nomen');
      status.textContent = '筆記已加入預覽清單。';
    } catch (error) { status.textContent = error.message; }
  });

  document.querySelector('#notes-confirm').addEventListener('click', () => {
    if (!entries.length) { status.textContent = '請先新增至少一筆資料。'; return; }
    entries = entries.map(entry => {
      if (entry.structured) {
        revalidateStructuredDraft(entry);
        return entry.structureStatus === 'ready'
          ? { ...entry, status: 'pending', reviewStatus: 'confirmed' }
          : { ...entry, status: 'pending', reviewStatus: 'pending' };
      }
      return { ...entry, status: 'imported' };
    });
    localStorage.setItem(IMPORTED_KEY, JSON.stringify(entries.filter(entry => !entry.structured))); saveDrafts(); renderList();
    status.textContent = '已保存確認狀態；OCR 結構化草稿仍是待匯入資料，原始 JSON 檔案未變更。';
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

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null; preview.replaceChildren(); preview.hidden = true;
    if (!file) { fileName.textContent = '尚未選擇檔案'; return; }
    const extension = file.name.split('.').pop().toLowerCase();
    if (!['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(extension)) {
      fileInput.value = ''; fileName.textContent = '不支援的檔案格式'; status.textContent = '請選擇 JPG、JPEG、PNG、WEBP 或 PDF。'; return;
    }
    fileName.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
    previewUrl = URL.createObjectURL(file); preview.hidden = false;
    if (extension === 'pdf') {
      const frame = document.createElement('iframe'); frame.src = previewUrl; frame.title = 'PDF 筆記預覽'; preview.append(frame);
    } else {
      const image = document.createElement('img'); image.src = previewUrl; image.alt = '上傳筆記圖片預覽'; preview.append(image);
    }
  });
  window.addEventListener('pagehide', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  });

  // 保留 OCR 原始文字，分類後逐筆建立本機待確認草稿。
  initOcr(({ text, fileName: sourceName }) => {
    entries.push(...createOcrDrafts(text, sourceName));
    saveDrafts();
    renderList();
    status.textContent = 'OCR 文字已整理為分類草稿；請逐筆檢查，確認草稿不會寫入正式資料庫。';
  });

  renderList();
}

