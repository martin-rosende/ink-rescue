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
    convert: convertPDF,
    openSheet: () => ({
      ready: report => changes.answer ?? report.marks.length > 0,
      working: () => events.push('working'),
      landed: () => events.push('landed'),
      fail: message => events.push('fail: ' + message),
      close: () => events.push('close'),
    }),
    newKey: () => 'mark-' + ++key,
    notes: () => [{ key: 'note', type: 'highlight' }],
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
    open(item, win, first) {
      assert.equal(item, copy);
      events.push('open ' + first);
    },
    logError() {},
    ...changes,
  });
  return { run: () => rescue(original), events, saved, attached: () => attached };
}

test('demo sheet becomes four editable marks, with one highlighter stroke left in the PDF', async () => {
  const { run, events, saved, attached } = setup();
  const before = sample.slice();
  await Promise.all([run(), run()]);
  await run();
  assert.deepEqual(events, ['working', 'attach', 'remember', 'open mark-1', 'landed', 'close', 'open undefined']);
  assert.deepEqual(sample, before);
  assert.equal(saved.length, 5);
  assert.equal(new Set(saved.map(a => a.key)).size, 5);
  assert.equal(saved[1].comment, 'Was the count taken at the same time?');
  assert.equal(saved[1].position.paths.length, 3);
  assert.equal(saved[1].color, '#1754be');
  assert.ok(saved.slice(0, 4).every(a => a.type === 'ink' && !a.isExternal && a.pageLabel === '1'
    && /^00000\|000000\|\d{5}$/.test(a.sortIndex)));
  assert.equal(saved[4].type, 'highlight');
  const remaining = await analyzePDF(attached());
  assert.deepEqual(remaining.marks, []);
  assert.deepEqual(remaining.skipped, [{ pageIndex: 0, reason: 'transparent ink' }]);
});

test('closing the sheet or finding nothing never writes', async () => {
  for (const change of [{ answer: false }, { answer: true, convert: () => ({ marks: [], pages: [], bytes: sample }) }]) {
    const { run, events } = setup(change);
    await run();
    assert.deepEqual(events, ['close']);
  }
});

test('the sheet explains a file that cannot be used', async () => {
  const { run, events } = setup({ read: () => new Uint8Array([1, 2, 3]) });
  await run();
  assert.deepEqual(events, ['fail: This PDF could not be read. It may be damaged.', 'close']);
});

test('a source replaced during the preview stops before a copy exists', async () => {
  let reads = 0;
  const { run, events } = setup({ read: () => ++reads === 1 ? sample : sample.slice(1) });
  await run();
  assert.deepEqual(events, ['working', 'fail: The PDF has changed in the meantime. Please try again.', 'close']);
});

test('a partial save moves only the new copy to the trash and allows a retry', async () => {
  let attempt = 0;
  const { run, events } = setup({ save() {
    if (++attempt === 1) throw Error('Save failed');
  } });
  await run();
  assert.deepEqual(events.splice(0), ['working', 'attach', 'trash', 'fail: Save failed', 'close']);
  await run();
  assert.deepEqual(events, ['working', 'attach', 'remember', 'open mark-5', 'landed', 'close']);
});

test('a cleanup failure says how to remove the incomplete copy', async () => {
  const { run, events } = setup({ save: () => { throw Error(); }, trash: () => { throw Error(); } });
  await run();
  assert.match(events.at(-2), /Move it to the trash/);
});

test('a reader failure leaves the finished copy available to open again', async () => {
  const { run, events } = setup({ open: () => { throw Error('Reader unavailable'); } });
  await run();
  await assert.rejects(run, /Reader unavailable/);
  assert.deepEqual(events, ['working', 'attach', 'remember', 'fail: Reader unavailable', 'close']);
});
