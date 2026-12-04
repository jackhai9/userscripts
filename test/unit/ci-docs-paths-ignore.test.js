import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const WORKFLOW = new URL('.github/workflows/userscript-tests.yml', ROOT);
const DOCUMENTATION = ['docs/**', 'README.md', 'README.zh-CN.md', 'AGENTS.md', 'CONTRIBUTING.md'];
const CODE_DIRECTORIES = ['test', 'e2e', 'scripts', 'src'];
/**
 * The selector builds Markdown files inside temporary repositories and classifies documentation
 * paths; neither reads this repository's documentation.
 */
const NON_READERS = new Set([
  'test/unit/test-selection.test.js',
  'scripts/test-selection/graph.mjs',
  'test/unit/ci-docs-paths-ignore.test.js',
]);
const DOCUMENTATION_REFERENCE = /(?:^|['"`/])docs\/|README(?:\.zh-CN)?\.md|AGENTS\.md|CONTRIBUTING\.md/;

function pathsIgnore(workflow, event) {
  const block = new RegExp(`\\n  ${event}:\\n(?:    (?!paths-ignore:).*\\n)*    paths-ignore:\\n((?:      - .*\\n)+)`).exec(workflow);
  return block ? [...block[1].matchAll(/- "([^"]+)"/g)].map(match => match[1]) : null;
}

async function codeFiles() {
  const files = [];
  for (const directory of CODE_DIRECTORIES) {
    for (const entry of await readdir(new URL(directory + '/', ROOT), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(?:[cm]?js)$/.test(entry.name)) continue;
      const path = entry.parentPath.slice(new URL(ROOT).pathname.length) + '/' + entry.name;
      if (!path.includes('node_modules/')) files.push(path);
    }
  }
  return files.sort();
}

test('user skips the test workflow only for changes limited to the listed documentation', async () => {
  // Given the checked-in test workflow
  const workflow = await readFile(WORKFLOW, 'utf8');

  // When its pull-request and main-push ignore lists are read
  const lists = { pull_request: pathsIgnore(workflow, 'pull_request'), push: pathsIgnore(workflow, 'push') };

  // Then both events ignore exactly the documentation paths and nothing broader such as every Markdown file
  assert.deepEqual(lists, { pull_request: DOCUMENTATION, push: DOCUMENTATION });
});

test('user keeps documentation out of every test, script and source input', async () => {
  // Given every JavaScript file that tests, scripts or userscript sources can execute
  const files = await codeFiles();

  // When each file is searched for a reference to an ignored documentation path
  const readers = [];
  for (const path of files) {
    if (NON_READERS.has(path)) continue;
    if (DOCUMENTATION_REFERENCE.test(await readFile(new URL(path, ROOT), 'utf8'))) readers.push(path);
  }

  // Then none refers to documentation, so a documentation-only change cannot affect a test
  assert.ok(files.length > 100, `expected the repository code files, found ${files.length}`);
  assert.deepEqual(readers, []);
});
