// Applies the accent cached by lib/theme/accents.ts before first paint, so a reload doesn't flash Sage,
// and keeps the browser toolbar colour (`<meta name="theme-color">`) on the page colour of the current
// theme in light or dark mode. Loaded from <head> as a file (not inline) to fit the script-src 'self'
// CSP. Keep PAGE in step with ACCENTS (ids and light/dark backgrounds); `npm run test:accents` checks it.
;(function () {
  var PAGE = {
    sage: ["#F6F2EA", "#0F1113"],
    ocean: ["#EBF1F6", "#0A131D"],
    plum: ["#F4EFF4", "#130F18"],
    ink: ["#F2F2F7", "#000000"],
  }
  var root = document.documentElement
  var known = function (accent) {
    return Object.prototype.hasOwnProperty.call(PAGE, accent)
  }

  try {
    var accent = localStorage.getItem("budget.accent")
    if (accent !== "sage" && known(accent)) root.setAttribute("data-accent", accent)
  } catch (e) {}

  // The page's only theme-color tag (app/layout.tsx sets none, so React never renders or adopts one). It
  // follows `data-accent` and the light or dark class next-themes sets on <html>.
  try {
    var meta = document.createElement("meta")
    meta.name = "theme-color"
    document.head.appendChild(meta)
    var sync = function () {
      var classes = " " + (root.getAttribute("class") || "") + " "
      var dark = classes.indexOf(" dark ") !== -1 ||
        (classes.indexOf(" light ") === -1 && !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)
      var current = root.getAttribute("data-accent")
      var color = PAGE[known(current) ? current : "sage"][dark ? 1 : 0]
      if (meta.content !== color) meta.content = color
    }
    sync()
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["class", "data-accent"] })
  } catch (e) {}
})()
