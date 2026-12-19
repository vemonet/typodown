// Floating document outline.
//
// A panel listing the document's headings, opened / closed from the formatting
// toolbar's "Outline" button. Clicking a heading scrolls it into view. Pure
// DOM, no framework, styled through the theme.css `--td-*` variables. On a
// wide screen it starts open by default; on a narrow screen it starts closed
// (and floats as a popover).
//
// It is a floating rounded card (`position: fixed`) inset by a small margin,
// with its geometry synced to the editor wrapper's visible rectangle, so it
// stays pinned to the viewport in every host: it opens wherever the reader is
// scrolled to (no jump to the top) and follows the window while the page
// scrolls (the demo site, the VS Code webview) as well as staying put over the
// fixed-height editor (the desktop app).
//
// On a wide screen it reserves matching space on the editor's right (via
// wrapper padding) so the text reflows beside the card. On a narrow screen
// (phones / the Android app) there isn't room to reflow, so it instead floats
// *over* the text as a lightweight popover: a transparent backdrop closes it on
// any outside tap, and tapping a heading closes it too.

import { type Prefs } from "./prefs.ts";

// Below this viewport width the outline floats over the text instead of
// reflowing it (matches the toolbar's small-screen breakpoint).
const FLOAT_QUERY = "(max-width: 767px)";

export interface OutlineHeading {
  level: number;
  text: string;
  /** The rendered heading element, scrolled into view when its entry is clicked. */
  el: HTMLElement;
}

export interface OutlineHandle {
  /** Recompute headings from the current document, re-rendering if visible
   * (otherwise the rebuild is deferred until the panel is next shown). */
  refresh(): void;
  /** Open / close the panel. */
  toggle(): void;
  destroy(): void;
}

/** Mount the outline panel inside the `.typodown` wrapper (collapsed).
 * `scroller` is the element holding the document, `getHeadings` lists its
 * current headings. */
