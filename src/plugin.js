import { analyzePDF, convertPDF } from './pdf.js';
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

const rescue = createImporter({
  findCopy, read, analyze: analyzePDF, convert: convertPDF, attach,
  preview: (source, report) => preview(Zotero.getMainWindow(), source.attachmentFilename, {
    ...report, hasNativeNotes: source.getAnnotations().some(item => !item.annotationIsExternal),
  }),
  newKey: () => Zotero.DataObjectUtilities.generateKey(),
  save: (copy, json) => Zotero.Annotations.saveFromJSON(copy, json),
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
        const [item] = ctx.items;
        const show = ctx.items.length === 1 && eligible(item);
        ctx.setVisible(show);
        ctx.menuElem.setAttribute('label', show && findCopy(item) ? 'Open Ink Rescue copy' : 'Rescue handwriting…');
      },
      async onCommand(_event, { items }) {
        if (items.length !== 1 || !eligible(items[0])) return;
        try { await rescue(items[0]); }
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
