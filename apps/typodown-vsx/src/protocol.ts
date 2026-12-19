// Messages exchanged between the extension host and the webview.

/** Theme setting from `typodown.theme`. */
export type ThemeSetting =
  | "editor"
  | "light"
  | "dark"
  | "dracula"
  | "nord"
  | "solarized-light"
  | "solarized-dark";

/** Host -> webview. */
export type HostMessage =
  | {
      type: "init";
      text: string;
      theme: ThemeSetting;
      imageBaseUri: string;
      tabSize: number;
    }
  | { type: "update"; text: string }
  | { type: "theme"; theme: ThemeSetting }
  | { type: "tabSize"; size: number };

/** Webview -> host. */
export type WebviewMessage =
  | { type: "ready" }
  | { type: "edit"; text: string }
  | { type: "openLink"; url: string };
