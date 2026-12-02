"use client";

import { useEffect, useState } from "react";
import type { PDFPageProxy } from "pdfjs-dist";
import { safeHref } from "@/lib/inline-markdown";
import { useT } from "./i18n";
import type { PdfDocument } from "./pdf-viewer";

export type Destination = string | unknown[];
type PageLink = {
  id: string;
  rect: { left: string; top: string; width: string; height: string };
} & ({ href: string } | { destination: Destination });

async function readLinks(page: PDFPageProxy): Promise<PageLink[]> {
  const viewport = page.getViewport({ scale: 1 });
  const links: PageLink[] = [];
  for (const annotation of await page.getAnnotations({ intent: "display" })) {
    if (annotation.subtype !== "Link" || !Array.isArray(annotation.rect) || annotation.rect.length !== 4 || !annotation.rect.every(Number.isFinite)) continue;
    const [leftX, bottomY, rightX, topY] = annotation.rect;
    const [x1, y1] = viewport.convertToViewportPoint(leftX, bottomY);
    const [x2, y2] = viewport.convertToViewportPoint(rightX, topY);
    const left = Math.max(0, Math.min(x1, x2));
    const top = Math.max(0, Math.min(y1, y2));
    const width = Math.min(viewport.width, Math.max(x1, x2)) - left;
    const height = Math.min(viewport.height, Math.max(y1, y2)) - top;
    if (width <= 0 || height <= 0) continue;
    const rect = {
      left: `${100 * left / viewport.width}%`,
      top: `${100 * top / viewport.height}%`,
      width: `${100 * width / viewport.width}%`,
      height: `${100 * height / viewport.height}%`,
    };
    const href = typeof annotation.url === "string" && safeHref(annotation.url);
    if (href) links.push({ id: annotation.id, rect, href });
    else if (typeof annotation.dest === "string" || Array.isArray(annotation.dest)) {
      links.push({ id: annotation.id, rect, destination: annotation.dest });
    }
  }
  return links;
}

function isPageRef(value: unknown): value is Parameters<PdfDocument["getPageIndex"]>[0] {
  return !!value && typeof value === "object" && "num" in value && "gen" in value &&
    Number.isInteger(value.num) && Number.isInteger(value.gen);
}

function coordinate(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// Keep the viewer's zoom. PDF destinations supply a point or region in the
// target page's own coordinate system, independent of how wide we draw it.
export async function followDestination(
  doc: PdfDocument,
  destination: Destination,
  scroller: HTMLElement | null,
  source: Pick<HTMLElement, "isConnected">,
): Promise<boolean> {
  if (!scroller || !source.isConnected) return false;
  const dest = typeof destination === "string" ? await doc.getDestination(destination) : destination;
  if (!dest) return false;
  const ref = dest[0];
  const index = isPageRef(ref) ? await doc.getPageIndex(ref) : ref;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= doc.numPages) return false;
  const page = await doc.getPage(index + 1);
  const target = scroller.querySelector<HTMLElement>(`.pdf-page-wrap[data-page="${index + 1}"]`);
  if (!target || !source.isConnected) return false;

  const bounds = target.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const viewport = page.getViewport({ scale: bounds.width / page.getViewport({ scale: 1 }).width });
  const [pageLeft, , , pageTop] = page.view;
  let point: number[] | undefined;
  const kind = dest[1];
  switch (kind && typeof kind === "object" && "name" in kind ? kind.name : undefined) {
    case "XYZ":
      point = viewport.convertToViewportPoint(coordinate(dest[2], pageLeft), coordinate(dest[3], pageTop));
      break;
    case "FitH":
    case "FitBH":
      point = viewport.convertToViewportPoint(pageLeft, coordinate(dest[2], pageTop));
      break;
    case "FitV":
    case "FitBV":
      point = viewport.convertToViewportPoint(coordinate(dest[2], pageLeft), pageTop);
      break;
    case "FitR": {
      const [x1, y1] = viewport.convertToViewportPoint(coordinate(dest[2], pageLeft), coordinate(dest[3], pageTop));
      const [x2, y2] = viewport.convertToViewportPoint(coordinate(dest[4], pageLeft), coordinate(dest[5], pageTop));
      point = [Math.min(x1, x2), Math.min(y1, y2)];
      break;
    }
  }
  scroller.scrollTo({
    top: scroller.scrollTop + bounds.top - view.top + Math.max(0, point?.[1] ?? 0) - 12,
    left: point ? scroller.scrollLeft + bounds.left - view.left + Math.max(0, point[0]) - 12 : scroller.scrollLeft,
  });
  target.focus({ preventScroll: true });
  return true;
}

export function PdfPageLinks({ doc, page }: { doc: PdfDocument; page: PDFPageProxy }) {
  const t = useT();
  const [links, setLinks] = useState<PageLink[]>([]);
  useEffect(() => {
    let active = true;
    readLinks(page).then((links) => {
      if (active) setLinks(links);
    }).catch(() => {});
    return () => { active = false; };
  }, [page]);

  const internalLabel = t("Zum PDF-Abschnitt springen", "Jump to PDF section");
  return links.map((link) => "href" in link ? (
    <a key={link.id} className="link pdf-page-link" style={link.rect} href={link.href} aria-label={link.href} title={link.href} target="_blank" rel="noopener noreferrer" />
  ) : (
    <a key={link.id} className="link pdf-page-link" style={link.rect} href="#" aria-label={internalLabel} title={internalLabel} onClick={(event) => {
      event.preventDefault();
      const source = event.currentTarget;
      const scroller = source.closest<HTMLElement>(".pdf-viewer-pages-area, .pdf-panel-pages");
      void followDestination(doc, link.destination, scroller, source).catch(() => {});
    }} />
  ));
}
