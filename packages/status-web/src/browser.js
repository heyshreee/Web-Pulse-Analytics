const root = document.documentElement;
const theme = document.getElementById('theme');
function setTheme(value) {
  root.dataset.theme = value;
  theme.textContent = value === 'dark' ? 'Light mode' : 'Dark mode';
}
setTheme(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
try {
  if (localStorage.statusTheme) setTheme(localStorage.statusTheme);
} catch {
  /* storage disabled */
}
theme.onclick = () => {
  setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  try {
    localStorage.statusTheme = root.dataset.theme;
  } catch {
    /* storage disabled */
  }
};
const range = document.querySelector('select');
function showRange() {
  document.querySelectorAll('[data-range]').forEach((/** @type {HTMLElement} */ item) => {
    item.hidden = item.dataset.range !== range.value;
  });
}
if (range) {
  range.onchange = showRange;
  showRange();
}
function showDayDetail(target) {
  const bar = target && target.closest ? target.closest('.day-bar') : null;
  if (!bar) return;
  const article = bar.closest('[data-daily-service]');
  const output = article ? article.querySelector('.day-detail') : null;
  if (output) output.textContent = bar.dataset.detail || '';
}
document.addEventListener('click', (event) => showDayDetail(event.target));
document.addEventListener('focusin', (event) => showDayDetail(event.target));
document.addEventListener('pointerover', (event) => showDayDetail(event.target));
// Keep the most recent days visible by default when strips scroll horizontally on narrow screens.
function alignDailyStrips() {
  document.querySelectorAll('.daily-strip').forEach((strip) => {
    if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = strip.scrollWidth;
  });
}
alignDailyStrips();
window.addEventListener('resize', alignDailyStrips);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
async function refresh() {
  if (document.hidden) return;
  try {
    const response = await fetch(location.href, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      headers: { 'If-None-Match': '"' + root.dataset.revision + '"' },
    });
    if (response.status !== 304) location.reload();
  } catch {
    location.reload();
  }
}
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 60000);
