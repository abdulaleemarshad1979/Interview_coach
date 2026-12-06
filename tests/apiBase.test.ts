import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Split deploy: any second copy of getApiUrl drops VITE_API_BASE_URL and sends requests to the Vercel origin (404).
test('src has a single getApiUrl (src/lib/api.ts)', () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${dir}/${entry.name}`] : []);
  const definitions = walk('src').filter(file => /function getApiUrl\b|const getApiUrl\b/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(definitions, ['src/lib/api.ts']);
});
