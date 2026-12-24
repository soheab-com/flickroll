// Runs before the page is drawn, so a chosen theme doesn't flash.
try {
  const { theme, look } = JSON.parse(localStorage.getItem('flickroll-demo:look')) ?? {};
  if (theme && theme !== 'system') document.documentElement.dataset.theme = theme;
  if (look) document.documentElement.dataset.look = look;
} catch {
  // Nothing was chosen, or storage is off.
}
