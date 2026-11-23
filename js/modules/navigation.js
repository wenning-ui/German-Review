// 導覽與名詞、動詞頁面切換。
export function initNavigation() {
// 導覽切換只控制顯示區塊，不會重設名詞或動詞狀態。
function updateStudyPage() {
  const showVerbs = location.hash === '#verben';
  document.querySelector('#nomen').hidden = showVerbs;
  document.querySelector('#verben').hidden = !showVerbs;
  document.querySelectorAll('.main-nav .nav-link').forEach(link => {
    const active = link.hash === (showVerbs ? '#verben' : '#nomen');
    link.classList.toggle('is-current', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
}
window.addEventListener('hashchange', updateStudyPage);
updateStudyPage();
}
