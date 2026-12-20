// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, test, vi } from "vite-plus/test";
import { createTypodown, type Typodown } from "../src/index.ts";

beforeAll(() => {
  // jsdom lacks the layout APIs Muya's floating tools observe.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // jsdom has no execCommand; Muya's copy button calls it.
  if (!("execCommand" in document)) (document as Document).execCommand = () => false;
  // jsdom has no matchMedia; the editor reads it to follow the system theme.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

let editor: Typodown | undefined;

function mount(value: string): Typodown {
  editor = createTypodown(document.body, { value, toolbar: "hidden", outline: false });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

describe("content", () => {
  test("returns untouched markdown verbatim", () => {
    const md = "Setext\n======\n\n* star list\n";
    expect(mount(md).getValue()).toBe(md);
  });

  test("setValue replaces the document without calling onChange", () => {
    let calls = 0;
    editor = createTypodown(document.body, { value: "one", onChange: () => calls++ });
    editor.setValue("# two");
    expect(editor.getValue()).toBe("# two");
    expect(editor.wrapper.querySelector("h1")?.textContent).toContain("two");
    expect(calls).toBe(0);
  });

  test("raw mode shows the markdown source and back", () => {
    const ed = mount("# Title\n");
    ed.setRawMarkdown(true);
    expect(ed.isRawMarkdown()).toBe(true);
    expect(ed.wrapper.querySelector<HTMLTextAreaElement>(".td-source")?.value).toBe("# Title\n");
    ed.setRawMarkdown(false);
    expect(ed.wrapper.querySelector("h1")).not.toBeNull();
  });

  test("flags the empty document for the placeholder", () => {
    expect(mount("").wrapper.classList.contains("td-empty")).toBe(true);
    expect(mount("text").wrapper.classList.contains("td-empty")).toBe(false);
  });

  test("renders GFM alerts as alert blocks", () => {
    const ed = mount("> [!TIP]\n> Hello\n");
    const alert = ed.wrapper.querySelector<HTMLElement>("blockquote.mu-github-alert");
    expect(alert?.dataset.alertType).toBe("tip");
    expect(ed.getValue()).toBe("> [!TIP]\n> Hello\n");
  });
});

test("floating tools are tagged for the stylesheet and removed with the editor", () => {
  const floats = (): number => document.querySelectorAll("body > .typodown-float").length;
  const before = floats();
  const ed = mount("text\n");
  expect(floats()).toBeGreaterThan(before);
  ed.destroy();
  expect(floats()).toBe(before);
});

describe("select all", () => {
  /** Put the caret at the start of the first node matching `selector`, press
   * Mod+A `times` times, and return the selected text. */
  function selectAll(ed: Typodown, selector: string, times: number): string {
    const selection = document.getSelection()!;
    selection.collapse(ed.wrapper.querySelector(selector)!.firstChild, 0);
    for (let i = 0; i < times; i++) {
      ed.muya.domNode.dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", ctrlKey: true, metaKey: true, bubbles: true }),
      );
    }
    return selection.toString();
  }
  const doc = "Before\n\n```js\nconst x = 1;\nconst y = 2;\n```\n\nAfter\n";

  test("takes the code block first, then the document", () => {
    const ed = mount(doc);
    expect(selectAll(ed, ".mu-codeblock-content", 1)).toBe("const x = 1;\nconst y = 2;");
    const all = selectAll(ed, ".mu-codeblock-content", 2);
    expect(all).toContain("Before");
    expect(all).toContain("After");
  });

  test("takes the document from a paragraph", () => {
    const all = selectAll(mount(doc), ".mu-container > p .mu-content", 1);
    expect(all).toContain("const x = 1;");
    expect(all).toContain("After");
  });
});

// A VS Code webview forwards the keys that reach its window to the workbench,
// which would undo in its own history of the file on top of Muya's.
test("undo and redo keys stay in the editor", () => {
  const ed = mount("Text\n");
  const seen: string[] = [];
  const listener = (event: KeyboardEvent): void => void seen.push(event.key);
  window.addEventListener("keydown", listener);
  for (const init of [{ key: "z" }, { key: "z", shiftKey: true }, { key: "y" }, { key: "b" }]) {
    ed.muya.domNode.dispatchEvent(
      new KeyboardEvent("keydown", { ...init, ctrlKey: true, metaKey: true, bubbles: true }),
    );
  }
  // In the markdown source too, where undo is the one of the text field.
  ed.setRawMarkdown(true);
  ed.wrapper
    .querySelector("textarea")!
    .dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, metaKey: true, bubbles: true }),
    );
  window.removeEventListener("keydown", listener);
  expect(seen).toEqual(["b"]);
});

