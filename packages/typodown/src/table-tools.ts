// Muya shows its table tools only while the mouse sits in a narrow band just
// outside the table. This also keeps them up for the cell holding the caret:
// the column toolbar above the caret's column, the row handle beside its row.
// Hovering another row or column still moves them there, as in Muya.

import { type Muya, TableColumnToolbar, TableDragBar } from "@muyajs/core";

/** The property Muya stores a DOM node's block under. */
const BLOCK = "__MUYA_BLOCK__";

/** The parts of Muya's table floats used here, private ones included. */
interface TableFloat {
  status: boolean; // shown
  floatBox: HTMLElement | null;
  options: unknown;
  show(reference: Element): void;
  hide(): void;
  render(barType?: string): void;
  block?: unknown; // column toolbar: the cell it acts on
  _block?: unknown; // drag bar: the cell it acts on
  _barType?: string | null; // drag bar: "right" (row) or "bottom" (column)
  _isDragTableBar?: boolean;
}

/** Muya's placement of the drag bar beside a row. */
const ROW_BAR_OPTIONS = {
  placement: "right",
  offsetOptions: { mainAxis: 0, crossAxis: 0, alignmentAxis: 0 },
  showArrow: false,
};

// One pin per live tool: shows the tool for the caret's cell and returns true,
// or returns false when there is nothing to show it for.
const pins = new WeakMap<object, () => boolean>();
let hideTool: ((this: TableFloat) => void) | undefined;

/** Make the table tools fall back to the caret's cell instead of hiding.
 * Muya binds `hide` when it creates the tools, so this must run before the
 * first editor is created. */
export function patchTableTools(): void {
  if (hideTool) return;
  // Both tools inherit the same `hide` from Muya's base float.
  // oxlint-disable-next-line typescript/unbound-method -- only ever invoked through .call
  const hide = (TableColumnToolbar.prototype as unknown as TableFloat).hide;
  hideTool = hide;
  for (const Tool of [TableColumnToolbar, TableDragBar]) {
    (Tool.prototype as unknown as TableFloat).hide = function (this: TableFloat) {
      if (!pins.get(this)?.()) hide.call(this);
    };
  }
}

export interface TableToolsHandle {
  /** Move the tools to the caret's cell, or hide them when it left the table. */
  sync(): void;
  destroy(): void;
}

/** Keep the table tools of `muya` on the cell holding the caret. `scroller` is
 * the element the document scrolls in. */
export function pinTableTools(muya: Muya, scroller: HTMLElement): TableToolsHandle {
  const tools = (muya as unknown as { _uiPlugins: Record<string, TableFloat> })._uiPlugins;
  const columnTools = tools.tableColumnTools!;
  const rowBar = tools.tableDragBar!;
  const blockOf = (el: Element): unknown => (el as unknown as Record<string, unknown>)[BLOCK];

  /** The table cell holding the caret, while the editor has focus. */
  const caretCell = (): HTMLTableCellElement | null => {
    if (!muya.domNode.contains(document.activeElement)) return null;
    const node = document.getSelection()?.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement;
    const cell = element?.closest<HTMLTableCellElement>("td.mu-table-cell");
    return cell && muya.domNode.contains(cell) ? cell : null;
  };
  /** Whether a viewport y coordinate is within the scrolled area. */
  const inView = (y: number): boolean => {
    const rect = scroller.getBoundingClientRect();
    return y >= rect.top && y <= rect.bottom;
  };

  // The column toolbar goes above the first cell of the caret's column.
  pins.set(columnTools, () => {
    const cell = caretCell();
    const head = cell?.closest("table")?.rows[0]?.cells[cell.cellIndex];
    if (!head || !inView(head.getBoundingClientRect().top)) return false;
    const block = blockOf(head);
    if (columnTools.status && columnTools.block === block) return true;
    columnTools.block = block;
    columnTools.show(head);
    columnTools.render();
    return true;
  });

  // The row handle goes right of the last cell of the caret's row.
  pins.set(rowBar, () => {
    if (rowBar._isDragTableBar) return false;
    const last = caretCell()?.parentElement?.lastElementChild;
    if (!last) return false;
    const rect = last.getBoundingClientRect();
    if (!inView((rect.top + rect.bottom) / 2)) return false;
    const block = blockOf(last);
    if (rowBar.status && rowBar._barType === "right" && rowBar._block === block) return true;
    rowBar.options = ROW_BAR_OPTIONS;
    rowBar._barType = "right";
    rowBar._block = block;
    rowBar.show(last);
    rowBar.render("right");
    return true;
  });

  // Muya swallows Tab, Enter, Escape and the up / down arrows while one of its
  // floats is up, and the column toolbar now stays up: do not count it as one.
  const uncount = (tool: unknown): void => {
    if (tool === columnTools) muya.ui.shownFloat.delete(tool as never);
  };
  muya.on("muya-float", uncount);

  const sync = (): void => {
    for (const tool of [columnTools, rowBar]) {
      // A tool under the mouse is about to be clicked: leave it to Muya.
      if (!pins.get(tool)!() && !tool.floatBox?.matches(":hover")) hideTool!.call(tool);
    }
  };
  document.addEventListener("selectionchange", sync);
  scroller.addEventListener("scroll", sync, { passive: true });

  return {
    sync,
    destroy() {
      muya.off("muya-float", uncount);
      document.removeEventListener("selectionchange", sync);
      scroller.removeEventListener("scroll", sync);
      pins.delete(columnTools);
      pins.delete(rowBar);
    },
  };
}
