'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { check } = require('../src/check');

test('finds broken link, missing alt, duplicate h1, missing meta', () => {
  const { findings, pages } = check({ root: path.join(__dirname, 'site') });
  assert.strictEqual(pages, 2);
  const msgs = findings.map((f) => f.level + ':' + f.file + ':' + f.msg);
  assert.ok(msgs.some((m) => m.includes('error:index.html:Broken internal link: /missing')));
  assert.ok(!msgs.some((m) => m.includes('Broken internal link: /about')));
  assert.ok(!msgs.some((m) => m.includes('Broken internal link: about/')));
  assert.ok(msgs.some((m) => m.includes('index.html:2 h1 elements')));
  assert.ok(msgs.some((m) => m.includes('index.html:img without alt')));
  assert.ok(msgs.some((m) => m.includes('index.html:Missing meta description')));
  assert.ok(!msgs.some((m) => m.includes('about/index.html:Missing')));
});

test('ignore prefix skips a path', () => {
  const { findings } = check({ root: path.join(__dirname, 'site'), ignore: ['/missing'] });
  assert.ok(!findings.some((f) => f.msg.includes('/missing')));
});

test('absolute links to site-url count as internal', () => {
  const { findings } = check({ root: path.join(__dirname, 'site'), siteUrl: 'https://e.com' });
  assert.ok(!findings.some((f) => f.msg.includes('e.com')));
});

test('missing folder is an error', () => {
  assert.strictEqual(check({ root: '/nonexistent-x' }).findings[0].level, 'error');
});

const fs = require('fs');
const os = require('os');
function tmpSite(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ssc-'));
  for (const [n, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true });
    fs.writeFileSync(path.join(d, n), c);
  }
  return d;
}
const page = (b) => '<!doctype html><html lang="en"><head><title>T</title></head><body><h1>x</h1>' + b + '</body></html>';

test('base path from site-url is stripped', () => {
  const d = tmpSite({ 'index.html': page('<a href="/repo/about/">a</a>'), 'about/index.html': page('') });
  assert.ok(!check({ root: d, siteUrl: 'https://u.github.io/repo/' }).findings.some((f) => f.level === 'error'));
  fs.rmSync(d, { recursive: true });
});

test('a look-alike host is not internal', () => {
  const d = tmpSite({ 'index.html': page('<a href="https://e.com.evil.net/x">a</a>') });
  assert.ok(!check({ root: d, siteUrl: 'https://e.com' }).findings.some((f) => f.level === 'error'));
  fs.rmSync(d, { recursive: true });
});

test('comments and attribute lookalikes are ignored', () => {
  const d = tmpSite({ 'index.html': page('<!-- <a href="/old"> --><a title="see href=zz" href="/">h</a><img alt="" src="/i.png">'), 'i.png': 'x' });
  assert.deepStrictEqual(check({ root: d }).findings.filter((f) => f.level === 'error'), []);
  fs.rmSync(d, { recursive: true });
});

test('srcset and missing media are checked', () => {
  const d = tmpSite({ 'index.html': page('<img alt="" src="/a.png" srcset="/a.png 1x, /b.png 2x">'), 'a.png': 'x' });
  const e = check({ root: d }).findings.filter((f) => f.level === 'error');
  assert.strictEqual(e.length, 1);
  assert.ok(e[0].msg.includes('/b.png'));
  fs.rmSync(d, { recursive: true });
});

test('huge entity does not crash', () => {
  const d = tmpSite({ 'index.html': page('<a href="/&#x110000;">a</a>').replace('<title>T', '<title>&#99999999;') });
  assert.doesNotThrow(() => check({ root: d }));
  fs.rmSync(d, { recursive: true });
});

test('srcset commas inside urls are kept', () => {
  const d = tmpSite({ 'index.html': page('<img alt="" srcset="https://c.io/w_1,h_1/a.jpg 1x, /img/w_1,h_1/a.png 2x">'), 'img/w_1,h_1/a.png': 'x' });
  assert.deepStrictEqual(check({ root: d }).findings.filter((f) => f.level === 'error'), []);
  fs.rmSync(d, { recursive: true });
});

test('trailing slash link finds b.html', () => {
  const d = tmpSite({ 'index.html': page('<a href="/b/">b</a>'), 'b.html': page('') });
  assert.deepStrictEqual(check({ root: d }).findings.filter((f) => f.level === 'error'), []);
  fs.rmSync(d, { recursive: true });
});

test('strings inside scripts are not read as tags', () => {
  const d = tmpSite({ 'index.html': page("<script>document.write('<script src=\"/js/x.js\"><\\/script><meta name=\"robots\" content=\"noindex\">')</script>") });
  const f = check({ root: d }).findings;
  assert.ok(!f.some((x) => x.level === 'error'));
  assert.ok(f.some((x) => x.msg === 'Missing canonical link'));
  fs.rmSync(d, { recursive: true });
});

test('site-url without scheme still matches', () => {
  const d = tmpSite({ 'index.html': page('<a href="https://example.com/missing">m</a>') });
  assert.ok(check({ root: d, siteUrl: 'example.com' }).findings.some((x) => x.msg.includes('/missing')));
  fs.rmSync(d, { recursive: true });
});

test('link outside the base path warns', () => {
  const d = tmpSite({ 'index.html': page('<a href="/about/">a</a>'), 'about/index.html': page('') });
  assert.ok(check({ root: d, siteUrl: 'https://u.github.io/repo' }).findings.some((x) => x.msg.startsWith('Link outside the base path')));
  fs.rmSync(d, { recursive: true });
});

test('absolute link outside the base path is not an error', () => {
  const d = tmpSite({ 'index.html': page('<a href="https://u.github.io/other/">o</a><a href="/about/">a</a>'), 'about/index.html': page('') });
  const f = check({ root: d, siteUrl: 'https://u.github.io/repo' }).findings;
  assert.ok(!f.some((x) => x.level === 'error'));
  assert.strictEqual(f.filter((x) => x.msg.startsWith('Link outside')).length, 1);
  fs.rmSync(d, { recursive: true });
});

test('verification file without html tags is skipped', () => {
  const d = tmpSite({ 'google1234.html': 'google-site-verification: google1234.html', 'index.html': page('') });
  assert.ok(!check({ root: d }).findings.some((x) => x.file === 'google1234.html'));
  fs.rmSync(d, { recursive: true });
});

test('yandex-style verification file is skipped, custom elements are not tags', () => {
  const d = tmpSite({
    'yandex_abc.html': '<html><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"></head><body>Verification: abc123</body></html>',
    'index.html': page('<video-js poster="p.png"></video-js><a-entity href="foo"></a-entity>'),
  });
  assert.deepStrictEqual(check({ root: d }).findings.filter((x) => x.level === 'error'), []);
  fs.rmSync(d, { recursive: true });
});
