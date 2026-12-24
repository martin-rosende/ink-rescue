import { analyzePDF, convertPDF } from './pdf.js';
import { createPageRenderer } from './page.js';
import { preview } from './preview.js';
import { createImporter } from './import.js';

const label = 'Ink Rescue';
const copyPref = source => 'inkRescue.copy.' + source.libraryID + '.' + source.key;
let menu;

function eligible(item) {
  return item?.isPDFAttachment() && !item.deleted && item.libraryID === Zotero.Libraries.userLibraryID;
}

function findCopy(source) {
  const key = Zotero.Prefs.get(copyPref(source));
  if (!key) return;
  const item = Zotero.Items.getByLibraryAndKey(source.libraryID, key);
  if (eligible(item) && item.id !== source.id) return item;
}

// A click on a paper means its PDF, unless there are several to choose from.
function pdfFor(item) {
  if (eligible(item)) return item;
  if (!item?.isRegularItem() || item.deleted) return;
  const pdfs = Zotero.Items.get(item.getAttachments()).filter(eligible);
  const copies = new Set(pdfs.map(pdf => findCopy(pdf)?.id));
  const sources = pdfs.filter(pdf => !copies.has(pdf.id));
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

// One notification for all marks: refreshing the library after each one takes far longer.
async function save(copy, annotations) {
  const notifierQueue = new Zotero.Notifier.Queue();
  try {
    for (const json of annotations) await Zotero.Annotations.saveFromJSON(copy, json, { notifierQueue });
  } finally {
    await Zotero.Notifier.commit(notifierQueue);
  }
}

function showProgress() {
  const progress = new Zotero.ProgressWindow({ closeOnClick: false });
  progress.changeHeadline(label);
  progress.addDescription('Creating your editable copy…');
  progress.show();
  return () => progress.close();
}

const rescue = createImporter({
  findCopy, read, analyze: analyzePDF, convert: convertPDF, attach, save, showProgress,
  async preview(source, report, bytes) {
    const win = Zotero.getMainWindow();
    const pages = createPageRenderer(win, bytes);
    try {
      return await preview(win, source.attachmentFilename, {
        ...report, hasNativeNotes: source.getAnnotations().some(item => !item.annotationIsExternal),
      }, pages.draw);
    } finally { pages.close(); }
  },
  newKey: () => Zotero.DataObjectUtilities.generateKey(),
  remember: (source, copy) => Zotero.Prefs.set(copyPref(source), copy.key),
  trash: copy => Zotero.Items.trashTx(copy.id),
  open: copy => Zotero.Reader.open(copy.id),
});

export function startup({ id }) {
  menu = Zotero.MenuManager.registerMenu({
    menuID: 'ink-rescue-import', pluginID: id, target: 'main/library/item',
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
        try { await rescue(pdf); }
        catch (error) {
          Zotero.logError(error);
          Services.prompt.alert(Zotero.getMainWindow(), label, error.message || 'Could not process this PDF.');
        }
      },
    }],
  });
  if (!menu) throw new Error('Could not register the Ink Rescue menu.');
}

export function shutdown() {
  if (menu) Zotero.MenuManager.unregisterMenu(menu);
  menu = undefined;
}
