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

const NAMED = { quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', copy: '\u00a9' };
const cp = (m, n) => (n <= 0x10ffff ? String.fromCodePoint(n) : m);
const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => cp(m, parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => cp(m, parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => (NAMED[n.toLowerCase()] !== undefined ? NAMED[n.toLowerCase()] : m))
    .replace(/&amp;/g, '&');

// A tag, allowing ">" inside quoted attribute values.
const tags = (html, name) => html.match(new RegExp('<' + name + '(?=[\\s/>])(?:"[^"]*"|\'[^\']*\'|[^>"\'])*>', 'gi')) || [];

// Attributes of one tag, read in order so a value never leaks into the next name.
function attrs(tag) {
  const out = {};
  const inner = tag.replace(/^<[^\s>/]+/, '').replace(/\/?>$/, '');
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(inner))) {
    const k = m[1].toLowerCase();
    if (!(k in out)) out[k] = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
  }
  return out;
}
const attr = (tag, name) => {
  const a = attrs(tag);
  return name in a ? a[name] : null;
};

function meta(html, key) {
  for (const t of tags(html, 'meta')) {
    const a = attrs(t);
    const k = a.name || a.property;
    if (k && k.toLowerCase() === key) return decode(a.content || '').trim();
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
  return [full, full.replace(/[\\/]+$/, '') + '.html', path.join(full, 'index.html'), path.join(full, 'index.htm')].some((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

function parseSite(siteUrl) {
  if (!siteUrl) return { origin: '', base: '' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(siteUrl)) siteUrl = 'https://' + siteUrl;
  try {
    const u = new URL(siteUrl);
    return { origin: u.origin.toLowerCase(), base: u.pathname.replace(/\/+$/, '') };
  } catch (e) {
    return { origin: siteUrl.replace(/\/+$/, '').toLowerCase(), base: '' };
  }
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
  const pages = files.filter((f) => /\.html?$/i.test(f));
  if (!pages.length) add('error', '', 'No .html files in ' + root);
  const { origin, base } = parseSite(siteUrl);
  const skip = (u) => ignore.some((i) => u.startsWith(i));
  const titles = new Map();

  if (!fs.existsSync(path.join(root, 'robots.txt'))) add('warning', '', 'robots.txt is missing');
  if (!files.some((f) => /(^|[\\/])sitemap[^\\/]*\.xml$/i.test(f))) add('warning', '', 'No sitemap xml file found');

  for (const file of pages) {
    const rel = path.relative(root, file);
    const url = '/' + rel.split(path.sep).join('/').replace(/(^|\/)index\.html?$/i, '$1').replace(/\.html?$/i, '');
    if (skip(url)) continue;
    const html = fs
      .readFileSync(file, 'utf8')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2')
      .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, '$1$2');
    if (!/<(html|head|body)\b/i.test(html)) continue; // verification files and fragments are not pages
    const bare = !/<title[^>]*>\s*\S/i.test(html) && !/<(h1|a|img|p)[\s>]/i.test(html);
    if (bare) continue; // title-less stubs (search-engine verification files) are not pages
    const noindex = /noindex/i.test(meta(html, 'robots') || '');
    const head = (html.match(/<head\b[\s\S]*?<\/head>/i) || [html])[0];

    const tm = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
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
    const htmlTag = tags(html, 'html')[0];
    if (!htmlTag || attr(htmlTag, 'lang') === null) add('warning', rel, 'html element has no lang attribute');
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
    const srcset = (v) => v && v.trim().split(/,\s+|(?<=\s\d+(?:\.\d+)?[wx]),/).forEach((c) => refs.push(c.trim().split(/\s+/)[0]));
    for (const t of tags(body, 'a')) refs.push(attr(t, 'href'));
    for (const n of ['img', 'source', 'video', 'audio', 'iframe', 'track', 'embed']) {
      for (const t of tags(body, n)) {
        refs.push(attr(t, 'src'));
        srcset(attr(t, 'srcset'));
        if (n === 'video') refs.push(attr(t, 'poster'));
      }
    }
    for (const t of tags(html, 'link')) if (/stylesheet|icon|manifest|preload|modulepreload/i.test(attr(t, 'rel') || '')) refs.push(attr(t, 'href'));
    for (const t of tags(html, 'script')) refs.push(attr(t, 'src'));
    const seen = new Set();
    for (const raw0 of refs) {
      if (!raw0) continue;
      let raw = decode(raw0).trim();
      if (!raw || /^(#|mailto:|tel:|sms:|data:|javascript:|blob:)/i.test(raw)) continue;
      let absolute = false;
      if (origin) {
        const m = raw.match(/^(?:https?:)?\/\/[^/?#]+/i);
        if (m) {
          const host = m[0].replace(/^https?:/i, '');
          const want = origin.replace(/^https?:/i, '');
          if (host.toLowerCase() !== want) continue;
          raw = raw.slice(m[0].length) || '/';
          absolute = true;
        }
      }
      if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw)) continue;
      raw = raw.split('#')[0].split('?')[0];
      if (!raw) continue;
      if (base && raw.startsWith('/')) {
        if (raw === base) raw = '/';
        else if (raw.startsWith(base + '/')) raw = raw.slice(base.length);
        else {
          if (!absolute) add('warning', rel, 'Link outside the base path ' + base + ': ' + raw0);
          continue;
        }
      }
      const dir = url.endsWith('/') ? url : path.posix.dirname(url) + '/';
      const norm = path.posix.normalize(raw.startsWith('/') ? raw : path.posix.join(dir, raw));
      if (seen.has(norm) || skip(norm)) continue;
      seen.add(norm);
      if (!resolves(root, norm)) add('error', rel, 'Broken internal link: ' + raw0);
    }
  }
  return { findings, pages: pages.length };
}

module.exports = { check };
