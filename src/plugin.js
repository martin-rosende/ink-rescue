import { convertPDF } from './pdf.js';
import { createPageRenderer } from './page.js';
import { openSheet } from './sheet.js';
import { openIntro } from './intro.js';
import { createImporter } from './import.js';
import { registerReaderPill } from './pill.js';

const INTRO_PREF = 'inkRescue.intro';
const copyPref = source => 'inkRescue.copy.' + source.libraryID + '.' + source.key;
const isCopyPref = copy => 'inkRescue.isCopy.' + copy.libraryID + '.' + copy.key;

let menu;
let pill;
let rootURI;
let introRunning = false;

function eligible(item) {
  return item?.isPDFAttachment() && !item.deleted && item.libraryID === Zotero.Libraries.userLibraryID;
}

function findCopy(source) {
  const key = Zotero.Prefs.get(copyPref(source));
  if (!key) return;
  const item = Zotero.Items.getByLibraryAndKey(source.libraryID, key);
  if (eligible(item) && item.id !== source.id) return item;
}

function isCopy(item) {
  return Boolean(item && Zotero.Prefs.get(isCopyPref(item)));
}

// A click on a paper means its PDF, unless there are several to choose from.
function pdfFor(item) {
  if (eligible(item)) return item;
  if (!item?.isRegularItem() || item.deleted) return;
  const pdfs = Zotero.Items.get(item.getAttachments()).filter(eligible);
  const copies = new Set(pdfs.map(pdf => findCopy(pdf)?.id));
  const sources = pdfs.filter(pdf => !copies.has(pdf.id) && !isCopy(pdf));
  if (sources.length === 1) return sources[0];
}

async function read(source) {
  if (!eligible(source)) throw new Error('Choose a PDF in My Library.');
  const path = await source.getFilePathAsync();
  if (!path) throw new Error('Download this PDF in Zotero first, then try again.');
  if ((await IOUtils.stat(path)).size > 50 * 1024 * 1024) {
    throw new Error('Choose a PDF smaller than 50 MB for this preview.');
  }
  return new Uint8Array(await IOUtils.read(path));
}

async function attach(source, bytes) {
  const dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir, 'ink-rescue', 0o700);
  try {
    const file = PathUtils.join(dir, 'Ink Rescue.pdf');
    await IOUtils.write(file, bytes);
    return await Zotero.Attachments.importFromFile({
      file, libraryID: source.libraryID, contentType: 'application/pdf',
      title: (source.getField('title') || 'PDF') + ' — Ink Rescue',
      ...(source.parentID ? { parentItemID: source.parentID } : { collections: source.getCollections() }),
      saveOptions: { skipSelect: true },
    });
  } finally {
    try { await IOUtils.remove(dir, { recursive: true }); }
    catch (error) { Zotero.logError(error); }
  }
}

// Copy native Zotero highlights, underlines, notes, and ink into the rescued copy with fresh keys.
function nativeNotes(source) {
  return source.getAnnotations()
    .filter(item => !item.deleted && !item.annotationIsExternal && item.annotationType !== 'image')
    .map((item) => {
      const json = Zotero.Annotations.toJSONSync(item);
      return { ...json, key: Zotero.DataObjectUtilities.generateKey(), isExternal: false };
    });
}

// One notification for all marks: refreshing the library after each one takes far longer.
async function save(copy, annotations) {
  const notifierQueue = new Zotero.Notifier.Queue();
  try {
    for (const json of annotations) await Zotero.Annotations.saveFromJSON(copy, json, { notifierQueue });
  } finally {
    await Zotero.Notifier.commit(notifierQueue);
  }
}

async function loadSampleBytes() {
  const response = await fetch(rootURI + 'sample.pdf');
  return new Uint8Array(await response.arrayBuffer());
}

async function importSample(bytes) {
  const dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir, 'ink-rescue-sample', 0o700);
  try {
    const file = PathUtils.join(dir, 'Notes from the field.pdf');
    await IOUtils.write(file, bytes);
    return await Zotero.Attachments.importFromFile({
      file, libraryID: Zotero.Libraries.userLibraryID, contentType: 'application/pdf',
      title: 'Notes from the field',
    });
  } finally {
    try { await IOUtils.remove(dir, { recursive: true }); }
    catch (error) { Zotero.logError(error); }
  }
}

