# PRAGMACS Static Site Check

A GitHub Action that checks a **built** static site (Astro, Hugo, Next.js export, plain HTML) before you deploy it.
It has no dependencies and makes no network calls.

**Errors** (fail the step by default): missing `<title>`, broken internal links, images (`src` and `srcset`), media, iframes, scripts and stylesheets, an empty build folder.

**Warnings**: missing or badly sized meta description, missing canonical, Open Graph or `twitter:card` tags, missing `lang` or viewport,
none or several `<h1>`, images without `alt`, duplicate titles, no `robots.txt` or sitemap. Pages with `noindex` skip the canonical and share-card checks.

## Use

```yaml
- run: npm run build
- uses: pragmacs/static-site-check@v1
  with:
    path: dist
    site-url: https://example.com
    fail-on: error        # error (default), warning or never
    ignore: |
      /api/
      /404
```

Findings show as annotations on the run and in the job summary. Outputs: `errors`, `warnings`.

## Limits

Hosting-injected files such as `/_vercel/insights/script.js` or `/cdn-cgi/` links are not in the build folder: add their prefixes to `ignore`.

`ignore` prefixes are matched against the path inside the build folder, after the base path is removed (`/api/`, not `/repo/api/`). Files with no `<html>`, `<head>` or `<body>` tag (search-engine verification files) are skipped. `<base href>` is not honoured. Point `path` at the site folder, not the repository root.

A link to `/b/` is accepted when only `b.html` exists (some hosts serve it, some do not). `og:image` targets are not checked. If the site lives under a path (GitHub Pages project sites), put the full URL in `site-url` and that path is stripped before files are looked up.

It reads files only: it does not run JavaScript, check external links or test how a page looks. Links built in the browser are not seen.

## Develop

```bash
node --test
```

MIT licence. Made by [PRAGMACS](https://www.pragmacs.com).
