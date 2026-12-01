import { validateNouns } from '../data.js';
import { setPressedState } from '../utils.js';

// 搜尋與分類條件同時套用，回傳新陣列，不更動原始資料。
export function filterNouns(nouns, filters) {
  const keyword = filters.keyword.trim().toLocaleLowerCase('de');
  return nouns.filter(noun => {
    const matchesArticle = !filters.article || noun.article === filters.article;
    const matchesTopic = !filters.topic || noun.topics.includes(filters.topic);
    const matchesPluralEnding = !filters.pluralEnding || noun.pluralEnding === filters.pluralEnding;
    const searchableText = [noun.word, noun.meaning, noun.plural, ...noun.topics]
      .join(' ')
      .toLocaleLowerCase('de');
    return matchesArticle && matchesTopic && matchesPluralEnding && (!keyword || searchableText.includes(keyword));
  });
}

// 以德文地區排序副本，保留 JSON 原本的排列。
export function sortNounsAlphabetically(nouns) {
  return [...nouns].sort((first, second) => first.word.localeCompare(second.word, 'de'));
}

// 名詞頁的載入、篩選與卡片呈現。
export function initNouns(loadJson) {
const nounGrid = document.querySelector('.noun-grid');
const wordCount = document.querySelector('.word-count strong');
const resultRange = document.querySelector('.result-range');
const searchInput = document.querySelector('#word-search');
const searchForm = document.querySelector('.search-form');
const sortButton = document.querySelector('.sort-button');

const state = {
  article: null,
  topic: null,
  pluralEnding: null,
  keyword: ''
};

let allNouns = [];
let sortAlphabetically = false;

function getFilteredNouns() {
  const filtered = filterNouns(allNouns, state);
  return sortAlphabetically ? sortNounsAlphabetically(filtered) : filtered;
}

function updateResultCount(count) {
  wordCount.textContent = String(count).padStart(2, '0');
  resultRange.textContent = count === 0
    ? '00 — 00'
    : '01 — ' + String(count).padStart(2, '0');
}

function renderCards(list) {
  nounGrid.replaceChildren();

  if (list.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'empty-message';
    emptyMessage.textContent = '找不到符合的單字';
    nounGrid.append(emptyMessage);
    updateResultCount(0);
    return;
  }

  list.forEach(noun => {
    const card = document.createElement('article');
    card.className = 'noun-card';

    const cardTop = document.createElement('div');
    cardTop.className = 'noun-card-top';

    const badge = document.createElement('span');
    badge.className = 'article-badge badge-' + noun.article;
    badge.textContent = noun.article.toUpperCase();

    const topic = document.createElement('span');
    topic.className = 'noun-topic';
    topic.textContent = Array.isArray(noun.topics) ? noun.topics.join('、') : '';
    cardTop.append(badge, topic);

    const wordHeading = document.createElement('h3');
    wordHeading.className = 'noun-word';
    const word = document.createElement('span');
    word.lang = 'de';
    word.textContent = noun.word;
    wordHeading.append(word);

    const meaning = document.createElement('p');
    meaning.className = 'noun-meaning';
    meaning.textContent = noun.meaning;

    const details = document.createElement('div');
    details.className = 'noun-details';
    const pluralLabel = document.createElement('span');
    pluralLabel.textContent = '複數';
    const plural = document.createElement('strong');
    plural.lang = 'de';
    plural.append(document.createTextNode(noun.plural + ' '));
    const pluralEnding = document.createElement('em');
    pluralEnding.textContent = noun.pluralEnding;
    plural.append(pluralEnding);
    details.append(pluralLabel, plural);

    card.append(cardTop, wordHeading, meaning, details);
    if (noun.example || noun.exampleMeaning) {
      const example = document.createElement('div');
      example.className = 'noun-example';
      if (noun.example) {
        const exampleText = document.createElement('p');
        exampleText.lang = 'de';
        exampleText.textContent = noun.example;
        example.append(exampleText);
      }
      if (noun.exampleMeaning) {
        const exampleMeaning = document.createElement('span');
        exampleMeaning.textContent = noun.exampleMeaning;
        example.append(exampleMeaning);
      }
      card.append(example);
    }
    nounGrid.append(card);
  });

  updateResultCount(list.length);
}

// 以 data-filter / data-value 共用性別、主題與複數詞尾篩選邏輯。
document.querySelector('.filter-panel').addEventListener('click', event => {
  const button = event.target.closest('button[data-filter][data-value]');
  if (!button) return;

  const filterName = button.dataset.filter;
  if (!Object.hasOwn(state, filterName)) return;

  const filterValue = button.dataset.value;
  state[filterName] = state[filterName] === filterValue ? null : filterValue;

  document.querySelectorAll('button[data-filter]').forEach(option => {
    if (option.dataset.filter !== filterName) return;
    const isActive = option.dataset.value === state[filterName];
    setPressedState(option, isActive);
  });

  renderCards(getFilteredNouns());
});

searchInput.addEventListener('input', () => {
  state.keyword = searchInput.value;
  renderCards(getFilteredNouns());
});

// 搜尋按鈕與 Enter 都會提交；輸入時仍維持即時搜尋。
searchForm.addEventListener('submit', event => {
  event.preventDefault();
  state.keyword = searchInput.value;
  renderCards(getFilteredNouns());
});

sortButton.addEventListener('click', () => {
  sortAlphabetically = !sortAlphabetically;
  const label = sortAlphabetically ? '排序：字母順序' : '排序：原始順序';
  sortButton.firstChild.textContent = label + ' ';
  sortButton.setAttribute('aria-pressed', String(sortAlphabetically));
  renderCards(getFilteredNouns());
});

document.querySelector('.clear-filters').addEventListener('click', () => {
  state.article = null;
  state.topic = null;
  state.pluralEnding = null;
  state.keyword = '';
  searchInput.value = '';

  document.querySelectorAll('button[data-filter]').forEach(button => {
    button.classList.remove('is-active');
    button.setAttribute('aria-pressed', 'false');
  });

  renderCards(getFilteredNouns());
});

async function loadNouns() {
  try {
    const nouns = await loadJson('data/nouns.json', validateNouns);
    if (!Array.isArray(nouns)) {
      throw new Error('名詞資料格式不是陣列');
    }
    allNouns = nouns;
    renderCards(getFilteredNouns());
  } catch (error) {
    nounGrid.replaceChildren();
    const message = document.createElement('p');
    message.className = 'load-error';
    message.textContent = '單字資料載入失敗';
    nounGrid.append(message);
    updateResultCount(0);
    console.error('載入名詞資料失敗：', error);
  }
}

  loadNouns();
}
