# Ink Rescue

Turn pen marks from other PDF editors into editable annotations in Zotero 11. Preview the handwriting, create a working copy, then change a color or erase a mark in Zotero. The original attachment stays untouched.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/preview-dark.png">
  <img src="docs/preview.png" alt="Four editable marks on the practice sheet. The yellow highlighter stays in the PDF.">
</picture>

## Try the local alpha

1. In Zotero 11, open **Tools → Plugins**. Use the gear menu to choose **Install Plugin From File…** and select `dist/ink-rescue-0.4.1.xpi`. If you only have the source, build the package below.
2. In the [interactive introduction](docs/intro.png), click **Make editable** and try changing a color or erasing a mark. **Next → Try a sample** adds the practice PDF to My Library. **Skip** leaves the library alone.
3. For your own PDF, open it in My Library and click **Make editable** when the reader detects handwriting. You can also right-click the attachment or a paper with one PDF and choose **Rescue handwriting…**.
4. Click a spot to zoom, or press **Z** to zoom around the ink. **+** zooms in and **−** returns to the full page. Use the left and right arrows to visit pages with editable ink. Choose **Make editable copy** to open the result. The [practice sheet](output/pdf/field-notes.pdf) has four editable marks and one yellow highlighter stroke that stays embedded.
5. Reopen the copy with **Open Ink Rescue copy** on the original. To undo, move only the attachment ending in **— Ink Rescue** to Zotero's trash. You can then import the original again.

The link between attachments is local to this Zotero profile. If the original changes after import, the existing copy keeps your edits. It does not update automatically.

## What gets copied

Ink Rescue looks for separate PDF ink annotations drawn with one solid, opaque pen. It copies what the page shows: the curve, color and width of the drawing, even when the editor stored other values next to it. Without a drawing it uses the stored points. Some tablet apps fill the outline of a line instead of drawing the line. Ink Rescue accepts those when the outline closely follows the stored points, and measures the width from the outline. If part of such a line was erased, the gap stays. It removes the converted entries from the copy's page annotation lists and saves the corresponding paths as native Zotero ink. This prevents double drawing. Removing a mark is **not redaction**. Underlying PDF objects may still exist.

- Highlighter, transparent, locked and linked marks stay embedded. So does white ink, which people use to cover mistakes.
- Zotero has one width per mark. Lines drawn with pen pressure become even, with the typical width of the original. The preview flags this change.
- Files that still contain deleted parts under a reused number are refused. A copy could bring back what the author removed.
- Zotero draws its own ink on top. A recovered mark that was under a stamp or text box will now cover it.
- A very long mark becomes several annotations, because Zotero cannot sync it in one piece.
- In GoodNotes, export as PDF with the **Editable** format. The **Flattened** format and normal Samsung Notes exports draw the handwriting into the page.
- Scans and flattened handwriting have no separate paths to import. Ink Rescue does not perform OCR. It rejects encrypted and detected digitally signed files. It cannot tell a handwritten signature from ordinary pen strokes.
- Native Zotero notes, highlights, underlines and ink are duplicated on the copy. Image annotations stay with the original. The preview shows the PDF and recovered ink before native Zotero annotations are added. Embedded ink comments are copied into Zotero. In testing, Zotero 11's PDF export omitted those comments even though the marks were visible. Keep the original.
- This build handles **one local PDF up to 50 MiB in My Library**. Group libraries and batch imports are out of scope. Use trusted PDFs. Large or complex files may temporarily slow Zotero.

The plugin processes the file locally. It creates a temporary file during import and removes it afterward. The new attachment and annotations follow your existing Zotero sync settings, even if the original was a linked file. This alpha has no update service. Zotero requires an update URL, so the manifest uses a reserved `.invalid` address.

## Build and test

Use Node.js 24 and npm. From the project directory, run

```sh
npm ci
npm test
npm run build
```

The build produces a self-contained XPI with dependency notices. No Node installation is needed to use it in Zotero.

[Desktop test notes](docs/testing.md) cover restart, editing, export, and undo. Only Zotero 11.0 on macOS has been tested. Public files cover ink saved by GoodNotes, Foxit, PDF Expert, Drawboard PDF, iOS, Acrobat, macOS Preview, Edge, Firefox and Okular. PDF Annotator and Samsung Notes save handwriting as part of the page, so there is nothing to recover. No file known to come from Xodo has been tested. Ink from a demo by Apryse, the company whose software Xodo uses, does convert.

## License

[MIT](LICENSE). The tests include [two](https://github.com/mozilla/pdf.js/blob/7e02c772508183106897ef12ed7e0c2fff9b4000/test/pdfs/inks_basic.pdf) [files](https://github.com/mozilla/pdf.js/blob/1086b4080466e160a1fe77fbc40b20575b061c3b/test/pdfs/inks.pdf) from Mozilla's PDF.js, distributed under the [Apache License 2.0](docs/PDFJS-LICENSE). They are excluded from the plugin.
