// Vercel runs this before it publishes the static files. It writes version.json
// from the deploy commit and stamps that same id into index.html so the page
// knows which version it loaded. Locally, with no commit env, nothing changes.
const fs = require('fs');
const path = require('path');
const appVersion = require('../lib/app-version.js');

const root = path.join(__dirname, '..');
const sha = String(process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '').trim();
const version = /^[A-Fa-f0-9]{7,40}$/.test(sha) ? sha : 'dev';

fs.writeFileSync(path.join(root, 'version.json'), JSON.stringify({ version: version }) + '\n');

if (version !== 'dev') {
  const htmlPath = path.join(root, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  fs.writeFileSync(htmlPath, appVersion.stampHtml(html, version));
}
