# Ink Rescue

Turn pen marks from other PDF editors into editable annotations in Zotero 11. Preview the handwriting, create a working copy, then change a color or erase a mark in Zotero. The original attachment stays untouched.

![The Zotero dialog shows four recoverable marks, their comments, and one transparent stroke that stays in the PDF.](docs/preview.png)

## Try the local alpha

1. In Zotero 11, open **Tools → Plugins**. Use the gear menu to choose **Install Plugin From File…** and select `dist/ink-rescue-0.1.0.xpi`. If you only have the source, build the package below.
2. Drag [field-notes.pdf](output/pdf/field-notes.pdf) into **My Library**. Right-click the PDF attachment and choose **Rescue handwriting…**. Expand the parent item first if needed.
3. Choose **Fit ink** to inspect the marks. The preview shows the recoverable strokes on a blank page. On longer documents, use the arrow keys or **Next with ink**.
4. Choose **Create working copy**. On the sample, you can edit four marks, including the handwritten question. The yellow stroke stays embedded so it remains transparent.
5. Reopen the copy with **Open Ink Rescue copy** on the original. To undo, move only the attachment ending in **— Ink Rescue** to Zotero's trash. You can then import the original again.

The link between attachments is local to this Zotero profile. If the original changes after import, the existing copy keeps your edits. It does not update automatically.

## What gets copied

Ink Rescue looks for separate PDF ink annotations with usable paths, a solid stroke, a supported color and a known width. It checks the appearance against the stored points when one is present. It removes the converted entries from the copy's page annotation lists and saves the corresponding paths as native Zotero ink. This prevents double drawing. Removing a mark is **not redaction**. Underlying PDF objects may still exist.

- Transparent, locked, unusually styled or linked marks stay embedded. Ink on rotated or cropped pages and very long strokes can also be skipped.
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

[Desktop test notes](docs/testing.md) cover restart, editing, export, and undo. Only Zotero 11.0 on macOS has been tested. The sample and one Acrobat fixture cannot establish compatibility across editors.

## License

[MIT](LICENSE). The tests include [Mozilla's Acrobat fixture](https://github.com/mozilla/pdf.js/blob/7e02c772508183106897ef12ed7e0c2fff9b4000/test/pdfs/inks_basic.pdf) from PDF.js, distributed under the [Apache License 2.0](docs/PDFJS-LICENSE). The fixture is excluded from the plugin.
