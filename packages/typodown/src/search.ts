// Find & replace panel.
//
// A floating Typora-style search box pinned to the top-right of the editor
// (centred on narrow screens). A collapse arrow expands a replace row with
// Replace / Replace-all actions. Pure DOM, no framework, styled through the
// theme.css `--td-*` variables.
//
// The actual searching, match highlighting and replacing are Muya's own
// (`muya.search` / `find` / `replace`): this module only drives them and shows
// the match counter.

import type { Muya } from "@muyajs/core";

export interface SearchHandle {
  /** Show the panel (prefilling from the current selection) and focus it. */
  open(): void;
  /** Hide the panel and clear the query (removing the match highlights). */
  close(): void;
  toggle(): void;
  /** Called by the editor on document changes: the matches Muya holds are
   * positions in the old text, so they are recomputed before the next use. */
  refresh(): void;
  destroy(): void;
}

/** Mount the find & replace panel inside the `.typodown` wrapper (hidden).
 * `focusEditor` returns focus to the document when the panel closes. */
export function createSearch(
  wrapper: HTMLElement,
  muya: Muya,
  focusEditor: () => void,
): SearchHandle {
  let visible = false;
  let expanded = false;
  let caseSensitive = false;
  /** The document changed since the last search (see `refresh`). */
  let stale = false;
  /** True while this panel is the one changing the document (replace). */
  let replacing = false;

  // Zero-height sticky anchor holding the panel, so it stays pinned to the top
  // of the visible editor however the host scrolls -- same trick as the
  // formatting toolbar, no per-scroll JS needed.
  const anchor = document.createElement("div");
  anchor.className = "td-search-anchor";

  const panel = document.createElement("div");
  panel.className = "td-search";
  panel.style.display = "none";

  // -- main row: expand arrow, query input, counter, prev / next, close ------
  const mainRow = document.createElement("div");
  mainRow.className = "td-search-row";

  const expandBtn = iconButton("chevron-right", "Show replace");
  expandBtn.classList.add("td-search-expand");

  const searchInput = document.createElement("input");
  searchInput.type = "text";
  searchInput.className = "td-search-input";
  searchInput.placeholder = "Find";
  searchInput.setAttribute("aria-label", "Find");

  const count = document.createElement("span");
  count.className = "td-search-count";

  const caseBtn = textButton("Aa", "Match case");
  caseBtn.classList.add("td-search-case");
  caseBtn.setAttribute("aria-pressed", "false");

  const prevBtn = iconButton("chevron-up", "Previous match");
  const nextBtn = iconButton("chevron-down", "Next match");
  const closeBtn = iconButton("close", "Close");

  mainRow.append(expandBtn, searchInput, count, caseBtn, prevBtn, nextBtn, closeBtn);

  // -- replace row: input, Replace, Replace all (hidden until expanded) ------
  const replaceRow = document.createElement("div");
  replaceRow.className = "td-search-row td-search-replace-row";
  replaceRow.style.display = "none";

  const replaceInput = document.createElement("input");
  replaceInput.type = "text";
  replaceInput.className = "td-search-input";
  replaceInput.placeholder = "Replace";
  replaceInput.setAttribute("aria-label", "Replace");

  const replaceBtn = iconButton("replace", "Replace");
  const replaceAllBtn = iconButton("replace-all", "Replace all");

  replaceRow.append(replaceInput, replaceBtn, replaceAllBtn);

  panel.append(mainRow, replaceRow);
  anchor.append(panel);
  // Prepend (not append): a sticky element pins relative to its natural flow
  // position, so it must sit at the top of the wrapper's flow to stay pinned to
  // the top while scrolling through the editor (same as the toolbar anchor).
  wrapper.prepend(anchor);

  /** Run the query, highlighting every match. `index` keeps a given match
   * active; by default the first one is. */
  function commit(index = -1): void {
    muya.search(searchInput.value, { isCaseSensitive: caseSensitive, highlightIndex: index });
    stale = false;
    updateCount();
    reveal();
  }

  /** Re-run the query if the document changed under the current matches. */
  function ensureFresh(): void {
    if (stale) commit(Math.min(found().index, found().matches.length - 1));
  }

  const found = () => muya.editor.searchModule;

  function updateCount(): void {
    const { index, matches } = found();
    count.textContent = searchInput.value ? `${index + 1}/${matches.length}` : "";
  }

  /** Scroll the active match into view. */
  function reveal(): void {
    muya.domNode.querySelector(".mu-highlight")?.scrollIntoView({ block: "nearest" });
  }

  function find(action: "previous" | "next"): void {
    ensureFresh();
    muya.find(action);
    updateCount();
    reveal();
  }

  function replace(isSingle: boolean): void {
    ensureFresh();
    replacing = true;
    // `isCaseSensitive` is forwarded to the search Muya re-runs afterwards.
    muya.replace(replaceInput.value, {
      isSingle,
      isRegexp: false,
      isCaseSensitive: caseSensitive,
    } as Parameters<Muya["replace"]>[1]);
    replacing = false;
    updateCount();
    reveal();
  }

  function setExpanded(v: boolean): void {
    expanded = v;
    replaceRow.style.display = v ? "" : "none";
    expandBtn.innerHTML = icon(v ? "chevron-down" : "chevron-right");
    expandBtn.title = v ? "Hide replace" : "Show replace";
  }

  // -- events ----------------------------------------------------------------
  searchInput.addEventListener("input", () => commit());
  expandBtn.addEventListener("click", () => {
    setExpanded(!expanded);
    (expanded ? replaceInput : searchInput).focus();
  });
  caseBtn.addEventListener("click", () => {
    caseSensitive = !caseSensitive;
    caseBtn.setAttribute("aria-pressed", String(caseSensitive));
    caseBtn.classList.toggle("td-search-btn-active", caseSensitive);
    commit();
  });
  prevBtn.addEventListener("click", () => find("previous"));
  nextBtn.addEventListener("click", () => find("next"));
  replaceBtn.addEventListener("click", () => replace(true));
  replaceAllBtn.addEventListener("click", () => replace(false));
  closeBtn.addEventListener("click", () => close());
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.target === replaceInput) replace(true);
      else find(e.shiftKey ? "previous" : "next");
    } else if (e.altKey && (e.key === "c" || e.key === "C")) {
      e.preventDefault();
      caseBtn.click();
    }
  });

  const onWindowKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && visible) close();
  };
  window.addEventListener("keydown", onWindowKey);

  function open(): void {
    if (!visible) {
      visible = true;
      panel.style.display = "";
    }
    // Prefill from a single-line selection (Typora / browser behaviour).
    const text = document.getSelection()?.toString() ?? "";
    if (text && !text.includes("\n")) searchInput.value = text;
    commit();
    searchInput.focus();
    searchInput.select();
  }

  function close(): void {
    if (!visible) return;
    visible = false;
    panel.style.display = "none";
    muya.search("");
    focusEditor();
  }

  return {
    open,
    close,
    toggle() {
      if (visible) close();
      else open();
    },
    refresh() {
      if (visible && !replacing) stale = true;
    },
    destroy() {
      window.removeEventListener("keydown", onWindowKey);
      anchor.remove();
    },
  };
}

// ---- icons ------------------------------------------------------------------

/** Inline 16px stroke icons (lucide outlines), matching toolbar.ts. */
const ICONS: Record<string, string> = {
  "chevron-right": '<polyline points="9 18 15 12 9 6"/>',
  "chevron-down": '<polyline points="6 9 12 15 18 9"/>',
  "chevron-up": '<polyline points="18 15 12 9 6 15"/>',
  close: '<line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/>',
  // A return arrow: apply the replacement to this one match.
  replace: '<polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
  // A double check: apply the replacement to every match.
  "replace-all": '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
};

function icon(name: string): string {
  return (
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"' +
    ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (ICONS[name] ?? "") +
    "</svg>"
  );
}

function iconButton(name: string, label: string): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "td-search-btn";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.innerHTML = icon(name);
  // Keep the editor selection alive: a button mousedown must not blur the
  // inputs / move focus in a way that collapses the match being acted on.
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  return btn;
}

function textButton(text: string, label: string): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "td-search-btn";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.textContent = text;
  // Keep the editor selection alive: a button mousedown must not blur the
  // inputs / move focus in a way that collapses the match being acted on.
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  return btn;
}