export function createOutline(
  wrapper: HTMLElement,
  scroller: HTMLElement,
  getHeadings: () => OutlineHeading[],
  prefs?: Prefs,
): OutlineHandle {
  let visible = false;
  let dirty = false;

  /** Tapping a heading must not blur the editor, or the caret / selection
   * would be lost. */
  const keepFocus = (e: Event): void => e.preventDefault();

  const panel = document.createElement("div");
  panel.className = "td-outline";
  panel.style.display = "none";

  const list = document.createElement("div");
  list.className = "td-outline-list";
  panel.append(list);

  // Transparent full-screen catcher shown only in float mode: any tap outside
  // the panel closes it. It sits below the panel but above everything else, so
  // a tap anywhere (including the toolbar toggle) closes without a reopen race.
  const backdrop = document.createElement("div");
  backdrop.className = "td-outline-backdrop";
  backdrop.style.display = "none";
  backdrop.addEventListener("click", () => setVisible(false));

  wrapper.append(backdrop, panel);

  /** Whether the outline should float over the text (narrow screens) rather
   * than reflow it (wide screens / desktop). */
  const floating = (): boolean =>
    typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(FLOAT_QUERY).matches;

  // Gap the floating card leaves from the editor's visible edges (top, bottom,
  // right) and from the text column on its left.
  const MARGIN = 12;

  // Pin the fixed card to the viewport's right edge, inset by MARGIN, spanning
  // the on-screen slice of the editor's height. It docks at the window edge in
  // every host: when the editor fills the window (the app) the card sits just
  // inside its right edge; when the editor is a narrow centred column (the
  // demo) the card still goes to the window edge rather than gluing to the
  // column, with the empty space falling between the text and the card.
  //
  // While docked (wide screen) reserve only the width by which the card
  // actually overlaps the editor's scroller, so the text reflows out from
  // under it -- and nothing when the card sits entirely to its right. The
  // padding goes inside the scroller (not the wrapper) so the vertical
  // scrollbar stays glued to the editor's right edge; the same width is
  // published as a wrapper variable so the floating toolbar re-centers over
  // the narrowed text column (see theme.css).
  const syncGeometry = (): void => {
    const r = wrapper.getBoundingClientRect();
    // On a narrow screen the card floats over the text and would overlap the
    // sticky formatting toolbar, so drop its top below the toolbar's bottom
    // (plus the same margin). On a wide screen the toolbar sits in the text
    // column and the card starts at the wrapper's visible top.
    const toolbarBottom = floating()
      ? (wrapper.querySelector<HTMLElement>(".td-toolbar-anchor")?.getBoundingClientRect().bottom ??
        0)
      : 0;
    const top = Math.max(toolbarBottom + MARGIN, Math.max(0, r.top) + MARGIN);
    const bottom = Math.min(window.innerHeight, r.bottom) - MARGIN;
    const panelLeft = window.innerWidth - MARGIN - panel.offsetWidth;
    panel.style.top = `${top}px`;
    // Cap with max-height so a short list collapses to its content while a long
    // one still scrolls inside the editor's visible slice (bottom - top).
    panel.style.maxHeight = `${Math.max(0, bottom - top)}px`;
    panel.style.left = `${panelLeft}px`;

    if (visible && !floating()) {
      const scrollerRight = scroller.getBoundingClientRect().right;
      const reserved = `${Math.max(0, scrollerRight - panelLeft + MARGIN)}px`;
      scroller.style.paddingRight = reserved;
      wrapper.style.setProperty("--td-outline-reserved", reserved);
    } else {
      scroller.style.paddingRight = "";
      wrapper.style.removeProperty("--td-outline-reserved");
    }
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncGeometry) : null;
  const attach = (): void => {
    // Capture so it also catches scrolls on inner scroll containers.
    window.addEventListener("scroll", syncGeometry, true);
    window.addEventListener("resize", syncGeometry);
    ro?.observe(wrapper);
  };
  const detach = (): void => {
    window.removeEventListener("scroll", syncGeometry, true);
    window.removeEventListener("resize", syncGeometry);
    ro?.disconnect();
  };

  function setVisible(v: boolean, persist = true): void {
    if (v === visible) return;
    visible = v;
    if (persist) prefs?.set("outline", v);
    if (v) {
      if (dirty) render();
      panel.style.display = "";
      // Narrow screen: float over the text, closed by an outside tap. Wide
      // screen: syncGeometry reserves the reflow space (called next, now that
      // the panel is laid out so offsetWidth is available).
      if (floating()) backdrop.style.display = "";
      syncGeometry();
      attach();
    } else {
      panel.style.display = "none";
      backdrop.style.display = "none";
      scroller.style.paddingRight = "";
      wrapper.style.removeProperty("--td-outline-reserved");
      detach();
    }
  }

  function render(): void {
    dirty = false;
    const headings = getHeadings();
    list.replaceChildren();
    if (headings.length === 0) {
      const empty = document.createElement("div");
      empty.className = "td-outline-empty";
      empty.textContent = "No headings";
      list.appendChild(empty);
      return;
    }
    for (const h of headings) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "td-outline-item";
      if (h.level <= 2) item.classList.add("td-outline-item-strong");
      item.style.paddingLeft = `${(h.level - 1) * 12 + 8}px`;
      item.title = h.text;
      item.textContent = h.text;
      item.addEventListener("mousedown", keepFocus);
      item.addEventListener("click", (e) => {
        e.preventDefault();
        h.el.scrollIntoView({ block: "start", behavior: "smooth" });
        // On a narrow screen the outline is a popover: jumping to a heading
        // dismisses it (like a table-of-contents drawer).
        if (floating()) setVisible(false);
      });
      list.appendChild(item);
    }
  }

  render();
  // Restore a persisted open state without re-writing it on this initial paint.
  // With no stored preference, default to open on wide screens and closed on
  // narrow ones (where the outline floats as a popover over the text).
  const stored = prefs?.get("outline");
  const initialOpen = stored === true || (stored === undefined && !floating());
  if (initialOpen) setVisible(true, false);

  return {
    refresh() {
      if (visible) render();
      else dirty = true;
    },
    toggle() {
      setVisible(!visible);
    },
    destroy() {
      detach();
      scroller.style.paddingRight = "";
      wrapper.style.removeProperty("--td-outline-reserved");
      backdrop.remove();
      panel.remove();
    },
  };
}
