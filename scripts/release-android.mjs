#!/usr/bin/env node

import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function run(command, options = {}) {
  try {
    return execSync(command, { encoding: 'utf-8', stdio: options.silent ? 'pipe' : 'inherit', ...options });
  } catch {
    if (!options.ignoreError) {
      console.error(`\x1b[31m[ERROR]\x1b[0m Command failed: ${command}`);
      process.exit(1);
    }
    return null;
  }
}

function runSilent(command) {
  try {
    return execSync(command, { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] })?.trim() || '';
  } catch {
    return '';
  }
}

function bumpVersion(current, bumpType) {
  const parts = current.split('.').map((p) => parseInt(p, 10));
  if (parts.length < 3 || parts.some(Number.isNaN)) {
    throw new Error(`Invalid semver "${current}"`);
  }
  let [major, minor, patch] = parts;
  if (bumpType === 'major') { major += 1; minor = 0; patch = 0; }
  else if (bumpType === 'minor') { minor += 1; patch = 0; }
  else { patch += 1; }
  return `${major}.${minor}.${patch}`;
}

async function main() {
  console.log('\n=== Android Release Pipeline (GitHub Actions CI) ===');

  if (runSilent('git status --porcelain').length > 0) {
    console.error('[ERROR] Working tree has uncommitted changes.');
    process.exit(1);
  }

  if (!runSilent('gh auth status') && !runSilent('gh api user')) {
    console.error('[ERROR] Run `gh auth login` first.');
    process.exit(1);
  }

  const pkgPath = resolve(process.cwd(), 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));

  const rawBump = process.argv[2]?.toLowerCase() || 'patch';
  const bumpType = ['patch', 'minor', 'major'].includes(rawBump) ? rawBump : 'patch';
  const oldVersion = pkg.version || '1.0.0';
  const newVersion = bumpVersion(oldVersion, bumpType);
  const tagName = `v${newVersion}`;

  pkg.version = newVersion;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');

  run(`git commit -am "chore(release): ${tagName}"`);
  run(`git tag ${tagName}`);
  run('git push');
  run('git push --tags');

  await new Promise((r) => setTimeout(r, 4000));
  const repoSlug = runSilent('gh repo view --json nameWithOwner -q .nameWithOwner');
  const watchResult = spawnSync('gh', ['run', 'watch'], { stdio: 'inherit' });

  if (watchResult.status !== 0) {
    console.error('[ERROR] Build failed. Inspect with: gh run view --log-failed');
    process.exit(1);
  }

  if (repoSlug) {
    console.log(`\nRelease:  https://github.com/${repoSlug}/releases/tag/${tagName}`);
    console.log(`Manifest: https://github.com/${repoSlug}/releases/latest/download/latest.json`);
    console.log(`APK:      https://github.com/${repoSlug}/releases/latest/download/${pkg.name}-latest.apk\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
