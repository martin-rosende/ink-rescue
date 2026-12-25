# Desktop checks

Tested with the packaged XPI in a disposable, offline Zotero 11.0 profile on macOS (Apple silicon). A separate local test extension drove Zotero's plugin manager, menu commands, dialog controls, reader and item APIs. It is not part of the XPI.

## What 0.4.3 was checked against

- **Clean install.** The plugin was built from a clean folder, installed from the file in a new Zotero 11.0 profile on macOS, and used from start to finish: introduction, practice PDF, a linked GoodNotes PDF opened from the reader button, preview, copy, new color, erase, export, restart and undo. The new color survived the restart. The linked original had the same hash before and after.
- **Updates.** A build marked 0.4.2 found 0.4.3 through `updates.json`, installed it and kept working. This used a local web server. The real address only works once the repository is public.
- **Even-odd fill.** A PDF drawing that uses this rule leaves a hole where outlines overlap. Ink Rescue read it as solid and could draw ink across the hole. Such marks now stay in the PDF. A test covers it. None of the real files found uses this fill for ink.
- **Same results.** The older test files, the GitHub files and the GoodNotes samples below were downloaded again and give the same number of marks as 0.4.2. In 214 converted files, PDF.js read the same drawing commands and text on every page before and after.
- **Erasing.** Marks erased in the Zotero reader stayed erased, even right after the copy opened. One mark deleted through Zotero's internal API about two seconds after the import came back once. A person cannot do that by hand, but a deletion that arrives by sync might. Check this when testing two devices.
- **Not tested.** Windows, Linux, sync, and anyone outside the project.

## What 0.4.2 was checked against

- **A wider GitHub search.** About 3,800 PDF links from public repositories gave 184 different readable files with ink, 19,023 ink annotations in all. Version 0.4.0 recovers 15,772 of them. Version 0.4.2 recovers 18,543 and loses none. Two files make up almost all of the difference: a generated test sheet (39 to 1,500) and a real GoodNotes notebook (1,905 to 3,063). Most of the other files come from one student's repository, so the total says little about how common each app is.
- **What was wrong.** The line width came from the middle value of all outline points. Round ends have many points, so some lines became too thin or were refused. The width is now an average along the visible edge. This also covers pens that store a line closer to one side of its drawing, which has a test.
- **What is still refused.** Mostly transparent ink. A few marks are white, or drawn too far from their stored points.
- **Older test files.** 1,413 PDFs from PDF.js, pypdf and PyMuPDF give the same 66 marks as version 0.4.0.
- **GoodNotes samples.** The goodparse files below now give 184 of 254 marks, one more than 0.4.1.
- **Page content.** In 208 converted files, PDF.js read the same drawing commands and text on every page of the original and the copy.
- **In Zotero 11.** Five files were imported with an XPI of the same code, built before the version number changed. Eight pages were compared by eye with the original. Position and handwriting matched. Very thin lines look slightly thicker or darker. In the generated sheet, small loops that the original fills with ink stay open in the copy. Five sources were hashed before and after and did not change.
- **Samsung Notes and Xodo.** Five more books annotated in Samsung Notes have no ink annotations. Still no file known to come from Xodo.

## What 0.4.1 was checked against

