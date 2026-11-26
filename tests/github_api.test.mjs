import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBinaryFile,
  detectLanguage,
  GitHubService
} from '../js/github_api.js';

test('isBinaryFile filters binary assets and preserves source files', () => {
  assert.equal(isBinaryFile('logo.png'), true);
  assert.equal(isBinaryFile('archive.WAR'), true);
  assert.equal(isBinaryFile('MainActivity.java'), false);
  assert.equal(isBinaryFile('README.md'), false);
  assert.equal(isBinaryFile('Dockerfile'), false);
});

test('detectLanguage maps common extensions and special filenames', () => {
  assert.equal(detectLanguage('Dockerfile').name, 'Dockerfile');
  assert.equal(detectLanguage('app.js').name, 'JavaScript');
  assert.equal(detectLanguage('build.gradle').name, 'Kotlin / Gradle');
  assert.equal(detectLanguage('schema.sql').name, 'SQL');
  assert.equal(detectLanguage('unknown.xyz').name, 'Other Code');
});

test('processTreeData aggregates languages, folders, and top files accurately', () => {
  const service = new GitHubService();
  const tree = [
    { type: 'tree', path: 'src' },
    { type: 'blob', path: 'src/app.js', size: 3500 },
    { type: 'blob', path: 'src/styles.css', size: 1750 },
    { type: 'blob', path: 'README.md', size: 700 },
    { type: 'blob', path: 'assets/banner.png', size: 99999 }
  ];

  const data = service.processTreeData('sadmandied/git-pie', { default_branch: 'main' }, tree, []);

  assert.equal(data.totalFiles, 3);
  assert.equal(data.totalLoc, 100 + 50 + 20);
  assert.equal(data.slices[0].lang.name, 'JavaScript');
  assert.equal(data.folderSlices[0].lang.name, 'src');
  assert.equal(data.fileSlices[0].lang.name, 'app.js');
  assert.equal(data.files[0].url, 'https://github.com/sadmandied/git-pie/blob/main/src/app.js');

  const totalPct = data.slices.reduce((sum, s) => sum + s.percentage, 0);
  assert.ok(Math.abs(totalPct - 1) < 1e-9);
});

test('fetchRepository surfaces clear error on invalid slug or 404 and falls back on 429', async () => {
  const service = new GitHubService();
  await assert.rejects(
    () => service.fetchRepository('invalid-slug'),
    /owner\/repo/
  );

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: false, status: 404 });
    await assert.rejects(
      () => service.fetchRepository('sadmandied/does-not-exist'),
      /not found/i
    );

    globalThis.fetch = async () => ({ ok: false, status: 429 });
    const fallback = await service.fetchRepository('sadmandied/git-pie');
    assert.equal(fallback.isFallback, true);
    assert.equal(fallback.fallbackReason, 'rate-limit');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
