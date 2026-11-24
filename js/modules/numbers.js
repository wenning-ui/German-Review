import { validateNumbers } from '../data.js';
import { createTextElement } from '../utils.js';

// 以橫向矩陣和即時轉換器整理數字規則。
export function initNumbers(loadJson) {
  const sectionsRoot = document.querySelector('.numbers-sections');
  const numberInput = document.querySelector('#number-input');
  const result = document.querySelector('.number-converter-result');
  const error = document.querySelector('.number-converter-error');
  const speakButton = document.querySelector('.number-speak');
  const units = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
  const teens = ['zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const tens = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

  function numberWord(value) {
    if (value < 10) return units[value];
    if (value < 20) return teens[value - 10];
    if (value < 100) {
      const unit = value % 10;
      return unit ? `${unit === 1 ? 'ein' : units[unit]}und${tens[Math.floor(value / 10)]}` : tens[value / 10];
    }
    if (value < 1000) {
      const hundreds = Math.floor(value / 100);
      return `${hundreds === 1 ? 'ein' : units[hundreds]}hundert${value % 100 ? numberWord(value % 100) : ''}`;
    }
    const thousands = Math.floor(value / 1000);
    return `${thousands === 1 ? 'ein' : numberWord(thousands)}tausend${value % 1000 ? numberWord(value % 1000) : ''}`;
  }

  // 將連寫單字拆成可讀的構詞片段，完整拼法仍保持連寫。
  function numberParts(value) {
    if (value < 20) return [numberWord(value)];
    if (value < 100) {
      const unit = value % 10;
      return unit ? [unit === 1 ? 'ein' : units[unit], 'und', tens[Math.floor(value / 10)]] : [numberWord(value)];
    }
    if (value < 1000) {
      const hundreds = Math.floor(value / 100);
      return [hundreds === 1 ? 'ein' : units[hundreds], 'hundert', ...(value % 100 ? numberParts(value % 100) : [])];
    }
    const thousands = Math.floor(value / 1000);
    return [thousands === 1 ? 'ein' : numberWord(thousands), 'tausend', ...(value % 1000 ? numberParts(value % 1000) : [])];
  }

  function createMarkedWord(item) {
    const word = createTextElement('span', 'number-word', '');
    word.lang = 'de';
    let cursor = 0;
    (item?.specialChanges || []).forEach(change => {
      if (change.start < cursor) return;
      word.append(document.createTextNode(item.german.slice(cursor, change.start)));
      const mark = createTextElement('span', 'numbers-highlight', change.highlight);
      mark.tabIndex = 0;
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-label', `${change.highlight}：${change.explanation}`);
      mark.dataset.tooltip = change.explanation;
      mark.title = change.explanation;
      mark.addEventListener('click', () => mark.classList.toggle('is-open'));
      word.append(mark);
      cursor = change.start + change.highlight.length;
    });
    word.append(document.createTextNode(item.german.slice(cursor)));
    return word;
  }

  function renderMatrix(data) {
    const byCategory = new Map(data.categories.map(category => [category.id, category.items]));
    const all = data.categories.flatMap(category => category.items);
    const find = value => all.find(item => item.value === value);
    const matrix = document.createElement('section');
    matrix.className = 'number-matrix-section';
    matrix.append(createTextElement('h3', 'number-section-title', 'Zahlen im Überblick · 數字對照矩陣'));
    matrix.append(createTextElement('p', 'number-section-description', '從個位數橫向對照十幾、整十與組合方式；標記可懸停或點擊查看拼字規則。'));
    const wrap = document.createElement('div');
    wrap.className = 'number-matrix-wrap';
    const table = document.createElement('table');
    table.className = 'number-matrix';
    const headers = ['個位數', '十幾', '整十數', '組合規則', '百千位'];
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    headers.forEach(header => headRow.append(createTextElement('th', '', header)));
    thead.append(headRow);
    const body = document.createElement('tbody');
    for (let digit = 0; digit <= 9; digit += 1) {
      const row = document.createElement('tr');
      const teen = digit === 0 ? find(10) : find(10 + digit);
      const decade = digit >= 2 ? find(digit * 10) : null;
      const cells = [find(digit), teen, decade];
      cells.forEach(item => {
        const cell = document.createElement('td');
        if (item) {
          cell.append(createTextElement('span', 'number-value', String(item.value)), createMarkedWord(item));
          const explanation = item.explanation || item.specialChanges?.map(change => change.explanation).join(' ');
          if (explanation) cell.title = explanation;
        } else cell.textContent = '—';
        row.append(cell);
      });
      const formulaCell = document.createElement('td');
      if (digit === 1) {
        formulaCell.append(createTextElement('span', 'number-value', '21'), createMarkedWord(find(21)));
      } else {
        formulaCell.append(createTextElement('span', 'number-formula', digit === 0 ? '個位 + zehn' : '個位 + und + 整十'));
      }
      row.append(formulaCell);
      const scaleCell = document.createElement('td');
      if (digit === 1) {
        scaleCell.append(createTextElement('span', 'number-value', '100／1000'), createTextElement('span', 'number-word', 'einhundert · eintausend'));
      } else if (digit === 0) {
        scaleCell.append(createTextElement('span', 'number-value', '101／110'), createTextElement('span', 'number-word', 'einhunderteins · einhundertzehn'));
      } else scaleCell.textContent = '—';
      row.append(scaleCell);
      body.append(row);
    }
    table.append(thead, body);
    wrap.append(table);
    matrix.append(wrap);
    const note = document.createElement('p');
    note.className = 'number-matrix-note';
    note.textContent = '組合規則：十幾常接 -zehn；21–99 先說個位數，再接 und + 整十數。百位、千位直接合寫，例如 101 einhunderteins、110 einhundertzehn。';
    matrix.append(note);
    const special = data.specialRules.find(rule => rule.source === 'drei');
    if (special) {
      const tip = createTextElement('p', 'number-matrix-note', `drei → dreißig：${special.explanation}`);
      matrix.append(tip);
    }
    sectionsRoot.replaceChildren(matrix);
  }

  function updateConverter() {
    const raw = numberInput.value.trim();
    error.hidden = true;
    if (!raw) {
      result.textContent = '輸入數字開始';
      return;
    }
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 9999) {
      error.textContent = '請輸入 0 到 9999 的整數。';
      error.hidden = false;
      result.textContent = '';
      return;
    }
    const word = numberWord(value);
    const breakdown = createTextElement('span', 'converter-breakdown', numberParts(value).join(' + '));
    result.replaceChildren(createTextElement('span', 'converter-numeric', `${value.toLocaleString('de-DE')} = `), createTextElement('strong', 'converter-word', word), breakdown);
    result.dataset.word = word;
  }

  numberInput.addEventListener('input', updateConverter);
  speakButton.addEventListener('click', () => {
    const word = result.dataset.word;
    if (!word || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = 'de-DE';
    window.speechSynthesis.speak(utterance);
  });

  async function loadNumbers() {
    try {
      const data = await loadJson('data/numbers.json', validateNumbers);
      renderMatrix(data);
    } catch (loadError) {
      sectionsRoot.replaceChildren(createTextElement('p', 'load-error', '數字資料載入失敗'));
      console.error('載入數字資料失敗：', loadError);
    }
  }

  loadNumbers();
}
