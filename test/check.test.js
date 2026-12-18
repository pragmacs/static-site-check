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
