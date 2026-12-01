import { validateNouns, validateVerbs } from '../data.js';

// 保守解析 OCR：只採用原文提供的欄位，不自行補詞形或翻譯。
const PEOPLE = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];
const NOUN_FIELDS = ['word', 'article', 'plural', 'meaning', 'topics', 'example', 'exampleMeaning', 'pluralEnding'];
const VERB_FIELDS = ['infinitive', 'meaning', 'type', 'conjugation', 'specialChanges', 'valency', 'examples', 'topic'];
const ARTICLES = { 'r.': 'der', 'e.': 'die', 's.': 'das', der: 'der', die: 'die', das: 'das' };
const PREPOSITIONS = 'auf|an|mit|von|für|über|um|nach|zu|bei|in|vor|gegen|aus|durch';
const PLURAL_ENDING = /-¨(?:e|er)?|-en|-er|-e|-n|-s|-/;
const HAN = /\p{Script=Han}/u;

function clean(value) {
  return String(value || '').trim().replace(/^[,;:：\s]+|[,;\s]+$/g, '');
}

function fieldValue(text, labels) {
  const labelPattern = labels.join('|');
  const match = text.match(new RegExp(`(?:^|\\n)\\s*(?:${labelPattern})\\s*[:：=]\\s*([^\\n]+)`, 'i'));
  return clean(match?.[1]);
}

function stripLabel(text) {
  return text.replace(/^\s*(?:Nomen|Noun|名詞|Verb Phrase|動詞片語|Verb|動詞|Grammatik|Grammar|文法|Beispiel|Example|例句)\s*[:：-]?\s*/i, '').trim();
}

function lineEntry(raw, number) {
  return { raw, number };
}

function explicitStart(text) {
  return /^\s*(?:Nomen|Noun|名詞|Verb Phrase|動詞片語|Verb|動詞|Grammatik|Grammar|文法|Beispiel|Example|例句)\s*[:：-]/i.test(text);
}

function grammarTitle(text) {
  return /^\s*(?:Wechselpräposition(?:en)?|Dativ|Akkusativ|Nominativ|Genitiv|Perfekt|Präsens|Präteritum|Konjunktiv|Nebensatz|Wortstellung|Artikel|Adjektivdeklination|Verbkonjugation|Trennbare Verben)\b(?:\s*[:：].*)?$/iu.test(text);
}

function continuationField(text) {
  return /^\s*(?:單字|名詞|word|冠詞|Artikel|article|複數|Plural|plural|中文意思|意思|meaning|Bedeutung|主題|分類|topics?|Thema|德文例句|例句|example|Beispielsatz|例句翻譯|翻譯|exampleMeaning|Übersetzung|複數變化|複數詞尾|pluralEnding|Pluralendung|原形|不定詞|infinitive|動詞類型|類型|type|Verbtyp|ich|du|er\/sie\/es|wir|ihr|sie\/Sie|特殊變化|specialChanges|支配格|搭配|用法|Valenz|usage|支配類型|用法類型|Valenztyp|usageType|用法意思|支配格意思|Valenzbedeutung|usageMeaning|介系詞|Präposition|preposition|格|Kasus|case|例句|Beispiel|情境|context|translation)\s*[:：=]/i.test(text);
}

function cjkTail(text) {
  const index = text.search(HAN);
  if (index < 0) return { before: text.trim(), meaning: '' };
  return { before: text.slice(0, index).trim(), meaning: text.slice(index).trim() };
}

function pluralFromTail(tail) {
  const match = tail.match(new RegExp(`^\\s*,?\\s*(${PLURAL_ENDING.source})(?=\\s|$)\\s*(.*)$`, 'u'));
  if (!match) return { raw: '', normalized: '', remainder: tail };
  const raw = match[1];
  return { raw, normalized: raw, remainder: match[2] };
}

