# Desktop checks for version 0.2.0

Tested with the packaged XPI in a disposable, offline Zotero 11.0 profile on macOS (Apple silicon). A separate local test extension drove Zotero's plugin manager, menu commands, dialog controls, reader and item APIs. It is not part of the XPI.

## Reproduce the checks

1. Start with a separate test library and sync turned off. Install the XPI and import the [practice sheet](../output/pdf/field-notes.pdf).
2. Open **Rescue handwriting…** on the attachment. Expect four recoverable annotations and one transparent stroke. Try **Fit ink**, then **Full page**. Cancel and check that no attachment was created.
3. Create the working copy. Verify that only the yellow stroke remains embedded in the underlying file. In Zotero, the four other marks should appear once, with two comments. Existing annotations saved separately by Zotero stay with the source.
4. Export the working copy from Zotero with annotations. Compare it with the original. In the test, all five marks appeared in the expected positions. The two comments were missing from the exported PDF. Check them inside Zotero.
5. Repeat with [inks_basic.pdf](https://github.com/mozilla/pdf.js/blob/7e02c772508183106897ef12ed7e0c2fff9b4000/test/pdfs/inks_basic.pdf) from Acrobat Pro. Expect three native annotations and two transparent strokes left in the copy. Running the command again on the source should reopen the same copy.
6. Restart Zotero. Change one recovered mark's color, add a comment and trash a different annotation. Restart again. Check for two native marks, the changed color, and the comment.
7. Move the working copy to the trash. Verify that the source still opens and its bytes match the initial file.

The automated desktop run checked the installed menu, import, repeat command, reopening, edits and trash through Zotero's APIs. Cancellation, changed files, partial save failures and keyboard navigation also have automated tests outside Zotero. Manual testing with a stylus, cloud sync, Windows and Linux remain open.

## What 0.2.0 was checked against

- **Public test files.** 5,966 different PDFs from the test suites of PDF.js, PDFium, PyMuPDF, Okular, veraPDF and others. Version 0.1.0 recovered 13 marks from them. Version 0.2.0 recovers 71 and loses none. 20 of those come from one generated stress file.
- **Appearance.** Nine files were imported into Zotero, exported again and compared with the original page image. Differences were limited to line ends in files that store no drawing.
- **Page geometry.** Pages rotated by 90, 180 and 270 degrees, cropped pages and pages with a moved origin showed the ink in the same place in the preview and in the Zotero reader.
- **Size.** A generated notebook with 1,500 marks on 30 pages took 6 seconds, down from 15. A message now shows while the copy is made.

## Pilot with real papers

Try ten PDFs from at least two editors with three independent readers. Record editor, version, counts, skip reasons, and whether edits survived a restart. Keep the papers on each reader's device. Stop if a converted mark obscures text or the underlying page changes. Add batch import only after at least two readers want to migrate another paper.
