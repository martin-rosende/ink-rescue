# Ink Rescue

Turn pen marks from other PDF editors into editable annotations in Zotero 11. Preview the handwriting, create a working copy, then change a color or erase a mark in Zotero. The original attachment stays untouched.

![The preview shows the page with its four editable marks highlighted, their comments, and one transparent stroke that stays in the PDF.](docs/preview.png)

## Try the local alpha

1. In Zotero 11, open **Tools → Plugins**. Use the gear menu to choose **Install Plugin From File…** and select `dist/ink-rescue-0.3.0.xpi`. If you only have the source, build the package below.
2. Drag [field-notes.pdf](output/pdf/field-notes.pdf) into **My Library**. Right-click it and choose **Rescue handwriting…**. You can also right-click a paper that has a single PDF.
3. The preview fades the page so the marks you can edit stand out. **Zoom to ink** shows them larger. Turn off **Highlight ink** to see the page as it is. On longer documents, use the arrow keys or the list of pages with ink.
4. Choose **Create editable copy**. On the sample, you can edit four marks, including the handwritten question. The yellow stroke stays embedded so it remains transparent.
5. Reopen the copy with **Open Ink Rescue copy** on the original. To undo, move only the attachment ending in **— Ink Rescue** to Zotero's trash. You can then import the original again.

The link between attachments is local to this Zotero profile. If the original changes after import, the existing copy keeps your edits. It does not update automatically.

## What gets copied

Ink Rescue looks for separate PDF ink annotations drawn with one solid, opaque pen. It copies what the page shows: the curve, color and width of the drawing, even when the editor stored other values next to it. Without a drawing it uses the stored points. Some tablet apps fill the outline of a line instead of drawing the line. Ink Rescue accepts those when the outline closely follows the stored points, and measures the width from the outline. It removes the converted entries from the copy's page annotation lists and saves the corresponding paths as native Zotero ink. This prevents double drawing. Removing a mark is **not redaction**. Underlying PDF objects may still exist.

- Highlighter, transparent, locked and linked marks stay embedded. So does white ink, which people use to cover mistakes.
- Zotero has one width per mark. Lines drawn with pen pressure become even, with the typical width of the original. The preview says how many.
- Files that still contain deleted parts under a reused number are refused. A copy could bring back what the author removed.
- Zotero draws its own ink on top. A recovered mark that was under a stamp or text box will now cover it.
- A very long mark becomes several annotations, because Zotero cannot sync it in one piece.
- Scans and flattened handwriting have no separate paths to import. Ink Rescue does not perform OCR. It rejects encrypted and detected digitally signed files. It cannot tell a handwritten signature from ordinary pen strokes.
- Existing Zotero annotations stay with the original. Embedded ink comments are copied into Zotero. In testing, Zotero 11's PDF export omitted those comments even though the marks were visible. Keep the original.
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

[Desktop test notes](docs/testing.md) cover restart, editing, export, and undo. Only Zotero 11.0 on macOS has been tested. Public files cover ink saved by PDF Expert, Drawboard PDF, iOS, Acrobat, macOS Preview, Edge, Firefox and Okular. PDF Annotator saves handwriting as part of the page, so there is nothing to recover. Xodo, GoodNotes and Samsung Notes have not been tested.

## License

[MIT](LICENSE). The tests include [two](https://github.com/mozilla/pdf.js/blob/7e02c772508183106897ef12ed7e0c2fff9b4000/test/pdfs/inks_basic.pdf) [files](https://github.com/mozilla/pdf.js/blob/1086b4080466e160a1fe77fbc40b20575b061c3b/test/pdfs/inks.pdf) from Mozilla's PDF.js, distributed under the [Apache License 2.0](docs/PDFJS-LICENSE). They are excluded from the plugin.
