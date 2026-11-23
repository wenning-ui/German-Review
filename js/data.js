// 集中處理 JSON 載入與兩種資料的基本欄位檢查。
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
  const fields = ['id', 'word', 'article', 'plural', 'meaning', 'example', 'exampleMeaning', 'pluralEnding'];
  items.forEach((item, index) => {
    const label = `名詞第 ${index + 1} 筆`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push(label + '必須是物件。'); return; }
    fields.forEach(field => { if (typeof item[field] !== 'string' || !item[field].trim()) errors.push(`${label}缺少 ${field}。`); });
    if (!['der', 'die', 'das'].includes(item.article)) errors.push(label + '的 article 不正確。');
    if (!Array.isArray(item.topics) || item.topics.length === 0) errors.push(label + '的 topics 必須是非空陣列。');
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
    if (!item.conjugation || people.some(person => typeof item.conjugation[person] !== 'string' || !item.conjugation[person])) errors.push(label + '的 conjugation 必須包含六種人稱。');
    if (!Array.isArray(item.specialChanges) || item.specialChanges.some(change => !change.person || !change.highlight || !['whole', 'substring'].includes(change.mode))) errors.push(label + '的 specialChanges 格式不正確。');
    if (!Array.isArray(item.valency) || item.valency.length === 0 || item.valency.some(pattern => !['vt', 'vi'].includes(pattern.type))) errors.push(label + '的 valency 必須是至少一種用法。');
    if (!Array.isArray(item.examples) || item.examples.some(example => !example.sentence || !example.meaning)) errors.push(label + '的 examples 格式不正確。');
    if (!Array.isArray(item.topic) || item.topic.length === 0) errors.push(label + '的 topic 必須是非空陣列。');
  });
  return errors;
}