function shorthandNoun(line) {
  const text = stripLabel(line);
  const match = text.match(/^\s*(r\.|e\.|s\.|der|die|das)?\s*([A-ZÄÖÜ][\p{L}'’-]*)(.*)$/u);
  if (!match) return null;
  const articleToken = match[1] || '';
  const rest = match[3] || '';
  const { raw: pluralRaw, normalized: pluralEnding, remainder } = pluralFromTail(rest);
  const parts = cjkTail(remainder.replace(/^\s*,?\s*/, ''));
  // 無冠詞情況只在同一行明確帶有中文時視為名詞候選。
  if (!articleToken && !parts.meaning && !/^\s*(?:Nomen|Noun|名詞)\s*[:：-]/i.test(line)) return null;
  return {
    word: match[2], article: ARTICLES[articleToken] || '', articleSource: articleToken,
    plural: '', pluralRaw: '', pluralEnding, pluralEndingRaw: pluralRaw,
    meaning: parts.meaning,
  };
}

function splitLines(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n');
  return normalized.split('\n').map((raw, index) => lineEntry(raw, index + 1));
}

function isInlineGermanEntry(text) {
  const value = text.trim();
  if (!value) return false;
  if (explicitStart(value) || /^\s*(?:r\.|e\.|s\.|der|die|das)\s+\p{Lu}/u.test(value)) return true;
  if (/^\s*\p{Lu}[\p{L}'’-]*\s+\p{Script=Han}/u.test(value)) return true;
  if (/^\s*[\p{Ll}äöüß]+(?:en|n)\s+\p{Script=Han}/iu.test(value)) return true;
  return false;
}

function canJoinSplitNoun(previous, next) {
  const left = previous.trim();
  const right = next.trim();
  const partial = /^(?:r\.|e\.|s\.|der|die|das)\s+[A-ZÄÖÜ][\p{Ll}äöüß]{1,6}$/u.test(left);
  const continuation = new RegExp(`^[\\p{Ll}äöüß-]{1,8}\\s*,\\s*${PLURAL_ENDING.source}\\s+\\p{Script=Han}`, 'u').test(right);
  return partial && continuation;
}

function segmentLines(lines) {
  const segments = [];
  for (let i = 0; i < lines.length;) {
    if (!lines[i].raw.trim()) { i += 1; continue; }
    const first = lines[i];

    // 只在「冠詞＋未完字首」後接上明確複數標記與中文時合併 OCR 斷行。
    if (i + 1 < lines.length && canJoinSplitNoun(first.raw, lines[i + 1].raw)) {
      segments.push([first, lines[i + 1]]); i += 2; continue;
    }

    if (/^\s*(?:Grammatik|Grammar|文法)\s*[:：-]/i.test(first.raw)) {
      const group = [first]; let j = i + 1;
      while (j < lines.length && lines[j].raw.trim() && !isInlineGermanEntry(lines[j].raw)) { group.push(lines[j]); j += 1; }
      segments.push(group); i = j; continue;
    }

    if (grammarTitle(first.raw) && i + 1 < lines.length && lines[i + 1].raw.trim() && !isInlineGermanEntry(lines[i + 1].raw)) {
      const group = [first]; let j = i + 1;
      while (j < lines.length && lines[j].raw.trim() && !isInlineGermanEntry(lines[j].raw)) { group.push(lines[j]); j += 1; }
      segments.push(group); i = j; continue;
    }

    if (/^\s*(?:Nomen|Noun|名詞|Verb|動詞|Beispiel|Example|例句)\s*[:：-]/i.test(first.raw)) {
      const group = [first]; let j = i + 1;
      while (j < lines.length && continuationField(lines[j].raw)) { group.push(lines[j]); j += 1; }
      segments.push(group); i = j; continue;
    }

    segments.push([first]); i += 1;
  }
  return segments;
}

function segmentText(lines) {
  return lines.map(line => line.raw).join('\n');
}

function makeRecord(type, sourceText, fullText, data, missingFields, validationErrors, lines, parsedFields, confidence, classificationReason, derivedFields = {}, derivationSources = {}) {
  let status = 'ready';
  if (type === 'Unknown') status = 'pending';
  else if (validationErrors.length || missingFields.length) status = 'incomplete';
  return {
    id: `structured-${Math.random().toString(36).slice(2, 10)}`,
    type, status, sourceText, sourceDocument: fullText,
    sourceLineStart: lines[0]?.number ?? 0,
    sourceLineEnd: lines.at(-1)?.number ?? 0,
    parsedFields, missingFields, validationErrors, confidence, classificationReason,
    derivedFields, derivationSources, data,
  };
}

function nounRecord(sourceText, fullText, lines, index, explicit = false, originalSource = sourceText) {
  const firstLine = sourceText.split('\n')[0];
  const inline = shorthandNoun(firstLine) || {};
  const articleField = fieldValue(sourceText, ['冠詞', 'Artikel', 'article']);
  const wordField = fieldValue(sourceText, ['單字', '名詞', 'word', 'Nomen', 'Noun']);
  const plural = fieldValue(sourceText, ['複數', 'Plural', 'plural']);
  const meaningField = fieldValue(sourceText, ['中文意思', '意思', 'meaning', 'Bedeutung']);
  const topics = fieldValue(sourceText, ['主題', '分類', 'topics?', 'Thema']).split(/[,，、]/).map(clean).filter(Boolean);
  const example = fieldValue(sourceText, ['德文例句', '例句', 'example', 'Beispielsatz']);
  const exampleMeaning = fieldValue(sourceText, ['例句翻譯', '翻譯', 'exampleMeaning', 'Übersetzung']);
  const pluralEndingField = fieldValue(sourceText, ['複數變化', '複數詞尾', 'pluralEnding', 'Pluralendung']);
  const article = articleField || inline.article || '';
  const word = wordField || inline.word || '';
  const pluralEnding = pluralEndingField || inline.pluralEnding || '';
  const meaning = meaningField || inline.meaning || '';
  const data = {
    id: `draft-noun-${String(index).padStart(3, '0')}`,
    word, article, plural, meaning, topics, example, exampleMeaning, pluralEnding,
  };
  const missingFields = NOUN_FIELDS.filter(key => {
    const value = data[key]; return Array.isArray(value) ? value.length === 0 : !value;
  });
  const validationErrors = validateNouns([data]);
  const parsedFields = {
    word: { value: word, source: wordField ? 'label' : 'inline' },
    article: { value: article, source: articleField ? 'label' : inline.articleSource || '' },
    plural: { value: plural, source: plural ? 'label' : '' },
    pluralEnding: { value: pluralEnding, raw: pluralEndingField || inline.pluralEndingRaw || '', source: pluralEndingField ? 'label' : inline.pluralEndingRaw ? 'inline' : '' },
    meaning: { value: meaning, source: meaningField ? 'label' : 'inline' },
    topics, example, exampleMeaning,
  };
  const hasArticle = Boolean(article);
  const reason = hasArticle
    ? `行首冠詞${inline.articleSource || article}與德文大寫名詞格式`
    : explicit ? '明確名詞標籤' : '德文大寫單字後接中文意思';
  return makeRecord('Noun', originalSource, fullText, data, missingFields, validationErrors, lines, parsedFields, hasArticle ? 0.97 : 0.84, reason);
}

function verbPhraseRecord(sourceText, fullText, lines, parsed = {}) {
  const phrase = stripLabel(sourceText).replace(/\s+/g, ' ').trim();
  const beforeMeaning = cjkTail(phrase).before;
  const tokens = beforeMeaning.split(/\s+/).filter(Boolean);
  let verb = parsed.verb || '';
  let preposition = parsed.preposition || '';
  if (!verb && tokens[0] === 'sich') {
    verb = tokens.find(token => /(?:en|n)$/i.test(token) && token !== 'sich') || '';
    preposition = tokens.find(token => new RegExp(`^(?:${PREPOSITIONS})$`, 'i').test(token)) || '';
  } else if (!verb && tokens.length >= 2) {
    if (new RegExp(`^(?:${PREPOSITIONS})$`, 'i').test(tokens[0]) && /(?:en|n)$/i.test(tokens.at(-1))) {
      verb = tokens.at(-1); preposition = tokens[0];
    } else if (/(?:en|n)$/i.test(tokens[0]) && new RegExp(`^(?:${PREPOSITIONS})$`, 'i').test(tokens[1])) {
      verb = tokens[0]; preposition = tokens[1];
    }
  }
  if (!verb && /^(?:Angst|Lust|Interesse)$/i.test(tokens[0] || '') && tokens.length >= 3) {
    verb = tokens.at(-1);
    preposition = tokens.find(token => new RegExp(`^(?:${PREPOSITIONS})$`, 'i').test(token)) || '';
  }
  const caseValue = fieldValue(sourceText, ['格', 'Kasus', 'case']);
  const meaning = fieldValue(sourceText, ['中文意思', '意思', 'meaning', 'Bedeutung']) || cjkTail(phrase).meaning;
  const data = { phrase, verb, preposition, case: caseValue, meaning };
  const missingFields = ['verb', 'preposition', 'case', 'meaning'].filter(key => !data[key]);
  const parsedFields = { phrase, verb, preposition, case: caseValue, meaning };
  return makeRecord('Verb Phrase', sourceText, fullText, data, missingFields, [], lines, parsedFields, 0.82, '緊湊的反身／動詞＋介系詞片語格式');
}

function verbRecord(sourceText, fullText, lines, index, inline = {}) {
  const firstLine = stripLabel(sourceText.split('\n')[0]);
  const first = firstLine.match(/^([\p{L}äöüß]+(?:en|n))\b/iu);
  const infinitive = fieldValue(sourceText, ['原形', '不定詞', 'infinitive', 'Verb']) || inline.infinitive || first?.[1] || '';
  const meaning = fieldValue(sourceText, ['中文意思', '意思', 'meaning', 'Bedeutung']) || inline.meaning || '';
  const type = fieldValue(sourceText, ['動詞類型', '類型', 'type', 'Verbtyp']);
  const conjugation = Object.fromEntries(PEOPLE.map(person => [person, fieldValue(sourceText, [person.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')])]));
  const specialRaw = fieldValue(sourceText, ['特殊變化', 'specialChanges']);
  const changesKnown = /^(無|沒有|none|keine)$/i.test(specialRaw);
  const specialChanges = [];
  const usage = fieldValue(sourceText, ['支配格', '搭配', '用法', 'Valenz', 'usage']);
  const usageType = fieldValue(sourceText, ['支配類型', '用法類型', 'Valenztyp', 'usageType']);
  const usageMeaning = fieldValue(sourceText, ['用法意思', '支配格意思', 'Valenzbedeutung', 'usageMeaning']);
  const prep = fieldValue(sourceText, ['介系詞', 'Präposition', 'preposition']);
  const caseValue = fieldValue(sourceText, ['格', 'Kasus', 'case']);
  const examplesRaw = fieldValue(sourceText, ['德文例句', '例句', 'Beispiel', 'example']);
  const translation = fieldValue(sourceText, ['例句翻譯', '翻譯', 'translation']);
  const topic = fieldValue(sourceText, ['主題', '分類', 'topic', 'Thema']).split(/[,，、]/).map(clean).filter(Boolean);
  const valency = usage && ['vt', 'vi'].includes(usageType) && usageMeaning
    ? [{ id: `draft-valency-${index}`, usage, type: usageType, ...(prep ? { preposition: prep } : {}), ...(caseValue ? { case: caseValue } : {}), meaning: usageMeaning }]
    : [];
  const examples = examplesRaw ? [{ sentence: examplesRaw, translation, context: fieldValue(sourceText, ['情境', 'context']) }] : [];
  const data = {
    id: `draft-verb-${String(index).padStart(3, '0')}`, infinitive, meaning,
    type, conjugation, specialChanges, valency, examples, topic,
    meanings: meaning ? [meaning] : [],
  };
  const missingFields = VERB_FIELDS.filter(key => {
    if (key === 'conjugation') return PEOPLE.some(person => !conjugation[person]);
    if (key === 'specialChanges') return !changesKnown;
    const value = data[key]; return Array.isArray(value) ? value.length === 0 : !value;
  });
  const validationErrors = validateVerbs([data]);
  if (validationErrors.some(error => error.includes('valency')) && !missingFields.includes('valency')) missingFields.push('valency');
  if (validationErrors.some(error => error.includes('examples')) && !missingFields.includes('examples')) missingFields.push('examples');
  return makeRecord('Verb', sourceText, fullText, data, missingFields, validationErrors, lines,
    { infinitive, meaning, type, conjugation, specialChanges: specialRaw, usage, usageType, prep, case: caseValue, examples },
    inline.infinitive ? 0.86 : 0.95, inline.infinitive ? '單一德文不定詞後接中文意思' : '明確動詞標籤或原形欄位');
}

function classifySegment(lines, fullText, index) {
  const sourceText = segmentText(lines);
  const splitNoun = lines.length === 2 && canJoinSplitNoun(lines[0].raw, lines[1].raw);
  // 只供解析用地接回可信斷字；sourceText 仍保存 OCR 原始換行。
  const parseText = splitNoun ? `${lines[0].raw.trim()}${lines[1].raw.trim()}` : sourceText;
  const compact = parseText.replace(/\s+/g, ' ').trim();
  const firstLine = (splitNoun ? parseText : lines[0].raw).trim();
  if (/^\s*(?:Grammatik|Grammar|文法)\s*[:：-]/i.test(firstLine) || grammarTitle(firstLine) && lines.length > 1) {
    const title = explicitStart(firstLine) ? stripLabel(firstLine) : firstLine;
    const content = lines.slice(1).map(line => line.raw).join('\n').trim() || title;
    return makeRecord('Grammar', sourceText, fullText, { title, content }, [], [], lines, { title, content }, 0.98, '明確文法標籤');
  }
  if (/^\s*(?:Beispiel|Example|例句)\s*[:：-]/i.test(firstLine)) {
    const value = stripLabel(compact);
    const parts = value.split(/\s*(?:\||→|=>)\s*/);
    const sentence = fieldValue(sourceText, ['德文', 'sentence']) || parts[0] || '';
    const translation = fieldValue(sourceText, ['中文', '翻譯', 'translation']) || parts[1] || '';
    return makeRecord('Example', sourceText, fullText, { sentence, translation }, translation ? [] : ['translation'], [], lines,
      { sentence, translation }, 0.98, '明確例句標籤');
  }

  const shorthand = shorthandNoun(firstLine);
  const explicitNoun = /^\s*(?:Nomen|Noun|名詞)\s*[:：-]/i.test(firstLine);
  if (shorthand && (shorthand.article || shorthand.meaning) || explicitNoun || /^\s*(?:der|die|das)\s+\p{Lu}/u.test(firstLine)) {
    return nounRecord(parseText, fullText, lines, index, explicitNoun, sourceText);
  }

  // 片語需符合短語型結構，句子中單獨出現介系詞不會觸發此分類。
  if (/^\s*(?:Verb Phrase|動詞片語)\s*[:：-]/i.test(firstLine)) return verbPhraseRecord(sourceText, fullText, lines);
  const beforeMeaning = cjkTail(compact).before;
  const tokens = beforeMeaning.split(/\s+/).filter(Boolean);
  const phrasePattern = tokens.length >= 2 && tokens.length <= 5 && (
    tokens[0] === 'sich' && tokens.some(token => /(?:en|n)$/i.test(token)) ||
    new RegExp(`^(?:${PREPOSITIONS})$`, 'i').test(tokens[0]) && /(?:en|n)$/i.test(tokens.at(-1)) ||
    /(?:en|n)$/i.test(tokens[0]) && new RegExp(`^(?:${PREPOSITIONS})$`, 'i').test(tokens[1])
  );
  if (phrasePattern) return verbPhraseRecord(sourceText, fullText, lines);

  const verbMatch = beforeMeaning.match(/^([\p{Ll}äöüß][\p{L}äöüß]*(?:en|n))$/iu);
  if (/^\s*(?:Verb|動詞)\s*[:：-]/i.test(firstLine) || /^(?:原形|不定詞|infinitive)\s*[:：]/i.test(firstLine)) {
    return verbRecord(sourceText, fullText, lines, index);
  }
  if (verbMatch && cjkTail(compact).meaning) {
    return verbRecord(sourceText, fullText, lines, index, { infinitive: verbMatch[1], meaning: cjkTail(compact).meaning });
  }
  if (verbMatch && !cjkTail(compact).meaning) return verbRecord(sourceText, fullText, lines, index, { infinitive: verbMatch[1] });

  if (/^\s*[A-ZÄÖÜ][^.!?\n]{0,90}[.!?](?:\s*(?:\||→|=>)\s*.*)?$/u.test(compact)) {
    const parts = compact.split(/\s*(?:\||→|=>)\s*/);
    return makeRecord('Example', sourceText, fullText, { sentence: parts[0], translation: parts[1] || '' }, parts[1] ? [] : ['translation'], [], lines,
      { sentence: parts[0], translation: parts[1] || '' }, 0.72, '完整德文句子格式');
  }

  const title = compact;
  return makeRecord('Unknown', sourceText, fullText, { title, content: sourceText }, ['classification'], [], lines,
    { raw: sourceText }, 0.25, '未符合已知的名詞、動詞、片語或筆記格式');
}

// 依行辨識單筆內容；只合併明確欄位群組、文法區塊及高可信度的斷字。
export function structureOcrText(ocrText) {
  const sourceDocument = String(ocrText ?? '');
  const lines = splitLines(sourceDocument);
  return segmentLines(lines).map((segment, index) => classifySegment(segment, sourceDocument, index + 1));
}
