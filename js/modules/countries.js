import { validateCountries, validateLanguages } from '../data.js';
import { createTextElement } from '../utils.js';

// 以速記清單呈現國家、語言與城市資料。
export function initCountries(loadJson) {
  const languageList = document.querySelector('.language-list');
  const articleList = document.querySelector('.article-country-list');
  const countryGrid = document.querySelector('.country-table-grid');
  const cityList = document.querySelector('.city-list');
  const count = document.querySelector('.country-count');
  const tabs = [...document.querySelectorAll('[data-country-tab]')];
  const panels = [...document.querySelectorAll('[data-country-panel]')];

  function wordWithHighlights(word, highlights = []) {
    const result = document.createDocumentFragment();
    let cursor = 0;
    highlights.forEach(part => {
      const at = word.indexOf(part, cursor);
      if (at < 0) return;
      result.append(document.createTextNode(word.slice(cursor, at)));
      const mark = createTextElement('mark', 'language-highlight', part);
      result.append(mark);
      cursor = at + part.length;
    });
    result.append(document.createTextNode(word.slice(cursor)));
    return result;
  }

  function renderLanguages(languages) {
    const groups = [
      ['一般 -isch', 'isch'], ['-esisch／特殊變化', 'special'], ['無詞尾特例', 'none']
    ];
    languageList.replaceChildren();
    groups.forEach(([title, type]) => {
      const section = document.createElement('section');
      section.className = `language-group language-group-${type}`;
      section.append(createTextElement('h3', 'language-group-title', title));
      const list = document.createElement('ul');
      languages.filter(item => item.group === type).forEach(item => {
        const row = document.createElement('li');
        const word = createTextElement('strong', 'language-word', '');
        word.lang = 'de';
        word.append(wordWithHighlights(item.nameGerman, item.highlights || []));
        row.append(word, createTextElement('span', 'language-meaning', item.nameChinese));
        if (item.countryGerman) row.append(createTextElement('span', 'language-country', item.countryGerman));
        if (item.ipa) row.append(createTextElement('span', 'language-ipa', `[${item.ipa}]`));
        list.append(row);
      });
      section.append(list);
      languageList.append(section);
    });
  }

  function renderCountries(countries) {
    const articles = countries.filter(item => item.article);
    const articleGroups = [
      ['陽性', articles.filter(item => item.article === 'der')],
      ['陰性', articles.filter(item => item.article === 'die' && !['usa', 'niederlande'].includes(item.id))],
      ['複數', articles.filter(item => ['usa', 'niederlande'].includes(item.id))]
    ];
    articleList.replaceChildren(...articleGroups.map(([title, items]) => {
      const group = document.createElement('div');
      group.className = 'article-country-gender';
      group.append(createTextElement('strong', 'article-country-label', title));
      items.forEach(country => {
        const item = createTextElement('span', 'article-country-item', `${country.article} ${country.nameGerman} · ${country.nameChinese}`);
        item.lang = 'de';
        group.append(item);
      });
      return group;
    }));
    const groups = [
      ['-ien', item => item.nameGerman.endsWith('ien')],
      ['-land', item => item.nameGerman.endsWith('land')],
      ['其他', () => true]
    ];
    countryGrid.replaceChildren(...groups.map(([title, match]) => {
      const section = document.createElement('section');
      section.className = 'country-ending-group';
      section.append(createTextElement('h3', 'country-ending-title', title));
      const list = document.createElement('ul');
      countries.filter(item => !item.article && match(item)).forEach(item => {
        const row = document.createElement('li');
        row.append(createTextElement('strong', 'country-german-name', item.nameGerman), createTextElement('span', 'country-name-chinese', item.nameChinese));
        list.append(row);
      });
      section.append(list);
      return section;
    }));
  }

  function renderCities(cities) {
    cityList.replaceChildren(...cities.map(city => {
      const card = document.createElement('article');
      card.className = 'city-note';
      const name = createTextElement('strong', 'city-name', city.nameGerman);
      name.lang = 'de';
      card.append(name, createTextElement('span', 'city-name-chinese', city.nameChinese), createTextElement('span', 'city-ipa', `[${city.ipa}]`));
      return card;
    }));
  }

  tabs.forEach(tab => tab.addEventListener('click', () => {
    const active = tab.dataset.countryTab;
    tabs.forEach(item => {
      const selected = item === tab;
      item.classList.toggle('is-active', selected);
      item.setAttribute('aria-selected', String(selected));
    });
    panels.forEach(panel => { panel.hidden = panel.dataset.countryPanel !== active; });
  }));

  async function loadLearningData() {
    try {
      const [countries, languages, cities] = await Promise.all([
        loadJson('data/countries.json', validateCountries),
        loadJson('data/languages.json', validateLanguages),
        loadJson('data/cities.json', items => Array.isArray(items) && items.every(item => item.nameGerman && item.nameChinese && item.ipa) ? [] : ['城市資料格式不正確。'])
      ]);
      count.textContent = String(countries.length).padStart(2, '0');
      renderLanguages(languages);
      renderCountries(countries);
      renderCities(cities);
    } catch (error) {
      [languageList, articleList, countryGrid, cityList].forEach(node => node.replaceChildren(createTextElement('p', 'load-error', '國家與語言資料載入失敗')));
      console.error('載入國家與語言資料失敗：', error);
    }
  }

  loadLearningData();
}
