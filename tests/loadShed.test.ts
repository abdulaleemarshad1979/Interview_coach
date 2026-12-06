import test from 'node:test';
import assert from 'node:assert/strict';
import { createGate, GateFull } from '../backend/loadShed';

test('gate runs max tasks at once, queues the next, and rejects beyond the queue', async () => {
  const gate = createGate(2, 1);
  let running = 0, peak = 0;
  const release: Array<() => void> = [];
  const task = () => gate(async () => { running++; peak = Math.max(peak, running); await new Promise<void>(r => release.push(r)); running--; });
  const a = task(), b = task(), c = task(); // c waits in the queue
  await new Promise(r => setImmediate(r));
  assert.equal(running, 2);
  await assert.rejects(task(), GateFull); // queue (1) is full
  release.shift()!(); await new Promise(r => setImmediate(r));
  assert.equal(running, 2); // c took the freed slot
  while (release.length) { release.shift()!(); await new Promise(r => setImmediate(r)); }
  await Promise.all([a, b, c]);
  assert.equal(peak, 2); assert.equal(running, 0);
  await gate(async () => {}); // slots are all free again
});
