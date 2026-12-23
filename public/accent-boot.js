// Applies the accent cached by lib/theme/accents.ts before first paint, so a reload doesn't flash Sage.
// Loaded from <head> as a file (not inline) to fit the script-src 'self' CSP. Keep the ids in step
// with ACCENT_IDS; `npm run test:accents` checks it.
;(function () {
  try {
    var accent = localStorage.getItem("budget.accent")
    if (["ocean", "teal", "plum", "ink"].indexOf(accent) !== -1) document.documentElement.setAttribute("data-accent", accent)
  } catch (e) {}
})()
