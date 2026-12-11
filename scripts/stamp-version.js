// Vercel runs this before it publishes the site. Static files are copied to
// public/, which is this project's output directory. version.json and the
// page get the deploy commit so an open app can tell that a newer build exists.
// Locally, with no commit env, the copy stays on the dev version.
const fs = require('fs');
const path = require('path');
const appVersion = require('../lib/app-version.js');

const root = path.join(__dirname, '..');
const out = path.join(root, 'public');
const sha = String(process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '').trim();
const version = /^[A-Fa-f0-9]{7,40}$/.test(sha) ? sha : 'dev';

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'lib'), { recursive: true });

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
fs.writeFileSync(path.join(out, 'index.html'), appVersion.stampHtml(html, version));
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version: version }) + '\n');

['manifest.json', 'logo.png', 'apple-touch-icon.png'].forEach(name => {
  fs.copyFileSync(path.join(root, name), path.join(out, name));
});
fs.readdirSync(path.join(root, 'lib')).forEach(name => {
  if (name.endsWith('.js')) fs.copyFileSync(path.join(root, 'lib', name), path.join(out, 'lib', name));
});
