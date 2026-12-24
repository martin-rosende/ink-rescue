const READER = 'resource://zotero/reader/pdf/';

/**
 * Draw PDF pages with the PDF.js copy that ships with Zotero. It runs in a content browser,
 * so a hostile PDF never reaches a scope that can use Zotero or the file system.
 */
export function createPageRenderer(win, bytes) {
  const browser = win.document.createXULElement('browser');
  browser.setAttribute('type', 'content');
  browser.setAttribute('src', READER + 'web/viewer.css');
  browser.style.cssText = 'position: fixed; width: 1px; height: 1px; opacity: 0; pointer-events: none;';
  const pages = new Map();
  const urls = [];
  let closed = false;

  const ready = (async () => {
    win.document.documentElement.append(browser);
    for (let i = 0; browser.contentDocument?.readyState !== 'complete'
      || !browser.contentWindow.location.href.startsWith(READER); i++) {
      if (closed || i === 200) throw new Error('The page renderer did not start');
      await new Promise(resolve => win.setTimeout(resolve, 25));
    }
    const content = browser.contentWindow.wrappedJSObject;
    content.eval(`window.open = async (data, base) => {
      const pdfjs = await import(base + 'build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = base + 'build/pdf.worker.mjs';
      const pdf = await pdfjs.getDocument({
        data, isEvalSupported: false, cMapUrl: base + 'web/cmaps/', cMapPacked: true,
        standardFontDataUrl: base + 'web/standard_fonts/', wasmUrl: base + 'web/wasm/', iccUrl: base + 'web/iccs/',
      }).promise;
      window.draw = async (number) => {
        const page = await pdf.getPage(number);
        const { width, height } = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(4, 2200 / Math.max(width, height)) });
        const canvas = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
        return new Promise(resolve => canvas.toBlob(resolve));
      };
    }`);
    await content.open(Components.utils.cloneInto(bytes, content), READER);
    return content;
  })();
  ready.catch(() => {});

  return {
    /** Address of a picture of the page. */
    draw(pageIndex) {
      if (!pages.has(pageIndex)) {
        pages.set(pageIndex, ready.then(content => content.draw(pageIndex + 1)).then((blob) => {
          if (closed) throw new Error('The preview was closed');
          urls.push(win.URL.createObjectURL(Components.utils.unwaiveXrays(blob)));
          return urls.at(-1);
        }));
      }
      return pages.get(pageIndex);
    },
    close() {
      closed = true;
      browser.remove();
      for (const url of urls) win.URL.revokeObjectURL(url);
    },
  };
}
