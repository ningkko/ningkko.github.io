// Pre-render the JSON-driven sections of index.html into static HTML.
// The page script still runs in the browser and re-renders the same content,
// but crawlers, search engines and link previews now see the full text.
// Usage: cd scripts && npm install && node prerender.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

const CONTAINER_IDS = [
  'profile-card',
  'introduction-content',
  'credentials-content',
  'news-content',
  'projects-content',
  'research-overview',
  'research-content',
  'talks-content',
  'impact-content',
  'media-coverage-content',
  'awards-content',
  'reviews-content',
  'teaching-content',
];

const source = readFileSync(file, 'utf8');

// 1. Run the page's own render code in a headless DOM.
const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (e) => errors.push(e.message));
virtualConsole.on('error', (...a) => errors.push(a.join(' ')));
const dom = new JSDOM(source, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://ningkko.github.io/',
  virtualConsole,
  beforeParse(window) {
    window.scrollTo = () => {};
    window.HTMLElement.prototype.scrollIntoView = () => {};
    window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  },
});
await new Promise((r) => setTimeout(r, 200));
if (errors.length) {
  console.error('Page script reported errors:\n' + errors.join('\n'));
  process.exit(1);
}
const doc = dom.window.document;

// 2. Put each container's rendered HTML into the source text, leaving the rest of the file untouched.
function innerRange(text, id) {
  const open = text.indexOf(`id="${id}"`);
  if (open < 0) throw new Error(`Container #${id} not found in index.html`);
  const tagStart = text.lastIndexOf('<', open);
  const tagName = text.slice(tagStart + 1).match(/^[a-zA-Z0-9]+/)[0];
  const start = text.indexOf('>', open) + 1;
  const re = new RegExp(`<${tagName}[\\s>]|</${tagName}>`, 'g');
  re.lastIndex = start;
  let depth = 1;
  let m;
  while ((m = re.exec(text))) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return [start, m.index];
  }
  throw new Error(`No closing tag for #${id}`);
}

let out = source;
for (const id of CONTAINER_IDS) {
  const el = doc.getElementById(id);
  if (!el || !el.innerHTML.trim()) throw new Error(`#${id} rendered empty`);
  const [s, e] = innerRange(out, id);
  out = out.slice(0, s) + '<!-- prerendered: edit the site-data JSON, then run scripts/prerender.mjs -->' + el.innerHTML + out.slice(e);
}

if (out === source) {
  console.log('index.html already up to date');
} else {
  writeFileSync(file, out);
  console.log('index.html updated');
}
dom.window.close();