describe("caret", () => {
  test("a selection already in place is not rewritten", () => {
    const ed = mount("Hello world\n\nAfter\n");
    const content = ed.wrapper.querySelector<HTMLElement>(".mu-container > p .mu-content")!;
    const block = (content as unknown as Record<string, { setCursor(a: number, b: number): void }>)
      .__MUYA_BLOCK__!;
    const text = content.querySelector(".mu-plain-text")!.firstChild!;
    const selection = document.getSelection()!;
    selection.collapse(text, 3);
    const cleared = vi.spyOn(selection, "removeAllRanges");
    const extended = vi.spyOn(selection, "extend");

    // What Muya does after a tap: set the caret where the tap put it.
    block.setCursor(3, 3);
    expect(cleared).not.toHaveBeenCalled();
    expect(extended).not.toHaveBeenCalled();

    block.setCursor(5, 5);
    expect(selection.anchorNode).toBe(text);
    expect(selection.anchorOffset).toBe(5);
    block.setCursor(5, 8);
    expect(selection.toString()).toBe(" wo");
    block.setCursor(5, 5);
    expect(selection.isCollapsed).toBe(true);
    expect(selection.anchorOffset).toBe(5);
  });
});

describe("table tools", () => {
  /** Put the caret in the first node matching `selector` and report it. */
  function caretIn(ed: Typodown, selector: string): void {
    ed.muya.domNode.focus();
    document.getSelection()!.collapse(ed.wrapper.querySelector(selector), 0);
    document.dispatchEvent(new Event("selectionchange"));
  }

  test("show for the cell holding the caret, without swallowing keys", () => {
    const ed = mount("| A | B |\n| --- | --- |\n| 1 | 2 |\n\nAfter\n");
    const tools = (
      ed.muya as unknown as {
        _uiPlugins: Record<string, { status: boolean; capturesContentKeydown: boolean }>;
      }
    )._uiPlugins;
    const shown = (): boolean[] => [tools.tableColumnTools!.status, tools.tableDragBar!.status];
    expect(shown()).toEqual([false, false]);

    caretIn(ed, "tr:nth-child(2) td:nth-child(2) .mu-content");
    expect(shown()).toEqual([true, true]);
    // Muya ignores Tab, Enter and the arrows while a float capturing them is up.
    expect(tools.tableColumnTools!.capturesContentKeydown).toBe(false);

    caretIn(ed, ".mu-container > p .mu-content");
    expect(shown()).toEqual([false, false]);
  });
});

describe("directive containers", () => {
  /** The directive data attributes of each top-level block. */
  function tags(ed: Typodown): string[] {
    return Array.from(ed.wrapper.querySelectorAll<HTMLElement>(".mu-container > *"), (el) =>
      Object.entries(el.dataset)
        .filter(([key]) => key.startsWith("tdDirective"))
        .map(([key, value]) => (value ? `${key}=${value}` : key))
        .join(" "),
    );
  }

  test("tags a single-paragraph container", () => {
    expect(tags(mount(":::tip Custom label\nBody\n:::\n"))).toEqual([
      "tdDirective=tip tdDirectiveOpen tdDirectiveTitle=Custom label tdDirectiveClose",
    ]);
  });

  test("tags a container spread over several blocks", () => {
    expect(tags(mount(":::danger[Careful]\n\nBody\n\n- item\n\n:::\n\nAfter\n"))).toEqual([
      "tdDirective=caution tdDirectiveOpen tdDirectiveTitle=Careful",
      "tdDirective=caution",
      "tdDirective=caution",
      "tdDirective=caution tdDirectiveClose",
      "",
    ]);
  });

  test("defaults the title to the kind", () => {
    const open = mount(":::info\nBody\n:::\n").wrapper.querySelector("p");
    expect(open?.dataset.tdDirectiveTitle).toBe("Info");
    expect(open?.dataset.tdDirective).toBe("note");
  });

  test("ignores unknown kinds and unclosed containers", () => {
    expect(tags(mount(":::unknown\nBody\n:::\n\n:::tip\n\nNever closed\n"))).toEqual(["", "", ""]);
  });
});

