/**
 * Build & Pre-flight Verification Script
 * Validates @outreach-hub/shared, app/api/dist/, and app/web/dist/
 * after building the monorepo workspace.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const rootDir = path.join(__dirname, '..');

function assertExists(relPath) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required build artifact: ${relPath}`);
  }
}

async function runBuild() {
  const majorNode = Number(process.versions.node.split('.')[0]);
  if (majorNode < 18) {
    throw new Error(`Node.js >= 18 is required (detected ${process.versions.node})`);
  }

  // 1. Ensure legacy directories are removed
  for (const legacyPath of ['src', 'public', 'package-lock.json']) {
    if (fs.existsSync(path.join(rootDir, legacyPath))) {
      throw new Error(`Legacy path still exists: ${legacyPath}`);
    }
  }
  console.log('✅ Verified legacy src/, public/, and package-lock.json are removed');

  // 2. Verify required build outputs across workspace packages
  const requiredArtifacts = [
    'packages/shared/dist/index.js',
    'packages/shared/dist/index.d.ts',
    'app/api/dist/server.js',
    'app/web/dist/index.html',
    'app/web/dist/assets',
    'database/migrations/001_initial_schema.sql',
  ];
  requiredArtifacts.forEach(assertExists);

  const webAssets = fs.readdirSync(path.join(rootDir, 'app/web/dist/assets'));
  if (webAssets.length === 0) {
    throw new Error('app/web/dist/assets is empty');
  }
  console.log(`✅ Verified @outreach-hub/shared, app/api/dist/, and app/web/dist/ (${webAssets.length} asset file(s))`);

  // 3. Verify compiled Express monolith loads cleanly without runtime errors
  process.env.NODE_ENV = 'test';
  const serverUrl = pathToFileURL(path.join(rootDir, 'app/api/dist/server.js')).href;
  const serverMod = await import(serverUrl);
  if (!serverMod.app || typeof serverMod.app !== 'function') {
    throw new Error('app/api/dist/server.js did not export a valid Express app');
  }
  console.log('✅ Verified compiled Express monolith loads cleanly');
  console.log('🎉 Build verification succeeded!');
}

runBuild().catch((err) => {
  console.error(`❌ Build verification failed: ${err.message}`);
  process.exit(1);
});
