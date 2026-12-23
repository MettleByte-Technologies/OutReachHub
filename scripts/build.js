/**
 * Build & Pre-flight Verification Script
 * Ensures all backend modules, frontend scripts, HTML pages, CSS assets,
 * and database SQL scripts compile and validate cleanly before running or deploying.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.join(__dirname, '..');

function collectJsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectJsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(fullPath);
    }
  }
  return results;
}

function assertExists(relPath) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required file: ${relPath}`);
  }
}

function runBuild() {
  const majorNode = Number(process.versions.node.split('.')[0]);
  if (majorNode < 18) {
    throw new Error(`Node.js >= 18 is required (detected ${process.versions.node})`);
  }

  // 1. Check JS syntax across src/ and public/js/
  const jsFiles = [
    ...collectJsFiles(path.join(rootDir, 'src')),
    ...collectJsFiles(path.join(rootDir, 'public', 'js')),
  ];

  for (const file of jsFiles) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
  console.log(`✅ Verified JavaScript syntax across ${jsFiles.length} file(s)`);

  // 2. Verify required assets & SQL script exist
  const requiredFiles = [
    'public/pages/landing.html',
    'public/pages/login.html',
    'public/pages/home.html',
    'public/pages/index.html',
    'public/pages/linkedin.html',
    'public/pages/tracking.html',
    'public/pages/onboarding.html',
    'public/pages/terms.html',
    'public/pages/privacy.html',
    'public/css/shared.css',
    'public/css/style.css',
    'public/css/linkedin.css',
    'public/css/auth.css',
    'public/js/shared.js',
    'public/js/auth.js',
    'public/js/home.js',
    'public/js/linkedin.js',
    'database/schema_and_seed.txt',
  ];
  requiredFiles.forEach(assertExists);
  console.log(`✅ Verified ${requiredFiles.length} required pages, styles, scripts, and SQL file`);

  // 3. Ensure public signup page is removed and no HTML links point to /register
  if (fs.existsSync(path.join(rootDir, 'public/pages/register.html'))) {
    throw new Error('public/pages/register.html must not exist when signup is hidden');
  }
  const pagesDir = path.join(rootDir, 'public', 'pages');
  for (const file of fs.readdirSync(pagesDir)) {
    if (!file.endsWith('.html')) continue;
    const html = fs.readFileSync(path.join(pagesDir, file), 'utf8');
    if (/href=["']\/register(?:\.html)?["']/i.test(html)) {
      throw new Error(`Found forbidden /register link in public/pages/${file}`);
    }
  }
  console.log('✅ Verified signup page & links are hidden');

  // 4. Verify Express app loads cleanly without import/runtime errors
  process.env.NODE_ENV = 'test';
  const app = require(path.join(rootDir, 'src/server'));
  if (!app || typeof app !== 'function') {
    throw new Error('src/server.js did not export a valid Express app');
  }
  console.log('✅ Verified Express application bundle loads cleanly');
  console.log('🎉 Build succeeded!');
}

try {
  runBuild();
} catch (err) {
  console.error(`❌ Build failed: ${err.message}`);
  process.exit(1);
}