describe("alert kind completion", () => {
  interface Picker {
    status: boolean;
    renderArray: { name: string }[];
    selectItem(item: { name: string }): void;
  }
  /** The picker, after reporting an edit of the first block matching `selector`. */
  function typeIn(ed: Typodown, selector: string): Picker {
    const content = ed.wrapper.querySelector(selector) as unknown as { __MUYA_BLOCK__: object };
    ed.muya.eventCenter.emit("content-change", { block: content.__MUYA_BLOCK__ });
    return (ed.muya as unknown as { _uiPlugins: Record<string, Picker> })._uiPlugins.alertPicker!;
  }

  test("offers the kinds matching what is typed at the start of a blockquote", () => {
    const kinds = (md: string, selector: string): string[] => {
      const picker = typeIn(mount(md), selector);
      const names = picker.status ? picker.renderArray.map((kind) => kind.name) : [];
      editor?.destroy();
      return names;
    };
    const all = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"];
    expect(kinds("> [!", "blockquote .mu-content")).toEqual(all);
    expect(kinds("> [!]", "blockquote .mu-content")).toEqual(all);
    expect(kinds("> [!c", "blockquote .mu-content")).toEqual(["CAUTION"]);
    // Not an alert opening: already complete, not the first line, not a quote.
    expect(kinds("> [!TIP]", "blockquote .mu-content")).toEqual([]);
    expect(kinds("> one\n>\n> [!", "blockquote p:last-child .mu-content")).toEqual([]);
    expect(kinds("[!", "p .mu-content")).toEqual([]);
  });

  test("turns the quote into an alert of the chosen kind", () => {
    const ed = mount("> [!]");
    const picker = typeIn(ed, "blockquote .mu-content");
    picker.selectItem(picker.renderArray[1]!);
    const alert = ed.wrapper.querySelector<HTMLElement>("blockquote.mu-github-alert");
    expect(alert?.dataset.alertType).toBe("tip");
    expect(ed.muya.getMarkdown().trimEnd()).toBe("> [!TIP]\n>");
  });
});

describe("code blocks", () => {
  test("the copy button confirms the copy", async () => {
    const ed = mount("```js\nconst x = 1;\n```\n");
    const button = ed.wrapper.querySelector<HTMLElement>(".mu-code-copy")!;
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
    expect(button.classList.contains("mu-copy-success")).toBe(true);
  });
});

describe("inline SVG", () => {
  const svg =
    '<svg viewBox="0 0 2 2" width="16" height="16"><path fill="currentColor" d="M0 0h2v2z"/></svg>';

  test("is drawn as an image, in table cells too", () => {
    const md = `${svg} icon\n\n| a |\n| --- |\n| ${svg} cell |\n`;
    const ed = mount(md);
    const drawn = ed.wrapper.querySelectorAll<HTMLElement>("span.td-inline-svg");
    expect(drawn).toHaveLength(2);
    expect(drawn[1]!.closest("td")).not.toBeNull();
    for (const el of drawn) {
      const image = decodeURIComponent(el.style.getPropertyValue("--td-svg"));
      expect(image).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"');
      expect(image).not.toContain("currentColor");
      expect(el.style.getPropertyValue("--td-svg-w")).toBe("16px");
    }
    // No live SVG element: the markup never runs as part of the page.
    expect(ed.wrapper.querySelector(".mu-editor svg.mu-raw-html")).toBeNull();
    expect(ed.getValue()).toBe(md);
  });
});
