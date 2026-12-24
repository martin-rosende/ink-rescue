import { transform } from './pdf.js';

// The PDF and Zotero use bottom-left coordinates. Sort from the top of each page as displayed.
export function annotationJSON(mark, page, key) {
  const { pageIndex, paths, width } = mark;
  let top = 0;
  for (const path of paths) {
    for (let i = 0; i < path.length; i += 2) top = Math.max(top, transform(page.toView, path[i], path[i + 1])[1]);
  }
  const pad = (n, digits) => String(Math.max(0, Math.floor(n))).padStart(digits, '0');
  return {
    key, type: 'ink', isExternal: false,
    authorName: mark.author || '', comment: mark.comment || '', color: mark.color,
    pageLabel: String(pageIndex + 1),
    sortIndex: pad(pageIndex, 5) + '|000000|' + pad(page.height - top, 5),
    position: { pageIndex, paths, width },
  };
}

export function createImporter(api) {
  const busy = new Set();
  return async function rescue(source) {
    if (busy.has(source.key)) return;
    busy.add(source.key);
    let finished;
    try {
      const existing = api.findCopy(source);
      if (existing) return await api.open(existing);

      const bytes = await api.read(source);
      const report = await api.analyze(bytes);
      if (!await api.preview(source, report, bytes) || !report.marks.length) return;
      finished = api.showProgress();
      const result = await api.convert(bytes);
      if (JSON.stringify(result.marks) !== JSON.stringify(report.marks)) {
        throw new Error('The converted marks differ from the preview. No copy was created.');
      }
      const current = await api.read(source);
      if (current.length !== bytes.length || !current.every((v, i) => v === bytes[i])) {
        throw new Error('The original PDF changed. Preview it again before importing.');
      }
      const annotations = result.marks.map(mark =>
        annotationJSON(mark, report.pages[mark.pageIndex], api.newKey()));
      const copy = await api.attach(source, result.bytes);
      try {
        await api.save(copy, annotations);
        api.remember(source, copy);
      } catch (error) {
        try {
          await api.trash(copy);
        } catch {
          throw new Error('Import failed. Move the incomplete Ink Rescue copy to the trash. Your original is unchanged.');
        }
        throw error;
      }
      // A failure to open the reader must never discard a completed import.
      return await api.open(copy);
    } finally {
      busy.delete(source.key);
      finished?.();
    }
  };
}
