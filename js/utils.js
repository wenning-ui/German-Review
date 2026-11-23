// 共用按鈕狀態更新，讓篩選的鍵盤狀態與外觀一致。
export function setPressedState(button, active) {
  button.classList.toggle('is-active', active);
  button.setAttribute('aria-pressed', String(active));
}

// 建立文字節點元素，避免把資料字串當成 HTML 插入頁面。
export function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}
