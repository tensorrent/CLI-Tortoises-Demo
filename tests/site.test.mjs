// Checks the pages around the game. No dependencies: node --test tests/*.test.mjs
// The DOM tests use happy-dom when it can be found (HAPPY_DOM=/path/to/happy-dom/lib/index.js) and are skipped when it can't.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pages = ['index.html', 'game.html', 'privacy.html', 'wartles/index.html'];

let Window = null;
for (const from of [process.env.HAPPY_DOM && pathToFileURL(process.env.HAPPY_DOM).href, 'happy-dom'].filter(Boolean)) {
  try { ({ Window } = await import(from)); break; } catch { /* not installed here */ }
}
const dom = { skip: Window ? false : 'happy-dom not available' };

// exact-case existence, as GitHub Pages and any Linux host serve it
function exists(rel) {
  let dir = root;
  for (const part of rel.split('/').filter(Boolean)) {
    if (!fs.existsSync(dir) || !fs.readdirSync(dir).includes(part)) return false;
    dir = path.join(dir, part);
  }
  return true;
}

for (const page of pages) {
  test(`${page}: every local file, sound and anchor it points at exists`, () => {
    const html = read(page);
    const refs = [...html.matchAll(/\s(?:src|href|data-voice)="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(refs.length > 3);
    for (const ref of refs) {
      if (/^(https?:|mailto:|data:)/.test(ref)) continue;
      const [file, frag] = ref.split('?')[0].includes('#') ? ref.split('#') : [ref.split(/[?#]/)[0], ref.split('#')[1]];
      if (!file) { if (frag) assert.ok(html.includes(`id="${frag}"`), `${page}: no #${frag}`); continue; }
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(page), file));
      if (file.endsWith('/') || target === '.') target = path.posix.join(target, 'index.html');
      assert.ok(exists(target), `${page}: ${ref} is missing`);
    }
  });

  test(`${page}: title, description, canonical and share picture`, () => {
    const html = read(page);
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<title>[^<]{5,70}<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{50,}"/);
    const canon = html.match(/<link rel="canonical" href="(https:\/\/[^"]+)"/)[1];
    const self = page.replace(/index\.html$/, '');
    assert.ok(canon.endsWith('/' + self), canon);
    const og = html.match(/property="og:image" content="([^"]+)"/);
    if (og) assert.ok(exists(og[1].slice(canon.length - self.length)), og[1]);
    for (const img of html.match(/<img [^>]*>/g) || []) assert.match(img, /\salt="/, img);
  });
}

test('small text keeps 4.5:1 against what it sits on', () => {
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const html = read('index.html');
  const pinkt = html.match(/--pinkt:(#[0-9a-f]{6})/)[1];
  for (const bg of ['#f6e7c4', '#fff7e6', '#cfeaf8', '#ffffff']) assert.ok(ratio(pinkt, bg) >= 4.5, `${pinkt} on ${bg}`);
  assert.match(html, /\.who \.role\{[^}]*var\(--pinkt\)/);
  assert.match(html, /\.kicker\{[^}]*var\(--pinkt\)/);
  assert.ok(ratio('#fff5fb', html.match(/\.final\{[^}]*background:(#[0-9a-f]{6})/)[1]) >= 4.5);
  assert.ok(ratio('#e9d9c3', '#0a1320') >= 4.5);
});

test('the Play bar cannot be reached by keyboard while it is off screen', () => {
  for (const p of ['index.html', 'wartles/index.html']) {
    const html = read(p);
    assert.match(html, /\.dock\{[^}]*visibility:hidden/);
    assert.match(html, /\.dock\.on\{[^}]*visibility:visible/);
  }
});

test('the no-3D card is lifted above the splash, and only while the splash is up', () => {
  assert.match(read('game.html'), /#boot~\.gfxmsg\.on\{z-index:(\d+)\}/);
  assert.ok(Number(read('game.html').match(/#boot~\.gfxmsg\.on\{z-index:(\d+)\}/)[1]) > 50);
  assert.ok(read('game.html').indexOf('game-shell.js') < read('game.html').indexOf('type="module"'), 'the shell must be listening before the game loads');
});

// ---- the scripts, run against the real pages ----
function open(page, url) {
  const w = new Window({ url: 'https://example.test/' + url, settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableJavaScriptEvaluation: true, handleDisabledFileLoadingAsSuccess: true } });
  w.document.write(read(page).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<link rel="(stylesheet|modulepreload)[^>]*>/g, ''));
  return w;
}
class IntersectionObserver { observe() {} }
const run = (w, file, extra = {}) => {
  extra = { IntersectionObserver, ...extra };
  const names = ['window', 'document', 'location', 'localStorage', 'navigator', 'MutationObserver', 'setTimeout', ...Object.keys(extra)]; // a later name wins
  new Function(...names, read(file))(w, w.document, w.location, w.localStorage, w.navigator, w.MutationObserver, w.setTimeout.bind(w), ...Object.values(extra));
};

test('cast voices: one at a time, and the button always says which', dom, async () => {
  const w = open('index.html', '');
  const clips = [];
  class Audio {
    constructor(src) { this.src = src; this.paused = true; this.on = {}; clips.push(this); }
    addEventListener(k, f) { this.on[k] = f; }
    play() { this.paused = false; return new Promise((ok, no) => { this.ok = ok; this.no = no; }); }
    pause() { this.paused = true; this.no?.(new Error('AbortError')); }
  }
  run(w, 'site.js', { Audio });
  const [a, b] = w.document.querySelectorAll('[data-voice]');
  const tick = () => new Promise((r) => setTimeout(r, 5));
  a.click(); b.click(); await tick();
  assert.equal(a.getAttribute('aria-pressed'), 'false');
  assert.equal(b.getAttribute('aria-pressed'), 'true');
  assert.ok(b.classList.contains('on'));
  b.click(); await tick();                      // the second press stops it, even though the first clip was cut off
  assert.equal(clips.length, 2);
  assert.ok(clips.every((c) => c.paused));
  assert.equal(b.getAttribute('aria-pressed'), 'false');
  a.click(); clips[2].no(new Error('404')); await tick();   // a clip that fails lets go of its button
  assert.ok(!a.classList.contains('on'));
  await w.happyDOM.close();
});

test('someone with a save goes back to it; a browser with storage blocked still gets the page', dom, async () => {
  const w = open('index.html', '');
  w.localStorage.setItem('cli-tortoises.v3', '{}');
  run(w, 'site.js');
  assert.equal(w.document.getElementById('play').getAttribute('href'), 'game.html');
  assert.match(w.document.getElementById('play').textContent, /Continue your island/);
  await w.happyDOM.close();
  const x = open('index.html', '');
  new Function('window', 'document', 'localStorage', read('site.js'))({}, x.document, { getItem() { throw new Error('blocked'); } });
  assert.equal(x.document.getElementById('play').getAttribute('href'), 'game.html?demo');
  await x.happyDOM.close();
});

function shell(url) {
  const w = open('game.html', url), timers = [];
  run(w, 'game-shell.js', { setTimeout: (f, ms) => { timers.push([ms, f]); } });
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const flush = () => new Promise((r) => setTimeout(r, 5));
  return { w, d: w.document, timers, flush, boot: () => w.document.body.insertAdjacentHTML('beforeend', '<div id="boot">Growing the island…</div>') };
}
const text = (d) => d.getElementById('page-shell')?.textContent || '';

test('game page: loading screen, then it leaves the moment the game draws its splash', dom, async () => {
  const { w, d, flush, boot, timers } = shell('game.html');
  assert.match(text(d), /Loading CLI Tortoises/);
  timers.find(([ms]) => ms === 10000)[1]();
  assert.match(text(d), /Still loading/);
  boot(); await flush();
  assert.equal(d.getElementById('page-shell'), null);
  await w.happyDOM.close();
});

test('game page: a script that never arrives says so and offers a way out', dom, async () => {
  const { w, d } = shell('game.html?demo#wartles');
  const s = d.createElement('script');
  Object.defineProperty(s, 'src', { value: 'https://example.test/assets/game-x.js' });
  const e = new w.Event('error'); Object.defineProperty(e, 'target', { value: s });
  w.dispatchEvent(e);
  assert.match(text(d), /didn't download/);
  assert.ok(d.getElementById('page-shell').classList.contains('stuck'));
  assert.equal(d.querySelector('#page-shell-ways').lastElementChild.getAttribute('href'), 'wartles/');
  await w.happyDOM.close();
});

test('game page: no WebGL reads out the game\'s own card, with a way back, and no second message', dom, async () => {
  const { w, d, flush, boot, timers } = shell('game.html');
  boot(); d.body.insertAdjacentHTML('beforeend', '<div class="gfxmsg glass on"><div class="t">3D graphics are switched off</div></div>');
  await flush();
  const card = d.querySelector('.gfxmsg');
  assert.equal(card.getAttribute('role'), 'alert');
  assert.equal(card.querySelector('a').getAttribute('href'), './');
  const e = new w.Event('error'); e.error = new Error('WebGL 2 is unavailable'); w.dispatchEvent(e);
  timers.filter(([ms]) => ms === 20000).forEach(([, f]) => f());
  assert.equal(d.getElementById('page-shell'), null);
  await w.happyDOM.close();
});

test('game page: an error while starting only speaks up if the splash is still there later', dom, async () => {
  for (const finishes of [true, false]) {
    const { w, d, flush, boot, timers } = shell('game.html');
    boot(); await flush();
    const e = new w.Event('error'); e.error = new Error('boom'); w.dispatchEvent(e);
    if (finishes) { d.getElementById('boot').remove(); await flush(); }
    timers.filter(([ms]) => ms === 20000).forEach(([, f]) => f());
    if (finishes) assert.equal(d.getElementById('page-shell'), null);
    else {
      assert.match(text(d), /hasn't started/);
      d.getElementById('boot').remove(); await flush();
      assert.equal(d.getElementById('page-shell'), null, 'a late start clears the message');
    }
    await w.happyDOM.close();
  }
});
