// reading-page.mjs — /reading, the full reading field by field, is the homepage's own document with another <main>: the same head,
// styles, header, sticky bar, footer and script, so a fix to one of them reaches both pages. reading.html holds only that <main>.
// Every piece that changes is named here and must be there exactly once; a homepage that lost one stops the page from being built.
// No imports. Runtime tests: bun src/reading-page.test.mjs

export const READING_ROUTE = "/reading";
export const READING_TITLE = "The full reading, field by field · DNO";
// The section addresses that were on the homepage until this page took them over. The homepage's script sends a link to one of them on.
export const MOVED_ANCHORS = ["full-reading", "reading-detail", "explain", "sources-now", "seeds", "witnesses", "populations", "validators", "formed", "paths", "agreement", "find-node", "catalog", "last-24h", "perspectives", "api", "dahr-block", "limits", "words"];

function swap(html, from, to, times) {
  if (html.split(from).length - 1 !== times) throw new Error("reading page: expected " + times + " of: " + from.slice(0, 80));
  return html.split(from).join(to);
}
function between(html, from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  if (a < 0 || b < 0 || html.indexOf(from, a + 1) >= 0) throw new Error("reading page: not found once: " + from.slice(0, 80));
  return html.slice(a, b + to.length);
}
// home: homepage.html. main: reading.html.
export function readingPage(home, main) {
  if (!/^<main id="top">\n[\s\S]*\n<\/main>\n$/.test(main) || main.split("<main").length !== 2) throw new Error("reading page: reading.html must be one <main id=\"top\">");
  let s = home;
  s = swap(s, between(s, '<main id="top">', "</main>"), main.trimEnd(), 1);
  s = swap(s, "<title>Demos Network Oracle</title>", "<title>" + READING_TITLE + "</title>", 1);
  // The sampled blocks belong to the homepage's graphs.
  s = swap(s, between(s, '<div class="k-ticker-bar" id="ticker" hidden>', '<div class="k-ticker-track" id="ticker-track"></div></div>\n  </div>\n</div>\n'), "", 1);
  // This page stands under "Reading" in the menus, and it is not the page that link opens.
  s = swap(s, '<a href="/" aria-current="page">Reading</a>', '<a href="/" aria-current="true">Reading</a>', 2);
  s = swap(s, '<a href="/" aria-current="page">Live reading</a>', '<a href="/">Live reading</a>', 1);
  return s;
}
