// 集中處理 JSON 載入與兩種資料的基本欄位檢查。
// 保留 nouns.json 與 Gemini 使用的 umlaut 縮寫，供舊資料及辨識結果相容。
export const PLURAL_ENDINGS = ['-', '-e', '-n', '-en', '-er', '-s', '¨', '¨e', '¨er'];
// 舊版程式允許的描述值保留於驗證中，但不再出現在手動選單。
const LEGACY_PLURAL_ENDINGS = ['-e + Umlaut', '-er + Umlaut', 'Umlaut', '不規則'];

export async function loadJson(path, validator) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('HTTP ' + response.status + '：' + path);
  const data = await response.json();
  const errors = validator(data);
  if (errors.length) throw new Error(errors.join('\n'));
  return data;
}

export function validateNouns(items) {
  if (!Array.isArray(items)) return ['名詞資料必須是 JSON 陣列。'];
  const errors = [];
  const fields = ['id', 'word', 'article', 'plural', 'meaning', 'pluralEnding'];
  items.forEach((item, index) => {
    const label = `名詞第 ${index + 1} 筆`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push(label + '必須是物件。'); return; }
    fields.forEach(field => { if (typeof item[field] !== 'string' || !item[field].trim()) errors.push(`${label}缺少 ${field}。`); });
    ['example', 'exampleMeaning'].forEach(field => {
      if (item[field] !== undefined && typeof item[field] !== 'string') errors.push(`${label}的 ${field} 必須是文字。`);
    });
    if (item.autoFilled !== undefined && (!item.autoFilled || typeof item.autoFilled !== 'object' || Array.isArray(item.autoFilled) ||
      Object.values(item.autoFilled).some(value => typeof value !== 'boolean'))) {
      errors.push(`${label}的 autoFilled 必須是逐欄位布林值物件。`);
    }
    if (!['der', 'die', 'das'].includes(item.article)) errors.push(label + '的 article 不正確。');
    if (!PLURAL_ENDINGS.includes(item.pluralEnding) && !LEGACY_PLURAL_ENDINGS.includes(item.pluralEnding)) {
      errors.push(`${label}的 pluralEnding 不在允許選項中。`);
    }
    if (!Array.isArray(item.topics) || item.topics.some(topic => typeof topic !== 'string' || !topic.trim())) {
      errors.push(label + '的 topics 必須是字串陣列（可為空）。');
    } else if (new Set(item.topics.map(topic => topic.trim())).size !== item.topics.length) {
      errors.push(label + '的 topics 不可重複。');
    }
  });
  return errors;
}

export function validateVerbs(items) {
  if (!Array.isArray(items)) return ['動詞資料必須是 JSON 陣列。'];
  const errors = [];
  const people = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];
  items.forEach((item, index) => {
    const label = `動詞第 ${index + 1} 筆`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push(label + '必須是物件。'); return; }
    ['id', 'infinitive', 'meaning', 'type'].forEach(field => { if (typeof item[field] !== 'string' || !item[field].trim()) errors.push(`${label}缺少 ${field}。`); });
    if (!Array.isArray(item.meanings) || item.meanings.length === 0 || item.meanings.some(meaning => typeof meaning !== 'string' || !meaning.trim())) errors.push(label + '的 meanings 必須是非空文字陣列。');
    if (!item.conjugation || people.some(person => typeof item.conjugation[person] !== 'string' || !item.conjugation[person])) errors.push(label + '的 conjugation 必須包含六種人稱。');
    if (!Array.isArray(item.specialChanges) || item.specialChanges.some(change =>
      !change || !change.person || !change.highlight || !['whole', 'substring'].includes(change.mode)
    )) errors.push(label + '的 specialChanges 格式不正確。');
    const valencyIsValid = Array.isArray(item.valency) && item.valency.length > 0 && item.valency.every(pattern =>
      pattern && pattern.id && pattern.usage && pattern.meaning && ['vt', 'vi'].includes(pattern.type) &&
      (!pattern.preposition || pattern.case)
    );
    if (!valencyIsValid) errors.push(label + '的 valency 必須包含 id、用法、說明與有效的 vt / vi 類型。');
    const valencyIds = new Set(Array.isArray(item.valency) ? item.valency.map(pattern => pattern?.id) : []);
    if (!Array.isArray(item.examples) || item.examples.length === 0 || item.examples.some(example =>
      !example || !example.sentence || !example.translation || !example.context ||
      (example.valencyId && !valencyIds.has(example.valencyId))
    )) errors.push(label + '的 examples 必須包含句子、翻譯、情境，且 valencyId 必須對應既有用法。');
    if (!Array.isArray(item.topic) || item.topic.length === 0) errors.push(label + '的 topic 必須是非空陣列。');
  });
  return errors;
}

function validateSentenceList(sentences, label) {
  if (!Array.isArray(sentences) || sentences.length === 0) return [label + '的例句必須是非空陣列。'];
  return sentences.flatMap((example, index) =>
    !example || !example.sentence || !example.translation
      ? [`${label}第 ${index + 1} 個例句需要 sentence 與 translation。`]
      : []
  );
}

