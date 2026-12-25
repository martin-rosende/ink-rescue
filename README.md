<div align="center">

<img src="icon.svg" width="88" alt="">

# Ink Rescue

**Your handwriting is stuck in the PDF. Get it back.**<br>
A free Zotero 11 plugin that makes pen marks from other apps editable.

[![Tests](https://github.com/martin-rosende/ink-rescue/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/martin-rosende/ink-rescue/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-2346e0)](LICENSE)

[![A pen writes on a PDF and the mark is stuck. Ink Rescue lifts it off the page, recolors it and erases another, in a copy. The original stays the same.](docs/film.webp)](https://github.com/martin-rosende/ink-rescue/releases/download/v0.4.3/ink-rescue.mp4)

[Download](#install) · [Film with sound](https://github.com/martin-rosende/ink-rescue/releases/download/v0.4.3/ink-rescue.mp4) · [What works](#what-works) · [**Tell us what you think**](https://github.com/martin-rosende/ink-rescue/discussions/new?category=general)

</div>

Zotero imports highlights from other PDF apps, but it leaves pen marks stuck on the page. Ink Rescue makes a copy of the PDF where you can recolor or erase them in Zotero. Your original file is not changed.

> **This is an alpha, a very early version.** It has only been tested with Zotero 11.0 on a Mac, and nobody outside the project has used it yet. Syncing between devices is untested. Back up your Zotero library first, and try it on a few papers before you rely on it.

## Install

1. Download `ink-rescue-0.4.3.xpi` from the [release page](https://github.com/martin-rosende/ink-rescue/releases/tag/v0.4.3). In Firefox, right-click the file and choose **Save Link As…**, or Firefox will try to install it.
2. In Zotero, open **Tools → Plugins**.
3. Click the gear, choose **Install Plugin From File…** and select the file.

A short introduction opens the first time. It can add a practice PDF to your library, or you can skip it. Zotero checks for new versions of the plugin by itself.

## Use

1. Open a PDF from My Library and click **Make editable** when it appears. You can also right-click a PDF and choose **Rescue handwriting…**.
2. Check the preview. Click the page to zoom, and use the arrow keys to change page.
3. Click **Make editable copy**. The copy opens, and its title ends in **— Ink Rescue**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/preview-dark.png">
  <img src="docs/preview.png" alt="Four editable marks on the practice sheet. The yellow highlighter stays in the PDF.">
</picture>

To undo, move the copy to Zotero's trash. Your original is still there.

**The copy is stored in Zotero.** It follows your sync settings and uses your Zotero storage, even if the original was a linked file outside Zotero.

## What works

| Your PDF | Result |
| --- | --- |
| GoodNotes, exported as **Editable** | Works |
| PDF Expert, Drawboard PDF, Foxit, Acrobat, macOS Preview, iOS, Edge, Firefox, Okular | Works with the files tested |
| Xodo | Not tested. A file from the company that makes its PDF engine works |
| GoodNotes, exported as **Flattened** | No separate ink to recover |
| Samsung Notes, PDF Annotator | No separate ink to recover |
| Scans | No separate ink to recover |

Some things stay as they are, or change a little:

- See-through highlighter and pencil, white ink, locked marks and text boxes stay in the PDF.
- Zotero has one width per mark, so pen pressure becomes an even line. The preview tells you.
- Zotero draws its own ink on top. A mark that was under a stamp will cover it.
- Your Zotero highlights and notes are copied too. Image annotations stay with the original.
- Comments on pen marks are copied, but Zotero 11 left them out when we exported a PDF. Keep the original.

Limits for now: one PDF at a time, up to 50 MB, in My Library. No group libraries. Encrypted and signed PDFs are refused, and so are files that still contain deleted parts. Large files can slow Zotero for some seconds.

**This is not redaction.** Erased marks can still exist inside the file.

## Privacy

Your PDFs are processed on your computer. Ink Rescue does not send them anywhere. Zotero downloads a small file from GitHub to check for updates.

## Did you like it?

[Leave a comment](https://github.com/martin-rosende/ink-rescue/discussions/new?category=general), good or bad. You need a free GitHub account. It helps most to know which app you write in and what you missed.

## Something did not work?

[Open an issue](https://github.com/martin-rosende/ink-rescue/issues/new/choose) and say which app made the marks. Issues are public, so please do not attach private or copyrighted papers. A blank page with a few pen marks is the best example.

## How it was made

Martin Rosende made this with a lot of help from AI (Claude, Gemini and ChatGPT). It has automated tests, and it was tried on public PDFs with handwriting. The [test notes](docs/testing.md) say what was checked and what was not.

## Build it yourself

You need Node.js 24.

```sh
npm ci
npm test
npm run build
```

The plugin file appears in `dist/`. For a new version, change the number in `package.json`, `manifest.json`, `updates.json` and this page. Publish the release before `updates.json` reaches `main`, because installed copies read it from there.

## License

[MIT](LICENSE). The tests include [two](https://github.com/mozilla/pdf.js/blob/7e02c772508183106897ef12ed7e0c2fff9b4000/test/pdfs/inks_basic.pdf) [files](https://github.com/mozilla/pdf.js/blob/1086b4080466e160a1fe77fbc40b20575b061c3b/test/pdfs/inks.pdf) from Mozilla's PDF.js, under the [Apache License 2.0](docs/PDFJS-LICENSE). They are not part of the plugin.
