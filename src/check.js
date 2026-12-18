'use strict';
const fs = require('fs');
const path = require('path');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const ATTR_VALUE = /\s(NAME)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
function attr(tag, name) {
  const m = tag.match(new RegExp(ATTR_VALUE.source.replace('NAME', name), 'i'));
  if (!m) return null;
  return m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4];
}
const tags = (html, name) => html.match(new RegExp('<' + name + '\\b[^>]*>', 'gi')) || [];
const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, String.fromCharCode(39)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function meta(html, key) {
  for (const t of tags(html, 'meta')) {
    const k = attr(t, 'name') || attr(t, 'property');
    if (k && k.toLowerCase() === key) return decode(attr(t, 'content') || '').trim();
  }
  return null;
}

// Does a URL path (no query or hash) resolve to a file in the built folder?
function resolves(root, urlPath) {
  let p;
  try {
    p = decodeURIComponent(urlPath);
  } catch (e) {
    p = urlPath;
  }
  const full = path.join(root, p);
  if (full !== root && !full.startsWith(root + path.sep)) return false;
  return [full, full + '.html', path.join(full, 'index.html')].some((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

function check({ root, siteUrl = '', ignore = [] }) {
  root = path.resolve(root);
  const findings = [];
  const add = (level, file, msg) => findings.push({ level, file, msg });
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    add('error', '', 'Folder not found: ' + root);
    return { findings, pages: 0 };
  }
  const files = walk(root);
  const pages = files.filter((f) => f.endsWith('.html'));
  if (!pages.length) add('error', '', 'No .html files in ' + root);
  const origin = siteUrl.replace(/\/+$/, '');
  const skip = (u) => ignore.some((i) => u.startsWith(i));
  const titles = new Map();

  if (!fs.existsSync(path.join(root, 'robots.txt'))) add('warning', '', 'robots.txt is missing');
  if (!files.some((f) => /(^|[\\/])sitemap[^\\/]*\.xml$/i.test(f))) add('warning', '', 'No sitemap xml file found');

  for (const file of pages) {
    const rel = path.relative(root, file);
    const url = '/' + rel.split(path.sep).join('/').replace(/index\.html$/, '').replace(/\.html$/, '');
    if (skip(url)) continue;
    const html = fs.readFileSync(file, 'utf8');
    const noindex = /noindex/i.test(meta(html, 'robots') || '');

    const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = decode(tm ? tm[1] : '').trim();
    if (!title) add('error', rel, 'Missing title');
    else {
      if (title.length > 70) add('warning', rel, 'Title is ' + title.length + ' characters (over 70)');
      if (!noindex) {
        if (titles.has(title)) add('warning', rel, 'Same title as ' + titles.get(title));
        else titles.set(title, rel);
      }
    }
    const desc = meta(html, 'description');
    if (!desc) add('warning', rel, 'Missing meta description');
    else if (desc.length < 50 || desc.length > 170) add('warning', rel, 'Meta description is ' + desc.length + ' characters (aim for 50 to 170)');
    if (!/<html\b[^>]*\slang\s*=/i.test(html)) add('warning', rel, 'html element has no lang attribute');
    if (!meta(html, 'viewport')) add('warning', rel, 'Missing viewport meta tag');

    if (!noindex) {
      if (!tags(html, 'link').some((t) => (attr(t, 'rel') || '').toLowerCase() === 'canonical')) add('warning', rel, 'Missing canonical link');
      for (const k of ['og:title', 'og:description', 'og:image']) if (!meta(html, k)) add('warning', rel, 'Missing ' + k);
      if (!meta(html, 'twitter:card')) add('warning', rel, 'Missing twitter:card');
    }

    const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    const h1 = (body.match(/<h1\b/gi) || []).length;
    if (h1 === 0) add('warning', rel, 'No h1');
    if (h1 > 1) add('warning', rel, h1 + ' h1 elements (use one)');
    for (const t of tags(body, 'img')) if (attr(t, 'alt') === null) add('warning', rel, 'img without alt: ' + (attr(t, 'src') || '').slice(0, 80));

    const refs = [];
    for (const t of tags(body, 'a')) refs.push(attr(t, 'href'));
    for (const t of tags(body, 'img')) refs.push(attr(t, 'src'));
    for (const t of tags(html, 'link')) if (/stylesheet|icon|manifest/i.test(attr(t, 'rel') || '')) refs.push(attr(t, 'href'));
    for (const t of tags(html, 'script')) refs.push(attr(t, 'src'));
    const seen = new Set();
    for (const raw0 of refs) {
      if (!raw0) continue;
      let raw = decode(raw0).trim();
      if (!raw || /^(#|mailto:|tel:|sms:|data:|javascript:|blob:)/i.test(raw)) continue;
      if (origin && raw.startsWith(origin)) raw = raw.slice(origin.length) || '/';
      if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw)) continue;
      raw = raw.split('#')[0].split('?')[0];
      if (!raw) continue;
      const base = url.endsWith('/') ? url : path.posix.dirname(url) + '/';
      const norm = path.posix.normalize(raw.startsWith('/') ? raw : path.posix.join(base, raw));
      if (seen.has(norm) || skip(norm)) continue;
      seen.add(norm);
      if (!resolves(root, norm)) add('error', rel, 'Broken internal link: ' + raw0);
    }
  }
  return { findings, pages: pages.length };
}

module.exports = { check };
