"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ListBullets } from "@phosphor-icons/react";
import { useT } from "./i18n";
import { followDestination, type Destination } from "./pdf-page-links";
import type { PdfDocument } from "./pdf-viewer";

type Bookmark = {
  title: string;
  dest: Destination | null;
  items: Bookmark[];
};

function BookmarkList({ items, jump }: {
  items: Bookmark[];
  jump: (destination: Destination, source: HTMLButtonElement) => void;
}) {
  return (
    <ul className="pdf-outline-list">
      {items.map(({ title, dest, items: children }, index) => (
        <li key={index}>
          {dest !== null ? (
            <button type="button" onClick={(event) => jump(dest, event.currentTarget)}>{title}</button>
          ) : (
            <span>{title}</span>
          )}
          {children.length > 0 && <BookmarkList items={children} jump={jump} />}
        </li>
      ))}
    </ul>
  );
}

export function PdfOutlineToggle({ id, open, onToggle }: {
  id: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const label = t("Gliederung", "Outline");
  return (
    <button
      type="button"
      className="icon-button pdf-outline-toggle"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      onClick={onToggle}
    >
      <ListBullets size={18} aria-hidden="true" />
    </button>
  );
}

export function PdfOutline({ id, doc, scroller, onClose }: {
  id: string;
  doc: PdfDocument;
  scroller: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const t = useT();
  const nav = useRef<HTMLElement>(null);
  const [outline, setOutline] = useState<{ doc: PdfDocument; items: Bookmark[] | null }>();
  const [failedDoc, setFailedDoc] = useState<PdfDocument | null>(null);
  useEffect(() => {
    let active = true;
    doc.getOutline()
      .then((items) => { if (active) setOutline({ doc, items: items ?? [] }); })
      .catch(() => { if (active) setOutline({ doc, items: null }); });
    return () => { active = false; };
  }, [doc]);

  async function jump(destination: Destination, source: HTMLButtonElement) {
    setFailedDoc(null);
    const jumped = await followDestination(doc, destination, scroller.current, source).catch(() => false);
    if (!source.isConnected) return;
    if (!jumped) setFailedDoc(doc);
    else if (nav.current && getComputedStyle(nav.current).position === "absolute") onClose();
  }

  const items = outline?.doc === doc ? outline.items : undefined;
  const label = t("Gliederung", "Outline");
  return (
    <nav ref={nav} id={id} className="pdf-outline" aria-label={label}>
      <h2>{label}</h2>
      {items?.length ? (
        <BookmarkList items={items} jump={jump} />
      ) : (
        <p role="status">
          {items === undefined
            ? t("Gliederung wird geladen …", "Loading outline …")
            : items === null
              ? t("Die Gliederung ist nicht verfügbar.", "The outline is unavailable.")
              : t("Dieses PDF enthält keine Lesezeichen.", "This PDF has no bookmarks.")}
        </p>
      )}
      {failedDoc === doc && (
        <p role="status">{t("Das Ziel ist nicht verfügbar.", "The bookmark destination is unavailable.")}</p>
      )}
    </nav>
  );
}
