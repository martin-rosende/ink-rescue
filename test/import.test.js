import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createImporter } from '../src/import.js';
import { analyzePDF, convertPDF } from '../src/pdf.js';

const sample = new Uint8Array(await readFile(new URL('../output/pdf/field-notes.pdf', import.meta.url)));
const original = { key: 'SOURCE' };
const copy = { key: 'COPY' };

function setup(changes = {}) {
  const events = [];
  const saved = [];
  let existing;
  let key = 0;
  let attached;
  const rescue = createImporter({
    findCopy: () => existing,
    read: () => sample.slice(),
    analyze: analyzePDF,
    convert: convertPDF,
    preview: () => true,
    showProgress: () => {
      events.push('working');
      return () => events.push('done');
    },
    newKey: () => 'mark-' + ++key,
    attach(source, bytes) {
      assert.equal(source, original);
      attached = bytes;
      events.push('attach');
      return copy;
    },
    save(item, notes) {
      assert.equal(item, copy);
      saved.push(...notes);
    },
    remember(source, item) {
      assert.equal(source, original);
      existing = item;
      events.push('remember');
    },
    trash(item) {
      assert.equal(item, copy);
      events.push('trash');
    },
    open(item) {
      assert.equal(item, copy);
      events.push('open');
    },
    ...changes,
  });
  return { run: () => rescue(original), events, saved, attached: () => attached };
}

test('demo sheet becomes four editable notes, with one embedded transparent mark', async () => {
  const { run, events, saved, attached } = setup();
  const before = sample.slice();
  await Promise.all([run(), run()]);
  await run();
  assert.deepEqual(events, ['working', 'attach', 'remember', 'open', 'done', 'open']);
  assert.deepEqual(sample, before);
  assert.equal(saved.length, 4);
  assert.equal(new Set(saved.map(a => a.key)).size, 4);
  assert.equal(saved[1].comment, 'Was the count taken at the same time?');
  assert.equal(saved[1].position.paths.length, 3);
  assert.equal(saved[1].color, '#1754be');
  assert.ok(saved.every(a => a.type === 'ink' && !a.isExternal && a.pageLabel === '1'
    && /^00000\|000000\|\d{5}$/.test(a.sortIndex)));
  const remaining = await analyzePDF(attached());
  assert.deepEqual(remaining.marks, []);
  assert.deepEqual(remaining.skipped, [{ pageIndex: 0, reason: 'transparent ink' }]);
});

test('cancellation and empty results never start conversion', async () => {
  for (const change of [{ preview: () => false }, { analyze: () => ({ marks: [] }) }]) {
    const { run, events } = setup({ ...change, convert: () => assert.fail('Unexpected write') });
    await run();
    assert.deepEqual(events, []);
  }
});

test('a replaced source or a different conversion stops before attachment creation', async () => {
  let reads = 0;
  for (const change of [
    { read: () => ++reads === 1 ? sample : sample.slice(1) },
    { convert: () => ({ marks: [], bytes: sample }) },
  ]) {
    const { run, events } = setup(change);
    await assert.rejects(run, /original PDF changed|differ from the preview/);
    assert.deepEqual(events, ['working', 'done']);
  }
});

test('partial save moves only the new copy to trash and allows retry', async () => {
  let attempt = 0;
  const { run, events } = setup({ save() {
    if (++attempt === 1) throw Error('Save failed');
  } });
  await assert.rejects(run, /Save failed/);
  assert.deepEqual(events, ['working', 'attach', 'trash', 'done']);
  await run();
  assert.deepEqual(events, ['working', 'attach', 'trash', 'done', 'working', 'attach', 'remember', 'open', 'done']);
});

test('cleanup failure reports how to remove the incomplete copy', async () => {
  const { run } = setup({ save: () => { throw Error(); }, trash: () => { throw Error(); } });
  await assert.rejects(run, /Move the incomplete Ink Rescue copy/);
});

test('a reader failure leaves the completed copy available to reopen', async () => {
  const { run, events } = setup({ open: () => { throw Error('Reader unavailable'); } });
  await assert.rejects(run, /Reader unavailable/);
  await assert.rejects(run, /Reader unavailable/);
  assert.deepEqual(events, ['working', 'attach', 'remember', 'done']);
});
