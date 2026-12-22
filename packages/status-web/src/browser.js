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