- **GoodNotes.** Twelve sample exports from the public [goodparse](https://github.com/franzthiemann/goodparse) project, saved by GoodNotes on iOS 16 to 27. Eight use the editable format and hold 254 ink annotations. Version 0.4.0 recovered 130. Version 0.4.1 recovers 183. Of the 71 left, 67 are transparent highlighter or pencil, 2 are white and 2 are drawn too far from their stored points. The flattened exports have no ink to recover.
- **What was wrong.** GoodNotes fills many overlapping outlines for one line. The old check counted every overlap again and refused the mark. A line with an erased part would also have been joined across the gap. Both cases have tests.
- **Samsung Notes.** Seven exports from a public [compatibility set](https://huggingface.co/datasets/twangodev/sdocx-compatibility) have no ink annotations. The handwriting is part of the page, also in the "Notes-compatible" export, which keeps the strokes in a private Samsung format that Ink Rescue does not read.
- **Xodo.** No file known to come from Xodo was found. Two demo files from Apryse, the company whose software Xodo uses, hold one ink annotation each. Both convert.
- **Foxit pressure pens.** One real exercise sheet went from 71 to 87 recovered marks out of 91. Its lines have a few stored points where the pen left no paint.
- **No losses.** Every file with ink found this time gives at least as many marks as version 0.4.0, including five from PDF Expert, Drawboard PDF and iOS (571 of 572). PDF.js read the same drawing commands and text on every page before and after.
- **In Zotero 11.** GoodNotes, Foxit and Apryse files were imported with the packaged XPI. Ten pages were compared side by side with the original. Position and gaps matched. Pressure lines became even, as the preview says. Square marker ends became round, and colors look slightly darker on tinted paper because of how Zotero draws ink. Flattened GoodNotes and Samsung files showed "No separate ink found". Five sources were hashed before and after and did not change. The restart and export checks below were not repeated, because only the PDF reading code changed.

The files belong to other people and are not included here.

## Checks run on 0.4.0

- Completed the first-run introduction, selected a mark, changed it to yellow and erased it. The practice edit disappeared from the preview and did not change the bundled sample. **Try a sample** opened a working copy with four native ink annotations.
- In dark mode, opened a PDF with an existing Zotero note. The reader detected five ink annotations. **Make editable** opened the preview. The copy held the note and four native marks. The source retained its note.
- Ran 99 automated tests in a clean install. Checked keyboard zoom in light mode, dark mode and a smaller window with reduced motion. The first-run practice sheet worked with reduced motion enabled.
- Repeating the command reopened the existing copy. After restarting Zotero, the source matched the bundled PDF byte for byte and the copy still had four editable marks. A changed color and comment persisted through a second restart.
- Zotero exported five ink annotations, including the original highlighter at 40% opacity. Both ink comments were missing from the exported file. Keep the original PDF.
- The web corpus results below are from earlier releases. Forced colors and reduced transparency have CSS support but still need OS-level testing.

## Reproduce the checks

1. Start with a separate test library and sync turned off. Install the XPI and import the [practice sheet](../output/pdf/field-notes.pdf).
2. Open **Rescue handwriting…** on the attachment. Expect four recoverable annotations and one transparent stroke. Click the page twice to zoom in and out. Cancel and check that no attachment was created.
3. Create the editable copy. Verify that only the yellow stroke remains embedded in the underlying file. In Zotero, the four other marks should appear once, with two comments. Check that native notes also appear on the copy.
4. Export the working copy from Zotero with annotations. Compare it with the original. In the test, all five marks appeared in the expected positions. The two comments were missing from the exported PDF. Check them inside Zotero.
5. Repeat with [inks_basic.pdf](https://github.com/mozilla/pdf.js/blob/7e02c772508183106897ef12ed7e0c2fff9b4000/test/pdfs/inks_basic.pdf) from Acrobat Pro. Expect three native annotations and two transparent strokes left in the copy. Running the command again on the source should reopen the same copy.
6. Restart Zotero. Change one recovered mark's color, add a comment and trash a different annotation. Restart again. Check for two native marks, the changed color, and the comment.
7. Move the working copy to the trash. Verify that the source still opens and its bytes match the initial file.

Earlier automated desktop runs checked the installed menu, import, repeat command, reopening, edits and trash through Zotero's APIs. Cancellation, changed files, partial save failures and keyboard navigation also have automated tests outside Zotero. Manual testing with a stylus, cloud sync, Windows and Linux remain open.

## What 0.3.0 was checked against

- **Real files from the web.** 2,167 PDFs made by tablet and annotation apps, from the public [SafeDocs crawl](https://digitalcorpora.org/corpora/file-corpora/cc-main-2021-31-pdf-untruncated/), and 189 attached to public GitHub issues. Only 14 had ink annotations, 643 in total. Version 0.2.0 recovered 4. Version 0.3.0 recovers 585. Of the 58 left, 53 are in one file that is refused because it still contains deleted parts. The others are transparent (3), white (1) or in a signed file (1). One Drawboard PDF notebook holds 558 of the recovered marks, so the total says little about other apps.
- **Appearance.** Marks from PDF Expert, Drawboard PDF, iOS and an iText pressure pen were compared with the original page image. Differences were limited to line edges, and to thin or thick parts of pressure strokes.
- **Page content.** In 22 files, PDF.js read the same drawing commands and text on every page of the original and the copy.
- **Older test files.** 1,408 PDFs from PDF.js, pypdf and PyMuPDF give the same 66 marks as version 0.2.0.
- **Preview.** Checked in light and dark mode, in a smaller window, with 40 pages, rotated pages and no ink. The page picture is drawn by Zotero's PDF.js in a content browser without access to Zotero or the file system.

The files are not included here because they belong to other people.

## What 0.2.0 was checked against

- **Public test files.** 5,966 different PDFs from the test suites of PDF.js, PDFium, PyMuPDF, Okular, veraPDF and others. Version 0.1.0 recovered 13 marks from them. Version 0.2.0 recovers 71 and loses none. 20 of those come from one generated stress file.
- **Appearance.** Nine files were imported into Zotero, exported again and compared with the original page image. Differences were limited to line ends in files that store no drawing.
- **Page geometry.** Pages rotated by 90, 180 and 270 degrees, cropped pages and pages with a moved origin showed the ink in the same place in the preview and in the Zotero reader.
- **Size.** A generated notebook with 1,500 marks on 30 pages took 6 seconds, down from 15. A message now shows while the copy is made.

## Pilot with real papers

Try ten PDFs from at least two editors with three independent readers. Record editor, version, counts, skip reasons, and whether edits survived a restart. Keep the papers on each reader's device. Stop if a converted mark obscures text or the underlying page changes. Add batch import only after at least two readers want to migrate another paper.
