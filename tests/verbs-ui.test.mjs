import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initVerbs } from '../js/modules/verbs.js';

class FakeClassList {
  values = new Set();
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
}

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.classList = new FakeClassList();
    this.isConnected = true;
    this._text = '';
  }
  set className(value) { this.classList.values = new Set(value.split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classList.values].join(' '); }
  set textContent(value) { this._text = String(value); this.children = []; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this._text = ''; this.children = children; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  dispatch(name, event = {}) {
    event.target ||= this;
    event.preventDefault ||= () => {};
    (this.listeners[name] || []).forEach(callback => callback(event));
  }
  focus() { globalThis.document.activeElement = this; }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatch('close'); }
}

function findAll(element, className) {
  const matches = element.classList?.contains(className) ? [element] : [];
  return matches.concat(...element.children.map(child => findAll(child, className)));
}

test('動詞卡片開啟對應詳情，並可由 X 與遮罩關閉', async () => {
  const verbs = JSON.parse(await readFile(new URL('../data/verbs.json', import.meta.url), 'utf8'));
  const grid = new FakeElement();
  const count = new FakeElement();
  const dialog = new FakeElement('dialog');
  const content = new FakeElement();
  const closeButton = new FakeElement('button');
  dialog.querySelector = selector => selector === '.verb-dialog-content' ? content : closeButton;
  globalThis.document = {
    body: new FakeElement('body'),
    querySelector(selector) {
      return { '.verb-grid': grid, '.verb-count': count, '.verb-dialog': dialog }[selector];
    },
    createElement(tagName) { return new FakeElement(tagName); },
    createTextNode(text) { const node = new FakeElement('#text'); node.textContent = text; return node; }
  };

  initVerbs(async () => verbs);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(count.textContent, '17');
  assert.equal(grid.children.length, 17);
  const fahrenCard = grid.children.find(card => card.attributes['aria-label'].startsWith('fahren'));
  assert.equal(fahrenCard.children[2].children[0].children.length, 6);
  assert.equal(findAll(fahrenCard, 'special-highlight').map(node => node.textContent).join(''), 'ää');

  const kaufenCard = grid.children.find(card => card.attributes['aria-label'].startsWith('kaufen'));
  kaufenCard.dispatch('click');
  assert.equal(dialog.open, true);
  assert.equal(document.body.classList.contains('verb-modal-open'), true);
  assert.equal(findAll(content, 'verb-detail-title')[0].textContent, 'kaufen');
  assert.equal(findAll(content, 'verb-valency-item').length, 2);
  assert.equal(findAll(content, 'example-sentence').length, 4);
  assert.ok(findAll(content, 'example-context').some(item => item.textContent === '詢問購買意願'));
  closeButton.dispatch('click');
  assert.equal(dialog.open, false);
  assert.equal(document.body.classList.contains('verb-modal-open'), false);

  fahrenCard.dispatch('click');
  dialog.dispatch('click', { target: dialog });
  assert.equal(dialog.open, false);
});
