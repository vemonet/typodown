// Completion of the GFM alert kinds: typing `[!` at the start of a blockquote
// opens a list of the kinds (NOTE, TIP, ...), narrowed down as more is typed.
// Picking one turns the quote into an alert.
//
// It is a Muya UI plugin built on the base class of Muya's own pickers, which
// brings the positioning, the arrow / Tab / Enter navigation and the closing on
// Escape or a click elsewhere. Muya does not export that class, so it is taken
// from its code language picker.

import { CodeBlockLanguageSelector, type Muya } from "@muyajs/core";

interface Kind {
  name: string;
}
const KINDS: Kind[] = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"].map((name) => ({ name }));

/** `[!` and the letters typed so far, with the "]" Muya pairs the "[" with. */
const TYPING = /^\[!([a-z]*)\]?$/i;

/** The parts of a Muya paragraph content block used here. */
interface Content {
  blockName: string;
  text: string;
  domNode: HTMLElement | null;
  update(): void;
  setCursor(begin: number, end: number, needUpdate?: boolean): void;
}

/** The parts of Muya's scrolling picker base class used here. */
declare abstract class ScrollFloat {
  constructor(muya: Muya, name: string, options?: object);
  muya: Muya;
  scrollElement: HTMLElement | null;
  activeItem: unknown;
  /** Whether Muya leaves Enter, Tab and the arrows to this float while it is up. */
  capturesContentKeydown: boolean;
  renderArray: unknown[];
  listen(): void;
  show(reference: Element): void;
  hide(): void;
  selectItem(item: unknown): void;
}
const BaseScrollFloat = Object.getPrototypeOf(CodeBlockLanguageSelector) as typeof ScrollFloat;

/** The kinds to offer for the text of `block`, none unless it is the opening
 * of an alert: the first paragraph of a top-level blockquote (the only place
 * Muya makes alerts), holding only `[!...`. */
function matchingKinds(block: Content): Kind[] {
  if (block.blockName !== "paragraph.content") return [];
  const typed = TYPING.exec(block.text);
  const paragraph = block.domNode?.closest("p");
  if (!typed || !paragraph || paragraph.previousElementSibling) return [];
  const quote = paragraph.parentElement;
  const topLevel = quote?.parentElement?.classList.contains("mu-container");
  if (quote?.tagName !== "BLOCKQUOTE" || !topLevel) return [];
  const prefix = typed[1]!.toUpperCase();
  // Nothing to complete once a kind is written out in full.
  if (block.text.endsWith("]") && KINDS.some((kind) => kind.name === prefix)) return [];
  return KINDS.filter((kind) => kind.name.startsWith(prefix));
}

export class AlertPicker extends BaseScrollFloat {
  static pluginName = "alertPicker";
  private block: Content | null = null;

  constructor(muya: Muya, options = {}) {
    super(muya, "mu-list-picker", {
      placement: "bottom-start",
      offsetOptions: { mainAxis: 4, crossAxis: 0, alignmentAxis: 0 },
      ...options,
    });
    this.capturesContentKeydown = true;
    this.listen();
  }

  /** Open, narrow or close the list as the paragraph is typed in. */
  override listen(): void {
    super.listen();
    this.muya.eventCenter.on("content-change", ({ block }: { block: Content }) => {
      const kinds = matchingKinds(block);
      if (!kinds.length || !block.domNode) return this.hide();
      this.block = block;
      this.renderArray = kinds;
      this.activeItem = kinds[0];
      this.show(block.domNode);
      this.render();
    });
  }

  render(): void {
    const list = document.createElement("ul");
    for (const kind of this.renderArray as Kind[]) {
      const item = document.createElement("li");
      item.className = kind === this.activeItem ? "item active" : "item";
      item.dataset.label = kind.name;
      item.dataset.tdAlert = kind.name.toLowerCase();
      item.textContent = kind.name;
      item.addEventListener("click", () => this.selectItem(kind));
      list.append(item);
    }
    this.scrollElement?.replaceChildren(list);
  }

  getItemElement(kind: Kind): HTMLElement | null {
    return this.scrollElement?.querySelector(`[data-label="${kind.name}"]`) ?? null;
  }

  /** Complete the marker, which Muya then takes out as it makes the alert. */
  override selectItem(kind: Kind): void {
    const text = `[!${kind.name}]`;
    if (this.block) {
      this.block.text = text;
      this.block.setCursor(text.length, text.length, true);
      this.muya.updateParagraph(`github-alert ${kind.name}`);
    }
    super.selectItem(kind);
  }
}
