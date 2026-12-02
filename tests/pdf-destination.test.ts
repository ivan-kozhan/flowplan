import assert from "node:assert/strict";
import { test } from "node:test";
import { followDestination } from "../components/pdf-page-links";
import type { PdfDocument } from "../components/pdf-viewer";

test("a named PDF destination can jump within a page from outside the page scroller", async () => {
  const ref = { num: 13, gen: 0 };
  const doc = {
    numPages: 3,
    getDestination: async (name: string) => {
      assert.equal(name, "appendix");
      return [ref, { name: "XYZ" }, 0, 500, 3];
    },
    getPageIndex: async (pageRef: typeof ref) => {
      assert.equal(pageRef, ref);
      return 2;
    },
    getPage: async (number: number) => {
      assert.equal(number, 3);
      return {
        view: [0, 0, 500, 800],
        getViewport: ({ scale }: { scale: number }) => ({
          width: 500 * scale,
          convertToViewportPoint: (x: number, y: number) => [x * scale, (800 - y) * scale],
        }),
      };
    },
  } as unknown as PdfDocument;
  const target = {
    getBoundingClientRect: () => ({ top: 200, left: 30, width: 250 }),
    focus: (options: FocusOptions) => assert.equal(options.preventScroll, true),
  };
  const scrolls: ScrollToOptions[] = [];
  const scroller = {
    getBoundingClientRect: () => ({ top: 50, left: 20 }),
    querySelector: (selector: string) => {
      assert.equal(selector, '.pdf-page-wrap[data-page="3"]');
      return target;
    },
    scrollTop: 100,
    scrollLeft: 5,
    scrollTo: (options: ScrollToOptions) => scrolls.push(options),
  } as unknown as HTMLElement;

  assert.equal(await followDestination(doc, "appendix", scroller, { isConnected: false }), false);
  assert.deepEqual(scrolls, []);
  assert.equal(await followDestination(doc, "appendix", scroller, { isConnected: true }), true);
  assert.deepEqual(scrolls, [{ top: 388, left: 3 }]);
});
