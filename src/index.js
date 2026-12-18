'use strict';
const fs = require('fs');
const { check } = require('./check');

const input = (n, d = '') => (process.env['INPUT_' + n.toUpperCase().split(' ').join('_')] || d).trim();
const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

const failOn = input('fail-on', 'error');
const { findings, pages } = check({
  root: input('path', 'dist'),
  siteUrl: input('site-url'),
  ignore: input('ignore').split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
});
const errors = findings.filter((f) => f.level === 'error');
const warnings = findings.filter((f) => f.level === 'warning');

for (const f of findings) {
  const file = f.file ? ' file=' + esc(f.file) : '';
  console.log('::' + f.level + file + '::' + esc(f.msg));
}
console.log('Checked ' + pages + ' page(s): ' + errors.length + ' error(s), ' + warnings.length + ' warning(s).');

if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'errors=' + errors.length + '\nwarnings=' + warnings.length + '\n');
if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = findings.slice(0, 200).map((f) => '| ' + f.level + ' | ' + (f.file || '-') + ' | ' + f.msg.split('|').join('\\|') + ' |').join('\n');
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    '### Static site check\n\n' + pages + ' page(s): **' + errors.length + '** error(s), **' + warnings.length + '** warning(s).\n\n' +
      (findings.length ? '| Level | Page | Finding |\n|---|---|---|\n' + rows + '\n' : 'Nothing to fix.\n')
  );
}
if (failOn === 'warning' && (errors.length || warnings.length)) process.exit(1);
if (failOn !== 'never' && errors.length) process.exit(1);
