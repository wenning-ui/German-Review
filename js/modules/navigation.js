// 導覽與四個獨立學習區域切換。
export function getActiveStudyPage(hash) {
  return ['#nomen', '#verben', '#laender', '#zahlen', '#notizen'].includes(hash) ? hash : '#nomen';
}

export function initNavigation() {
const navigation = document.querySelector('.main-nav');
const menuButton = document.querySelector('.menu-button');

function setMenuOpen(isOpen) {
  navigation.classList.toggle('is-open', isOpen);
  menuButton.setAttribute('aria-expanded', String(isOpen));
  menuButton.setAttribute('aria-label', isOpen ? '關閉導覽選單' : '開啟導覽選單');
}

// 導覽切換只控制顯示區塊，不會重設各學習模組狀態。
function updateStudyPage() {
  const pageHash = getActiveStudyPage(location.hash);
  document.querySelector('#nomen').hidden = pageHash !== '#nomen';
  document.querySelector('#verben').hidden = pageHash !== '#verben';
  document.querySelector('#laender').hidden = pageHash !== '#laender';
  document.querySelector('#zahlen').hidden = pageHash !== '#zahlen';
  document.querySelector('#notizen').hidden = pageHash !== '#notizen';
  document.querySelectorAll('.main-nav .nav-link').forEach(link => {
    const active = link.hash === pageHash;
    link.classList.toggle('is-current', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  setMenuOpen(false);
}
menuButton.addEventListener('click', () => {
  setMenuOpen(menuButton.getAttribute('aria-expanded') !== 'true');
});
navigation.addEventListener('click', event => {
  if (event.target.closest('a')) setMenuOpen(false);
});
window.addEventListener('hashchange', updateStudyPage);
updateStudyPage();
}
