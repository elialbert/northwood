export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
}

export const button = (text: string, onclick: () => void, title = "", className = "") => {
  const b = el("button", { type: "button", textContent: text, onclick, title, className });
  if (title) b.ariaLabel = title;
  return b;
};

/** What a new line says until someone writes it. */
export const BLANK = "…";

let redrawing = false; // taking a focused field out of the page also blurs it

/** A text field that saves on Enter or on leaving it. `key` lets it survive a redraw. */
export function field(key: string, value: string, label: string, save: (text: string) => void, opts: { long?: boolean; wrap?: boolean; empty?: boolean; enter?: () => void; unused?: () => void; className?: string } = {}) {
  const input = el(opts.long || opts.wrap ? "textarea" : "input", { value, ariaLabel: label, className: opts.className ?? "" });
  input.dataset.key = key;
  if (opts.wrap) (input as HTMLTextAreaElement).rows = 1; // grows with its text, but holds one line of dialogue
  let saved = value;
  const commit = () => {
    const text = opts.long ? input.value : input.value.replace(/\s+/g, " ").trim();
    if (text === saved) return;
    if (!text && !opts.empty) { input.value = saved; return; }
    saved = text;
    save(text);
  };
  input.addEventListener("blur", () => { if (!redrawing) commit(); });
  input.addEventListener("keydown", (e) => {
    const k = e as KeyboardEvent;
    if (k.key === "Escape") { input.value = saved; input.blur(); }
    // A new line nobody wrote anything in goes away again.
    if (opts.unused && (k.key === "Escape" || (k.key === "Enter" && !k.isComposing)) && input.value.trim() === saved && saved === BLANK) { e.preventDefault(); opts.unused(); return; }
    if (k.key !== "Enter" || opts.long || k.isComposing) return;
    e.preventDefault();
    commit();
    if (opts.enter) opts.enter(); else input.blur();
  });
  return input;
}

export function select(key: string, label: string, value: string, options: [value: string, text: string, group?: string][], change: (v: string) => void) {
  const s = el("select", { ariaLabel: label });
  const groups = new Map<string, HTMLElement>();
  for (const [v, t, group] of options) {
    let into: HTMLElement = s;
    if (group) {
      into = groups.get(group) ?? el("optgroup", { label: group });
      if (!groups.has(group)) { groups.set(group, into); s.append(into); }
    }
    into.append(el("option", { value: v, textContent: t, selected: v === value }));
  }
  s.dataset.key = key;
  s.onchange = () => change(s.value);
  return s;
}

/** Redraw part of the page without losing the field being typed in. */
export function redraw(draw: () => void) {
  const was = document.activeElement as HTMLInputElement | null;
  const key = was?.dataset?.key;
  const text = key && was!.tagName !== "SELECT" ? { value: was!.value, first: was!.defaultValue, a: was!.selectionStart, b: was!.selectionEnd } : null;
  redrawing = true;
  try { draw(); } finally { redrawing = false; }
  if (!key || document.activeElement === was) return;
  const now = document.querySelector<HTMLInputElement>(`[data-key="${CSS.escape(key)}"]`);
  if (!now) return;
  now.focus({ preventScroll: true });
  if (!text) return;
  if (text.value !== text.first) now.value = text.value; // typed but not saved yet
  now.setSelectionRange(text.a, text.b);
}
