// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, test } from "vite-plus/test";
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

/** The hrefs of the links rendered in each top-level paragraph. */
function links(ed: Typodown): string[][] {
  return Array.from(ed.wrapper.querySelectorAll(".mu-container > p"), (p) =>
    Array.from(p.querySelectorAll(".mu-link"), (a) => a.getAttribute("href") ?? ""),
  );
}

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

  test("tags GFM alerts", () => {
    const quote = mount("> [!TIP]\n> Hello\n").wrapper.querySelector("blockquote");
    expect(quote?.getAttribute("data-td-alert")).toBe("tip");
  });
});

test("floating tools are kept inside the editor", async () => {
  mount("text\n");
  const float = document.querySelector<HTMLElement>(".typodown-float")!;
  float.style.left = "-34px"; // where Muya centres the tool of a badge at a line start
  await new Promise((resolve) => setTimeout(resolve));
  expect(float.style.left).toBe("4px");
  float.style.left = "-9999px"; // parked while hidden: left alone
  await new Promise((resolve) => setTimeout(resolve));
  expect(float.style.left).toBe("-9999px");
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

describe("table tools", () => {
  /** Put the caret in the first node matching `selector` and report it. */
  function caretIn(ed: Typodown, selector: string): void {
    ed.muya.domNode.focus();
    document.getSelection()!.collapse(ed.wrapper.querySelector(selector), 0);
    document.dispatchEvent(new Event("selectionchange"));
  }

  test("show for the cell holding the caret, without swallowing keys", () => {
    const ed = mount("| A | B |\n| --- | --- |\n| 1 | 2 |\n\nAfter\n");
    const tools = (ed.muya as unknown as { _uiPlugins: Record<string, { status: boolean }> })
      ._uiPlugins;
    const shown = (): boolean[] => [tools.tableColumnTools!.status, tools.tableDragBar!.status];
    expect(shown()).toEqual([false, false]);

    caretIn(ed, "tr:nth-child(2) td:nth-child(2) .mu-content");
    expect(shown()).toEqual([true, true]);
    // Muya ignores Tab, Enter and the arrows while a float counts as shown.
    expect(ed.muya.ui.shownFloat.size).toBe(0);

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

// Regressions of the Muya 0.2.0 inline lexer, see src/muya-fixes.ts.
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

  test("writes the chosen kind", async () => {
    const ed = mount("> [!]");
    const picker = typeIn(ed, "blockquote .mu-content");
    picker.selectItem(picker.renderArray[1]!);
    // Muya batches the edits made to its document state.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ed.muya.getMarkdown().trimEnd()).toBe("> [!TIP]\n>");
  });
});

describe("code blocks", () => {
  test("the copy button is tagged after a click", () => {
    const ed = mount("```js\nconst x = 1;\n```\n");
    const button = ed.wrapper.querySelector<HTMLElement>(".mu-code-copy")!;
    button.firstElementChild!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(button.classList.contains("td-copied")).toBe(true);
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

describe("links", () => {
  test("render when more links, images or parentheses follow", () => {
    const ed = mount(
      [
        "[a](https://a.com) and [b](https://b.com) end",
        "[a](/x) and (parens) end",
        "[a](/x) and ![img](/y.png)",
        "[wiki](https://en.wikipedia.org/wiki/Foo_(bar)) and [b](/y)",
      ].join("\n\n"),
    );
    expect(links(ed)).toEqual([
      ["https://a.com", "https://b.com"],
      ["/x"],
      ["/x"],
      ["https://en.wikipedia.org/wiki/Foo_(bar)", "/y"],
    ]);
  });

  test("render when punctuation follows a URL with a path", () => {
    const ed = mount("[M](https://x.com/items?id=1), then\n\nsee [M](https://x.com/a/b): then");
    expect(links(ed)).toEqual([["https://x.com/items?id=1"], ["https://x.com/a/b"]]);
  });

  test("leave code spans alone", () => {
    expect(links(mount("`[a](/x)` and [b](/y)"))).toEqual([["/y"]]);
  });

  test("restore RegExp.prototype.exec", () => {
    mount("text");
    expect(RegExp.prototype.exec.toString()).toContain("[native code]");
  });
});
