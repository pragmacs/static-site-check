# PRAGMACS Static Site Check

A GitHub Action that checks a **built** static site (Astro, Hugo, Next.js export, plain HTML) before you deploy it.
It has no dependencies and makes no network calls.

**Errors** (fail the step by default): missing `<title>`, broken internal links, images, scripts and stylesheets, an empty build folder.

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

It reads files only: it does not run JavaScript, check external links or test how a page looks. Links built in the browser are not seen.

## Develop

```bash
node --test
```

MIT licence. Made by [PRAGMACS](https://www.pragmacs.com).