const rescue = createImporter({
  findCopy,
  read,
  convert: convertPDF,
  notes: nativeNotes,
  openSheet(win, source) {
    const sheet = openSheet(win);
    let pages;
    return {
      ready(report, converted) {
        pages = createPageRenderer(win, converted);
        const linked = source.attachmentLinkMode === Zotero.Attachments.LINK_MODE_LINKED_FILE;
        return sheet.ready({ ...report, linked }, pages.draw);
      },
      working: () => sheet.working(),
      landed: () => sheet.landed(),
      fail: message => sheet.fail(message),
      async close() {
        await sheet.close();
        pages?.close();
      },
    };
  },
  newKey: () => Zotero.DataObjectUtilities.generateKey(),
  attach,
  save,
  remember(source, copy) {
    Zotero.Prefs.set(copyPref(source), copy.key);
    Zotero.Prefs.set(isCopyPref(copy), true);
  },
  trash: copy => Zotero.Items.trashTx(copy.id),
  async open(copy) {
    pill?.markDone(copy);
    await Zotero.Reader.open(copy.id);
    pill?.inspectAll();
  },
  logError: error => Zotero.logError(error),
});

async function maybeShowIntro(win) {
  if (!win || introRunning || Zotero.Prefs.get(INTRO_PREF)) return;
  introRunning = true;
  let pages;
  try {
    await Zotero.Schema.schemaUpdatePromise;
    await new Promise(resolve => win.setTimeout(resolve, 700));
    if (Zotero.Prefs.get(INTRO_PREF)) return;
    const bytes = await loadSampleBytes();
    const report = await convertPDF(bytes);
    pages = createPageRenderer(win, report.bytes);
    const choice = await openIntro(win, { report, drawPage: pages.draw });
    if (win.closed) return;
    Zotero.Prefs.set(INTRO_PREF, true);
    if (choice === 'sample') {
      const sampleItem = await importSample(bytes);
      await rescue(sampleItem, win);
    }
  } catch (error) {
    Zotero.logError(error);
  } finally {
    pages?.close();
    introRunning = false;
  }
}

export function startup(data) {
  rootURI = data.rootURI;
  menu = Zotero.MenuManager.registerMenu({
    menuID: 'ink-rescue-import', pluginID: data.id, target: 'main/library/item',
    menus: [{
      menuType: 'menuitem',
      onShowing(_event, ctx) {
        const pdf = ctx.items.length === 1 && pdfFor(ctx.items[0]);
        ctx.setVisible(Boolean(pdf));
        ctx.menuElem.setAttribute('label', pdf && findCopy(pdf) ? 'Open Ink Rescue copy' : 'Rescue handwriting…');
      },
      async onCommand(_event, { items }) {
        const pdf = items.length === 1 && pdfFor(items[0]);
        if (!pdf) return;
        const win = Zotero.getMainWindow();
        try { await rescue(pdf, win); }
        catch (error) {
          Zotero.logError(error);
          Services.prompt.alert(win, 'Ink Rescue', error.message || 'Could not process this PDF.');
        }
      },
    }],
  });
  if (!menu) throw new Error('Could not register the Ink Rescue menu.');

  pill = registerReaderPill({
    pluginID: data.id,
    getItem: id => Zotero.Items.get(id),
    hasCopy: item => Boolean(findCopy(item)),
    isCopy,
    onRescue: (item, win) => rescue(item, win).catch(error => Zotero.logError(error)),
  });
  pill.inspectAll();
  maybeShowIntro(Zotero.getMainWindow());
}

export function onMainWindowLoad({ window }) {
  maybeShowIntro(window);
  pill?.inspectAll();
}

export function shutdown() {
  if (menu) Zotero.MenuManager.unregisterMenu(menu);
  menu = undefined;
  pill?.destroy();
  pill = undefined;
}
