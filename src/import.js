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

/** Everything between the click and the open copy. The sheet is the only thing the user sees. */
export function createImporter(api) {
  let busy = false;
  return async function rescue(source, win) {
    if (busy) return;
    busy = true;
    let sheet;
    try {
      const existing = api.findCopy(source);
      if (existing) return await api.open(existing, win);

      sheet = api.openSheet(win, source);
      const bytes = await api.read(source);
      // Converting first means the preview is the copy itself, not a promise about it.
      const { bytes: converted, ...report } = await api.convert(bytes);
      if (!await sheet.ready(report, converted) || !report.marks.length) return;
      sheet.working();
      const current = await api.read(source);
      if (current.length !== bytes.length || !current.every((v, i) => v === bytes[i])) {
        throw new Error('The PDF has changed in the meantime. Please try again.');
      }
      const marks = report.marks.map(mark => annotationJSON(mark, report.pages[mark.pageIndex], api.newKey()));
      const copy = await api.attach(source, converted);
      try {
        await api.save(copy, [...marks, ...api.notes(source)]);
        api.remember(source, copy);
      } catch (error) {
        try {
          await api.trash(copy);
        } catch {
          throw new Error('The copy is incomplete. Move it to the trash. Your original file is unchanged.');
        }
        throw error;
      }
      // A failure to open the reader must never discard a finished copy.
      await api.open(copy, win, marks[0].key);
      await sheet.landed();
    } catch (error) {
      if (!sheet) throw error;
      api.logError(error);
      await sheet.fail(error.message);
    } finally {
      sheet?.close();
      busy = false;
    }
  };
}