export function validateCountries(items) {
  if (!Array.isArray(items)) return ['國家資料必須是 JSON 陣列。'];
  const errors = [];
  items.forEach((country, index) => {
    const label = `國家第 ${index + 1} 筆`;
    if (!country || typeof country !== 'object' || Array.isArray(country)) { errors.push(label + '必須是物件。'); return; }
    ['id', 'nameGerman', 'nameChinese'].forEach(field => {
      if (typeof country[field] !== 'string' || !country[field].trim()) errors.push(`${label}缺少 ${field}。`);
    });
    if (country.article !== null && !['der', 'die', 'das'].includes(country.article)) errors.push(label + '的 article 必須是 der、die、das 或 null。');
  });
  return errors;
}

export function validateLanguages(items) {
  if (!Array.isArray(items)) return ['語言資料必須是 JSON 陣列。'];
  const errors = [];
  items.forEach((language, index) => {
    const label = `語言第 ${index + 1} 筆`;
    if (!language || typeof language !== 'object' || Array.isArray(language)) { errors.push(label + '必須是物件。'); return; }
    ['id', 'nameGerman', 'nameChinese'].forEach(field => {
      if (typeof language[field] !== 'string' || !language[field].trim()) errors.push(`${label}缺少 ${field}。`);
    });
  });
  return errors;
}

export function validateNationalities(items) {
  if (!Array.isArray(items)) return ['國籍稱呼資料必須是 JSON 陣列。'];
  const errors = [];
  items.forEach((nationality, index) => {
    const label = `國籍第 ${index + 1} 筆`;
    if (!nationality || typeof nationality !== 'object' || Array.isArray(nationality)) { errors.push(label + '必須是物件。'); return; }
    ['id', 'countryId', 'masculine', 'feminine', 'plural', 'nameChinese'].forEach(field => {
      if (typeof nationality[field] !== 'string' || !nationality[field].trim()) errors.push(`${label}缺少 ${field}。`);
    });
    errors.push(...validateSentenceList(nationality.exampleSentences, label));
  });
  return errors;
}

export function validatePrepositions(items) {
  if (!Array.isArray(items)) return ['介系詞句型資料必須是 JSON 陣列。'];
  const errors = [];
  items.forEach((pattern, index) => {
    const label = `介系詞句型第 ${index + 1} 筆`;
    if (!pattern || typeof pattern !== 'object' || Array.isArray(pattern)) { errors.push(label + '必須是物件。'); return; }
    ['id', 'title', 'nameChinese', 'explanation'].forEach(field => {
      if (typeof pattern[field] !== 'string' || !pattern[field].trim()) errors.push(`${label}缺少 ${field}。`);
    });
    errors.push(...validateSentenceList(pattern.examples, label));
  });
  return errors;
}

function validateNumberChanges(text, changes, label) {
  if (!Array.isArray(changes)) return [`${label}的 specialChanges 必須是陣列。`];
  return changes.flatMap(change => {
    const valid = change && Number.isInteger(change.start) && change.start >= 0 &&
      typeof change.highlight === 'string' && change.highlight.length > 0 &&
      text.slice(change.start, change.start + change.highlight.length) === change.highlight;
    return valid ? [] : [`${label}的特殊標記位置與文字不符。`];
  });
}

export function validateNumbers(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.categories) || !Array.isArray(data.specialRules)) {
    return ['數字資料必須包含 categories 與 specialRules 陣列。'];
  }
  const errors = [];
  data.categories.forEach((category, index) => {
    const label = `數字分類第 ${index + 1} 筆`;
    if (!category || typeof category !== 'object' || Array.isArray(category)) { errors.push(label + '必須是物件。'); return; }
    ['id', 'title', 'nameChinese', 'description'].forEach(field => {
      if (typeof category[field] !== 'string' || !category[field].trim()) errors.push(`${label}缺少 ${field}。`);
    });
    if (!Array.isArray(category.items)) { errors.push(label + '的 items 必須是陣列。'); return; }
    category.items.forEach((number, numberIndex) => {
      const itemLabel = `${label}第 ${numberIndex + 1} 個數字`;
      if (!number || typeof number !== 'object' || Array.isArray(number)) { errors.push(itemLabel + '必須是物件。'); return; }
      if (!(typeof number.value === 'number' || typeof number.value === 'string')) errors.push(itemLabel + '缺少有效的 value。');
      if (typeof number.german !== 'string' || !number.german.trim()) errors.push(itemLabel + '缺少 german 拼法。');
      if (number.category !== category.id) errors.push(itemLabel + '的 category 與區段不符。');
      errors.push(...validateNumberChanges(number.german, number.specialChanges, itemLabel));
    });
  });
  data.specialRules.forEach((rule, index) => {
    const label = `特殊拼字規則第 ${index + 1} 筆`;
    if (!rule || typeof rule !== 'object' || !rule.source || !rule.explanation || !Array.isArray(rule.forms) || !rule.forms.length) {
      errors.push(label + '需要 source、explanation 與 forms。');
      return;
    }
    rule.forms.forEach(form => {
      if (!(typeof form.value === 'number' || typeof form.value === 'string')) errors.push(label + '的 form 缺少有效的 value。');
      if (typeof form.german !== 'string' || !form.german) errors.push(label + '的 form 缺少 german 拼法。');
      else errors.push(...validateNumberChanges(form.german, form.specialChanges, label));
    });
  });
  return errors;
}
