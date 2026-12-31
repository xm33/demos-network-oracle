// tools/homepage-preview/word-budget.mjs — how the browser checks count a page's words. One method for stage1-check.mjs and
// readability-check.mjs, so the two can't disagree. It reads a page that is already drawn; it knows no server and no network.
//
// The operator's rule of 30 Dec 2026: "Keep ordinary homepage copy within its budget, count mandatory active-condition narratives
// separately, and keep those narratives fully visible."
//   total     the words of <main> as the browser renders it (innerText, split at white space), with the disclosures as they are, closed.
//             A line that wraps adds nothing. Text only a screen reader gets is rendered text and counts; attributes are no text and do not.
//             The labels on the graphs' axes count too, as they did when the limit was set. A wider graph draws more of them, so the
//             count is reported with and without them: axis is how many words they are.
//   open      the words of the cards in #cond-list that hold exactly the required narrative of one open condition record, and nothing else.
//   ordinary  all the rest: the section's title and introduction, the line that counts the records, the latest closed record, the line
//             on the first screen, cards of public incidents, and every card in #cond-list with a word too many or too few.
export const ORDINARY_LIMIT = 2123;   // the homepage: as many words as the locked design holds
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], two = (n) => String(n).padStart(2, "0");
const stamp = (iso) => { const d = new Date(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`; };
// What the homepage has to say about one open condition record, written down here a second time on purpose.
export const openNarrative = (r) => ["Open", "record opened " + stamp(r.startedAt), "Condition record " + r.id, "1. What DNO saw", r.description, "2. What DNO could not know",
  "Why its reading changed. DNO reads public answers from outside, so a stopped node, a network route and a refused request can look the same.", "3. How it ended", "Still open in this reading."].join(" ");

// open: the records the page was given as open. -> { total, ordinary, open, axis, assistive, cards, preview, problems }
export const countWords = (page, open = []) => page.evaluate((want) => {
  const main = document.querySelector("main"), words = (t) => t.trim() ? t.trim().split(/\s+/) : [], flat = (t) => words(t).join(" ").toLowerCase();   // capitals can be the style sheet's
  const total = words(main.innerText).length, left = want.map(flat), exact = [], problems = [];
  for (const card of main.querySelectorAll("#cond-list > *")) { const i = left.indexOf(flat(card.innerText)); if (i < 0) problems.push("not a required narrative: " + card.innerText.replace(/\s+/g, " ").slice(0, 120)); else { left.splice(i, 1); exact.push(card); } }
  for (const t of left) problems.push("missing: " + t.slice(0, 80));
  const n = exact.reduce((a, card) => a + words(card.innerText).length, 0);
  // Counted a second way: the same page without those cards. No frame is drawn in between.
  const was = exact.map((card) => card.style.display); exact.forEach((card) => { card.style.display = "none"; }); const without = words(main.innerText).length; exact.forEach((card, i) => { card.style.display = was[i]; });
  if (without !== total - n) problems.push("the two counts differ: " + without + " and " + (total - n));
  const hidden = [...main.querySelectorAll("*")].filter((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.position === "absolute" && s.overflow === "hidden" && r.width > 0 && r.width <= 1.5 && r.height <= 1.5; });
  return { total, ordinary: total - n, open: n, axis: [...main.querySelectorAll("svg text")].reduce((a, e) => a + (e.getClientRects().length ? words(e.textContent).length : 0), 0), assistive: hidden.reduce((a, e) => a + words(e.innerText).length, 0), cards: exact.length, preview: document.querySelectorAll(".k-preview-controls-box, .preview-controls-box, .pvt, .k-fictional-strip").length, problems };
}, open.map(openNarrative));
