// src/plugin.tsx
import { host, TRANSCRIPT_DIRECTIVE_AREA } from "@hermes/plugin-sdk";

// src/host/actions.ts
import { createContext } from "react";

// src/lib/icons.ts
var ICON_NAMES = [
  "mail",
  "rupee",
  "bell",
  "cal",
  "check",
  "clock",
  "chart",
  "photo",
  "spark",
  "chat",
  "brain",
  "sun",
  "moon",
  "sunset",
  "note",
  "globe",
  "search",
  "heart",
  "plane",
  "bed",
  "food",
  "walk",
  "pin",
  "trophy",
  "lock",
  "star",
  "leaf",
  "flame",
  "ticket",
  "info",
  "alert"
];

// src/core/fields.ts
function num(v) {
  if (typeof v === "number" && isFinite(v)) return v;
  return null;
}
function str(v, max = 120) {
  if (typeof v !== "string") return void 0;
  const trimmed = v.trim();
  if (!trimmed) return void 0;
  return trimmed.slice(0, max);
}
function firstText(values, max = 120) {
  for (const v of values) {
    const found = str(v, max);
    if (found !== void 0) return found;
  }
  return void 0;
}
function cutAtWord(text, max) {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const lastSpace = room.search(/\s\S*$/);
  const cut2 = lastSpace > max / 2 ? room.slice(0, lastSpace) : room;
  return `${cut2.replace(/[\s,;:.–—-]+$/, "")}\u2026`;
}
function firstWords(values, max = 120) {
  const found = firstText(values, Infinity);
  return found === void 0 ? void 0 : cutAtWord(found, max);
}
function firstList(values) {
  return values.find((v) => Array.isArray(v));
}
function icon(v) {
  if (ICON_NAMES.includes(v)) return v;
  return void 0;
}
function boardId(v) {
  return typeof v === "string" && /^[0-9a-f]{8}$/.test(v) ? v : void 0;
}
function version(v) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 9999) return void 0;
  return v;
}
function align(v) {
  if (typeof v !== "string") return void 0;
  const word = v.trim().toLowerCase();
  return word === "left" || word === "center" || word === "right" ? word : void 0;
}
function slug(v) {
  if (typeof v === "string" && /^[a-z][a-z0-9_-]{0,23}$/.test(v)) return v;
  return void 0;
}
function https(v) {
  if (typeof v === "string" && /^https:\/\//.test(v)) return v;
  return void 0;
}
var LOOPBACK_HTTP = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?(?:[/?#]|$)/i;
function safeLink(v) {
  if (typeof v !== "string") return void 0;
  const url = v.trim();
  if (/^https:\/\//i.test(url)) return url;
  if (LOOPBACK_HTTP.test(url)) return url;
  return void 0;
}
function clean(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0));
}
var Trail = class _Trail {
  path;
  dropped;
  constructor(path = "", dropped = []) {
    this.path = path;
    this.dropped = dropped;
  }
  /** One step deeper: new Trail("1").at("groups").at(2).path → "1.groups.2" */
  at(step) {
    const path = this.path ? `${this.path}.${step}` : String(step);
    return new _Trail(path, this.dropped);
  }
  drop(why) {
    this.dropped.push({ path: this.path, why });
    return null;
  }
};
function keepFirst(items, max, here, what) {
  if (items.length > max) here.drop(`kept the first ${max} ${what} of ${items.length}`);
  return items.slice(0, max);
}
function textOrNumber(v, max = 120) {
  if (num(v) !== null) return String(v);
  return str(v, max);
}
function firstTextOrNumber(values, max = 120) {
  for (const v of values) {
    const found = textOrNumber(v, max);
    if (found !== void 0) return found;
  }
  return void 0;
}
var AT_REFERENCE = /@\w[\w-]*:|@(?:diff|staged)\b/;
var NO_SEND = "a button's message can't start with / @ or ! or carry @-references";
function actsBeforeTheModel(message) {
  if (typeof message !== "string") return false;
  const text = message.replace(/[\p{Cf}\p{Cc}]/gu, (c) => c === "\n" || c === "	" ? c : "").trim();
  return /^[/@!]/.test(text) || AT_REFERENCE.test(text);
}

// src/host/actions.ts
var BlockActions = createContext({ send: async () => "nowhere", fill: () => {
} });
var MAX_SENT = 120;
var SENT_WORDS = {
  sent: "Sent to chat.",
  drafted: "In the composer \u2014 press Send.",
  blocked: "Blocked from sending \u2014 in the composer \u2014 press Send.",
  failed: "Send failed \u2014 nothing was sent or kept.",
  closed: "Not sent \u2014 open this board's chat to answer.",
  nowhere: "No chat here."
};
function composerActions(composer, sessionId) {
  const at2 = typeof sessionId === "string" && sessionId.trim() ? sessionId.trim() : null;
  const insert = async (text) => {
    await composer?.insertText(at2, text, { mode: "block" });
  };
  const fill = (text) => {
    insert(text).then(() => composer?.focus(at2)).catch(() => {
    });
  };
  const draft = async (text) => {
    let taken = false;
    try {
      taken = await composer?.insertText(at2, text, { mode: "block" }) === true;
    } catch {
      return "died";
    }
    if (taken) {
      try {
        composer?.focus(at2);
      } catch {
      }
    }
    return taken ? "taken" : "refused";
  };
  const notKept = (how) => how === "refused" && at2 !== null ? "closed" : "failed";
  return {
    async send(text, opts) {
      if (!composer) return "nowhere";
      const guarded = actsBeforeTheModel(text);
      if (guarded || !opts?.force && text.length > MAX_SENT) {
        const how2 = await draft(text);
        return how2 === "taken" ? guarded ? "blocked" : "drafted" : notKept(how2);
      }
      try {
        if (composer.submit(at2, text)) return "sent";
      } catch {
      }
      const how = await draft(text);
      return how === "taken" ? "drafted" : notKept(how);
    },
    fill
  };
}

// src/host/BlockTag.tsx
import { useContext as useContext20, useEffect as useEffect12, useLayoutEffect as useLayoutEffect6, useReducer, useRef as useRef21, useState as useState31 } from "react";

// src/core/Blocks.tsx
import { Component as ReactComponent, createContext as createContext4, Fragment as Fragment22, useContext as useContext17 } from "react";

// src/blocks/flow/highlight.tsx
import { createContext as createContext2, useCallback, useContext, useMemo, useState } from "react";
import { jsx } from "react/jsx-runtime";
var FlowWalks = createContext2({ walks: /* @__PURE__ */ new Map(), setWalk: () => {
} });
function FlowLightBoard({ children }) {
  const [walks, setWalks] = useState(() => /* @__PURE__ */ new Map());
  const setWalk = useCallback((flow, walk) => {
    setWalks((was) => {
      const old = was.get(flow);
      if (old === walk || old && walk && old.steps === walk.steps && old.at === walk.at && old.from === walk.from) return was;
      const next = new Map(was);
      if (walk === void 0) next.delete(flow);
      else next.set(flow, walk);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ walks, setWalk }), [walks, setWalk]);
  return /* @__PURE__ */ jsx(FlowWalks.Provider, { value, children });
}
function useWalk(flow) {
  const { walks } = useContext(FlowWalks);
  return flow === void 0 ? void 0 : walks.get(flow);
}
function useSetWalk() {
  return useContext(FlowWalks).setWalk;
}

// src/blocks/actions/Actions.tsx
import { useContext as useContext2 } from "react";

// src/lib/Icon.tsx
import { jsx as jsx2 } from "react/jsx-runtime";
var PATHS = {
  mail: '<path d="M4 6h16v12H4z"/><path d="m4 7 8 6 8-6"/>',
  rupee: '<path d="M7 5h10M7 9h10M13 19 8 13h2a4 4 0 0 0 0-8"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
  note: '<path d="M6 4h9l4 4v12H6z"/><path d="M14 4v5h5M9 13h7M9 17h5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
  chart: '<path d="M4 19h16"/><path d="m5 15 4-5 4 3 6-7"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 4 3 3-2 4 3"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  chat: '<path d="M20 12a8 8 0 0 1-11.5 7.2L4 20l1-4.2A8 8 0 1 1 20 12z"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3V4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  sunset: '<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 4v3M4.9 8.9l1.4 1.4M19.1 8.9l-1.4 1.4"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  plane: '<path d="M10.5 13.5 3 11l1.5-1.5 7.5 1L16 6.5a2 2 0 0 1 3 3L15 13.5l1 7.5L14.5 22.5 12 15z"/>',
  bed: '<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>',
  food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 21V3c-2 1.5-3 4-3 7h3"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2-6 2.5 2V21M9 12l2-4 3 1 2 3M11 8l-2 5"/>',
  pin: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9.5 17h5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19l7-7"/>',
  flame: '<path d="M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 4-3 6-1-1-1.5-2-1.5-3C7 10 6 12.5 6 15a6 6 0 0 0 6 6z"/>',
  ticket: '<path d="M4 8a2 2 0 0 0 0 4v4h16v-4a2 2 0 0 1 0-4V4H4zM14 4v16" transform="translate(0 2) scale(1 .9)"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>',
  alert: '<path d="M12 4.5 21 19.5H3z"/><path d="M12 10.5v4M12 17v.01"/>'
};
function Icon({ name, size = 16, stroke = 2 }) {
  return /* @__PURE__ */ jsx2(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: stroke,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      dangerouslySetInnerHTML: { __html: PATHS[name] }
    }
  );
}

// src/blocks/actions/Actions.tsx
import { jsx as jsx3, jsxs } from "react/jsx-runtime";
function Actions({ items }) {
  const { send } = useContext2(BlockActions);
  return /* @__PURE__ */ jsx3("div", { className: "hb-actions", children: items.map((a, i) => /* @__PURE__ */ jsxs("button", { type: "button", className: "hb-pill", title: a.run, onClick: () => send(a.run), children: [
    /* @__PURE__ */ jsx3(Icon, { name: "spark", size: 14, stroke: 2.2 }),
    a.label
  ] }, i)) });
}
function Button({ label: label2, run, url }) {
  const { send } = useContext2(BlockActions);
  if (run) {
    return /* @__PURE__ */ jsx3("div", { className: "hb-actions", children: /* @__PURE__ */ jsxs("button", { type: "button", className: "hb-pill", title: run, onClick: () => send(run), children: [
      /* @__PURE__ */ jsx3(Icon, { name: "spark", size: 14, stroke: 2.2 }),
      label2
    ] }) });
  }
  return /* @__PURE__ */ jsx3("div", { className: "hb-actions", children: /* @__PURE__ */ jsxs("a", { className: "hb-pill", href: url, target: "_blank", rel: "noreferrer", children: [
    /* @__PURE__ */ jsx3(Icon, { name: "globe", size: 14, stroke: 2.2 }),
    label2
  ] }) });
}

// src/blocks/actions/read.ts
var MAX_BUTTONS = 3;
function readActions(raw, here) {
  const list = firstList([raw.items, raw.buttons]);
  if (!list) return here.drop("actions needs items");
  const items = [];
  list.forEach((item, i) => {
    const label2 = firstText([item?.label, item?.text], 40);
    const run = firstText([item?.run, item?.ask, item?.message], 300);
    if (!label2 || !run) {
      here.at("items").at(i).drop("button needs a label and a run message");
      return;
    }
    if (actsBeforeTheModel(run)) {
      here.at("items").at(i).drop(NO_SEND);
      return;
    }
    items.push({ label: label2, run });
  });
  if (!items.length) return here.drop("actions has no usable button");
  return { type: "actions", items: keepFirst(items, MAX_BUTTONS, here, "buttons") };
}
function readButton(raw, here) {
  const label2 = firstText([raw.label, raw.text], 40);
  if (!label2) return here.drop("button needs a label");
  const run = firstText([raw.run, raw.ask, raw.message], 300);
  const url = https(raw.url);
  if (!run && !url) return here.drop("button needs run or an https url");
  if (actsBeforeTheModel(run)) return here.drop(NO_SEND);
  return clean({ type: "button", label: label2, run, url });
}

// src/blocks/atoms/Atoms.tsx
import { useState as useState2 } from "react";

// src/lib/locale.ts
function userLocale() {
  return typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US";
}
function usesLakhCrore() {
  return /-IN$/.test(userLocale());
}

// src/lib/format.ts
function formatIndian(v, digits) {
  return v.toLocaleString("en-IN", { maximumFractionDigits: digits });
}
function formatChange(change, unit = "%") {
  if (change === null || change === void 0 || !isFinite(change)) return "";
  const v = Math.abs(change).toFixed(1);
  const u = unit === "pt" ? " pt" : "%";
  return change > 0 ? `\u25B2 ${v}${u}` : change < 0 ? `\u25BC ${v}${u}` : `${v}${u}`;
}
var MONEY = /^([$₹€£¥])(Cr|K|M|B)?$/;
var MONEY_IN_WORDS = /^([$₹€£¥])(\s?\p{L}[\p{L} .]{0,11})$/u;
function formatAmount(v, unit) {
  const usual = MONEY.exec(unit ?? "");
  const m = usual ?? MONEY_IN_WORDS.exec(unit ?? "");
  if (!m) return null;
  const [, sym, scale = ""] = m;
  const abs = Math.abs(v);
  const digits = abs >= 1e3 ? 0 : usual ? scale ? 1 : 2 : abs >= 100 ? 1 : 2;
  const n = sym === "\u20B9" ? formatIndian(abs, digits) : formatNumber(abs, { digits });
  return `${v < 0 ? "-" : ""}${sym}${n}${scale === "Cr" ? " Cr" : scale}`;
}
function formatNumber(v, { digits } = {}) {
  const abs = Math.abs(v);
  if (digits === void 0) digits = abs >= 1e3 ? 0 : abs >= 100 ? 1 : 2;
  return v.toLocaleString(userLocale(), { maximumFractionDigits: digits });
}
function formatCompact(v, locale = userLocale()) {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumSignificantDigits: 3 }).format(v);
}
function formatPercent(v, digits = 1) {
  return `${formatNumber(v, { digits })}%`;
}
function formatWithUnit(v, unit) {
  const money = formatAmount(v, unit);
  if (money !== null) return money;
  const n = formatNumber(v);
  if (unit === "%") return `${n}%`;
  if (!unit) return n;
  const isPluralWord = /^[a-z]{3,}s$/i.test(unit);
  if (v === 1 && isPluralWord) return `${n} ${unit.slice(0, -1)}`;
  return `${n} ${unit}`;
}

// src/lib/InlineText.tsx
import { Fragment, jsx as jsx4 } from "react/jsx-runtime";
function InlineText({ text }) {
  const parts2 = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts2.push(text.slice(last, match.index));
    parts2.push(/* @__PURE__ */ jsx4("strong", { children: match[1] }, match.index));
    last = match.index + match[0].length;
  }
  if (last < text.length) parts2.push(text.slice(last));
  return /* @__PURE__ */ jsx4(Fragment, { children: parts2 });
}

// src/blocks/atoms/Atoms.tsx
import { jsx as jsx5, jsxs as jsxs2 } from "react/jsx-runtime";
function Heading({ text }) {
  return /* @__PURE__ */ jsx5("div", { className: "hb-heading", children: /* @__PURE__ */ jsx5(InlineText, { text }) });
}
function Text({ text }) {
  return /* @__PURE__ */ jsx5("div", { className: "hb-text", children: /* @__PURE__ */ jsx5(InlineText, { text }) });
}
function Divider() {
  return /* @__PURE__ */ jsx5("div", { className: "hb-divider", role: "separator" });
}
function Badge({ text, tone: tone4 }) {
  return /* @__PURE__ */ jsx5("div", { className: "hb-badge", children: /* @__PURE__ */ jsx5("span", { className: `hb-chip hb-chip-${tone4 ?? "plain"}`, children: text }) });
}
function LinkLine({ text, url }) {
  return /* @__PURE__ */ jsx5("div", { className: "hb-link", children: /* @__PURE__ */ jsxs2("a", { href: url, target: "_blank", rel: "noreferrer", children: [
    /* @__PURE__ */ jsx5(Icon, { name: "globe", size: 14, stroke: 2.2 }),
    text
  ] }) });
}
function Picture({ url, caption: caption2 }) {
  const [failed, setFailed] = useState2(false);
  if (failed) return null;
  return /* @__PURE__ */ jsxs2("figure", { className: "hb-image", children: [
    /* @__PURE__ */ jsx5("img", { src: url, alt: caption2 ?? "", loading: "lazy", referrerPolicy: "no-referrer", onError: () => setFailed(true) }),
    caption2 && /* @__PURE__ */ jsx5("figcaption", { children: caption2 })
  ] });
}
function barAmount(value, max, unit) {
  if (value === null) return "no data";
  if (max === 100 && !unit) return `${value}%`;
  const money = formatAmount(value, unit);
  if (money !== null) return `${money} / ${formatAmount(max, unit)}`;
  const amount = `${formatNumber(value, { digits: 3 })} / ${formatNumber(max, { digits: 3 })}`;
  return unit ? `${amount} ${unit}` : amount;
}
function Bar({ label: label2, value, max, unit }) {
  const share = value === null ? 0 : Math.max(0, Math.min(1, value / max));
  return /* @__PURE__ */ jsxs2("div", { className: "hb-card hb-bar", children: [
    /* @__PURE__ */ jsxs2("div", { className: "hb-bar-head", children: [
      /* @__PURE__ */ jsx5("span", { className: "hb-bar-label", children: label2 }),
      /* @__PURE__ */ jsx5("span", { className: "hb-bar-amount", children: barAmount(value, max, unit) })
    ] }),
    /* @__PURE__ */ jsx5("div", { className: "hb-bar-track", children: /* @__PURE__ */ jsx5("span", { className: "hb-bar-fill", style: { width: `${share * 100}%` } }) })
  ] });
}

// src/blocks/atoms/read.ts
function readHeading(raw, here) {
  const text = firstText([raw.text, raw.title], 80);
  if (!text) return here.drop("heading needs text");
  return { type: "heading", text };
}
function readText(raw, here) {
  const text = firstWords([raw.text, raw.content, raw.body], 600);
  if (!text) return here.drop("text needs text");
  return { type: "text", text };
}
function readDivider() {
  return { type: "divider" };
}
function badgeTone(v) {
  const word = typeof v === "string" ? v.toLowerCase() : "";
  if (["good", "success", "positive", "ok"].includes(word)) return "good";
  if (["warn", "warning", "bad", "negative", "danger"].includes(word)) return "warn";
  return void 0;
}
function readBadge(raw, here) {
  const text = firstWords([raw.text, raw.label], 40);
  if (!text) return here.drop("badge needs text");
  return clean({ type: "badge", text, tone: badgeTone(raw.tone) });
}
function readLink(raw, here) {
  const url = https(raw.url) ?? https(raw.href);
  if (!url) return here.drop("link needs an https url");
  const text = firstText([raw.text, raw.label, raw.title], 80) ?? siteName(url);
  return { type: "link", text, url };
}
function siteName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
function readImage(raw, here) {
  const url = https(raw.url) ?? https(raw.src) ?? https(raw.image);
  if (!url) return here.drop("image needs an https url");
  return clean({ type: "image", url, caption: firstText([raw.caption, raw.alt, raw.title], 80) });
}
function readBar(raw, here) {
  const label2 = firstText([raw.label, raw.title], 40);
  if (!label2) return here.drop("bar needs a label");
  const value = num(raw.value);
  if (value === null && raw.value !== null) return here.drop("bar needs a numeric value");
  let max = num(raw.max) ?? num(raw.goal) ?? num(raw.total) ?? 100;
  if (max <= 0) max = 100;
  return clean({ type: "bar", label: label2, value, max, unit: str(raw.unit, 12) });
}

// src/blocks/calculator/Calculator.tsx
import { useMemo as useMemo6 } from "react";

// src/core/blockState.ts
import { createContext as createContext3, useContext as useContext3, useEffect, useRef, useState as useState3 } from "react";

// src/core/living-identity.ts
var POSITIONAL_PATH = /^\d+(?:\.[A-Za-z_]+(?:\.\d+)*)*$/;
var DESCENDANTS = "\u25C7";
function holdsBlocks(v) {
  if (Array.isArray(v)) return v.some(holdsBlocks);
  if (v === null || typeof v !== "object") return false;
  if (typeof v.type === "string") return true;
  return Object.values(v).some(holdsBlocks);
}
function canonicalize(v, root) {
  if (!root && holdsBlocks(v)) return DESCENDANTS;
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map((e) => canonicalize(e, false)).join(",")}]`;
  const o = v;
  const positional = typeof o.type === "string" && typeof o.path === "string" && POSITIONAL_PATH.test(o.path);
  const keys = Object.keys(o).filter((k) => !(positional && k === "path")).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(o[k], false)}`).join(",")}}`;
}
function identityOf(block) {
  const json = canonicalize(block, true);
  let h = 2166136261;
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16);
}
var freshSeq = 0;
var mintOf = (b) => `${identityOf(b)}:~${freshSeq += 1}`;
var mounted = /* @__PURE__ */ new WeakMap();
var carried = /* @__PURE__ */ new WeakMap();
function noteMounted(block, key) {
  mounted.set(block, key);
}
function carriedKey(block) {
  return carried.get(block);
}
function mintKey(block) {
  return mintOf(block);
}
function existingKey(obj) {
  return carried.get(obj) ?? mounted.get(obj) ?? mintOf(obj);
}
var isBlock = (v) => typeof v === "object" && v !== null && !Array.isArray(v) && typeof v.type === "string";
function overlap(a, b) {
  const pool = /* @__PURE__ */ new Map();
  for (const x of a) pool.set(x, (pool.get(x) ?? 0) + 1);
  let n = 0;
  for (const y of b) {
    const c = pool.get(y) ?? 0;
    if (c > 0) {
      pool.set(y, c - 1);
      n += 1;
    }
  }
  return n;
}
function signatures(obj) {
  const exact = [];
  const kinds = [];
  const walkKinds = (v) => {
    if (Array.isArray(v)) {
      v.forEach(walkKinds);
      return;
    }
    if (v === null || typeof v !== "object") return;
    const t = v.type;
    if (typeof t === "string") {
      kinds.push(t);
      return;
    }
    Object.values(v).forEach(walkKinds);
  };
  for (const value of Object.values(obj)) {
    if (!holdsBlocks(value)) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isBlock(item)) exact.push(identityOf(item));
      }
    }
    walkKinds(value);
  }
  return { exact, kinds };
}
function carryBlocks(prev, next) {
  carryList(prev ?? [], next);
}
function carryList(prev, next) {
  const cands = [];
  const nextSig = next.map((b) => signatures(b));
  const prevSig = prev.map((b) => signatures(b));
  for (let n = 0; n < next.length; n++) {
    if (!holdsOwnIdentity(next[n])) continue;
    for (let p = 0; p < prev.length; p++) {
      if (!holdsOwnIdentity(prev[p]) || identityOf(prev[p]) !== identityOf(next[n])) continue;
      const score = 2 * overlap(nextSig[n].exact, prevSig[p].exact) + overlap(nextSig[n].kinds, prevSig[p].kinds);
      cands.push({ n, p, score });
    }
  }
  cands.sort((a, b) => b.score - a.score || Math.abs(a.n - a.p) - Math.abs(b.n - b.p) || a.p - b.p || a.n - b.n);
  const pairOf = /* @__PURE__ */ new Map();
  const prevTaken = /* @__PURE__ */ new Set();
  for (const c of cands) {
    if (pairOf.has(c.n) || prevTaken.has(c.p)) continue;
    pairOf.set(c.n, c.p);
    prevTaken.add(c.p);
  }
  const assigned = /* @__PURE__ */ new Set();
  for (let n = 0; n < next.length; n++) {
    const item = next[n];
    if (typeof item !== "object" || item === null) continue;
    const p = pairOf.get(n);
    let key = p === void 0 ? void 0 : existingKey(prev[p]);
    if (key !== void 0 && assigned.has(key)) key = void 0;
    if (key === void 0) key = mintOf(item);
    else if (p !== void 0) carriedFrom.set(item, prev[p]);
    assigned.add(key);
    carried.set(item, key);
  }
  for (let n = 0; n < next.length; n++) {
    const p = pairOf.get(n);
    carryFields(p === void 0 ? null : prev[p], next[n]);
  }
}
function holdsOwnIdentity(v) {
  return isBlock(v) || isHolderWithBlocks(v);
}
function carryFields(pv, nv) {
  if (typeof nv !== "object" || nv === null) return;
  const po = typeof pv === "object" && pv !== null && !Array.isArray(pv) ? pv : {};
  for (const [k, value] of Object.entries(nv)) {
    if (!holdsBlocks(value)) continue;
    const before = po[k];
    if (Array.isArray(value)) {
      carryList(Array.isArray(before) ? before : [], value);
    } else if (isBlock(value)) {
      carryList(before !== void 0 && holdsBlocks(before) ? [before] : [], [value]);
    } else {
      carryFields(isHolderWithBlocks(before) ? before : null, value);
    }
  }
}
function isHolderWithBlocks(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v) && holdsBlocks(v);
}
function kkey(slot) {
  return `k:${slot}`;
}
function eachSlot(root, visit, prefix = "") {
  slotList(root, visit, prefix);
}
function slotList(list, visit, prefix) {
  const seen = /* @__PURE__ */ new Map();
  for (const item of list) {
    if (typeof item !== "object" || item === null) continue;
    const id = identityOf(item);
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    const flat = `${id}:${n}`;
    const full = prefix === "" ? flat : `${prefix}/${flat}`;
    const block = isBlock(item);
    if (block) visit(item, full, flat);
    slotDescend(item, visit, block ? full : prefix);
  }
}
function slotDescend(block, visit, full) {
  if (typeof block !== "object" || block === null) return;
  for (const value of Object.values(block)) slotValue(value, visit, full);
}
function slotValue(value, visit, full) {
  if (!holdsBlocks(value)) return;
  if (Array.isArray(value)) {
    slotList(value, visit, full);
    return;
  }
  if (isBlock(value)) {
    slotList([value], visit, full);
    return;
  }
  slotDescend(value, visit, full);
}
var carriedFrom = /* @__PURE__ */ new WeakMap();
function carrySource(block) {
  return carriedFrom.get(block);
}

// src/blocks/checklist/savedState.ts
var boards = /* @__PURE__ */ new Map();
var living = /* @__PURE__ */ new Set();
var migratedWalk = /* @__PURE__ */ new Map();
var stored = /* @__PURE__ */ new Map();
var queued = /* @__PURE__ */ new Map();
var timers = /* @__PURE__ */ new Map();
var DOOR_DELAY = 150;
function stateIn(answer) {
  const state = answer?.state;
  if (state && typeof state === "object" && !Array.isArray(state)) return { ...state };
  return {};
}
function sameSavedValue(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a;
  const right = b;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(
    (key) => Object.prototype.hasOwnProperty.call(right, key) && sameSavedValue(left[key], right[key])
  );
}
async function writeBoardState(rest, blockId, board, state) {
  await rest(`/blocks/${blockId}/state`, {
    method: "PUT",
    body: { state }
  });
  board.confirmed = { ...state };
  for (const key of board.failedEdits.keys()) {
    if (Object.prototype.hasOwnProperty.call(state, key)) {
      board.failedEdits.delete(key);
    }
  }
}
function loadBoardState(rest, blockId) {
  const known = boards.get(blockId);
  if (known && !known.released) return known.loaded;
  const board = {
    state: {},
    confirmed: {},
    // Share failed edits across reopenings, including pending writes.
    failedEdits: known?.failedEdits ?? /* @__PURE__ */ new Map(),
    loaded: Promise.resolve({}),
    // Carry outstanding writes through repeated reopenings.
    saving: known?.saving ?? Promise.resolve(),
    ready: false,
    released: false
  };
  const fetchState = () => rest(`/blocks/${blockId}/state`);
  const request = known ? known.saving.then(fetchState) : fetchState();
  board.loaded = request.then(
    (answer) => {
      const remote = stateIn(answer);
      board.confirmed = remote;
      Object.assign(board.state, remote);
      for (const [key, edit] of board.failedEdits) {
        const saved = remote[key];
        if (sameSavedValue(saved, edit.value) || !sameSavedValue(saved, edit.previous)) {
          if (boards.get(blockId) === board && !board.released) {
            board.failedEdits.delete(key);
          }
        } else {
          board.state[key] = edit.value;
        }
      }
      board.ready = true;
      return board.state;
    },
    () => {
      if (boards.get(blockId) === board) {
        if (board.failedEdits.size > 0) {
          board.released = true;
        } else {
          boards.delete(blockId);
        }
      }
      return {};
    }
  );
  boards.set(blockId, board);
  return board.loaded;
}
function peekState(blockId) {
  const board = boards.get(blockId);
  return board !== void 0 && board.ready ? board.state : null;
}
async function saveBoardValue(rest, blockId, key, value) {
  const loaded = loadBoardState(rest, blockId);
  const board = boards.get(blockId);
  if (!board) return;
  const takeSnapshot = () => {
    if (!board.ready) return void 0;
    board.state[key] = value;
    return { ...board.state };
  };
  const snapshot = board.ready ? Promise.resolve(takeSnapshot()) : loaded.then(takeSnapshot);
  board.saving = board.saving.then(async () => {
    const state = await snapshot;
    if (state === void 0) return;
    try {
      await writeBoardState(rest, blockId, board, state);
    } catch {
      board.failedEdits.set(key, {
        value,
        previous: board.confirmed[key]
      });
    }
  }).then(() => {
  }, () => {
  });
  await board.saving;
}
function markLiving(blockId) {
  living.add(blockId);
}
function isLiving(blockId) {
  return living.has(blockId);
}
function seedValue(state, key) {
  return state[key];
}
function peekStored(blockId, cacheKey) {
  const key = `${blockId}\0${cacheKey}`;
  return stored.has(key) ? { value: stored.get(key) } : void 0;
}
function recordValue(rest, blockId, cacheKey, doorKey, value, door) {
  if (cacheKey !== null) stored.set(`${blockId}\0${cacheKey}`, value);
  const state = peekState(blockId);
  if (state !== null && door !== "never") state[doorKey] = value;
  if (!rest || door === "never") return;
  if (door === "now") {
    void saveBoardValue(rest, blockId, doorKey, value);
    return;
  }
  const key = `${blockId}\0${doorKey}`;
  queued.set(key, { rest, value });
  if (!timers.has(key)) {
    timers.set(key, setTimeout(() => {
      timers.delete(key);
      const pending = queued.get(key);
      if (pending !== void 0) {
        queued.delete(key);
        const at2 = key.indexOf("\0");
        void saveBoardValue(pending.rest, key.slice(0, at2), key.slice(at2 + 1), pending.value);
      }
    }, DOOR_DELAY));
  }
}
function forgetBlock(blockId) {
  const prefix = `${blockId}\0`;
  for (const [key, item] of [...queued]) {
    if (!key.startsWith(prefix)) continue;
    queued.delete(key);
    const timer = timers.get(key);
    if (timer !== void 0) clearTimeout(timer);
    timers.delete(key);
    void saveBoardValue(item.rest, blockId, key.slice(prefix.length), item.value);
  }
  const board = boards.get(blockId);
  if (board !== void 0) board.released = true;
  living.delete(blockId);
  migratedWalk.delete(blockId);
}
function trailsFrom(prev, next) {
  const trails = /* @__PURE__ */ new Map();
  if (prev === null) return trails;
  const prevFull = /* @__PURE__ */ new Map();
  const prevFlat = /* @__PURE__ */ new Map();
  eachSlot(prev, (block, full, flat) => {
    prevFull.set(block, full);
    const position = block.path;
    const seen = prevFlat.get(flat);
    if (seen === void 0) {
      prevFlat.set(flat, { from: full, position: typeof position === "string" ? position : void 0, count: 1 });
    } else {
      seen.count += 1;
    }
  });
  eachSlot(next, (block, full, flat) => {
    const src = carrySource(block);
    if (src !== void 0) {
      const was = prevFull.get(src);
      if (was !== void 0) {
        const position = src.path;
        trails.set(block, { from: was, position: typeof position === "string" ? position : void 0 });
      }
      return;
    }
    const cand = prevFlat.get(flat);
    if (cand !== void 0 && cand.count === 1 && cand.from !== full) {
      trails.set(block, { from: cand.from, position: cand.position });
    }
  });
  return trails;
}
async function promoteOnUpdate(rest, blockId, prev, next) {
  living.add(blockId);
  const trails = trailsFrom(prev, next);
  eachSlot(next, (block, full) => {
    const came = trails.get(block);
    if (came === void 0 || came.from === full) return;
    const from = `${blockId}\0${came.from}`;
    for (const [key, value] of [...stored]) {
      if (!key.startsWith(from)) continue;
      const suffix = key.slice(from.length);
      if (suffix !== "" && suffix[0] !== "/" && suffix[0] !== "~") continue;
      const target = `${blockId}\0${full}${suffix}`;
      if (!stored.has(target)) stored.set(target, value);
    }
  });
  if (rest === void 0) return;
  const loading = loadBoardState(rest, blockId);
  const board = boards.get(blockId);
  if (board === void 0) return;
  if (board.ready && !board.released) {
    fileDoor(board, blockId, rest, next, trails);
    return;
  }
  await loading;
  if (boards.get(blockId) !== board || board.released || !board.ready) return;
  fileDoor(board, blockId, rest, next, trails);
}
function fileDoor(board, blockId, rest, next, trails) {
  const state = board.state;
  const claimed = /* @__PURE__ */ new Set();
  let dirty = false;
  const prefix = `${blockId}\0`;
  for (const [key, value] of stored) {
    if (!key.startsWith(prefix)) continue;
    const dk = kkey(key.slice(prefix.length));
    if (state[dk] === void 0) {
      state[dk] = value;
      dirty = true;
    }
  }
  eachSlot(next, (block, full) => {
    const key = kkey(full);
    if (state[key] !== void 0) return;
    const came = trails.get(block);
    if (came === void 0) return;
    const moved = came.from === full ? void 0 : state[kkey(came.from)];
    if (moved !== void 0) {
      state[key] = moved;
      dirty = true;
      return;
    }
    if (came.position !== void 0 && state[came.position] !== void 0 && !claimed.has(came.position)) {
      state[key] = state[came.position];
      claimed.add(came.position);
      dirty = true;
    }
  });
  if (!dirty) return;
  const snapshot = { ...state };
  board.saving = board.saving.then(() => writeBoardState(rest, blockId, board, snapshot)).then(() => {
  }, () => {
  });
}
var POSITION_KEY = /^\d+(?:\.[A-Za-z_]+(?:\.\d+)*)*$/;
function splitKKey(key) {
  const slot = key.slice(2);
  const tilde = slot.indexOf("~");
  return tilde < 0 ? { chain: slot, field: "" } : { chain: slot.slice(0, tilde), field: slot.slice(tilde) };
}
async function migrateArchived(rest, blockId, loadVersion, next, version2) {
  living.add(blockId);
  if (rest === void 0 || version2 < 2) return;
  if ((migratedWalk.get(blockId) ?? 0) >= version2) return;
  migratedWalk.set(blockId, version2);
  const loading = loadBoardState(rest, blockId);
  const board = boards.get(blockId);
  if (board === void 0) return;
  const isCurrent = () => boards.get(blockId) === board && !board.released;
  await loading;
  if (!isCurrent() || !board.ready) return;
  const state = board.state;
  const here = /* @__PURE__ */ new Set();
  eachSlot(next, (_block, full) => here.add(full));
  const orphans = [];
  for (const key of Object.keys(state)) {
    if (POSITION_KEY.test(key)) {
      orphans.push(key);
    } else if (key.startsWith("k:")) {
      if (!here.has(splitKKey(key).chain)) orphans.push(key);
    }
  }
  if (orphans.length === 0) return;
  const specs = /* @__PURE__ */ new Map([[version2, next]]);
  const specOf2 = async (v) => {
    if (!specs.has(v)) {
      let read = null;
      try {
        const answer = await loadVersion(v);
        if (answer !== null && answer.length > 0) read = answer;
      } catch {
        read = null;
      }
      specs.set(v, read);
    }
    return specs.get(v) ?? null;
  };
  const chainsAt = async (v) => {
    const spec = await specOf2(v);
    if (spec === null) return null;
    const set = /* @__PURE__ */ new Set();
    eachSlot(spec, (_block, full) => set.add(full));
    return set;
  };
  const stepMap = async (from, to) => {
    const prev = await specOf2(from);
    const nx = await specOf2(to);
    if (prev === null || nx === null) return null;
    const trails = trailsFrom(prev, nx);
    const map = /* @__PURE__ */ new Map();
    eachSlot(nx, (block, full) => {
      const came = trails.get(block);
      if (came !== void 0) map.set(came.from, full);
    });
    return map;
  };
  let position1;
  const positionsOfV1 = async () => {
    if (position1 === void 0) {
      const spec = await specOf2(1);
      position1 = spec === null ? null : (() => {
        const map = /* @__PURE__ */ new Map();
        eachSlot(spec, (block, full) => {
          const at2 = block.path;
          if (typeof at2 === "string") map.set(at2, full);
        });
        return map;
      })();
    }
    return position1;
  };
  let dirty = false;
  for (const key of orphans) {
    if (!isCurrent()) return;
    const value = state[key];
    let chain;
    let field = "";
    let origin;
    if (key.startsWith("k:")) {
      const parts2 = splitKKey(key);
      chain = parts2.chain;
      field = parts2.field;
      origin = -1;
      for (let v = version2 - 1; v >= 1; v--) {
        const at2 = await chainsAt(v);
        if (at2 !== null && at2.has(chain)) {
          origin = v;
          break;
        }
      }
      if (origin < 0) continue;
    } else {
      const slots = await positionsOfV1();
      if (slots === null) continue;
      const from = slots.get(key);
      if (from === void 0) continue;
      chain = from;
      origin = 1;
    }
    let cur = chain;
    let lost = false;
    for (let v = origin + 1; v <= version2; v++) {
      const at2 = await chainsAt(v);
      if (at2 === null) {
        lost = true;
        break;
      }
      if (at2.has(cur)) continue;
      const moved = (await stepMap(v - 1, v))?.get(cur);
      if (moved === void 0) {
        lost = true;
        break;
      }
      cur = moved;
    }
    if (lost || !here.has(cur)) continue;
    const target = kkey(cur + field);
    if (!isCurrent()) return;
    if (state[target] === void 0) {
      state[target] = value;
      dirty = true;
    }
  }
  if (!dirty || !isCurrent()) return;
  const snapshot = { ...state };
  board.saving = board.saving.then(() => writeBoardState(rest, blockId, board, snapshot)).then(() => {
  }, () => {
  });
}
function toggleTick(ticks, i) {
  if (ticks.includes(i)) return ticks.filter((t) => t !== i);
  return [...ticks, i].sort((a, b) => a - b);
}
function readTicks(saved, count2) {
  if (!Array.isArray(saved)) return null;
  const ticks = /* @__PURE__ */ new Set();
  for (const t of saved) {
    if (Number.isInteger(t) && t >= 0 && t < count2) ticks.add(t);
  }
  return [...ticks].sort((a, b) => a - b);
}

// src/core/blockState.ts
var BlockSlot = createContext3(null);
function useStoredValue(spec) {
  const { rest, blockId } = useContext3(BlockActions);
  const chain = useContext3(BlockSlot);
  const living2 = blockId !== void 0 && chain !== null && isLiving(blockId);
  const idKey = chain === null ? null : `${chain}${spec.field ?? ""}`;
  const legacy = `${spec.path ?? ""}${spec.field ?? ""}`;
  const transient = spec.door === "identity";
  const byIdentity = transient ? idKey !== null : living2 && idKey !== null;
  const doorKey = byIdentity && idKey !== null ? kkey(idKey) : legacy;
  const touched = useRef(false);
  const [value, setValue] = useState3(() => {
    if (blockId === void 0 || idKey === null) return spec.initial();
    if (!byIdentity) return spec.initial();
    const held = peekStored(blockId, idKey);
    if (held === void 0) return spec.initial();
    return spec.revive(held.value) ?? spec.initial();
  });
  useEffect(() => {
    if (!rest || blockId === void 0) return;
    if (transient && idKey === null) return;
    let live = true;
    void loadBoardState(rest, blockId).then((state) => {
      if (!live || touched.current || (spec.skip?.() ?? false)) return;
      const saved = seedValue(state, doorKey);
      if (saved === void 0) return;
      const revived = spec.revive(saved);
      if (revived !== null) {
        setValue(revived);
        if (idKey !== null) {
          recordValue(
            void 0,
            blockId,
            idKey,
            doorKey,
            spec.stored(revived),
            "never"
          );
        }
      }
    });
    return () => {
      live = false;
    };
  }, [rest, blockId, doorKey, living2]);
  const commit = (next, isTouched = true) => {
    if (isTouched) touched.current = true;
    setValue(next);
    if (blockId === void 0) return;
    if (!isTouched) return;
    if (transient && idKey === null) return;
    const door = !rest ? "never" : spec.door === "always" ? "now" : "coalesce";
    recordValue(rest, blockId, idKey, doorKey, spec.stored(next), door);
  };
  return [value, commit];
}

// src/blocks/chart/chartData.ts
var CHART_KINDS = [
  "line",
  "bar",
  "area",
  "stacked",
  "hbar",
  "combo",
  "pie",
  "donut",
  "scatter",
  "waterfall",
  "histogram",
  "range",
  "gauge",
  "bullet",
  "funnel",
  "pareto",
  "radar",
  "control",
  "bubble",
  "box",
  "treemap"
];
var KIND_ALIASES = {
  doughnut: "donut",
  stackedbar: "stacked",
  horizontalbar: "hbar",
  barh: "hbar",
  hist: "histogram",
  rangebar: "range",
  floatingbar: "range",
  dial: "gauge",
  speedometer: "gauge",
  bulletgraph: "bullet",
  heatmap: "treemap"
};
function chartKind(name) {
  if (typeof name !== "string") return "line";
  const plain2 = name.toLowerCase().replace(/[\s_-]/g, "");
  const known = CHART_KINDS.find((k) => k === plain2);
  if (known) return known;
  return KIND_ALIASES[plain2] ?? "line";
}
function maxSeries(kind) {
  if (kind === "stacked" || kind === "area") return 6;
  if (kind === "scatter" || kind === "bullet" || kind === "bubble") return 2;
  if (kind === "box") return 8;
  if (kind === "waterfall" || kind === "histogram" || kind === "range" || kind === "funnel" || kind === "pareto" || kind === "control" || kind === "treemap" || kind === "gauge") return 1;
  return 3;
}
function isOnRightScale(kind, index, seriesUnit, axis, chartUnit) {
  if (kind !== "combo" || index === 0) return false;
  if (axis === "right") return true;
  return seriesUnit !== void 0 && seriesUnit !== chartUnit;
}
var MONTH = "(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\\.?";
var YEAR = "('?\\d{2}|\\d{4})";
var FY = `(fy\\s*)?${YEAR}([-/]\\d{2,4})?`;
var ORDERED = [
  `-?\\d+(\\.\\d+)?`,
  // 2024, 7, 0.25
  `${MONTH}(\\s*[-'\u2019/]?\\s*${YEAR})?`,
  // Jan, March 2025, Jan '25, Jan-25
  `\\d{1,2}\\s+${MONTH}(,?\\s+${YEAR})?`,
  // 12 Oct, 12 Oct 2025
  `${MONTH}\\s+\\d{1,2}(,?\\s+\\d{4})?`,
  // Oct 12, Oct 12, 2025
  `q[1-4](\\s*[-'\u2019]?\\s*${FY})?`,
  // Q1, Q3 2025, Q1 FY25, Q4'24
  `${FY}\\s*-?\\s*q[1-4]`,
  // 2025 Q1, FY25 Q2
  `fy\\s*${YEAR}([-/]\\d{2,4})?`,
  // FY24, FY2024-25, FY 24-25
  `\\d{4}-\\d{2}(-\\d{2}([t ].*)?)?`,
  // 2025-11, 2025-11-03, 2025-11-03T09:15
  `\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}`,
  // 03/11/2025, 3.11.25
  `(year|yr|month|week|wk|day|hour|hr)s?\\s*\\d+`
  // Year 3, Week 12
].map((p) => new RegExp(`^${p}$`, "i"));
function isOrderedLabel(label2) {
  const text = String(label2).trim();
  return ORDERED.some((re) => re.test(text));
}
function kindToDraw(spec) {
  if (spec.type !== "bar") return spec.type;
  const { x } = spec;
  if (x.every(isOrderedLabel)) return "bar";
  const lieDown = x.some((label2) => String(label2).length > 12) || x.length >= 2 && x.length <= 3 || spec.series.length === 1 && x.length >= 9;
  return lieDown ? "hbar" : "bar";
}
function chartLabel(spec) {
  const drawn2 = kindToDraw(spec);
  const parts2 = [spec.title?.trim() || spec.series[0].name || "Chart", `${drawn2} chart`];
  const axis = drawn2 !== "pie" && drawn2 !== "donut" && drawn2 !== "hbar";
  if (spec.xLabel && (axis || drawn2 === "hbar")) parts2.push(`${spec.xLabel}${axis ? " along the bottom" : " along the bars"}`);
  if (spec.yLabel && axis) parts2.push(`${spec.yLabel} up the side`);
  const unit = spec.series[0].unit ?? spec.unit;
  const values = spec.series[0].data.filter((v) => v !== null);
  if (values.length && drawn2 !== "pie" && drawn2 !== "donut") {
    const pct = changePct(spec.series[0].data);
    const direction = pct === null ? "" : `, ${pct >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(1)}%`;
    parts2.push(`${fmt(values[0], unit)} to ${fmt(values[values.length - 1], unit)}${direction}`);
  }
  const gaps = missingLabels(spec);
  if (gaps.length) parts2.push(gaps.length <= 4 ? `${gaps.join(", ")} no data` : `${gaps.length} of ${spec.x.length} labels with no data`);
  if (spec.caveat) parts2.push(spec.caveat);
  return parts2.join(". ");
}
function changePct(data) {
  const v = data.filter((x) => x !== null);
  if (v.length < 2 || v[0] === 0) return null;
  return (v[v.length - 1] - v[0]) / Math.abs(v[0]) * 100;
}
var MAX_SLICES = 8;
function pieSlices(x, data) {
  const slices = [];
  data.forEach((v, i) => {
    if (v !== null && v > 0 && i < x.length) slices.push({ label: x[i], value: v });
  });
  if (slices.length <= MAX_SLICES) return { x: slices.map((s) => s.label), data: slices.map((s) => s.value) };
  const biggestFirst = [...slices].sort((a, b) => b.value - a.value);
  const kept = new Set(biggestFirst.slice(0, MAX_SLICES - 1));
  const shown = slices.filter((s) => kept.has(s));
  let other = 0;
  for (const s of slices) if (!kept.has(s)) other += s.value;
  return { x: [...shown.map((s) => s.label), "Other"], data: [...shown.map((s) => s.value), other] };
}
function stackSeries(series, n) {
  const up = new Array(n).fill(0);
  const down = new Array(n).fill(0);
  return series.map((s) => {
    const bands = [];
    for (let i = 0; i < n; i++) {
      const v = s.data[i] ?? null;
      if (v === null) {
        bands.push(null);
      } else if (v >= 0) {
        bands.push({ from: up[i], to: up[i] + v });
        up[i] += v;
      } else {
        bands.push({ from: down[i], to: down[i] + v });
        down[i] += v;
      }
    }
    return bands;
  });
}
function totalAt(series, i) {
  let total = null;
  for (const s of series) {
    const v = s.data[i] ?? null;
    if (v !== null) total = (total ?? 0) + v;
  }
  return total;
}
function scatterPoints(series) {
  const drawn2 = [];
  series.forEach((s, k) => {
    for (const point of s.points ?? []) {
      if (numOrNull(point.x) === null || numOrNull(point.y) === null) continue;
      drawn2.push({ series: k, point, x: point.x, y: point.y });
    }
  });
  return drawn2.sort((a, b) => a.x - b.x || a.y - b.y || a.series - b.series);
}
var numOrNull = (v) => typeof v === "number" && isFinite(v) ? v : null;
function waterfallBars(points) {
  let balance2 = 0;
  let broken = false;
  let moved = false;
  return points.map((point) => {
    if (broken) return null;
    if (point.total === true) {
      const opening = numOrNull(point.value);
      if (!moved && opening !== null) balance2 = opening;
      return { label: point.label, from: 0, to: balance2, total: true };
    }
    const value = numOrNull(point.value);
    if (value === null) {
      broken = true;
      return null;
    }
    const bar = { label: point.label, from: balance2, to: balance2 + value, total: false };
    balance2 += value;
    moved = true;
    return bar;
  });
}
var AGAINST = /^(.+?)\s+(?:against|by|vs\.?)\s+(.+)$/i;
function axisNames(title) {
  const match = typeof title === "string" ? AGAINST.exec(title.trim()) : null;
  if (!match) return {};
  const y = axisWord(match[1]), x = axisWord(match[2]);
  return x && y ? { x, y } : {};
}
function axisWord(text) {
  const word = text.trim().toLowerCase().replace(/[\s:,.?!]+$/, "");
  return word || void 0;
}
function scaleFor(values, fromZero) {
  if (!values.length) return { min: 0, max: 1 };
  let lo = Math.min(...values);
  const hi = Math.max(...values);
  if (fromZero) lo = Math.min(0, lo);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
  const startsAtZero = fromZero && lo >= 0;
  return { min: startsAtZero ? 0 : lo - pad, max: hi + pad };
}
function partColour(k) {
  return `var(--hb-chart-${k % 8 + 1})`;
}
function sharePct(share) {
  const pct = share * 100;
  if (pct < 10) return `${+pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}
function shareNote(values, v) {
  const known = values.filter((d) => d !== null);
  const total = known.reduce((sum, d) => sum + d, 0);
  if (known.some((d) => d < 0) || total <= 0) return void 0;
  return `${sharePct(v / total)} of total`;
}
function seriesName(series, k) {
  return series[k].name ?? (series.length === 1 ? "Value" : `Series ${k + 1}`);
}
function missingLabels(spec) {
  return spec.x.filter((_, i) => spec.series.every((s) => s.data[i] === null || s.data[i] === void 0)).map(String);
}
function chartScales(spec, bands) {
  if (spec.type === "scatter") {
    const drawn2 = scatterPoints(spec.series);
    return {
      left: scaleFor(drawn2.map((p) => p.y), false),
      right: null,
      x: scaleFor(drawn2.map((p) => p.x), false)
    };
  }
  if (bands) {
    const ends = bands.flat().flatMap((b) => b === null ? [] : [b.from, b.to]);
    return { left: scaleFor(ends, true), right: null };
  }
  if (spec.type === "range") {
    const edges = spec.series.flatMap((s) => (s.span ?? []).flatMap((b) => b ? numbersOf([b.low, b.high, b.now]) : []));
    return { left: scaleFor(edges.length ? edges : numbersOf(spec.series[0].data), false), right: null };
  }
  const leftValues = spec.series.filter((s) => !s.right).flatMap((s) => numbersOf(s.data));
  const rightValues = spec.series.filter((s) => s.right).flatMap((s) => numbersOf(s.data));
  const fromZero = spec.type === "bar" || spec.type === "combo" || spec.type === "histogram";
  const right = rightValues.length ? scaleFor(rightValues, false) : null;
  return { left: scaleFor(leftValues, fromZero), right };
}
function binTotals(data) {
  let total = 0, tallest = -1, most = -1;
  data.forEach((v, i) => {
    if (v === null) return;
    total += v;
    if (v > most) {
      most = v;
      tallest = i;
    }
  });
  return { total, tallest };
}
function numbersOf(data) {
  return data.filter((v) => v !== null);
}
var SHORT_FROM = 1e5;
var MAX_UNIT = 12;
function fmt(v, unit, { full = false } = {}) {
  const scaled = (unit?.length ?? 0) > 1 ? formatAmount(v, unit) : null;
  if (scaled !== null) return scaled;
  if (unit === "%") return formatPercent(v);
  const abs = Math.abs(v);
  const rupees = unit === "\u20B9" || unit === "INR";
  const sign = rupees ? "\u20B9" : unit && /^[$€£¥]$/.test(unit) ? unit : "";
  const short2 = !full && abs >= SHORT_FROM;
  const digits = abs >= 1e3 ? 0 : 2;
  const s = short2 ? formatCompact(abs, rupees || usesLakhCrore() ? "en-IN" : void 0) : rupees ? formatIndian(abs, digits) : formatNumber(abs, { digits });
  const signed2 = `${v < 0 ? "-" : ""}${sign}${s}`;
  return sign || !unit || unit === "pts" || unit.length > MAX_UNIT ? signed2 : `${signed2} ${unit}`;
}
function fmtSpan(low, high, unit, { full = false } = {}) {
  if (low === null || high === null) {
    const one = low ?? high;
    return one === null ? "\u2013" : fmt(one, unit, { full });
  }
  return `${fmt(low, unit, { full })}\u2013${fmt(high, unit, { full })}`;
}

// src/lib/formula.ts
var MAX_LENGTH = 300;
var MAX_DEPTH = 30;
var HELPERS = {
  min: [1, 10],
  max: [1, 10],
  round: [1, 2],
  abs: [1, 1],
  if: [3, 3],
  emi: [3, 3],
  sip: [3, 3],
  pct: [2, 2],
  prepay_years: [4, 4],
  prepay_interest: [4, 4],
  balance: [4, 4],
  principal_paid: [4, 4],
  interest_paid: [4, 4],
  sip_value: [3, 3]
};
function isHelper(name) {
  return Object.hasOwn(HELPERS, name);
}
var TOKEN = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|[-+*/^(),<>]))/iy;
function tokenize(text) {
  if (text.length > MAX_LENGTH) throw new Error("formula too long");
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const from = TOKEN.lastIndex;
    if (/^\s*$/.test(text.slice(from))) break;
    const m = TOKEN.exec(text);
    if (!m) throw new Error(`can't read "${text.slice(from).trim().slice(0, 12)}"`);
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}
function parseFormula(text) {
  const tokens = tokenize(text);
  let at2 = 0;
  let depth = 0;
  const peek = () => tokens[at2];
  const take = (want) => {
    const t = tokens[at2];
    if (want !== void 0 && t !== want) throw new Error(`expected ${want}`);
    at2 += 1;
    return t;
  };
  const deeper = () => {
    depth += 1;
    if (depth > MAX_DEPTH) throw new Error("formula nests too deep");
  };
  function comparison() {
    const left = sum();
    if (["<", "<=", ">", ">=", "==", "!="].includes(peek())) return { kind: "binary", op: take(), left, right: sum() };
    return left;
  }
  function sum() {
    let left = product();
    while (peek() === "+" || peek() === "-") left = { kind: "binary", op: take(), left, right: product() };
    return left;
  }
  function product() {
    let left = unary();
    while (peek() === "*" || peek() === "/") left = { kind: "binary", op: take(), left, right: unary() };
    return left;
  }
  function unary() {
    deeper();
    let node;
    if (peek() === "-") {
      take();
      node = { kind: "negate", arg: unary() };
    } else if (peek() === "+") {
      take();
      node = unary();
    } else node = power();
    depth -= 1;
    return node;
  }
  function power() {
    const base = primary();
    if (peek() === "^") {
      take();
      return { kind: "binary", op: "^", left: base, right: unary() };
    }
    return base;
  }
  function primary() {
    const t = take();
    if (t === void 0) throw new Error("formula ends too soon");
    if (/^[\d.]/.test(t)) return { kind: "number", value: Number(t) };
    if (t === "(") {
      const inside2 = comparison();
      take(")");
      return inside2;
    }
    if (!/^[A-Za-z_]/.test(t)) throw new Error(`unexpected "${t}"`);
    if (peek() !== "(") return { kind: "name", name: t };
    if (!isHelper(t)) throw new Error(`unknown helper ${t}()`);
    take("(");
    const args = [comparison()];
    while (peek() === ",") {
      take();
      args.push(comparison());
    }
    take(")");
    const [fewest, most] = HELPERS[t];
    if (args.length < fewest || args.length > most) throw new Error(`${t}() takes ${fewest === most ? fewest : `${fewest}-${most}`} values`);
    return { kind: "call", fn: t, args };
  }
  const tree = comparison();
  if (at2 < tokens.length) throw new Error(`unexpected "${tokens[at2]}"`);
  return tree;
}
function namesIn(node, found = /* @__PURE__ */ new Set()) {
  if (node.kind === "name") found.add(node.name);
  if (node.kind === "negate") namesIn(node.arg, found);
  if (node.kind === "binary") {
    namesIn(node.left, found);
    namesIn(node.right, found);
  }
  if (node.kind === "call") node.args.forEach((a) => namesIn(a, found));
  return [...found];
}
function newBudget(operations) {
  return { left: operations };
}
function spend(budget, n = 1) {
  if (!budget) return;
  budget.left -= n;
  if (budget.left < 0) throw new Error("too much work");
}
function evaluate(formula, values, budget) {
  try {
    const tree = typeof formula === "string" ? parseFormula(formula) : formula;
    const result = valueOf(tree, values, budget);
    if (!Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}
function valueOf(node, values, budget) {
  spend(budget);
  const of = (n) => valueOf(n, values, budget);
  switch (node.kind) {
    case "number":
      return node.value;
    case "name": {
      const v = values.get(node.name);
      if (v === void 0) throw new Error(`unknown name ${node.name}`);
      return v;
    }
    case "negate":
      return -of(node.arg);
    case "binary":
      return binary(node.op, of(node.left), of(node.right));
    case "call": {
      if (node.fn === "if") return of(node.args[0]) !== 0 ? of(node.args[1]) : of(node.args[2]);
      return helper(node.fn, node.args.map(of), budget);
    }
  }
}
function binary(op, a, b) {
  if (op === "+") return a + b;
  if (op === "-") return a - b;
  if (op === "*") return a * b;
  if (op === "/") return divide(a, b);
  if (op === "^") return a ** b;
  const comparisons = { "<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b, "==": a === b, "!=": a !== b };
  return comparisons[op] ? 1 : 0;
}
function divide(a, b) {
  if (b === 0) throw new Error("division by zero");
  return a / b;
}
function helper(fn, args, budget) {
  switch (fn) {
    case "min":
      return Math.min(...args);
    case "max":
      return Math.max(...args);
    case "abs":
      return Math.abs(args[0]);
    case "round":
      return roundTo(args[0], args[1] ?? 0);
    case "pct":
      return divide(args[0], args[1]) * 100;
    case "emi":
      return emi(args[0], args[1], args[2]);
    case "sip":
      return sip(args[0], args[1], args[2]);
    case "prepay_years":
      return prepay(args[0], args[1], args[2], args[3], budget).months / 12;
    case "prepay_interest":
      return prepay(args[0], args[1], args[2], args[3], budget).interest;
    case "balance":
      return balance(args[0], args[1], args[2], args[3]);
    case "principal_paid":
      return principalPaid(args[0], args[1], args[2], args[3]);
    case "interest_paid":
      return interestPaid(args[0], args[1], args[2], args[3]);
    case "sip_value":
      return sip(args[0], args[1], args[2]);
  }
  throw new Error(`unknown helper ${fn}()`);
}
function roundTo(x, digits) {
  const scale = 10 ** Math.round(digits);
  return Math.round(x * scale) / scale;
}
var MAX_YEARS = 100;
function termMonths(years) {
  if (!(years <= MAX_YEARS)) throw new Error(`a loan term is at most ${MAX_YEARS} years`);
  return years * 12;
}
function emi(principal, ratePct, years) {
  const months = termMonths(years);
  if (months <= 0) throw new Error("emi needs a term");
  const r = ratePct / 12 / 100;
  if (r === 0) return principal / months;
  const growth = (1 + r) ** months;
  return principal * r * growth / (growth - 1);
}
function sip(monthly, ratePct, years) {
  const months = years * 12;
  const i = ratePct / 12 / 100;
  if (i === 0) return monthly * months;
  return monthly * ((1 + i) ** months - 1) / i * (1 + i);
}
function balance(principal, ratePct, years, afterYears) {
  const months = termMonths(years);
  if (months <= 0) throw new Error("balance needs a term");
  const paid = afterYears * 12;
  if (paid <= 0) return principal;
  if (paid >= months) return 0;
  const r = ratePct / 12 / 100;
  if (r === 0) return principal * (1 - paid / months);
  const growth = (1 + r) ** paid;
  return Math.max(0, principal * growth - emi(principal, ratePct, years) * (growth - 1) / r);
}
function principalPaid(principal, ratePct, years, afterYears) {
  return principal - balance(principal, ratePct, years, afterYears);
}
function interestPaid(principal, ratePct, years, afterYears) {
  const monthsPaid = Math.min(Math.max(afterYears * 12, 0), years * 12);
  return emi(principal, ratePct, years) * monthsPaid - principalPaid(principal, ratePct, years, afterYears);
}
function prepay(principal, ratePct, years, yearlyExtra, budget) {
  if (yearlyExtra < 0) throw new Error("the yearly extra can't be negative");
  const monthly = emi(principal, ratePct, years);
  const r = ratePct / 12 / 100;
  const lastMonth = Math.ceil(termMonths(years));
  let owed = principal;
  let interest = 0;
  let months = 0;
  while (owed > 5e-3 && months < lastMonth) {
    spend(budget);
    months += 1;
    const thisMonth = owed * r;
    interest += thisMonth;
    owed = Math.max(0, owed + thisMonth - monthly);
    if (months % 12 === 0) owed = Math.max(0, owed - yearlyExtra);
  }
  return { months, interest };
}

// src/blocks/calculator/calcChart.ts
var MAX_POINTS = 200;
var MAX_SERIES = 3;
var MAX_CHART_WORK = 1e6;
var ID = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;
function readCalcChart(raw, ids, here) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return here.drop("chart must be an object") ?? void 0;
  const x = raw.x && typeof raw.x === "object" ? raw.x : {};
  const name = str(x.name, 24);
  const nameProblem = !name || !ID.test(name) ? 'x needs a name like "y"' : ids.includes(name) ? `x name "${name}" is an input's id` : isHelper(name) ? `x name "${name}" is a helper's name` : null;
  if (nameProblem) return here.drop(nameProblem) ?? void 0;
  const from = bound(x.from) ?? 0;
  const to = bound(x.to);
  const step = bound(x.step) ?? 1;
  if (to === null) return here.drop("x needs from, to and step (numbers or formulas)") ?? void 0;
  const series = [];
  (firstList([raw.series]) ?? []).forEach((s, i) => {
    const where = here.at("series").at(i);
    const label2 = firstText([s?.name, s?.label], 40);
    const formula = firstText([s?.formula, s?.expr], 300);
    if (!label2 || !formula) return where.drop("series needs a name and a formula");
    noteUnknownNames(formula, [...ids, name], where);
    series.push({ name: label2, formula });
  });
  if (!series.length) return here.drop("chart has no usable series") ?? void 0;
  const kind = chartKind(raw.kind);
  return clean({
    kind: kind === "area" || kind === "bar" ? kind : "line",
    title: firstText([raw.title], 80),
    unit: firstText([raw.unit], 12),
    x: clean({ name, from, to, step, label: labelFor(firstText([x.label], 40), name) }),
    series: keepFirst(series, MAX_SERIES, here, "series")
  });
}
function labelFor(label2, name) {
  if (!label2) return void 0;
  const place2 = `{${name}}`;
  const placeholders = label2.match(/\{[^{}]*\}/g) ?? [];
  const named = placeholders.length === 1 ? label2.replace(placeholders[0], place2) : label2;
  return named.split(place2).map((part) => part.replace(/[{}]/g, "")).join(place2).trim() || void 0;
}
function bound(v) {
  return num(v) ?? str(v, 300) ?? null;
}
function noteUnknownNames(formula, known, here) {
  try {
    const unknown = namesIn(parseFormula(formula)).filter((n) => !known.includes(n));
    if (unknown.length) here.drop(`formula uses ${unknown.join(", ")}, which no input has; leaves gaps`);
  } catch (e) {
    here.drop(`formula can't be read (${e.message}); leaves gaps`);
  }
}
function calcChartSpec(chart, values) {
  const budget = newBudget(MAX_CHART_WORK);
  const at2 = (b) => typeof b === "number" ? b : evaluate(b, values, budget);
  const from = at2(chart.x.from), to = at2(chart.x.to), step = at2(chart.x.step);
  if (from === null || to === null || step === null) return null;
  const xs = pointsAlong(from, to, step);
  if (!xs.length) return null;
  const trees = chart.series.map((s) => tryParse(s.formula));
  const series = chart.series.map((s, k) => {
    const data = xs.map((xv) => {
      const tree = trees[k];
      return tree ? evaluate(tree, new Map(values).set(chart.x.name, xv), budget) : null;
    });
    return { name: s.name, data, right: false };
  });
  if (series.every((s) => s.data.every((v) => v === null))) return null;
  const label2 = (xv) => chart.x.label ? chart.x.label.split(`{${chart.x.name}}`).join(String(xv)) : String(xv);
  const type = chart.kind === "area" && series.length > 1 ? "line" : chart.kind;
  return clean({ type, title: chart.title, x: xs.map(label2), series, unit: chart.unit, figure: false });
}
function pointsAlong(from, to, step) {
  if (!(step > 0) || to < from) return [];
  const count2 = (s2) => Math.floor((to - from) / s2 + 1e-9) + 1;
  let s = step;
  if (count2(s) > MAX_POINTS) s = step * Math.ceil(count2(s) / MAX_POINTS);
  if (!Number.isFinite(count2(s))) return [];
  const n = Math.min(count2(s), MAX_POINTS);
  return Array.from({ length: n }, (_, i) => Math.round((from + i * s) * 1e9) / 1e9);
}
function tryParse(formula) {
  try {
    return parseFormula(formula);
  } catch {
    return null;
  }
}

// src/blocks/chart/Chart.tsx
import { useId, useMemo as useMemo5, useRef as useRef9, useState as useState11 } from "react";

// src/blocks/chart/geometry.ts
function textWidth(text, size = 11) {
  return text.length * size * 0.6;
}
function xLabelsShown(n, step, minGap) {
  if (n <= 1 || step <= 0) return [0];
  const every = Math.max(1, Math.ceil(minGap / step));
  const shown = [];
  for (let i = 0; i < n; i += every) shown.push(i);
  return shown;
}
var MAX_SLOT = 96;
var MIN_BAR = 14;
var MAX_BAR = 56;
function columnLayout(plotWidth, n, seriesCount) {
  const slot = Math.min(plotWidth / Math.max(n, 1), MAX_SLOT);
  const wanted = Math.min(Math.max(slot * 0.6 / seriesCount, MIN_BAR), MAX_BAR);
  const bar = Math.min(wanted, slot * 0.9 / seriesCount);
  return { slot, bar, start: (plotWidth - slot * n) / 2 };
}
function barPath(x, width, base, end, radius = 4) {
  const f = (n) => +n.toFixed(1);
  const r = Math.min(radius, width / 2, Math.abs(base - end));
  const toward = end < base ? 1 : -1;
  const x2 = x + width;
  return `M${f(x)},${f(base)}V${f(end + toward * r)}Q${f(x)},${f(end)} ${f(x + r)},${f(end)}H${f(x2 - r)}Q${f(x2)},${f(end)} ${f(x2)},${f(end + toward * r)}V${f(base)}Z`;
}
var STRAIGHT_UP_TO = 12;
function lineRuns(pts) {
  const runs = [];
  let run = null;
  pts.forEach((p, i) => {
    if (p === null) {
      run = null;
      return;
    }
    if (!run) {
      run = { from: i, pts: [] };
      runs.push(run);
    }
    run.pts.push(p);
  });
  return runs;
}
function linePath(pts, stepped = false) {
  if (stepped) return steppedPath(pts);
  if (pts.length > STRAIGHT_UP_TO) return smoothPath(pts);
  const f = (n) => +n.toFixed(1);
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join("");
}
function steppedPath(pts) {
  if (!pts.length) return "";
  const f = (n) => +n.toFixed(1);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += `L${f(pts[i][0])},${f(pts[i - 1][1])}L${f(pts[i][0])},${f(pts[i][1])}`;
  return d;
}
function smoothPath(pts) {
  if (!pts.length) return "";
  const f = (n) => +n.toFixed(1);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}
function spreadLabels(ys, gap2 = 14, bottom = Infinity) {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b]);
  const placed = order.map((i) => ys[i]);
  for (let k = 1; k < placed.length; k++) placed[k] = Math.max(placed[k], placed[k - 1] + gap2);
  if (placed.length && placed[placed.length - 1] > bottom) {
    placed[placed.length - 1] = bottom;
    for (let k = placed.length - 2; k >= 0; k--) placed[k] = Math.min(placed[k], placed[k + 1] - gap2);
  }
  const out = new Array(ys.length);
  order.forEach((i, k) => out[i] = placed[k]);
  return out;
}
function niceTicks(lo, hi, steps = 3) {
  if (lo === hi) [lo, hi] = [lo - 1, hi + 1];
  const raw = (hi - lo) / steps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = power * ([1, 2, 2.5, 5].find((f) => raw / power <= f) ?? 10);
  const ticks = [];
  for (let k = Math.floor(lo / step); k <= Math.ceil(hi / step); k++) ticks.push(+(k * step).toFixed(10));
  return ticks;
}

// src/blocks/chart/layout.ts
var COLUMNS_H = 210;
var LINES_H = 220;
var TOP = 10;
var BOTTOM = 26;
var VALUE_ROOM = 16;
var SIDE = 8;
var X_TITLE_ROOM = 16;
var Y_TITLE_ROOM = 14;
var MAX_VALUE_LABELS = 12;
var LINE_LABEL_GAP = 80;
var END_NAME_MAX = 16;
var TICK_GAP = 8;
function isChangeLine(spec) {
  return spec.type === "line" && spec.tone === "change" && spec.series.length === 1;
}
function seriesEnds(data) {
  const first = data.find((v) => v !== null) ?? null;
  let last = data.length - 1;
  while (last >= 0 && data[last] === null) last--;
  return { first, last };
}
function valueColour(spec, k, v) {
  if (!isChangeLine(spec)) return partColour(k);
  const start = seriesEnds(spec.series[0].data).first ?? v;
  return v >= start ? "var(--hb-good)" : "var(--hb-warn)";
}
var unitOf = (spec, s) => s.unit ?? spec.unit;
function xyLayout(spec, width, scales) {
  const n = spec.x.length;
  const slotted = spec.type === "bar" || spec.type === "stacked" || spec.type === "combo" || spec.type === "histogram" || spec.type === "range";
  const drawn2 = kindToDraw(spec);
  const hasAxis = drawn2 !== "hbar" && drawn2 !== "pie" && drawn2 !== "donut";
  const xRoom = hasAxis && spec.xLabel ? X_TITLE_ROOM : 0;
  const yRoom = hasAxis && spec.yLabel ? Y_TITLE_ROOM : 0;
  const H = (spec.height ?? (slotted ? COLUMNS_H : LINES_H)) + xRoom + yRoom;
  const base = H - BOTTOM - xRoom;
  const endTexts = spec.type === "line" ? lineEndTexts(spec) : [];
  const ticks = gridTicks(spec);
  const tickRoom = ticks.length ? TICK_GAP + Math.max(...ticks.map((t) => textWidth(fmt(t, spec.unit)))) : 0;
  const left = (slotted ? 4 : SIDE) + tickRoom;
  const endRoom = endTexts.length ? Math.min(110, 14 + Math.max(...endTexts.map((e) => textWidth(e.text, 11.5)))) : 0;
  const right = width - (endRoom || (slotted ? 4 : SIDE));
  const plotWidth = right - left;
  const perSlot = spec.type === "bar" ? spec.series.length : 1;
  const columns = columnLayout(plotWidth, n, perSlot);
  const xAt = (i) => slotted ? left + columns.start + columns.slot * (i + 0.5) : left + (n === 1 ? plotWidth / 2 : plotWidth * i / (n - 1));
  const step = slotted ? columns.slot : n > 1 ? plotWidth / (n - 1) : 0;
  const valueLabels = (spec.type === "bar" || spec.type === "histogram") && n * perSlot <= MAX_VALUE_LABELS && spec.series.every((s) => s.data.every((v) => v === null || textWidth(fmt(v, unitOf(spec, s)), 11.5) <= columns.slot / perSlot));
  const top = TOP + (valueLabels ? VALUE_ROOM : 0) + yRoom;
  const scaleY = ({ min, max }) => (v) => top + (base - top) * (1 - (v - min) / (max - min || 1));
  const yAt = scaleY(ticks.length ? { min: ticks[0], max: ticks[ticks.length - 1] } : scales.left);
  const yRight = scales.right ? scaleY(scales.right) : yAt;
  const yOf = (s) => s.right ? yRight : yAt;
  const longest = Math.max(...spec.x.map((label2) => textWidth(String(label2))));
  const minGap = slotted ? longest + 8 : Math.max(LINE_LABEL_GAP, longest + 12);
  const xLabels = xLabelsShown(n, step, minGap);
  const dotYs = endTexts.map((e) => yAt(e.value));
  const textYs = spreadLabels(dotYs, 14, base);
  const placedEnds = endTexts.map((e, j) => ({
    series: e.series,
    at: e.at,
    text: e.text,
    dotY: dotYs[j],
    y: textYs[j],
    dot: valueColour(spec, e.series, e.value),
    ink: spec.series.length === 1 ? "var(--hb-ink)" : partColour(e.series)
  }));
  return {
    W: width,
    H,
    left,
    right,
    top,
    base,
    slotted,
    slot: columns.slot,
    bar: columns.bar,
    xAt,
    yAt,
    yOf,
    xLabels,
    valueLabels,
    ends: placedEnds,
    ticks
  };
}
function gridTicks(spec) {
  if (spec.type === "line" && spec.series.length < 2) return [];
  if (spec.type !== "line" && spec.type !== "range") return [];
  const values = spec.type === "range" ? spec.series.flatMap((s) => (s.span ?? []).flatMap((b) => b ? [b.low, b.high, b.now] : [])).filter((v) => v !== null) : spec.series.flatMap((s) => s.data.filter((v) => v !== null));
  return values.length ? niceTicks(Math.min(...values), Math.max(...values)) : [];
}
var START_ABOVE = 6;
var START_BELOW = 14;
var LETTER_H = 9;
var BELOW_ROOM = 6;
function startLabelY(points, from, to, y, base) {
  const ys = heightsUnder(points, from, to);
  const rise = y - Math.min(y, ...ys);
  const fall = Math.max(y, ...ys) - y;
  const above = y - START_ABOVE;
  const below = y + START_BELOW;
  if (rise > fall) return below <= base + BELOW_ROOM ? below : above;
  return above - LETTER_H >= 0 ? above : below;
}
function heightsUnder(points, from, to) {
  const ys = [];
  points.forEach(([x, y], j) => {
    if (x >= from && x <= to) ys.push(y);
    const next = points[j + 1];
    if (!next) return;
    for (const edge of [from, to]) {
      if (x < edge && next[0] > edge) ys.push(y + (next[1] - y) * (edge - x) / (next[0] - x));
    }
  });
  return ys;
}
function lineEndTexts(spec) {
  const one = spec.series.length === 1;
  return spec.series.flatMap((s, k) => {
    const at2 = seriesEnds(s.data).last;
    if (at2 < 0) return [];
    const value = s.data[at2];
    const name = seriesName(spec.series, k);
    const text = one ? fmt(value, unitOf(spec, s)) : name.length > END_NAME_MAX ? `${name.slice(0, END_NAME_MAX - 1)}\u2026` : name;
    return [{ series: k, at: at2, value, text }];
  });
}
function xyTip(spec, i, layout) {
  if (spec.type === "histogram") return binTip(spec, i, layout);
  if (spec.type === "range") return spanTip(spec, i, layout);
  const rows = [];
  let y = layout.base;
  let pile = 0;
  spec.series.forEach((s, k) => {
    const v = s.data[i] ?? null;
    if (v === null) return;
    rows.push({ colour: valueColour(spec, k, v), name: seriesName(spec.series, k), value: fmt(v, unitOf(spec, s), { full: true }) });
    pile += Math.max(v, 0);
    y = Math.min(y, layout.yOf(s)(spec.type === "stacked" || spec.type === "area" ? pile : v));
  });
  return { x: layout.xAt(i), y, title: String(spec.x[i]), rows, note: rows.length ? tipNote(spec, i) : "no data" };
}
function tipNote(spec, i) {
  if (spec.series.length !== 1 || spec.type !== "line") return void 0;
  const data = spec.series[0].data;
  const v = data[i] ?? null;
  const start = data.findIndex((d) => d !== null);
  const first = data[start];
  if (v === null || i <= start || first === 0) return void 0;
  return `${formatChange((v - first) / Math.abs(first) * 100)} since start`;
}
var SCATTER_H = 230;
var SCATTER_BOTTOM = 30;
function ticksOf(scale) {
  return niceTicks(scale.min, scale.max);
}
function scatterLayout(spec, width, scales) {
  const xTicks = ticksOf(scales.x ?? { min: 0, max: 1 });
  const yTicks = ticksOf(scales.left);
  const H = SCATTER_H;
  const base = H - SCATTER_BOTTOM;
  const top = TOP + 6;
  const tickRoom = yTicks.length ? TICK_GAP + Math.max(...yTicks.map((t) => textWidth(fmt(t, spec.unit)))) : 0;
  const left = SIDE + tickRoom;
  const right = width - SIDE;
  const x0 = xTicks[0] ?? 0, x1 = xTicks[xTicks.length - 1] ?? 1;
  const y0 = yTicks[0] ?? 0, y1 = yTicks[yTicks.length - 1] ?? 1;
  const xAt = (v) => left + (right - left) * (v - x0) / (x1 - x0 || 1);
  const yAt = (v) => base - (base - top) * (v - y0) / (y1 - y0 || 1);
  const dots = scatterPoints(spec.series).map((p) => ({ ...p, cx: xAt(p.x), cy: yAt(p.y) }));
  return { W: width, H, left, right, top, base, xAt, yAt, xTicks, yTicks, dots };
}
function scatterTip(spec, i, layout) {
  const dot = layout.dots[i];
  const names = axisNames(spec.title);
  const unit = spec.series[dot.series].unit ?? spec.unit;
  return {
    x: dot.cx,
    y: dot.cy,
    title: dot.point.label ?? seriesName(spec.series, dot.series),
    rows: [{
      colour: partColour(dot.series),
      name: `${names.x ?? "x"} ${fmt(dot.x)}`,
      value: `${names.y ?? "y"} ${fmt(dot.y, unit, { full: true })}`
    }]
  };
}
var WATERFALL_VALUE_LABELS = 8;
function waterfallLayout(spec, width) {
  const bars = waterfallBars(spec.series[0]?.points ?? []);
  const n = bars.length;
  const ends = bars.flatMap((b) => b === null ? [] : [b.from, b.to]);
  const ticks = ends.length ? niceTicks(Math.min(0, ...ends), Math.max(0, ...ends)) : [0];
  const H = COLUMNS_H;
  const base = H - BOTTOM;
  const tickRoom = TICK_GAP + Math.max(...ticks.map((t) => textWidth(fmt(t, spec.unit))));
  const left = 4 + tickRoom;
  const right = width - 4;
  const columns = columnLayout(right - left, n, 1);
  const xAt = (i) => left + columns.start + columns.slot * (i + 0.5);
  const drawn2 = bars.filter((b) => b !== null);
  const values = drawn2.map((b) => waterfallValue(b, spec.unit));
  const valueLabels = drawn2.length <= WATERFALL_VALUE_LABELS && values.every((v) => textWidth(v, 11.5) <= columns.slot - 4);
  const top = TOP + (valueLabels ? VALUE_ROOM : 0);
  const yAt = (v) => base - (base - top) * (v - ticks[0]) / (ticks[ticks.length - 1] - ticks[0] || 1);
  const labels2 = spec.x.map((label2) => cutAtWord(String(label2), Math.max(6, Math.floor((columns.slot - 6) / (11 * 0.6)))));
  return {
    W: width,
    H,
    left,
    right,
    top,
    base,
    slot: columns.slot,
    bar: columns.bar,
    xAt,
    yAt,
    ticks,
    valueLabels,
    labels: labels2,
    bars
  };
}
function waterfallValue(bar, unit) {
  if (bar.total) return fmt(bar.to, unit);
  const step = bar.to - bar.from;
  return `${step > 0 ? "+" : ""}${fmt(step, unit)}`;
}
function waterfallTip(spec, i, layout) {
  const bar = layout.bars[i];
  const unit = spec.series[0]?.unit ?? spec.unit;
  const step = bar.to - bar.from;
  const rise = step >= 0;
  return {
    x: layout.xAt(i),
    y: layout.yAt(Math.max(bar.from, bar.to)),
    title: String(spec.x[i]),
    rows: [{
      colour: bar.total ? partColour(0) : rise ? "var(--hb-good)" : "var(--hb-warn)",
      name: bar.total ? "Total" : rise ? "\u25B2 increase" : "\u25BC decrease",
      value: waterfallValue(bar, unit)
    }],
    note: `balance ${fmt(bar.to, unit, { full: true })}`
  };
}
function binTip(spec, i, layout) {
  const s = spec.series[0];
  const v = s.data[i] ?? null;
  const rows = v === null ? [] : [{ colour: partColour(0), name: s.name ?? "Count", value: fmt(v, unitOf(spec, s), { full: true }) }];
  return {
    x: layout.xAt(i),
    y: v === null ? layout.base : layout.yAt(v),
    title: String(spec.x[i]),
    rows,
    note: v === null ? "not counted" : void 0
  };
}
function spanTip(spec, i, layout) {
  const s = spec.series[0];
  const span = s.span?.[i] ?? { low: null, high: null, now: null };
  const unit = unitOf(spec, s);
  const band = span.low !== null && span.high !== null;
  const rows = band ? [{ colour: partColour(0), name: s.name ?? "Range", value: fmtSpan(span.low, span.high, unit, { full: true }) }] : [];
  const ys = [span.high, span.now].flatMap((v) => v === null ? [] : [layout.yAt(v)]);
  return {
    x: layout.xAt(i),
    y: ys.length ? Math.min(...ys) : layout.base,
    title: String(spec.x[i]),
    rows,
    note: spanNote(span, unit)
  };
}
function spanNote(span, unit) {
  if (span.now === null) return span.low === null ? "no window" : void 0;
  const now = `now ${fmt(span.now, unit, { full: true })}`;
  if (span.low === null || span.high === null) return now;
  if (span.now < span.low) return `${now}, below the band`;
  if (span.now > span.high) return `${now}, above the band`;
  return now;
}

// src/blocks/chart/useWidth.ts
import { useLayoutEffect, useState as useState4 } from "react";
var UNMEASURED_WIDTH = 560;
function useWidth(ref) {
  const [width, setWidth] = useState4(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ref]);
  return width || UNMEASURED_WIDTH;
}

// src/blocks/chart/pick.ts
function stepPick(at2, key, n, rows = false) {
  const next = key === "ArrowRight" || rows && key === "ArrowDown";
  const back = key === "ArrowLeft" || rows && key === "ArrowUp";
  if (key === "Escape") return null;
  if (next) return at2 === null ? 0 : Math.min(n - 1, at2 + 1);
  if (back) return at2 === null ? n - 1 : Math.max(0, at2 - 1);
  return void 0;
}
function pickKeys(n, at2, pick, rows = false, activate) {
  return {
    tabIndex: 0,
    onKeyDown: (e) => {
      if (activate && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        activate();
        return;
      }
      const next = stepPick(at2, e.key, n, rows);
      if (next === void 0) return;
      e.preventDefault();
      pick(next);
    },
    onBlur: (e) => {
      if (e.relatedTarget) pick(null);
    }
  };
}

// src/blocks/chart/ChartTip.tsx
import { useLayoutEffect as useLayoutEffect2, useRef as useRef2, useState as useState5 } from "react";
import { Fragment as Fragment2, jsx as jsx6, jsxs as jsxs3 } from "react/jsx-runtime";
var GAP = 12;
function tipPlace(x, y, tipWidth, tipHeight, boxWidth) {
  let left = x + GAP;
  if (left + tipWidth > boxWidth - 2) left = Math.max(2, x - GAP - tipWidth);
  let top = y - tipHeight - GAP;
  if (top < -8) top = y + 14;
  return { left, top };
}
function ChartTip({ tip }) {
  const card = useRef2(null);
  const [kept, setKept] = useState5(tip);
  if (tip && tip !== kept) setKept(tip);
  const shown = tip ?? kept;
  useLayoutEffect2(() => {
    const el = card.current;
    if (!el || !tip) return;
    const box = el.offsetParent;
    const { left, top } = tipPlace(tip.x, tip.y, el.offsetWidth, el.offsetHeight, box?.clientWidth ?? 0);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [tip]);
  return /* @__PURE__ */ jsx6("div", { ref: card, className: `hb-tip${tip ? " hb-tip-on" : ""}`, role: "status", "aria-live": "polite", children: shown && /* @__PURE__ */ jsxs3(Fragment2, { children: [
    /* @__PURE__ */ jsx6("div", { className: "hb-tip-title", children: shown.title }),
    shown.rows.map((row, k) => /* @__PURE__ */ jsxs3("div", { className: "hb-tip-row", children: [
      /* @__PURE__ */ jsx6("i", { style: { background: row.colour } }),
      /* @__PURE__ */ jsx6("span", { className: "hb-tip-name", children: row.name }),
      /* @__PURE__ */ jsx6("b", { className: "hb-tip-value", children: row.value })
    ] }, k)),
    shown.note && /* @__PURE__ */ jsx6("div", { className: "hb-tip-note", children: shown.note })
  ] }) });
}

// src/blocks/chart/ChartDetail.tsx
import { useEffect as useEffect2, useRef as useRef3 } from "react";

// src/core/overlays.ts
var seq = 0;
var stack = [];
function pushLayer() {
  stack.push(++seq);
  return seq;
}
function popLayer(id) {
  const at2 = stack.indexOf(id);
  if (at2 >= 0) stack.splice(at2, 1);
}
function isTopLayer(id) {
  return stack.length > 0 && stack[stack.length - 1] === id;
}

// src/blocks/chart/ChartDetail.tsx
import { jsx as jsx7, jsxs as jsxs4 } from "react/jsx-runtime";
var KIND_WORDS = {
  line: "Point",
  bar: "Column",
  area: "Point",
  stacked: "Part",
  hbar: "Row",
  combo: "Point",
  pie: "Slice",
  donut: "Slice",
  scatter: "Point",
  waterfall: "Step",
  histogram: "Bin",
  range: "Span",
  gauge: "Reading",
  bullet: "Row",
  funnel: "Stage",
  pareto: "Category",
  radar: "Axis",
  control: "Reading",
  bubble: "Bubble",
  box: "Group",
  treemap: "Tile"
};
function ChartDetail({ detail, onClose }) {
  const close = useRef3(null);
  const layer = useRef3(0);
  useEffect2(() => {
    const id = pushLayer();
    layer.current = id;
    return () => popLayer(id);
  }, []);
  useEffect2(() => {
    close.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (!isTopLayer(layer.current)) return;
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === "Tab") {
        if (!isTopLayer(layer.current)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        close.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return /* @__PURE__ */ jsxs4(
    "div",
    {
      className: "hb-chart-detail",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `Chart details: ${detail.datum}`,
      onClick: (e) => e.target === e.currentTarget && onClose(),
      children: [
        /* @__PURE__ */ jsx7("button", { ref: close, type: "button", className: "hb-overlay-close", "aria-label": "Close chart details", onClick: onClose, children: /* @__PURE__ */ jsx7(
          "svg",
          {
            width: "16",
            height: "16",
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: "2",
            strokeLinecap: "round",
            "aria-hidden": "true",
            children: /* @__PURE__ */ jsx7("path", { d: "M6 6l12 12M18 6L6 18" })
          }
        ) }),
        /* @__PURE__ */ jsxs4("div", { className: "hb-chart-detail-card", children: [
          /* @__PURE__ */ jsxs4("div", { className: "hb-chart-detail-where", children: [
            detail.kind,
            detail.chartTitle ? ` \xB7 ${detail.chartTitle}` : ""
          ] }),
          /* @__PURE__ */ jsx7("div", { className: "hb-chart-detail-title", children: detail.datum }),
          detail.rows.map((row, k) => /* @__PURE__ */ jsxs4("div", { className: "hb-detail-row", children: [
            /* @__PURE__ */ jsx7("i", { style: { background: row.colour } }),
            /* @__PURE__ */ jsx7("span", { className: "hb-detail-name", children: row.name }),
            /* @__PURE__ */ jsx7("b", { className: "hb-detail-value", children: row.value })
          ] }, k)),
          detail.note && /* @__PURE__ */ jsx7("div", { className: "hb-detail-note", children: detail.note }),
          detail.source && /* @__PURE__ */ jsx7("div", { className: "hb-detail-source", children: detail.source })
        ] })
      ]
    }
  );
}

// src/blocks/chart/Legend.tsx
import { jsx as jsx8, jsxs as jsxs5 } from "react/jsx-runtime";
function ChartLegend({ series, at: at2, unit }) {
  return /* @__PURE__ */ jsx8("div", { className: "hb-legend", children: series.map((s, k) => {
    const value = at2 === void 0 ? null : s.data[at2] ?? null;
    return /* @__PURE__ */ jsxs5("span", { className: "hb-legend-item", children: [
      /* @__PURE__ */ jsx8("i", { className: "hb-legend-dot", style: { background: partColour(k) } }),
      seriesName(series, k),
      value !== null && /* @__PURE__ */ jsx8("span", { className: "hb-legend-value", children: fmt(value, s.unit ?? unit) }),
      s.right && /* @__PURE__ */ jsx8("span", { className: "hb-legend-note", children: "(right scale)" })
    ] }, k);
  }) });
}

// src/blocks/chart/LineMarks.tsx
import { jsx as jsx9, jsxs as jsxs6 } from "react/jsx-runtime";
function LineMarks({ spec, layout, gid, hover }) {
  const { xAt, yAt, left, right, top, base } = layout;
  const one = spec.series.length === 1;
  const start = isChangeLine(spec) ? seriesEnds(spec.series[0].data).first : null;
  const zero = yAt(0);
  const showZero = !one && zero > top && zero < base;
  return /* @__PURE__ */ jsxs6("g", { children: [
    layout.ticks.length ? /* @__PURE__ */ jsx9(Gridlines, { spec, layout }) : /* @__PURE__ */ jsx9("line", { x1: left, x2: right, y1: base, y2: base, className: "hb-chart-rule" }),
    showZero && /* @__PURE__ */ jsx9("line", { x1: left, x2: right, y1: zero, y2: zero, className: "hb-chart-rule-strong", strokeDasharray: "3 3" }),
    start !== null && /* @__PURE__ */ jsx9(StartMark, { spec, layout, gid, start }),
    spec.series.map((s, k) => {
      const runs = lineRuns(slotsOf(s.data, layout));
      if (!runs.length) return null;
      const stroke = start !== null ? `url(#change-${gid})` : partColour(k);
      const end = seriesEnds(s.data).last;
      return /* @__PURE__ */ jsxs6("g", { children: [
        runs.filter((r) => r.pts.length > 1).map((r, j) => /* @__PURE__ */ jsx9(
          "path",
          {
            d: linePath(r.pts, spec.stepped),
            fill: "none",
            stroke,
            strokeWidth: one ? 2.25 : 1.75,
            strokeLinejoin: "round",
            strokeLinecap: "round",
            pathLength: 1,
            strokeDasharray: "1",
            strokeDashoffset: "1",
            className: "hb-chart-line hb-chart-draw"
          },
          j
        )),
        runs.filter((r) => r.pts.length === 1 && r.from !== end).map((r, j) => /* @__PURE__ */ jsx9("circle", { cx: r.pts[0][0], cy: r.pts[0][1], r: "2.5", fill: stroke, className: "hb-chart-dot" }, j))
      ] }, k);
    }),
    layout.ends.map((e) => /* @__PURE__ */ jsxs6("g", { children: [
      /* @__PURE__ */ jsx9("circle", { cx: xAt(e.at), cy: e.dotY, r: "3.5", fill: e.dot, className: "hb-chart-dot" }),
      /* @__PURE__ */ jsx9("text", { x: xAt(e.at) + 8, y: e.y + 4, className: "hb-chart-end", style: { fill: e.ink }, children: e.text })
    ] }, e.series)),
    hover !== null && /* @__PURE__ */ jsxs6("g", { children: [
      /* @__PURE__ */ jsx9(Crosshair, { layout, at: hover }),
      spec.series.map((s, k) => {
        const v = s.data[hover] ?? null;
        return v === null ? null : /* @__PURE__ */ jsx9("circle", { cx: xAt(hover), cy: yAt(v), r: "4", fill: valueColour(spec, k, v), className: "hb-chart-dot" }, k);
      })
    ] })
  ] });
}
function Gridlines({ spec, layout }) {
  const { left, right, yAt } = layout;
  return /* @__PURE__ */ jsx9("g", { children: layout.ticks.map((t) => /* @__PURE__ */ jsxs6("g", { children: [
    /* @__PURE__ */ jsx9("line", { x1: left, x2: right, y1: yAt(t), y2: yAt(t), className: "hb-chart-rule" }),
    /* @__PURE__ */ jsx9("text", { x: left - TICK_GAP, y: yAt(t) + 4, textAnchor: "end", className: "hb-chart-tick", children: fmt(t, spec.unit) })
  ] }, t)) });
}
function pointsOf(data, { xAt, yAt }) {
  return data.flatMap((v, i) => v === null ? [] : [[xAt(i), yAt(v)]]);
}
function slotsOf(data, { xAt, yAt }) {
  return data.map((v, i) => v === null ? null : [xAt(i), yAt(v)]);
}
function StartMark({ spec, layout, gid, start }) {
  const { left, right, top, base, yAt } = layout;
  const y = yAt(start);
  const at2 = Math.min(1, Math.max(0, (y - top) / (base - top || 1)));
  const label2 = `Start ${fmt(start, spec.series[0].unit ?? spec.unit)}`;
  const labelY = startLabelY(pointsOf(spec.series[0].data, layout), left, left + 2 + textWidth(label2), y, base);
  return /* @__PURE__ */ jsxs6("g", { children: [
    /* @__PURE__ */ jsx9("defs", { children: /* @__PURE__ */ jsxs6("linearGradient", { id: `change-${gid}`, gradientUnits: "userSpaceOnUse", x1: "0", x2: "0", y1: top, y2: base, children: [
      /* @__PURE__ */ jsx9("stop", { offset: at2, style: { stopColor: "var(--hb-good)" } }),
      /* @__PURE__ */ jsx9("stop", { offset: at2, style: { stopColor: "var(--hb-warn)" } })
    ] }) }),
    /* @__PURE__ */ jsx9("line", { x1: left, x2: right, y1: y, y2: y, className: "hb-chart-rule-strong", strokeDasharray: "3 3" }),
    /* @__PURE__ */ jsx9("text", { x: left + 2, y: labelY, className: "hb-chart-axis hb-chart-halo", children: label2 })
  ] });
}
function Crosshair({ layout, at: at2 }) {
  const x = layout.xAt(at2);
  return /* @__PURE__ */ jsx9("line", { x1: x, x2: x, y1: layout.top, y2: layout.base, className: "hb-chart-rule-strong" });
}

// src/blocks/chart/ColumnMarks.tsx
import { jsx as jsx10, jsxs as jsxs7 } from "react/jsx-runtime";
var SERIES_GAP = 2;
var shade = (hover, i) => hover === null || hover === i ? 1 : 0.55;
function GapTick({ x, width, zero }) {
  const w = Math.min(4, width);
  return /* @__PURE__ */ jsx10("rect", { x: x + (width - w) / 2, y: zero - 4, width: w, height: 8, rx: "1", className: "hb-chart-gap" });
}
function Baseline({ layout }) {
  const y = layout.yAt(0);
  return /* @__PURE__ */ jsx10("line", { x1: layout.left, x2: layout.right, y1: y, y2: y, className: "hb-chart-rule-strong" });
}
function BarMarks({ spec, layout, hover }) {
  const { xAt, yAt, bar } = layout;
  const count2 = spec.series.length;
  const zero = yAt(0);
  return /* @__PURE__ */ jsxs7("g", { children: [
    spec.series.map((s, k) => s.data.map((v, i) => {
      const x = xAt(i) - bar * count2 / 2 + k * bar;
      const width = count2 > 1 ? bar - SERIES_GAP : bar;
      if (v === null) {
        return /* @__PURE__ */ jsx10("g", { opacity: shade(hover, i), children: /* @__PURE__ */ jsx10(GapTick, { x, width, zero }) }, `${k}-${i}`);
      }
      const end = yAt(v);
      return /* @__PURE__ */ jsxs7("g", { opacity: shade(hover, i), children: [
        /* @__PURE__ */ jsx10("path", { d: barPath(x, width, zero, end), fill: partColour(k), className: "hb-chart-bar" }),
        layout.valueLabels && /* @__PURE__ */ jsx10("text", { x: x + width / 2, y: v < 0 ? end + 14 : end - 6, textAnchor: "middle", className: "hb-chart-value", children: fmt(v, s.unit ?? spec.unit) })
      ] }, `${k}-${i}`);
    })),
    /* @__PURE__ */ jsx10(Baseline, { layout })
  ] });
}
function StackMarks({ bands, layout, hover }) {
  const { xAt, yAt, bar } = layout;
  return /* @__PURE__ */ jsxs7("g", { children: [
    bands.map((partBands, k) => partBands.map((b, i) => b === null || b.from === b.to ? null : /* @__PURE__ */ jsx10(
      "rect",
      {
        x: xAt(i) - bar / 2,
        y: Math.min(yAt(b.from), yAt(b.to)),
        width: bar,
        height: Math.max(Math.abs(yAt(b.from) - yAt(b.to)) - 2, 1),
        rx: "3",
        fill: partColour(k),
        opacity: shade(hover, i)
      },
      `${k}-${i}`
    ))),
    /* @__PURE__ */ jsx10(Baseline, { layout })
  ] });
}
function ComboMarks({ spec, layout, hover }) {
  const { xAt, yAt, bar } = layout;
  const zero = yAt(0);
  return /* @__PURE__ */ jsxs7("g", { children: [
    spec.series[0].data.map((v, i) => v === null ? /* @__PURE__ */ jsx10("g", { opacity: shade(hover, i), children: /* @__PURE__ */ jsx10(GapTick, { x: xAt(i) - bar / 2, width: bar, zero }) }, i) : /* @__PURE__ */ jsx10("path", { d: barPath(xAt(i) - bar / 2, bar, zero, yAt(v)), fill: partColour(0), opacity: shade(hover, i), className: "hb-chart-bar" }, i)),
    /* @__PURE__ */ jsx10(Baseline, { layout }),
    spec.series.slice(1).map((s, j) => {
      const y = layout.yOf(s);
      const slots = s.data.map((v, i) => v === null ? null : [xAt(i), y(v)]);
      const runs = lineRuns(slots);
      if (!runs.length) return null;
      const colour = partColour(j + 1);
      return /* @__PURE__ */ jsxs7("g", { children: [
        runs.filter((r) => r.pts.length > 1).map((r, x) => /* @__PURE__ */ jsx10("path", { d: linePath(r.pts, spec.stepped), fill: "none", stroke: colour, strokeWidth: "2.25", strokeLinejoin: "round", strokeLinecap: "round" }, x)),
        runs.flatMap((r) => r.pts).map(([cx, cy], i) => /* @__PURE__ */ jsx10("circle", { cx, cy, r: "3.5", fill: colour, className: "hb-chart-dot" }, i))
      ] }, j);
    })
  ] });
}
function HistogramMarks({ spec, layout, hover }) {
  const { xAt, yAt, slot } = layout;
  const zero = yAt(0);
  const width = Math.max(slot - 1, 1);
  const unit = spec.series[0].unit ?? spec.unit;
  return /* @__PURE__ */ jsxs7("g", { children: [
    spec.series[0].data.map((v, i) => v === null ? null : /* @__PURE__ */ jsxs7("g", { opacity: shade(hover, i), children: [
      v !== 0 && /* @__PURE__ */ jsx10(
        "rect",
        {
          x: xAt(i) - width / 2,
          y: Math.min(yAt(v), zero),
          width,
          height: Math.max(Math.abs(zero - yAt(v)), 1),
          rx: "2",
          fill: partColour(0),
          className: "hb-chart-bar"
        }
      ),
      layout.valueLabels && /* @__PURE__ */ jsx10("text", { x: xAt(i), y: yAt(v) - 6, textAnchor: "middle", className: "hb-chart-value", children: fmt(v, unit) })
    ] }, i)),
    /* @__PURE__ */ jsx10(Baseline, { layout })
  ] });
}
function RangeMarks({ spec, layout, hover }) {
  const { xAt, yAt, bar, left, right, base } = layout;
  return /* @__PURE__ */ jsxs7("g", { children: [
    /* @__PURE__ */ jsx10("line", { x1: left, x2: right, y1: base, y2: base, className: "hb-chart-rule" }),
    (spec.series[0].span ?? []).map((w, i) => {
      if (!w || w.low === null && w.high === null && w.now === null) return null;
      const cx = xAt(i);
      const low = w.low, high = w.high;
      return /* @__PURE__ */ jsxs7("g", { opacity: shade(hover, i), children: [
        low !== null && high !== null && /* @__PURE__ */ jsx10(
          "rect",
          {
            x: cx - bar / 2,
            y: yAt(high),
            width: bar,
            height: Math.max(yAt(low) - yAt(high), 1),
            rx: "3",
            fill: partColour(0),
            className: "hb-chart-band"
          }
        ),
        w.now !== null && /* @__PURE__ */ jsx10("circle", { cx, cy: yAt(w.now), r: "4", fill: partColour(0), className: "hb-chart-dot" })
      ] }, i);
    })
  ] });
}

// src/blocks/chart/AreaMarks.tsx
import { jsx as jsx11, jsxs as jsxs8 } from "react/jsx-runtime";
function AreaMarks({ bands, layout }) {
  return /* @__PURE__ */ jsxs8("g", { children: [
    /* @__PURE__ */ jsx11("line", { x1: layout.left, x2: layout.right, y1: layout.base, y2: layout.base, className: "hb-chart-rule" }),
    bands.map((partBands, k) => /* @__PURE__ */ jsx11(Area, { bands: partBands, layout, colour: partColour(k) }, k))
  ] });
}
function Area({ bands, layout, colour }) {
  const tops = bands.map((b, i) => b === null ? null : [layout.xAt(i), layout.yAt(b.to)]);
  return /* @__PURE__ */ jsx11("g", { children: lineRuns(tops).filter((run) => run.pts.length > 1).map((run, j) => {
    const bottoms = run.pts.map((_, k) => layout.yAt(bands[run.from + k].from));
    const backAlongBottom = linePath(run.pts.map(([x], k) => [x, bottoms[k]]).reverse()).replace(/^M/, "L");
    const topEdge = linePath(run.pts);
    return /* @__PURE__ */ jsxs8("g", { children: [
      /* @__PURE__ */ jsx11("path", { d: `${topEdge} ${backAlongBottom} Z`, fill: colour, fillOpacity: ".3" }),
      /* @__PURE__ */ jsx11("path", { d: topEdge, fill: "none", stroke: colour, strokeWidth: "2", strokeLinejoin: "round", strokeLinecap: "round" })
    ] }, j);
  }) });
}

// src/blocks/chart/HBarChart.tsx
import { Fragment as Fragment3, useRef as useRef4, useState as useState6 } from "react";

// src/blocks/chart/hbarLayout.ts
function hbarSpan(spec) {
  const values = spec.series.flatMap((s) => s.data.filter((v) => v !== null));
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  return { lo, hi, span, zeroAt: -lo / span * 100 };
}
function hbarBarOf(v, span, zeroAt) {
  const width = Math.max(Math.abs(v) / span * 100, 1.5);
  return { left: v < 0 ? zeroAt - width : zeroAt, width };
}

// src/blocks/chart/HBarChart.tsx
import { Fragment as Fragment4, jsx as jsx12, jsxs as jsxs9 } from "react/jsx-runtime";
function HBarChart({ spec }) {
  const [tip, setTip] = useState6(null);
  const [picked, setPicked] = useState6(null);
  const [drill, setDrill] = useState6(null);
  const box = useRef4(null);
  const grid = useRef4(null);
  const tracks = useRef4([]);
  const { lo, span, zeroAt } = hbarSpan(spec);
  const single = spec.series.length === 1;
  const signed2 = lo < 0;
  const colourOf3 = (k, v) => {
    if (!single || !signed2) return partColour(k);
    return v >= 0 ? "var(--hb-good)" : "var(--hb-warn)";
  };
  const unitOf3 = (k) => spec.series[k].unit ?? spec.unit;
  const barOf = (v) => hbarBarOf(v, span, zeroAt);
  function rowsAt(i) {
    const rows = [];
    spec.series.forEach((s, k) => {
      const v = s.data[i] ?? null;
      if (v === null) return;
      rows.push({ colour: colourOf3(k, v), name: seriesName(spec.series, k), value: fmt(v, unitOf3(k), { full: true }) });
    });
    return rows;
  }
  function pick(i) {
    setPicked(i);
    const track = i === null ? null : tracks.current[i];
    if (i === null || !track || !box.current) return setTip(null);
    let end = zeroAt;
    spec.series.forEach((s) => {
      const v = s.data[i] ?? null;
      if (v === null) return;
      const { left, width } = barOf(v);
      end = Math.max(end, left + width);
    });
    const t = track.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    setTip({ x: t.left - b.left + t.width * end / 100, y: t.top - b.top, title: String(spec.x[i]), rows: rowsAt(i) });
  }
  function open(i) {
    pick(i);
    setDrill({ at: i, detail: {
      datum: String(spec.x[i]),
      chartTitle: spec.title,
      kind: KIND_WORDS.hbar,
      rows: rowsAt(i),
      source: spec.source
    } });
  }
  const close = () => {
    setDrill(null);
    grid.current?.focus();
  };
  const pickKeep = (i) => {
    if (i !== null || !drill) pick(i);
  };
  const shade2 = (i) => picked === null || picked === i ? 1 : 0.55;
  const rowEvents = (i) => ({ onPointerEnter: () => pickKeep(i), onPointerDown: () => pickKeep(i), onClick: () => open(i) });
  return /* @__PURE__ */ jsxs9(Fragment4, { children: [
    /* @__PURE__ */ jsxs9("figure", { className: "hb-card hb-chart", children: [
      /* @__PURE__ */ jsx12("figcaption", { className: "hb-chart-title", children: spec.title ?? spec.series[0].name ?? "Chart" }),
      !single && /* @__PURE__ */ jsx12(ChartLegend, { series: spec.series }),
      /* @__PURE__ */ jsxs9("div", { ref: box, className: "hb-hbar-box", children: [
        /* @__PURE__ */ jsx12(
          "div",
          {
            ref: grid,
            className: `hb-hbar-grid${single ? "" : " hb-hbar-many"}`,
            role: "img",
            "aria-label": chartLabel(spec),
            style: spec.height ? { minHeight: spec.height } : void 0,
            ...pickKeys(spec.x.length, picked, pickKeep, true, () => picked !== null && open(picked)),
            onPointerLeave: () => pickKeep(null),
            children: spec.x.map((label2, i) => /* @__PURE__ */ jsxs9(Fragment3, { children: [
              /* @__PURE__ */ jsx12("div", { className: "hb-hbar-label", ...rowEvents(i), children: label2 }),
              /* @__PURE__ */ jsx12("div", { className: "hb-hbar-tracks", ref: (el) => {
                tracks.current[i] = el;
              }, ...rowEvents(i), children: spec.series.map((s, k) => {
                const v = s.data[i] ?? null;
                const bar = v === null ? null : barOf(v);
                return /* @__PURE__ */ jsxs9("div", { className: "hb-hbar-track", children: [
                  signed2 && /* @__PURE__ */ jsx12("div", { className: "hb-hbar-zero", style: { left: `${zeroAt}%` } }),
                  v !== null && bar && /* @__PURE__ */ jsx12("div", { className: "hb-hbar-bar", style: {
                    left: `${bar.left}%`,
                    width: `${bar.width}%`,
                    background: colourOf3(k, v),
                    opacity: shade2(i)
                  } })
                ] }, k);
              }) }),
              /* @__PURE__ */ jsx12("div", { className: "hb-hbar-values", ...rowEvents(i), children: spec.series.map((s, k) => {
                const v = s.data[i] ?? null;
                const tone4 = single && signed2 && v !== null ? v >= 0 ? " hb-hbar-up" : " hb-hbar-down" : "";
                return /* @__PURE__ */ jsx12("span", { className: `hb-hbar-value${tone4}`, children: v === null ? "\u2013" : fmt(v, unitOf3(k)) }, k);
              }) })
            ] }, i))
          }
        ),
        /* @__PURE__ */ jsx12(ChartTip, { tip })
      ] }),
      spec.xLabel && /* @__PURE__ */ jsx12("div", { className: "hb-chart-axis-note", children: spec.xLabel }),
      spec.caveat && /* @__PURE__ */ jsx12("div", { className: "hb-chart-caveat", children: spec.caveat }),
      spec.source && /* @__PURE__ */ jsx12("div", { className: "hb-chart-source", children: spec.source })
    ] }),
    drill && /* @__PURE__ */ jsx12(ChartDetail, { detail: drill.detail, onClose: close })
  ] });
}

// src/blocks/chart/statLayout.ts
var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
var numbers = (data) => data.filter((v) => typeof v === "number" && isFinite(v));
var unitOf2 = (spec) => spec.series[0]?.unit ?? spec.unit;
function clip(text, px, size = 11) {
  if (textWidth(text, size) <= px) return text;
  const keep = Math.max(1, Math.floor(px / (size * 0.6)) - 1);
  return keep >= text.length ? text : `${text.slice(0, keep).trimEnd()}\u2026`;
}
function signed(v, unit) {
  const word = fmt(Math.abs(v), unit);
  return v > 0 ? `+${word}` : v < 0 ? `\u2212${word}` : word;
}
var widest = (words, size = 11) => words.reduce((w, t) => Math.max(w, textWidth(t, size)), 0);
function bandTone(i, n) {
  if (n <= 1) return "var(--hb-accent)";
  if (i === 0) return "var(--hb-bad)";
  if (i === n - 1) return "var(--hb-good)";
  return "var(--hb-warn)";
}
function gaugeLayout(spec, W) {
  const raw = spec.series[0]?.data[0] ?? null;
  const value = typeof raw === "number" && isFinite(raw) ? raw : null;
  const min = typeof spec.min === "number" ? spec.min : 0;
  const target = typeof spec.target === "number" ? spec.target : void 0;
  const max = typeof spec.max === "number" && spec.max > min ? spec.max : Math.max(min + 1, value ?? 0, target ?? 0);
  const t = (v) => clamp((v - min) / (max - min || 1), 0, 1);
  const sw = clamp(Math.round(Math.min(W / 2, 150) * 0.2), 12, 26);
  const R = Math.max(40, Math.min(W / 2 - sw / 2 - 4, 150));
  const cx = W / 2, cy = Math.round(R + sw / 2 + 6);
  const pt = (at2, r = R) => {
    const a = Math.PI * (1 - at2);
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  };
  const arc2 = (from, to) => {
    const [x0, y0] = pt(from), [x1, y1] = pt(to);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const edges = (spec.bands ?? []).map(t);
  const bands = edges.map((to, i) => ({ from: i === 0 ? 0 : edges[i - 1], to, tone: bandTone(i, edges.length) })).filter((b) => b.to > b.from);
  const labelY = cy + sw / 2 + 16;
  return {
    W,
    H: labelY + 6,
    cx,
    cy,
    R,
    sw,
    min,
    max,
    value,
    target,
    t,
    pt,
    arc: arc2,
    bands,
    bigSize: Math.round(clamp(R * 0.34, 20, 36)),
    minLabel: { x: pt(0)[0] - sw / 2, y: labelY, text: fmt(min, spec.unit), anchor: "start" },
    maxLabel: { x: pt(1)[0] + sw / 2, y: labelY, text: fmt(max, spec.unit), anchor: "end" }
  };
}
function radarLayout(spec, W) {
  const axes = spec.x.map(String);
  const n = Math.max(axes.length, 1);
  const series = spec.series.slice(0, 3);
  const H = clamp(Math.round(spec.height ?? W * 0.72), 280, 440);
  const pad = Math.min(120, widest(axes) + 12);
  const R = Math.max(60, Math.min(H / 2 - 28, W / 2 - pad));
  const cx = W / 2, cy = H / 2;
  const at2 = (i, r) => {
    const a = Math.PI * 2 * i / n - Math.PI / 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const max = Math.max(1, ...series.flatMap((s) => numbers(s.data)));
  const niceMax = niceTicks(0, max, 4).at(-1);
  const spokes = axes.map((label2, i) => {
    const [x, y] = at2(i, R);
    const a = Math.PI * 2 * i / n - Math.PI / 2;
    const c = Math.cos(a), s = Math.sin(a);
    const anchor = Math.abs(c) < 0.25 ? "middle" : c > 0 ? "start" : "end";
    const [ox, oy] = at2(i, R + 10);
    return { i, label: label2, x, y, lx: ox, ly: s < -0.5 ? oy - 4 : s > 0.5 ? oy + 12 : oy + 4, anchor };
  });
  const polys = series.map((s) => ({
    points: axes.map((_, i) => {
      const v = s.data[i];
      return at2(i, R * clamp(typeof v === "number" ? v / niceMax : 0, 0, 1));
    })
  }));
  return {
    W,
    H,
    cx,
    cy,
    R,
    n,
    top: cy - R,
    niceMax,
    axes: spokes,
    polys,
    at: at2,
    rings: [0.25, 0.5, 0.75, 1].map((f) => ({ f, label: fmt(niceMax * f, unitOf2(spec)) }))
  };
}
function paretoLayout(spec, W) {
  const data = spec.series[0]?.data ?? [];
  const rows = spec.x.map((label2, i) => ({ src: i, label: String(label2), v: data[i] })).filter((d) => typeof d.v === "number" && d.v > 0).sort((a, b) => b.v - a.v);
  const total = rows.reduce((s, d) => s + d.v, 0);
  const ticks = niceTicks(0, rows[0]?.v ?? 1, 4);
  const axisMax = ticks[ticks.length - 1];
  const unit = unitOf2(spec);
  const left = Math.round(widest(ticks.map((t) => fmt(t, unit)))) + TICK_GAP + 6;
  const right = W - 44, top = 22, H = clamp(Math.round(spec.height ?? 280), 200, 480), base = H - 36;
  const n = Math.max(rows.length, 1);
  const slot = (right - left) / n;
  const yAt = (v) => base - v / axisMax * (base - top);
  const cumAt = (c) => base - c * (base - top);
  const longest = widest(rows.map((r) => r.label));
  const every = slot >= Math.min(longest, 96) ? 1 : Math.ceil(56 / slot);
  let running = 0;
  const items = rows.map((r, i) => {
    running += r.v;
    const cum = total > 0 ? running / total : 0;
    return {
      src: r.src,
      label: r.label,
      text: clip(r.label, Math.max(slot - 2, 36)),
      shown: i % every === 0,
      v: r.v,
      cum,
      share: total > 0 ? r.v / total : 0,
      x: left + slot * (i + 0.5),
      w: clamp(slot * 0.62, 8, 64),
      barTop: yAt(r.v),
      cumY: cumAt(cum),
      valueLabel: fmt(r.v, unit)
    };
  });
  return { W, H, left, right, top, base, slot, ticks, cumTicks: [0, 0.25, 0.5, 0.75, 1], yAt, cumAt, items };
}
function controlLayout(spec, W) {
  const data = spec.series[0]?.data ?? [];
  const values = numbers(data);
  const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const sd = values.length ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) : 0;
  const ucl = mean + 3 * sd, lcl = mean - 3 * sd;
  const unit = unitOf2(spec);
  const ticks = niceTicks(Math.min(lcl, ...values), Math.max(ucl, ...values), 4);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const words = [`UCL ${fmt(ucl, unit)}`, `mean ${fmt(mean, unit)}`, `LCL ${fmt(lcl, unit)}`];
  const left = Math.round(widest(ticks.map((t) => fmt(t, unit)))) + TICK_GAP + 6;
  const right = W - Math.round(widest(words)) - 14;
  const top = 14, H = clamp(Math.round(spec.height ?? 260), 180, 480), base = H - 32;
  const n = spec.x.length;
  const yAt = (v) => base - (v - lo) / (hi - lo || 1) * (base - top);
  const xAt = (i) => n <= 1 ? (left + right) / 2 : left + i / (n - 1) * (right - left);
  const points = data.flatMap((v, i) => typeof v === "number" && isFinite(v) ? [{ i, v, x: xAt(i), y: yAt(v), out: sd > 0 && v > ucl ? "above" : sd > 0 && v < lcl ? "below" : null }] : []);
  const [uy, my, ly] = spreadLabels([yAt(ucl), yAt(mean), yAt(lcl)], 13);
  return {
    W,
    H,
    left,
    right,
    top,
    base,
    mean,
    sd,
    ucl,
    lcl,
    meanY: yAt(mean),
    uclY: yAt(ucl),
    lclY: yAt(lcl),
    limitLabels: [{ text: words[0], y: uy }, { text: words[1], y: my }, { text: words[2], y: ly }],
    ticks,
    yAt,
    xAt,
    points,
    outside: points.filter((p) => p.out).length,
    xLabels: xLabelsShown(n, n > 1 ? (right - left) / (n - 1) : 0, 56)
  };
}
var isNumeric = (x) => typeof x === "number" || typeof x === "string" && x.trim() !== "" && isFinite(Number(x));
function bubbleLayout(spec, W) {
  const ys = spec.series[0]?.data ?? [];
  const sizes = spec.series[1]?.data ?? [];
  const numericX = spec.x.length > 0 && spec.x.every(isNumeric);
  const rows = spec.x.map((x, i) => ({ i, x: numericX ? Number(x) : i, y: ys[i], s: sizes[i] })).filter((p) => typeof p.y === "number" && isFinite(p.y));
  const unit = unitOf2(spec);
  const yTicksAll = niceTicks(Math.min(...rows.map((d) => d.y), 0), Math.max(...rows.map((d) => d.y), 1), 4);
  const left = Math.round(widest(yTicksAll.map((t) => fmt(t, unit)))) + TICK_GAP + 8;
  const right = W - 10, top = 20, H = clamp(Math.round(spec.height ?? W * 0.55), 260, 440), base = H - 34;
  const rMax = clamp(W * 0.05, 14, 28), rMin = 5;
  const sizeMax = Math.max(1, ...rows.map((d) => typeof d.s === "number" ? d.s : 0));
  const xLo = Math.min(...rows.map((d) => d.x)), xHi = Math.max(...rows.map((d) => d.x));
  const yLo = Math.min(...rows.map((d) => d.y)), yHi = Math.max(...rows.map((d) => d.y));
  const xAt = (v) => xHi === xLo ? (left + right) / 2 : left + rMax + (v - xLo) / (xHi - xLo) * (right - left - 2 * rMax);
  const yAt = (v) => yHi === yLo ? (top + base) / 2 : base - rMax - (v - yLo) / (yHi - yLo) * (base - top - 2 * rMax);
  const r = (s) => typeof s === "number" && s > 0 ? rMin + Math.sqrt(s / sizeMax) * (rMax - rMin) : 6;
  const biggest = new Set(rows.slice().sort((a, b) => (b.s ?? 0) - (a.s ?? 0)).slice(0, 8).map((d) => d.i));
  const dots = rows.map((d) => {
    const name = spec.labels?.[d.i] || (numericX ? void 0 : String(spec.x[d.i]));
    return {
      i: d.i,
      x: d.x,
      y: d.y,
      size: typeof d.s === "number" ? d.s : null,
      cx: xAt(d.x),
      cy: yAt(d.y),
      r: r(d.s ?? null),
      name,
      showName: !!name && (rows.length <= 12 || biggest.has(d.i))
    };
  });
  const within = (ticks, lo, hi) => {
    const inside2 = ticks.filter((t) => t >= lo && t <= hi);
    return inside2.length >= 2 ? inside2 : [lo, hi];
  };
  const xTicks = numericX ? within(niceTicks(xLo, xHi, 4), xLo, xHi).map((v) => ({ text: fmt(v), x: xAt(v) })) : dots.filter((_, k, all) => k % Math.max(1, Math.ceil(64 / ((right - left) / Math.max(all.length, 1)))) === 0).map((d) => ({ text: clip(String(spec.x[d.i]), 72), x: d.cx }));
  const yTicks = within(niceTicks(yLo, yHi, 4), yLo, yHi).map((v) => ({ v, y: yAt(v), text: fmt(v, unit) }));
  return { W, H, left, right, top, base, rMax, numericX, dots, xTicks, yTicks };
}
function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const next = sorted[Math.min(base + 1, sorted.length - 1)];
  return sorted[base] + (next - sorted[base]) * (pos - base);
}
function boxLayout(spec, W) {
  const stats = spec.series.map((s, k) => ({ label: String(spec.x[k] ?? s.name ?? `Group ${k + 1}`), v: numbers(s.data).sort((a, b) => a - b) })).filter((g) => g.v.length);
  const all = stats.flatMap((g) => g.v);
  const unit = unitOf2(spec);
  const ticks = niceTicks(Math.min(...all), Math.max(...all), 4);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const left = Math.round(widest(ticks.map((t) => fmt(t, unit)))) + TICK_GAP + 6;
  const right = W - 10, top = 14, H = clamp(Math.round(spec.height ?? 280), 200, 480), base = H - 32;
  const slot = (right - left) / Math.max(stats.length, 1);
  const yAt = (v) => base - (v - lo) / (hi - lo || 1) * (base - top);
  const groups = stats.map((g, k) => ({
    label: g.label,
    n: g.v.length,
    min: g.v[0],
    q1: quantile(g.v, 0.25),
    med: quantile(g.v, 0.5),
    q3: quantile(g.v, 0.75),
    max: g.v[g.v.length - 1],
    x: left + slot * (k + 0.5),
    w: clamp(slot * 0.5, 14, 72)
  }));
  return { W, H, left, right, top, base, ticks, yAt, groups };
}
function funnelLayout(spec, W) {
  const data = spec.series[0]?.data ?? [];
  const rows = spec.x.map((label2, i) => ({ src: i, label: String(label2), v: data[i] })).filter((r) => typeof r.v === "number" && r.v >= 0);
  const max = Math.max(1, ...rows.map((r) => r.v));
  const labelW = Math.round(clamp(widest(rows.map((r) => r.label)) + 4, 56, W * 0.3));
  const x0 = labelW + 12, x1 = W - 56, trackW = Math.max(x1 - x0, 40), centre = x0 + trackW / 2;
  const rowH = 38, barH = 26;
  const unit = unitOf2(spec);
  return {
    W,
    H: rows.length * rowH + 8,
    labelW,
    convX: W - 4,
    rowH,
    barH,
    rows: rows.map((r, i) => {
      const prev = i > 0 ? rows[i - 1].v : r.v;
      const w = Math.max(4, r.v / max * trackW);
      const valueText2 = fmt(r.v, unit);
      return {
        src: r.src,
        label: r.label,
        text: clip(r.label, labelW),
        v: r.v,
        conv: i > 0 && prev > 0 ? Math.round(r.v / prev * 100) : null,
        ofFirst: rows[0].v > 0 ? r.v / rows[0].v : null,
        y: 4 + i * rowH,
        x: centre - w / 2,
        w,
        valueText: valueText2,
        inside: w >= textWidth(valueText2, 12) + 14
      };
    })
  };
}
function bulletLayout(spec, W) {
  const actual = spec.series[0]?.data ?? [];
  const targets = spec.series[1]?.data ?? [];
  const bandEnds = spec.bands ?? [];
  const top = Math.max(1, ...numbers([...actual, ...targets]), ...bandEnds);
  const niceTop = niceTicks(0, top, 4);
  const axisMax = niceTop[niceTop.length - 1];
  const unit = unitOf2(spec);
  const texts2 = spec.x.map((_, i) => {
    const v = actual[i], t = targets[i];
    return `${typeof v === "number" ? fmt(v, unit) : "\u2013"}${typeof t === "number" ? ` / ${fmt(t, unit)}` : ""}`;
  });
  const labelW = Math.round(clamp(widest(spec.x.map(String)) + 4, 56, W * 0.3));
  const valueW = Math.round(widest(texts2, 12)) + 8;
  const x0 = labelW + 12, x1 = Math.max(W - valueW - 12, x0 + 40);
  const at2 = (v) => x0 + clamp(v, 0, axisMax) / axisMax * (x1 - x0);
  const rowH = 36;
  const rows = spec.x.map((label2, i) => {
    const v = typeof actual[i] === "number" && isFinite(actual[i]) ? actual[i] : null;
    const t = typeof targets[i] === "number" && isFinite(targets[i]) ? targets[i] : null;
    return {
      i,
      label: String(label2),
      text: clip(String(label2), labelW),
      y: 4 + i * rowH,
      x: x0,
      barW: v === null ? 0 : at2(v) - x0,
      value: v,
      target: t,
      targetX: t === null ? null : at2(t),
      valueText: texts2[i],
      hit: v !== null && t !== null && v >= t
    };
  });
  const bands = bandEnds.map((b, k) => ({ from: k === 0 ? 0 : bandEnds[k - 1], to: b })).filter((b) => b.to > b.from);
  const axisY = 4 + rows.length * rowH + 10;
  return {
    W,
    H: axisY + 10,
    x0,
    x1,
    labelW,
    valueW,
    rowH,
    rows,
    bands: bands.map((b) => ({ from: at2(b.from), to: at2(b.to) })),
    ticks: niceTop.map((v) => ({ text: fmt(v, unit), x: at2(v) })),
    axisY
  };
}
function cut(sizes, box, out) {
  if (sizes.length === 1) {
    out.push(box);
    return;
  }
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  let acc = 0, split = 1;
  for (let i = 0; i < sizes.length - 1; i++) {
    acc += sizes[i];
    if (acc >= total / 2) {
      split = i + 1;
      break;
    }
  }
  const frac = sizes.slice(0, split).reduce((a, b) => a + b, 0) / total;
  const left = sizes.slice(0, split), right = sizes.slice(split);
  if (box.w >= box.h) {
    cut(left, { ...box, w: box.w * frac }, out);
    cut(right, { ...box, x: box.x + box.w * frac, w: box.w * (1 - frac) }, out);
  } else {
    cut(left, { ...box, h: box.h * frac }, out);
    cut(right, { ...box, y: box.y + box.h * frac, h: box.h * (1 - frac) }, out);
  }
}
function treemapLayout(spec, W) {
  const weights = spec.series[0]?.data ?? [];
  const change = spec.change ?? null;
  const heat = change !== null;
  const items = spec.x.map((label2, i) => ({ i, label: String(label2), w: weights[i] ?? null })).filter((d) => typeof d.w === "number" && d.w > 0).sort((a, b) => b.w - a.w);
  const H = clamp(Math.round(spec.height ?? W * 0.56), 240, 420);
  const rects = [];
  if (items.length) cut(items.map((d) => d.w), { x: 0, y: 0, w: W, h: H }, rects);
  const total = items.reduce((s, d) => s + d.w, 0) || 1;
  const maxW = items[0]?.w ?? 1;
  const maxAbs = Math.max(0, ...numbers(change ?? []).map(Math.abs));
  const cUnit = spec.changeUnit ?? "%";
  const unit = unitOf2(spec);
  const tiles = items.map((d, k) => {
    const c = change ? change[d.i] ?? null : null;
    const r = rects[k];
    const x = r.x + 1, y = r.y + 1, w = Math.max(r.w - 2, 1), h = Math.max(r.h - 2, 1);
    const depth = heat ? c === null || maxAbs === 0 ? 0 : Math.min(1, Math.abs(c) / maxAbs) : d.w / maxW;
    const mix = (token, pct) => `color-mix(in srgb, var(${token}) ${Math.round(pct)}%, var(--hb-surface))`;
    const fill = heat ? c === null || c === 0 ? "var(--hb-well)" : mix(c > 0 ? "--hb-good" : "--hb-bad", 16 + 54 * depth) : mix("--hb-accent", 14 + 34 * depth);
    const changeText = c === null ? "" : signed(c, cUnit);
    const weightText = spec.sizeBy === "move" ? "" : fmt(d.w, unit);
    const second = heat ? changeText : weightText;
    const share = d.w / total;
    const showLabel = w >= 46 && h >= 24;
    const tip = [d.label, changeText, weightText ? `size ${weightText}` : "", `${Math.round(share * 1e3) / 10}% of the whole`].filter(Boolean).join(" \xB7 ");
    return {
      i: d.i,
      label: d.label,
      x,
      y,
      w,
      h,
      weight: d.w,
      change: c,
      changeText,
      weightText,
      share,
      fill,
      depth,
      showLabel,
      showSecond: showLabel && !!second && h >= 42 && w >= 54,
      text: clip(d.label, w - 14, 12),
      second,
      tip
    };
  });
  return { W, H, heat, tiles, maxAbs };
}

// src/blocks/chart/StatFrame.tsx
import { useMemo as useMemo2, useRef as useRef5, useState as useState7 } from "react";
import { Fragment as Fragment5, jsx as jsx13, jsxs as jsxs10 } from "react/jsx-runtime";
function useStatFrame(spec, build) {
  const plot = useRef5(null);
  const svg = useRef5(null);
  const width = useWidth(plot);
  const [hover, setHover] = useState7(null);
  const [drill, setDrill] = useState7(null);
  const down = useRef5(null);
  const p = useMemo2(() => build(width), [spec, width]);
  const at2 = (e) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return p.locate((e.clientX - r.left) / r.width * width, (e.clientY - r.top) / r.height * p.H);
  };
  const tip = hover === null ? null : p.tip(hover);
  const detailOf = (i) => {
    const t = p.tip(i);
    return t && {
      datum: t.title,
      chartTitle: spec.title,
      kind: KIND_WORDS[spec.type],
      rows: t.rows,
      note: p.note?.(i) ?? t.note,
      source: spec.source
    };
  };
  const open = (i) => {
    const d = i === null ? null : detailOf(i);
    if (d) setDrill(d);
  };
  const close = () => {
    setDrill(null);
    svg.current?.focus();
  };
  const choose = (i) => {
    if (i !== null || !drill) setHover(i);
  };
  const svgProps = {
    ref: svg,
    ...pickKeys(p.n, hover, choose, p.vertical ?? false, () => open(hover)),
    onPointerDown: (e) => {
      down.current = { x: e.clientX, y: e.clientY };
      setHover(at2(e));
    },
    onPointerMove: (e) => {
      if (e.buttons || e.pointerType === "mouse") setHover(at2(e));
    },
    onPointerLeave: () => choose(null),
    onClick: (e) => {
      const d = down.current;
      if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 8) open(at2(e));
    }
  };
  return { plot, width, hover, tip, drill, close, svgProps, m: p };
}
function StatFigure({ spec, fallback, frame, height, label: label2, children, legend, note }) {
  return /* @__PURE__ */ jsxs10(Fragment5, { children: [
    /* @__PURE__ */ jsxs10("figure", { className: `hb-card hb-chart hb-stat hb-stat-${spec.type}`, children: [
      /* @__PURE__ */ jsx13("figcaption", { className: "hb-chart-head", children: /* @__PURE__ */ jsx13("span", { className: "hb-chart-title", children: spec.title ?? spec.series[0]?.name ?? fallback }) }),
      /* @__PURE__ */ jsxs10("div", { ref: frame.plot, className: "hb-chart-plot", children: [
        /* @__PURE__ */ jsx13(
          "svg",
          {
            ...frame.svgProps,
            width: "100%",
            height,
            viewBox: `0 0 ${frame.width} ${height}`,
            className: "hb-chart-svg",
            role: "img",
            "aria-label": label2,
            children
          }
        ),
        /* @__PURE__ */ jsx13(ChartTip, { tip: frame.tip })
      ] }),
      legend,
      note,
      spec.caveat && /* @__PURE__ */ jsx13("div", { className: "hb-chart-caveat", children: spec.caveat }),
      spec.source && /* @__PURE__ */ jsx13("div", { className: "hb-chart-source", children: spec.source })
    ] }),
    frame.drill && /* @__PURE__ */ jsx13(ChartDetail, { detail: frame.drill, onClose: frame.close })
  ] });
}
var dim = (hover, i) => hover === null || hover === i ? 1 : 0.55;

// src/blocks/chart/Gauge.tsx
import { jsx as jsx14, jsxs as jsxs11 } from "react/jsx-runtime";
function Gauge({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const g2 = gaugeLayout(spec, W);
    const hit = g2.value !== null && g2.target !== void 0 && g2.value >= g2.target;
    const tone4 = hit ? "var(--hb-good)" : "var(--hb-accent)";
    const where = (v) => g2.pt(g2.t(v));
    const scale = `${fmt(g2.min, spec.unit)} to ${fmt(g2.max, spec.unit)}`;
    const gap2 = g2.value !== null && g2.target !== void 0 ? hit ? `${fmt(g2.value - g2.target, spec.unit)} past the target` : `${fmt(g2.target - g2.value, spec.unit)} short of the target` : void 0;
    const tips = [];
    if (g2.value !== null) {
      const [x, y] = where(g2.value);
      tips.push({ x, y, title: spec.title ?? "Gauge", rows: [
        { colour: tone4, name: "Value", value: fmt(g2.value, spec.unit) },
        ...g2.target !== void 0 ? [{ colour: "var(--hb-ink)", name: "Target", value: fmt(g2.target, spec.unit) }] : [],
        { colour: "var(--hb-line-strong)", name: "Scale", value: scale }
      ], note: gap2 });
    }
    if (g2.target !== void 0) {
      const [x, y] = where(g2.target);
      tips.push({ x, y, title: "Target", rows: [
        { colour: "var(--hb-ink)", name: "Target", value: fmt(g2.target, spec.unit) },
        ...g2.value !== null ? [{ colour: tone4, name: "Value", value: fmt(g2.value, spec.unit) }] : []
      ], note: gap2 });
    }
    const locate = (x, y) => {
      if (g2.target !== void 0) {
        const [tx, ty] = where(g2.target);
        if (Math.hypot(tx - x, ty - y) <= 14 && g2.value !== null) return 1;
      }
      return g2.value !== null && y <= g2.cy + 16 && Math.hypot(x - g2.cx, y - g2.cy) <= g2.R + g2.sw / 2 + 6 ? 0 : null;
    };
    return { ...g2, n: tips.length, locate, tip: (i) => tips[i] ?? null, tone: tone4 };
  });
  const g = frame.m;
  const [targetA, targetB] = g.target === void 0 ? [null, null] : [g.pt(g.t(g.target), g.R - g.sw / 2 - 3), g.pt(g.t(g.target), g.R + g.sw / 2 + 3)];
  return /* @__PURE__ */ jsx14(StatFigure, { spec, fallback: "Gauge", frame, height: g.H, label: label(spec, g.value, g.min, g.max, g.target), children: /* @__PURE__ */ jsxs11("g", { "aria-hidden": "true", children: [
    /* @__PURE__ */ jsx14("path", { className: "hb-gauge-track", d: g.arc(0, 1), stroke: "var(--hb-line)", fill: "none", strokeWidth: g.sw, strokeLinecap: "round" }),
    g.bands.map((b, i) => /* @__PURE__ */ jsx14("path", { className: "hb-gauge-band", d: g.arc(b.from, b.to), stroke: b.tone, strokeOpacity: 0.3, fill: "none", strokeWidth: g.sw }, i)),
    g.value !== null && g.t(g.value) > 0 && /* @__PURE__ */ jsx14(
      "path",
      {
        className: "hb-gauge-value",
        d: g.arc(0, g.t(g.value)),
        stroke: g.tone,
        fill: "none",
        strokeWidth: g.sw,
        strokeLinecap: "round",
        opacity: frame.hover === 0 || frame.hover === null ? 1 : 0.7
      }
    ),
    targetA && targetB && /* @__PURE__ */ jsx14(
      "line",
      {
        className: "hb-gauge-target",
        x1: targetA[0],
        y1: targetA[1],
        x2: targetB[0],
        y2: targetB[1],
        stroke: "var(--hb-ink)",
        strokeWidth: 3,
        strokeLinecap: "round"
      }
    ),
    /* @__PURE__ */ jsx14("text", { className: "hb-gauge-big", x: g.cx, y: g.cy - 4, textAnchor: "middle", style: { fontSize: g.bigSize }, children: g.value === null ? "\u2013" : fmt(g.value, spec.unit) }),
    g.target !== void 0 && /* @__PURE__ */ jsxs11("text", { className: "hb-gauge-sub", x: g.cx, y: g.cy + 14, textAnchor: "middle", children: [
      "target ",
      fmt(g.target, spec.unit)
    ] }),
    /* @__PURE__ */ jsx14("text", { className: "hb-gauge-min hb-chart-axis", x: g.minLabel.x, y: g.minLabel.y, textAnchor: g.minLabel.anchor, children: g.minLabel.text }),
    /* @__PURE__ */ jsx14("text", { className: "hb-gauge-max hb-chart-axis", x: g.maxLabel.x, y: g.maxLabel.y, textAnchor: g.maxLabel.anchor, children: g.maxLabel.text })
  ] }) });
}
function label(spec, value, min, max, target) {
  const v = value === null ? "no value" : fmt(value, spec.unit);
  return `${spec.title || "Gauge"}: ${v} on a scale ${fmt(min, spec.unit)} to ${fmt(max, spec.unit)}${target !== void 0 ? `, target ${fmt(target, spec.unit)}` : ""}`;
}

// src/blocks/chart/Bullet.tsx
import { jsx as jsx15, jsxs as jsxs12 } from "react/jsx-runtime";
function Bullet({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const b2 = bulletLayout(spec, W);
    const unit = spec.series[0]?.unit ?? spec.unit;
    return {
      ...b2,
      n: b2.rows.length,
      vertical: true,
      locate: (_x, y) => {
        const k = Math.floor((y - 4) / b2.rowH);
        return k >= 0 && k < b2.rows.length ? k : null;
      },
      tip: (i) => {
        const r = b2.rows[i];
        if (!r) return null;
        const gap2 = r.value !== null && r.target !== null ? r.hit ? `${fmt(r.value - r.target, unit)} past the target` : `${fmt(r.target - r.value, unit)} short of the target` : void 0;
        return { x: r.x + Math.max(r.barW, 4), y: r.y + 4, title: r.label, note: gap2, rows: [
          { colour: r.hit ? "var(--hb-good)" : "var(--hb-accent)", name: spec.series[0]?.name ?? "Actual", value: r.value === null ? "\u2013" : fmt(r.value, unit) },
          ...r.target !== null ? [{ colour: "var(--hb-ink)", name: spec.series[1]?.name ?? "Target", value: fmt(r.target, unit) }] : []
        ] };
      }
    };
  });
  const b = frame.m;
  return /* @__PURE__ */ jsx15(
    StatFigure,
    {
      spec,
      fallback: "Bullet",
      frame,
      height: b.H,
      label: `${spec.title ?? "Bullet"}: ${b.rows.map((r) => `${r.label} ${r.valueText}`).join(", ")}`,
      children: /* @__PURE__ */ jsxs12("g", { "aria-hidden": "true", children: [
        b.ticks.map((t, k) => /* @__PURE__ */ jsxs12("g", { children: [
          /* @__PURE__ */ jsx15("line", { x1: t.x, x2: t.x, y1: 4, y2: b.axisY - 8, className: "hb-chart-rule" }),
          /* @__PURE__ */ jsx15("text", { x: t.x, y: b.axisY + 6, textAnchor: "middle", className: "hb-chart-tick", children: t.text })
        ] }, k)),
        b.rows.map((r, i) => /* @__PURE__ */ jsxs12("g", { opacity: dim(frame.hover, i), children: [
          /* @__PURE__ */ jsx15("text", { className: "hb-chart-axis hb-bullet-label", x: 0, y: r.y + 18, children: r.text }),
          /* @__PURE__ */ jsx15("rect", { className: "hb-bullet-track", x: b.x0, y: r.y + 6, width: b.x1 - b.x0, height: 18, rx: 3, fill: "var(--hb-well)" }),
          b.bands.map((band, k) => /* @__PURE__ */ jsx15(
            "rect",
            {
              className: "hb-bullet-band",
              x: band.from,
              y: r.y + 6,
              width: band.to - band.from,
              height: 18,
              fill: "var(--hb-ink)",
              fillOpacity: 0.05 + 0.05 * (k + 1)
            },
            k
          )),
          r.value !== null && /* @__PURE__ */ jsx15(
            "rect",
            {
              className: "hb-bullet-value",
              x: b.x0,
              y: r.y + 11,
              width: Math.max(r.barW, 0),
              height: 8,
              rx: 2,
              fill: r.hit ? "var(--hb-good)" : "var(--hb-accent)"
            }
          ),
          r.targetX !== null && /* @__PURE__ */ jsx15("line", { className: "hb-bullet-target", x1: r.targetX, x2: r.targetX, y1: r.y + 3, y2: r.y + 27, stroke: "var(--hb-ink)", strokeWidth: 3, strokeLinecap: "round" }),
          /* @__PURE__ */ jsx15("text", { className: "hb-chart-value hb-bullet-num", x: b.W, y: r.y + 19, textAnchor: "end", children: r.valueText })
        ] }, i))
      ] })
    }
  );
}

// src/blocks/chart/Funnel.tsx
import { jsx as jsx16, jsxs as jsxs13 } from "react/jsx-runtime";
function Funnel({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const f2 = funnelLayout(spec, W);
    const unit = spec.series[0]?.unit ?? spec.unit;
    return {
      ...f2,
      n: f2.rows.length,
      vertical: true,
      locate: (_x, y) => {
        const k = Math.floor((y - 4) / f2.rowH);
        return k >= 0 && k < f2.rows.length ? k : null;
      },
      tip: (i) => {
        const r = f2.rows[i];
        if (!r) return null;
        const note = [r.conv === null ? "" : `${r.conv}% of the stage before`, r.ofFirst === null || i === 0 ? "" : `${Math.round(r.ofFirst * 1e3) / 10}% of the first`].filter(Boolean).join(" \xB7 ");
        return {
          x: r.x + r.w / 2,
          y: r.y,
          title: r.label,
          rows: [{ colour: "var(--hb-accent)", name: spec.series[0]?.name ?? "Count", value: fmt(r.v, unit) }],
          note: note || void 0
        };
      }
    };
  });
  const f = frame.m;
  return /* @__PURE__ */ jsx16(
    StatFigure,
    {
      spec,
      fallback: "Funnel",
      frame,
      height: f.H,
      label: `${spec.title ?? "Funnel"}: ${f.rows.map((r) => `${r.label} ${r.valueText}`).join(", ")}`,
      children: /* @__PURE__ */ jsx16("g", { "aria-hidden": "true", children: f.rows.map((r, i) => /* @__PURE__ */ jsxs13("g", { opacity: dim(frame.hover, i), children: [
        /* @__PURE__ */ jsx16("text", { className: "hb-chart-axis hb-funnel-label", x: 0, y: r.y + f.barH / 2 + 4, children: r.text }),
        /* @__PURE__ */ jsx16("rect", { className: "hb-funnel-bar", x: r.x, y: r.y, width: r.w, height: f.barH, rx: 4, fill: "var(--hb-accent)", children: /* @__PURE__ */ jsxs13("title", { children: [
          r.label,
          ": ",
          r.valueText
        ] }) }),
        /* @__PURE__ */ jsx16(
          "text",
          {
            className: r.inside ? "hb-funnel-value hb-funnel-in" : "hb-funnel-value hb-funnel-out",
            y: r.y + f.barH / 2 + 4.5,
            x: r.inside ? r.x + r.w / 2 : r.x + r.w + 6,
            textAnchor: r.inside ? "middle" : "start",
            fill: r.inside ? "var(--hb-on-accent)" : "var(--hb-ink)",
            children: r.valueText
          }
        ),
        /* @__PURE__ */ jsx16("text", { className: "hb-chart-axis hb-funnel-conv", x: f.convX, y: r.y + f.barH / 2 + 4, textAnchor: "end", children: r.conv === null ? "" : `${r.conv}%` })
      ] }, i)) })
    }
  );
}

// src/blocks/chart/Pareto.tsx
import { jsx as jsx17, jsxs as jsxs14 } from "react/jsx-runtime";
function Pareto({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const p2 = paretoLayout(spec, W);
    const unit = spec.series[0]?.unit ?? spec.unit;
    return {
      ...p2,
      n: p2.items.length,
      locate: (x, y) => {
        if (y < p2.top - 14 || y > p2.H || x < p2.left || x > p2.right) return null;
        return Math.min(p2.items.length - 1, Math.max(0, Math.floor((x - p2.left) / p2.slot)));
      },
      tip: (i) => {
        const d = p2.items[i];
        return d ? {
          x: d.x,
          y: d.barTop,
          title: d.label,
          rows: [{ colour: "var(--hb-accent)", name: spec.series[0]?.name ?? "Count", value: fmt(d.v, unit) }],
          note: `${Math.round(d.share * 100)}% of the total \xB7 ${Math.round(d.cum * 100)}% cumulative`
        } : null;
      }
    };
  });
  const p = frame.m;
  const line = p.items.map((d) => `${d.x},${d.cumY}`).join(" ");
  return /* @__PURE__ */ jsx17(
    StatFigure,
    {
      spec,
      fallback: "Pareto",
      frame,
      height: p.H,
      label: `${spec.title ?? "Pareto"}: ${p.items.map((d) => `${d.label} ${d.valueLabel}`).join(", ")}; the first ${p.items.length ? p.items.findIndex((d) => d.cum >= 0.8) + 1 : 0} make 80%`,
      children: /* @__PURE__ */ jsxs14("g", { "aria-hidden": "true", children: [
        p.ticks.map((t) => /* @__PURE__ */ jsxs14("g", { children: [
          /* @__PURE__ */ jsx17("line", { x1: p.left, x2: p.right, y1: p.yAt(t), y2: p.yAt(t), className: "hb-chart-rule" }),
          /* @__PURE__ */ jsx17("text", { x: p.left - TICK_GAP, y: p.yAt(t) + 4, textAnchor: "end", className: "hb-chart-tick", children: fmt(t, spec.unit) })
        ] }, t)),
        p.cumTicks.map((c) => /* @__PURE__ */ jsx17("text", { x: p.right + TICK_GAP, y: p.cumAt(c) + 4, className: "hb-chart-tick", children: `${Math.round(c * 100)}%` }, c)),
        p.items.map((d, i) => /* @__PURE__ */ jsxs14("g", { opacity: dim(frame.hover, i), children: [
          /* @__PURE__ */ jsx17("rect", { className: "hb-pareto-bar", x: d.x - d.w / 2, y: d.barTop, width: d.w, height: Math.max(p.base - d.barTop, 0), rx: 3, fill: "var(--hb-accent)", children: /* @__PURE__ */ jsx17("title", { children: `${d.label}: ${d.valueLabel} \xB7 ${Math.round(d.cum * 100)}% cumulative` }) }),
          /* @__PURE__ */ jsx17("text", { className: "hb-chart-value", x: d.x, y: d.barTop - 5, textAnchor: "middle", children: d.valueLabel }),
          d.shown && /* @__PURE__ */ jsx17("text", { className: "hb-chart-axis", x: d.x, y: p.base + 17, textAnchor: "middle", children: d.text })
        ] }, i)),
        /* @__PURE__ */ jsx17("polyline", { className: "hb-pareto-cum", points: line, fill: "none", stroke: "var(--hb-ink-2)", strokeWidth: 2, strokeLinejoin: "round" }),
        p.items.map((d, i) => /* @__PURE__ */ jsx17("circle", { className: "hb-pareto-dot", cx: d.x, cy: d.cumY, r: 3.5, fill: "var(--hb-surface)", stroke: "var(--hb-ink-2)", strokeWidth: 2 }, i))
      ] })
    }
  );
}

// src/blocks/chart/Radar.tsx
import { jsx as jsx18, jsxs as jsxs15 } from "react/jsx-runtime";
var tone = (k) => k === 0 ? "var(--hb-accent)" : partColour(k);
function Radar({ spec }) {
  const series = spec.series.slice(0, 3);
  const frame = useStatFrame(spec, (W) => {
    const r2 = radarLayout(spec, W);
    return {
      ...r2,
      n: r2.axes.length,
      locate: (x, y) => {
        if (Math.hypot(x - r2.cx, y - r2.cy) > r2.R + 90) return null;
        let best = 0, near = Infinity;
        r2.axes.forEach((a, i) => {
          let d = Math.abs(Math.atan2(y - r2.cy, x - r2.cx) - Math.atan2(a.y - r2.cy, a.x - r2.cx));
          if (d > Math.PI) d = 2 * Math.PI - d;
          if (d < near) [best, near] = [i, d];
        });
        return best;
      },
      tip: (i) => {
        const a = r2.axes[i];
        if (!a) return null;
        const reach = Math.max(...series.map((s) => typeof s.data[i] === "number" ? s.data[i] : 0), 0);
        const [x, y] = r2.at(i, r2.R * Math.min(1, reach / r2.niceMax));
        return {
          x,
          y,
          title: a.label,
          rows: series.map((s, k) => ({
            colour: tone(k),
            name: seriesName(series, k),
            value: typeof s.data[i] === "number" ? fmt(s.data[i], s.unit ?? spec.unit) : "\u2013"
          }))
        };
      }
    };
  });
  const r = frame.m;
  return /* @__PURE__ */ jsx18(
    StatFigure,
    {
      spec,
      fallback: "Radar",
      frame,
      height: r.H,
      label: `${spec.title ?? "Radar"} across ${spec.x.join(", ")}`,
      legend: series.length > 1 ? /* @__PURE__ */ jsx18("div", { className: "hb-legend", children: series.map((_, k) => /* @__PURE__ */ jsxs15("span", { className: "hb-legend-item", children: [
        /* @__PURE__ */ jsx18("i", { className: "hb-legend-dot", style: { background: tone(k) } }),
        seriesName(series, k)
      ] }, k)) }) : void 0,
      children: /* @__PURE__ */ jsxs15("g", { "aria-hidden": "true", children: [
        r.rings.map((g) => /* @__PURE__ */ jsx18(
          "polygon",
          {
            fill: "none",
            className: "hb-chart-rule",
            strokeWidth: 1,
            points: r.axes.map((_, i) => r.at(i, r.R * g.f).join(",")).join(" ")
          },
          g.f
        )),
        r.axes.map((a) => /* @__PURE__ */ jsx18("line", { x1: r.cx, y1: r.cy, x2: a.x, y2: a.y, className: "hb-chart-rule", strokeWidth: 1 }, a.i)),
        r.rings.map((g) => /* @__PURE__ */ jsx18("text", { x: r.cx + 4, y: r.cy - r.R * g.f - 3, className: "hb-chart-tick hb-chart-halo", children: g.label }, g.f)),
        r.polys.map((poly, k) => /* @__PURE__ */ jsxs15("g", { children: [
          /* @__PURE__ */ jsx18(
            "polygon",
            {
              className: "hb-radar-area",
              points: poly.points.map((p) => p.join(",")).join(" "),
              fill: tone(k),
              fillOpacity: 0.18,
              stroke: tone(k),
              strokeWidth: 2,
              strokeLinejoin: "round"
            }
          ),
          poly.points.map((p, i) => /* @__PURE__ */ jsx18("circle", { cx: p[0], cy: p[1], r: 3.5, fill: tone(k), stroke: "var(--hb-surface)", strokeWidth: 1.5, opacity: frame.hover === null || frame.hover === i ? 1 : 0.55 }, i))
        ] }, k)),
        r.axes.map((a) => /* @__PURE__ */ jsx18(
          "text",
          {
            className: "hb-radar-name hb-chart-axis",
            x: a.lx,
            y: a.ly,
            textAnchor: a.anchor,
            style: frame.hover === a.i ? { fill: "var(--hb-ink)", fontWeight: 600 } : void 0,
            children: a.label
          },
          a.i
        ))
      ] })
    }
  );
}

// src/blocks/chart/Control.tsx
import { jsx as jsx19, jsxs as jsxs16 } from "react/jsx-runtime";
function Control({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const c2 = controlLayout(spec, W);
    const unit = spec.series[0]?.unit ?? spec.unit;
    return {
      ...c2,
      n: c2.points.length,
      locate: (x, y) => {
        if (y < c2.top - 10 || y > c2.H) return null;
        let best = -1, near = Infinity;
        c2.points.forEach((p, k) => {
          const d = Math.abs(p.x - x);
          if (d < near) [best, near] = [k, d];
        });
        return best < 0 ? null : best;
      },
      tip: (k) => {
        const p = c2.points[k];
        if (!p) return null;
        return {
          x: p.x,
          y: p.y,
          title: String(spec.x[p.i]),
          rows: [
            { colour: p.out ? "var(--hb-bad)" : "var(--hb-accent)", name: spec.series[0]?.name ?? "Reading", value: fmt(p.v, unit) }
          ],
          note: p.out ? `${p.out === "above" ? "above the upper" : "below the lower"} limit (${fmt(p.out === "above" ? c2.ucl : c2.lcl, unit)})` : `within the limits (mean ${fmt(c2.mean, unit)})`
        };
      }
    };
  });
  const c = frame.m;
  const last = spec.x.length - 1;
  const anchor = (i) => i === 0 && last > 0 ? "start" : i === last && last > 0 ? "end" : "middle";
  return /* @__PURE__ */ jsx19(
    StatFigure,
    {
      spec,
      fallback: "Control chart",
      frame,
      height: c.H,
      label: `${spec.title ?? "Control chart"}: mean ${fmt(c.mean, spec.unit)}, ${c.outside} point${c.outside === 1 ? "" : "s"} outside the limits`,
      note: /* @__PURE__ */ jsxs16("div", { className: "hb-chart-axis-note", children: [
        "mean ",
        fmt(c.mean, spec.unit),
        " \xB7 UCL ",
        fmt(c.ucl, spec.unit),
        " \xB7 LCL ",
        fmt(c.lcl, spec.unit),
        c.outside > 0 ? ` \xB7 ${c.outside} outside` : ""
      ] }),
      children: /* @__PURE__ */ jsxs16("g", { "aria-hidden": "true", children: [
        c.ticks.map((t) => /* @__PURE__ */ jsxs16("g", { children: [
          /* @__PURE__ */ jsx19("line", { x1: c.left, x2: c.right, y1: c.yAt(t), y2: c.yAt(t), className: "hb-chart-rule" }),
          /* @__PURE__ */ jsx19("text", { x: c.left - TICK_GAP, y: c.yAt(t) + 4, textAnchor: "end", className: "hb-chart-tick", children: fmt(t, spec.unit) })
        ] }, t)),
        /* @__PURE__ */ jsx19("line", { className: "hb-control-limit", x1: c.left, x2: c.right, y1: c.uclY, y2: c.uclY, stroke: "var(--hb-warn)", strokeDasharray: "5 4", strokeWidth: 1.5 }),
        /* @__PURE__ */ jsx19("line", { className: "hb-control-limit", x1: c.left, x2: c.right, y1: c.lclY, y2: c.lclY, stroke: "var(--hb-warn)", strokeDasharray: "5 4", strokeWidth: 1.5 }),
        /* @__PURE__ */ jsx19("line", { className: "hb-control-mean", x1: c.left, x2: c.right, y1: c.meanY, y2: c.meanY, stroke: "var(--hb-ink-2)", strokeWidth: 1.5 }),
        c.limitLabels.map((l) => /* @__PURE__ */ jsx19("text", { x: c.right + 8, y: l.y + 4, className: "hb-chart-tick", children: l.text }, l.text)),
        /* @__PURE__ */ jsx19("polyline", { className: "hb-control-line", points: c.points.map((p) => `${p.x},${p.y}`).join(" "), fill: "none", stroke: "var(--hb-accent)", strokeWidth: 2, strokeLinejoin: "round" }),
        c.points.map((p, k) => p.out ? /* @__PURE__ */ jsxs16("g", { opacity: dim(frame.hover, k), children: [
          /* @__PURE__ */ jsx19("circle", { className: "hb-control-ring", cx: p.x, cy: p.y, r: 10, fill: "none", stroke: "var(--hb-bad)", strokeWidth: 2 }),
          /* @__PURE__ */ jsx19("circle", { className: "hb-control-out", cx: p.x, cy: p.y, r: 5.5, fill: "var(--hb-bad)", stroke: "var(--hb-surface)", strokeWidth: 1.5 })
        ] }, p.i) : /* @__PURE__ */ jsx19("circle", { className: "hb-control-dot", cx: p.x, cy: p.y, r: frame.hover === k ? 5.5 : 3.5, fill: "var(--hb-accent)", stroke: "var(--hb-surface)", strokeWidth: 1.5 }, p.i)),
        c.xLabels.map((i) => /* @__PURE__ */ jsx19("text", { x: c.xAt(i), y: c.base + 19, textAnchor: anchor(i), className: "hb-chart-axis", children: String(spec.x[i]) }, i))
      ] })
    }
  );
}

// src/blocks/chart/Bubble.tsx
import { jsx as jsx20, jsxs as jsxs17 } from "react/jsx-runtime";
function Bubble({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const b2 = bubbleLayout(spec, W);
    const yUnit2 = spec.series[0]?.unit ?? spec.unit;
    return {
      ...b2,
      n: b2.dots.length,
      locate: (x, y) => {
        let best = -1, bestR = Infinity, reach = Infinity;
        b2.dots.forEach((d, k) => {
          const away = Math.hypot(d.cx - x, d.cy - y) - d.r;
          if (away <= 0) {
            if (d.r <= bestR) [best, bestR, reach] = [k, d.r, -Infinity];
          } else if (away <= 10 && reach !== -Infinity && away < reach) [best, reach] = [k, away];
        });
        return best < 0 ? null : best;
      },
      tip: (k) => {
        const d = b2.dots[k];
        if (!d) return null;
        return { x: d.cx, y: d.cy - d.r, title: d.name ?? `Point ${d.i + 1}`, rows: [
          ...b2.numericX ? [{ colour: "var(--hb-line-strong)", name: spec.xLabel ?? "x", value: fmt(d.x) }] : [],
          { colour: "var(--hb-accent)", name: seriesName(spec.series, 0), value: fmt(d.y, yUnit2) },
          ...d.size !== null ? [{ colour: "var(--hb-accent)", name: spec.series[1] ? seriesName(spec.series, 1) : "Size", value: fmt(d.size, spec.series[1]?.unit) }] : []
        ] };
      }
    };
  });
  const b = frame.m;
  const yUnit = spec.series[0]?.unit ?? spec.unit;
  const order = b.dots.map((_, k) => k).sort((p, q) => b.dots[q].r - b.dots[p].r || p - q);
  const yName = spec.yLabel ?? spec.series[0]?.name;
  return /* @__PURE__ */ jsx20(
    StatFigure,
    {
      spec,
      fallback: "Bubble",
      frame,
      height: b.H,
      label: `${spec.title ?? "Bubble"}: ${b.dots.length} points${spec.series[1] ? `, bubble size is ${seriesName(spec.series, 1)}` : ""}`,
      note: spec.series[1] ? /* @__PURE__ */ jsxs17("div", { className: "hb-chart-axis-note", children: [
        "Bubble size = ",
        seriesName(spec.series, 1)
      ] }) : void 0,
      children: /* @__PURE__ */ jsxs17("g", { "aria-hidden": "true", children: [
        b.yTicks.map((t) => /* @__PURE__ */ jsxs17("g", { children: [
          /* @__PURE__ */ jsx20("line", { x1: b.left, x2: b.right, y1: t.y, y2: t.y, className: "hb-chart-rule" }),
          /* @__PURE__ */ jsx20("text", { x: b.left - TICK_GAP, y: t.y + 4, textAnchor: "end", className: "hb-chart-tick", children: t.text })
        ] }, t.v)),
        /* @__PURE__ */ jsx20("line", { x1: b.left, x2: b.right, y1: b.base, y2: b.base, className: "hb-chart-rule-strong" }),
        b.xTicks.map((t, k) => /* @__PURE__ */ jsx20("text", { x: t.x, y: b.base + 17, textAnchor: "middle", className: "hb-chart-axis", children: t.text }, k)),
        yName && /* @__PURE__ */ jsx20("text", { x: b.left, y: b.top - 8, className: "hb-chart-axis", children: yName }),
        spec.xLabel && /* @__PURE__ */ jsx20("text", { x: b.right, y: b.H - 2, textAnchor: "end", className: "hb-chart-axis", children: spec.xLabel }),
        order.map((k) => {
          const d = b.dots[k];
          return /* @__PURE__ */ jsx20(
            "circle",
            {
              className: "hb-bubble-dot",
              cx: d.cx,
              cy: d.cy,
              r: d.r,
              fill: "var(--hb-accent)",
              fillOpacity: 0.35,
              stroke: "var(--hb-accent)",
              strokeWidth: 2,
              opacity: dim(frame.hover, k),
              children: /* @__PURE__ */ jsx20("title", { children: `${d.name ?? `Point ${d.i + 1}`}: ${fmt(d.y, yUnit)}${d.size !== null ? ` \xB7 size ${fmt(d.size)}` : ""}` })
            },
            d.i
          );
        }),
        b.dots.map((d) => {
          if (!d.showName || !d.name) return null;
          const fitsRight = d.cx + d.r + 4 + textWidth(d.name) <= b.W;
          return /* @__PURE__ */ jsx20(
            "text",
            {
              className: "hb-bubble-name hb-chart-axis hb-chart-halo",
              x: fitsRight ? d.cx + d.r + 4 : d.cx - d.r - 4,
              y: d.cy + 4,
              textAnchor: fitsRight ? "start" : "end",
              children: d.name
            },
            d.i
          );
        })
      ] })
    }
  );
}

// src/blocks/chart/Box.tsx
import { jsx as jsx21, jsxs as jsxs18 } from "react/jsx-runtime";
function Box({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const b2 = boxLayout(spec, W);
    const unit = spec.series[0]?.unit ?? spec.unit;
    const slot = (b2.right - b2.left) / Math.max(b2.groups.length, 1);
    return {
      ...b2,
      n: b2.groups.length,
      locate: (x, y) => y < b2.top - 8 || y > b2.H || x < b2.left || x > b2.right ? null : Math.min(b2.groups.length - 1, Math.max(0, Math.floor((x - b2.left) / slot))),
      tip: (i) => {
        const g = b2.groups[i];
        return g ? { x: g.x, y: b2.yAt(g.max), title: g.label, note: `${g.n} value${g.n === 1 ? "" : "s"}`, rows: [
          { colour: "var(--hb-line-strong)", name: "Max", value: fmt(g.max, unit) },
          { colour: "var(--hb-accent)", name: "Upper quartile", value: fmt(g.q3, unit) },
          { colour: "var(--hb-accent)", name: "Median", value: fmt(g.med, unit) },
          { colour: "var(--hb-accent)", name: "Lower quartile", value: fmt(g.q1, unit) },
          { colour: "var(--hb-line-strong)", name: "Min", value: fmt(g.min, unit) }
        ] } : null;
      }
    };
  });
  const b = frame.m;
  if (!b.groups.length) return null;
  const meds = b.groups.map((g) => g.med).sort((x, y) => x - y);
  return /* @__PURE__ */ jsx21(
    StatFigure,
    {
      spec,
      fallback: "Box plot",
      frame,
      height: b.H,
      label: `${spec.title ?? "Box plot"} across ${b.groups.length} group${b.groups.length === 1 ? "" : "s"}: ${b.groups.map((g) => `${g.label} median ${fmt(g.med, spec.unit)}`).join(", ")}`,
      note: b.groups.length > 1 ? /* @__PURE__ */ jsxs18("div", { className: "hb-chart-axis-note", children: [
        "middle line = median \xB7 box = middle half \xB7 whiskers = lowest and highest (median of medians ",
        fmt((meds[Math.floor((meds.length - 1) / 2)] + meds[Math.ceil((meds.length - 1) / 2)]) / 2, spec.unit),
        ")"
      ] }) : /* @__PURE__ */ jsx21("div", { className: "hb-chart-axis-note", children: "middle line = median \xB7 box = middle half \xB7 whiskers = lowest and highest" }),
      children: /* @__PURE__ */ jsxs18("g", { "aria-hidden": "true", children: [
        b.ticks.map((t) => /* @__PURE__ */ jsxs18("g", { children: [
          /* @__PURE__ */ jsx21("line", { x1: b.left, x2: b.right, y1: b.yAt(t), y2: b.yAt(t), className: "hb-chart-rule" }),
          /* @__PURE__ */ jsx21("text", { x: b.left - TICK_GAP, y: b.yAt(t) + 4, textAnchor: "end", className: "hb-chart-tick", children: fmt(t, spec.unit) })
        ] }, t)),
        b.groups.map((g, i) => /* @__PURE__ */ jsxs18("g", { opacity: dim(frame.hover, i), children: [
          /* @__PURE__ */ jsx21("line", { className: "hb-box-whisker", x1: g.x, x2: g.x, y1: b.yAt(g.min), y2: b.yAt(g.max), stroke: "var(--hb-ink-2)", strokeWidth: 1.5 }),
          /* @__PURE__ */ jsx21("line", { x1: g.x - g.w * 0.25, x2: g.x + g.w * 0.25, y1: b.yAt(g.max), y2: b.yAt(g.max), stroke: "var(--hb-ink-2)", strokeWidth: 1.5 }),
          /* @__PURE__ */ jsx21("line", { x1: g.x - g.w * 0.25, x2: g.x + g.w * 0.25, y1: b.yAt(g.min), y2: b.yAt(g.min), stroke: "var(--hb-ink-2)", strokeWidth: 1.5 }),
          /* @__PURE__ */ jsx21(
            "rect",
            {
              className: "hb-box-box",
              x: g.x - g.w / 2,
              y: b.yAt(g.q3),
              width: g.w,
              height: Math.max(2, b.yAt(g.q1) - b.yAt(g.q3)),
              rx: 3,
              fill: "var(--hb-accent-soft)",
              stroke: "var(--hb-accent)",
              strokeWidth: 2
            }
          ),
          /* @__PURE__ */ jsx21("line", { className: "hb-box-median", x1: g.x - g.w / 2, x2: g.x + g.w / 2, y1: b.yAt(g.med), y2: b.yAt(g.med), stroke: "var(--hb-accent)", strokeWidth: 3, strokeLinecap: "round" }),
          /* @__PURE__ */ jsx21("text", { className: "hb-chart-value hb-chart-halo", x: g.x + g.w / 2 + 5, y: b.yAt(g.med) + 4, children: fmt(g.med, spec.unit) }),
          /* @__PURE__ */ jsx21("text", { className: "hb-chart-axis", x: g.x, y: b.base + 19, textAnchor: "middle", children: g.label })
        ] }, i))
      ] })
    }
  );
}

// src/blocks/chart/Treemap.tsx
import { jsx as jsx22, jsxs as jsxs19 } from "react/jsx-runtime";
function Treemap({ spec }) {
  const frame = useStatFrame(spec, (W) => {
    const t2 = treemapLayout(spec, W);
    return {
      ...t2,
      n: t2.tiles.length,
      locate: (x, y) => {
        const k = t2.tiles.findIndex((tile) => x >= tile.x - 1 && x <= tile.x + tile.w + 1 && y >= tile.y - 1 && y <= tile.y + tile.h + 1);
        return k < 0 ? null : k;
      },
      tip: (k) => {
        const tile = t2.tiles[k];
        if (!tile) return null;
        return {
          x: tile.x + tile.w / 2,
          y: tile.y + 6,
          title: tile.label,
          rows: [
            ...t2.heat && tile.changeText ? [{ colour: tile.change !== null && tile.change < 0 ? "var(--hb-bad)" : "var(--hb-good)", name: "Change", value: tile.changeText }] : [],
            ...tile.weightText ? [{ colour: "var(--hb-accent)", name: spec.series[0]?.name ?? "Size", value: tile.weightText }] : [],
            { colour: "var(--hb-line-strong)", name: "Share", value: `${Math.round(tile.share * 1e3) / 10}%` }
          ],
          note: tile.showLabel ? void 0 : "Too small to label on the map"
        };
      }
    };
  });
  const t = frame.m;
  if (!t.tiles.length) return null;
  return /* @__PURE__ */ jsx22(
    StatFigure,
    {
      spec,
      fallback: t.heat ? "Heatmap" : "Treemap",
      frame,
      height: t.H,
      label: `${spec.title ?? (t.heat ? "Heatmap" : "Treemap")}: ${t.tiles.length} parts${t.heat ? ", coloured by change" : ""}`,
      legend: t.heat ? /* @__PURE__ */ jsxs19("div", { className: "hb-legend", children: [
        /* @__PURE__ */ jsxs19("span", { className: "hb-legend-item", children: [
          /* @__PURE__ */ jsx22("i", { className: "hb-legend-dot", style: { background: "var(--hb-good)" } }),
          "Up"
        ] }),
        /* @__PURE__ */ jsxs19("span", { className: "hb-legend-item", children: [
          /* @__PURE__ */ jsx22("i", { className: "hb-legend-dot", style: { background: "var(--hb-bad)" } }),
          "Down"
        ] })
      ] }) : void 0,
      note: t.heat ? /* @__PURE__ */ jsxs19("div", { className: "hb-chart-axis-note", children: [
        spec.sizeBy === "move" ? "Tile size = size of the move" : "Tile size = weight",
        " \xB7 deeper colour = bigger move"
      ] }) : void 0,
      children: /* @__PURE__ */ jsx22("g", { children: t.tiles.map((tile, k) => /* @__PURE__ */ jsxs19("g", { opacity: dim(frame.hover, k), children: [
        /* @__PURE__ */ jsx22(
          "rect",
          {
            className: "hb-treemap-tile",
            x: tile.x,
            y: tile.y,
            width: tile.w,
            height: tile.h,
            rx: 3,
            fill: tile.fill,
            stroke: frame.hover === k ? "var(--hb-ink)" : "none",
            strokeWidth: 2,
            children: /* @__PURE__ */ jsx22("title", { children: tile.tip })
          }
        ),
        tile.showLabel && /* @__PURE__ */ jsx22("text", { className: "hb-treemap-label", x: tile.x + 7, y: tile.y + 17, children: tile.text }),
        tile.showSecond && /* @__PURE__ */ jsx22("text", { className: "hb-treemap-value", x: tile.x + 7, y: tile.y + 33, children: tile.second })
      ] }, tile.i)) })
    }
  );
}

// src/blocks/chart/PieChart.tsx
import { useRef as useRef6, useState as useState8 } from "react";
import { Fragment as Fragment6, jsx as jsx23, jsxs as jsxs20 } from "react/jsx-runtime";
var BOX = 168;
var C = BOX / 2;
var OUTER = 80;
var HOLE = 52;
function at(turn, r) {
  const a = turn * 2 * Math.PI;
  return [+(C + r * Math.sin(a)).toFixed(2), +(C - r * Math.cos(a)).toFixed(2)];
}
function slicePath(start, end, hole) {
  const stop = Math.min(end, start + 0.9999);
  const large = stop - start > 0.5 ? 1 : 0;
  const [x1, y1] = at(start, OUTER);
  const [x2, y2] = at(stop, OUTER);
  if (hole === 0) return `M${C},${C} L${x1},${y1} A${OUTER},${OUTER} 0 ${large} 1 ${x2},${y2} Z`;
  const [x3, y3] = at(stop, hole);
  const [x4, y4] = at(start, hole);
  return `M${x1},${y1} A${OUTER},${OUTER} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${hole},${hole} 0 ${large} 0 ${x4},${y4} Z`;
}
function shortLabel(label2) {
  if (label2.length <= 15) return label2;
  return `${label2.slice(0, 14)}\u2026`;
}
function sliceColour(label2, i) {
  if (label2 === "Other") return "var(--hb-muted)";
  return partColour(i);
}
function PieChart({ spec }) {
  const [picked, setPicked] = useState8(null);
  const [tip, setTip] = useState8(null);
  const [drill, setDrill] = useState8(null);
  const svg = useRef6(null);
  const box = spec.height ?? BOX;
  const scale = box / BOX;
  const values = spec.series[0].data;
  const total = values.reduce((sum, v) => sum + v, 0);
  const unit = spec.series[0].unit ?? spec.unit;
  const donut = spec.type === "donut";
  const hole = donut ? HOLE : 0;
  const slices = [];
  let start = 0;
  for (const v of values) {
    slices.push({ start, end: start + v / total });
    start += v / total;
  }
  const valuesAreShares = unit === "%";
  const biggest = values.indexOf(Math.max(...values));
  const headline = spec.center && (spec.center.value || spec.center.label) ? { value: spec.center.value, label: spec.center.label } : valuesAreShares ? { value: sharePct(values[biggest] / total), label: String(spec.x[biggest]) } : { value: fmt(total, unit), label: "Total" };
  function sliceRows(i) {
    const label2 = String(spec.x[i]);
    return [{ colour: sliceColour(label2, i), name: seriesName(spec.series, 0), value: fmt(values[i], unit, { full: true }) }];
  }
  function pick(i) {
    setPicked(i);
    const el = svg.current;
    const body = el?.parentElement;
    if (i === null || !el || !body) return setTip(null);
    const [x, y] = at((slices[i].start + slices[i].end) / 2, donut ? (OUTER + HOLE) / 2 : OUTER * 0.6);
    const drawing = el.getBoundingClientRect();
    const around = body.getBoundingClientRect();
    setTip({
      x: drawing.left - around.left + x * scale,
      y: drawing.top - around.top + y * scale,
      title: String(spec.x[i]),
      rows: sliceRows(i),
      note: valuesAreShares ? void 0 : shareNote(values, values[i])
    });
  }
  function open(i) {
    pick(i);
    setDrill({ at: i, detail: {
      datum: String(spec.x[i]),
      chartTitle: spec.title,
      kind: KIND_WORDS[spec.type],
      rows: sliceRows(i),
      note: valuesAreShares ? void 0 : shareNote(values, values[i]),
      source: spec.source
    } });
  }
  const close = () => {
    setDrill(null);
    svg.current?.focus();
  };
  const pickKeep = (i) => {
    if (i !== null || !drill) pick(i);
  };
  const faded = (i) => {
    if (picked !== null) return picked === i ? 1 : 0.5;
    if (spec.highlight !== void 0) return spec.highlight === i ? 1 : 0.55;
    return 1;
  };
  const mouse = (i) => (e) => e.pointerType === "mouse" && pickKeep(i);
  return /* @__PURE__ */ jsxs20(Fragment6, { children: [
    /* @__PURE__ */ jsxs20("figure", { className: "hb-card hb-chart hb-pie", children: [
      /* @__PURE__ */ jsx23("figcaption", { className: "hb-chart-title", children: spec.title ?? spec.series[0].name ?? "Chart" }),
      !donut && /* @__PURE__ */ jsxs20("div", { className: "hb-chart-figure", children: [
        /* @__PURE__ */ jsx23("span", { className: "hb-chart-big", children: headline.value }),
        /* @__PURE__ */ jsx23("span", { className: "hb-chart-at", children: headline.label })
      ] }),
      /* @__PURE__ */ jsxs20("div", { className: "hb-pie-body", children: [
        /* @__PURE__ */ jsxs20(
          "svg",
          {
            ref: svg,
            width: box,
            height: box,
            viewBox: `0 0 ${BOX} ${BOX}`,
            className: "hb-pie-svg",
            role: "img",
            "aria-label": chartLabel(spec),
            ...pickKeys(values.length, picked, pickKeep, false, () => picked !== null && open(picked)),
            children: [
              slices.map((s, i) => /* @__PURE__ */ jsx23(
                "path",
                {
                  d: slicePath(s.start, s.end, hole),
                  fill: sliceColour(String(spec.x[i]), i),
                  opacity: faded(i),
                  className: "hb-slice",
                  onClick: () => open(i),
                  onPointerEnter: mouse(i),
                  onPointerLeave: mouse(null)
                },
                i
              )),
              donut && /* @__PURE__ */ jsxs20("g", { textAnchor: "middle", pointerEvents: "none", children: [
                /* @__PURE__ */ jsx23("text", { x: C, y: C - 2, className: "hb-pie-total", children: headline.value }),
                /* @__PURE__ */ jsx23("text", { x: C, y: C + 15, className: "hb-chart-axis", children: shortLabel(headline.label) })
              ] })
            ]
          }
        ),
        /* @__PURE__ */ jsx23("table", { className: "hb-pie-legend", children: /* @__PURE__ */ jsx23("tbody", { children: values.map((v, i) => /* @__PURE__ */ jsxs20("tr", { onClick: () => open(i), onPointerEnter: mouse(i), onPointerLeave: mouse(null), style: { opacity: faded(i) }, children: [
          /* @__PURE__ */ jsx23("td", { className: "hb-pie-swatch", children: /* @__PURE__ */ jsx23("i", { style: { background: sliceColour(String(spec.x[i]), i) } }) }),
          /* @__PURE__ */ jsx23("td", { className: "hb-pie-name", children: spec.x[i] }),
          !valuesAreShares && /* @__PURE__ */ jsx23("td", { className: "hb-pie-value", children: fmt(v, unit) }),
          /* @__PURE__ */ jsx23("td", { className: "hb-pie-share", children: sharePct(v / total) })
        ] }, i)) }) }),
        /* @__PURE__ */ jsx23(ChartTip, { tip })
      ] }),
      spec.caveat && /* @__PURE__ */ jsx23("div", { className: "hb-chart-caveat", children: spec.caveat }),
      spec.source && /* @__PURE__ */ jsx23("div", { className: "hb-chart-source", children: spec.source })
    ] }),
    drill && /* @__PURE__ */ jsx23(ChartDetail, { detail: drill.detail, onClose: close })
  ] });
}

// src/blocks/chart/ScatterChart.tsx
import { useMemo as useMemo3, useRef as useRef7, useState as useState9 } from "react";
import { Fragment as Fragment7, jsx as jsx24, jsxs as jsxs21 } from "react/jsx-runtime";
var PICK_RADIUS = 28;
function ScatterChart({ spec }) {
  const plot = useRef7(null);
  const svg = useRef7(null);
  const width = useWidth(plot);
  const [hover, setHover] = useState9(null);
  const [drill, setDrill] = useState9(null);
  const down = useRef7(null);
  const scales = useMemo3(() => chartScales(spec, null), [spec]);
  const layout = useMemo3(() => scatterLayout(spec, width, scales), [spec, width, scales]);
  const tip = useMemo3(
    () => hover === null || !layout.dots[hover] ? null : scatterTip(spec, hover, layout),
    [spec, hover, layout]
  );
  function pickAt(e) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    const x = (e.clientX - r.left) / r.width * layout.W;
    const y = (e.clientY - r.top) / r.height * layout.H;
    let best = -1;
    let near = PICK_RADIUS;
    layout.dots.forEach((dot, i) => {
      const away = Math.hypot(dot.cx - x, dot.cy - y);
      if (away <= near) [best, near] = [i, away];
    });
    setHover(best < 0 ? null : best);
  }
  function detailAt(i) {
    const t = scatterTip(spec, i, layout);
    return {
      datum: t.title,
      chartTitle: spec.title,
      kind: KIND_WORDS.scatter,
      rows: t.rows,
      note: `Point ${i + 1} of ${layout.dots.length}`,
      source: spec.source
    };
  }
  const open = (i) => i !== null && setDrill({ at: i, detail: detailAt(i) });
  const close = () => {
    setDrill(null);
    svg.current?.focus();
  };
  const pick = (i) => {
    if (i !== null || !drill) setHover(i);
  };
  return /* @__PURE__ */ jsxs21(Fragment7, { children: [
    /* @__PURE__ */ jsxs21("figure", { className: "hb-card hb-chart", children: [
      /* @__PURE__ */ jsx24("figcaption", { className: "hb-chart-head", children: /* @__PURE__ */ jsx24("span", { className: "hb-chart-title", children: spec.title ?? spec.series[0]?.name ?? "Scatter" }) }),
      /* @__PURE__ */ jsxs21("div", { ref: plot, className: "hb-chart-plot", children: [
        /* @__PURE__ */ jsxs21(
          "svg",
          {
            ref: svg,
            width: "100%",
            height: layout.H,
            viewBox: `0 0 ${layout.W} ${layout.H}`,
            className: "hb-chart-svg",
            role: "img",
            "aria-label": nameOf(spec, layout),
            ...pickKeys(layout.dots.length, hover, pick, false, () => open(hover)),
            onPointerDown: (e) => {
              down.current = { x: e.clientX, y: e.clientY };
              pickAt(e);
            },
            onPointerMove: (e) => (e.buttons || e.pointerType === "mouse") && pickAt(e),
            onPointerLeave: () => pick(null),
            onClick: (e) => {
              const d = down.current;
              if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 8) open(hover);
            },
            children: [
              /* @__PURE__ */ jsx24(Axis, { spec, layout }),
              layout.dots.map((dot, i) => /* @__PURE__ */ jsx24(
                "circle",
                {
                  cx: dot.cx,
                  cy: dot.cy,
                  r: "4",
                  fill: partColour(dot.series),
                  opacity: hover === null || hover === i ? 1 : 0.55,
                  className: "hb-chart-dot",
                  children: /* @__PURE__ */ jsx24("title", { children: dotText(spec, dot) })
                },
                `${dot.series}-${i}`
              ))
            ]
          }
        ),
        /* @__PURE__ */ jsx24(ChartTip, { tip })
      ] }),
      spec.series.length > 1 && /* @__PURE__ */ jsx24(ChartLegend, { series: spec.series }),
      spec.source && /* @__PURE__ */ jsx24("div", { className: "hb-chart-source", children: spec.source })
    ] }),
    drill && /* @__PURE__ */ jsx24(ChartDetail, { detail: drill.detail, onClose: close })
  ] });
}
function Axis({ spec, layout }) {
  return /* @__PURE__ */ jsxs21("g", { "aria-hidden": "true", children: [
    layout.yTicks.map((t) => /* @__PURE__ */ jsxs21("g", { children: [
      /* @__PURE__ */ jsx24("line", { x1: layout.left, x2: layout.right, y1: layout.yAt(t), y2: layout.yAt(t), className: "hb-chart-rule" }),
      /* @__PURE__ */ jsx24("text", { x: layout.left - TICK_GAP, y: layout.yAt(t) + 4, textAnchor: "end", className: "hb-chart-tick", children: fmt(t, spec.unit) })
    ] }, t)),
    /* @__PURE__ */ jsx24("line", { x1: layout.left, x2: layout.right, y1: layout.base, y2: layout.base, className: "hb-chart-rule" }),
    layout.xTicks.map((t) => /* @__PURE__ */ jsx24("text", { x: layout.xAt(t), y: layout.H - 8, textAnchor: "middle", className: "hb-chart-axis", children: fmt(t) }, t))
  ] });
}
function dotText(spec, dot) {
  const names = axisNames(spec.title);
  const where = `${names.x ?? "x"} ${fmt(dot.x)}, ${names.y ?? "y"} ${fmt(dot.y)}`;
  return dot.point.label ? `${where}, ${dot.point.label}` : where;
}
function nameOf(spec, layout) {
  const title = spec.title ?? "Scatter";
  const dots = layout.dots;
  if (!dots.length) return `${title}: no points with two numbers`;
  const names = axisNames(spec.title);
  const spread = (values) => {
    const lo = Math.min(...values), hi = Math.max(...values);
    return lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`;
  };
  const count2 = `${dots.length} point${dots.length === 1 ? "" : "s"}`;
  return `${title}: ${names.x ?? "x"} ${spread(dots.map((d) => d.x))}, ${names.y ?? "y"} ${spread(dots.map((d) => d.y))}, ${count2}`;
}

// src/blocks/chart/WaterfallChart.tsx
import { useMemo as useMemo4, useRef as useRef8, useState as useState10 } from "react";
import { Fragment as Fragment8, jsx as jsx25, jsxs as jsxs22 } from "react/jsx-runtime";
function WaterfallChart({ spec }) {
  const plot = useRef8(null);
  const svg = useRef8(null);
  const width = useWidth(plot);
  const [hover, setHover] = useState10(null);
  const [drill, setDrill] = useState10(null);
  const down = useRef8(null);
  const layout = useMemo4(() => waterfallLayout(spec, width), [spec, width]);
  const tip = hover === null || !layout.bars[hover] ? null : waterfallTip(spec, hover, layout);
  const unit = spec.series[0]?.unit ?? spec.unit;
  const last = layout.bars.length - 1;
  const shown = hover ?? (layout.bars[last] ? last : null);
  const bar = shown === null ? null : layout.bars[shown];
  function pickAt(e) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    const x = (e.clientX - r.left) / r.width * layout.W;
    let best = -1;
    let near = layout.slot / 2;
    layout.bars.forEach((b, i) => {
      if (b === null) return;
      const away = Math.abs(layout.xAt(i) - x);
      if (away <= near) [best, near] = [i, away];
    });
    setHover(best < 0 ? null : best);
  }
  function detailAt(i) {
    const t = waterfallTip(spec, i, layout);
    const kind = layout.bars[i]?.total ? "Total" : KIND_WORDS.waterfall;
    return { datum: t.title, chartTitle: spec.title, kind, rows: t.rows, note: t.note, source: spec.source };
  }
  const open = (i) => {
    if (i === null || !layout.bars[i]) return;
    setDrill({ at: i, detail: detailAt(i) });
  };
  const close = () => {
    setDrill(null);
    svg.current?.focus();
  };
  const pick = (i) => {
    if (i !== null || !drill) setHover(i);
  };
  return /* @__PURE__ */ jsxs22(Fragment8, { children: [
    /* @__PURE__ */ jsxs22("figure", { className: "hb-card hb-chart", children: [
      /* @__PURE__ */ jsx25("figcaption", { className: "hb-chart-head", children: /* @__PURE__ */ jsx25("span", { className: "hb-chart-title", children: spec.title ?? spec.series[0]?.name ?? "Waterfall" }) }),
      spec.figure !== false && bar !== null && /* @__PURE__ */ jsxs22("div", { className: "hb-chart-figure", children: [
        /* @__PURE__ */ jsx25("span", { className: "hb-chart-big", children: fmt(bar.to, unit) }),
        /* @__PURE__ */ jsx25("span", { className: "hb-chart-at", children: spec.x[shown] })
      ] }),
      /* @__PURE__ */ jsxs22("div", { ref: plot, className: "hb-chart-plot", children: [
        /* @__PURE__ */ jsxs22(
          "svg",
          {
            ref: svg,
            width: "100%",
            height: layout.H,
            viewBox: `0 0 ${layout.W} ${layout.H}`,
            className: "hb-chart-svg",
            role: "img",
            "aria-label": nameOf2(spec, layout),
            ...pickKeys(layout.bars.length, hover, pick, false, () => open(hover)),
            onPointerDown: (e) => {
              down.current = { x: e.clientX, y: e.clientY };
              pickAt(e);
            },
            onPointerMove: (e) => (e.buttons || e.pointerType === "mouse") && pickAt(e),
            onPointerLeave: () => pick(null),
            onClick: (e) => {
              const d = down.current;
              if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 8) open(hover);
            },
            children: [
              /* @__PURE__ */ jsx25(Axis2, { spec, layout }),
              /* @__PURE__ */ jsx25("g", { "aria-hidden": "true", children: layout.bars.map((b, i) => {
                const prev = i ? layout.bars[i - 1] : null;
                if (!b || !prev) return null;
                const y = layout.yAt(prev.to);
                return /* @__PURE__ */ jsx25(
                  "line",
                  {
                    x1: layout.xAt(i - 1) + layout.bar / 2,
                    x2: layout.xAt(i) - layout.bar / 2,
                    y1: y,
                    y2: y,
                    className: "hb-waterfall-link"
                  },
                  i
                );
              }) }),
              layout.bars.map((b, i) => b === null ? null : /* @__PURE__ */ jsx25(
                "path",
                {
                  d: barPath(layout.xAt(i) - layout.bar / 2, layout.bar, layout.yAt(b.from), layout.yAt(b.to)),
                  fill: colourOf(b),
                  opacity: hover === null || hover === i ? 1 : 0.55,
                  className: "hb-chart-bar",
                  children: /* @__PURE__ */ jsx25("title", { children: barText(b, String(spec.x[i]), unit) })
                },
                i
              )),
              layout.valueLabels && layout.bars.map((b, i) => b === null ? null : /* @__PURE__ */ jsx25(
                "text",
                {
                  x: layout.xAt(i),
                  y: b.to >= b.from ? layout.yAt(b.to) - 6 : layout.yAt(b.to) + 14,
                  textAnchor: "middle",
                  className: "hb-chart-value",
                  children: waterfallValue(b, unit)
                },
                i
              )),
              /* @__PURE__ */ jsx25("g", { "aria-hidden": "true", children: layout.labels.map((label2, i) => /* @__PURE__ */ jsx25("text", { x: layout.xAt(i), y: layout.H - 7, textAnchor: "middle", className: "hb-chart-axis", children: label2 }, i)) })
            ]
          }
        ),
        /* @__PURE__ */ jsx25(ChartTip, { tip })
      ] }),
      spec.source && /* @__PURE__ */ jsx25("div", { className: "hb-chart-source", children: spec.source })
    ] }),
    drill && /* @__PURE__ */ jsx25(ChartDetail, { detail: drill.detail, onClose: close })
  ] });
}
function colourOf(bar) {
  if (bar.total) return partColour(0);
  return bar.to >= bar.from ? "var(--hb-good)" : "var(--hb-warn)";
}
function Axis2({ spec, layout }) {
  return /* @__PURE__ */ jsxs22("g", { "aria-hidden": "true", children: [
    layout.ticks.map((t) => /* @__PURE__ */ jsxs22("g", { children: [
      /* @__PURE__ */ jsx25("line", { x1: layout.left, x2: layout.right, y1: layout.yAt(t), y2: layout.yAt(t), className: "hb-chart-rule" }),
      /* @__PURE__ */ jsx25("text", { x: layout.left - TICK_GAP, y: layout.yAt(t) + 4, textAnchor: "end", className: "hb-chart-tick", children: fmt(t, spec.unit) })
    ] }, t)),
    /* @__PURE__ */ jsx25("line", { x1: layout.left, x2: layout.right, y1: layout.yAt(0), y2: layout.yAt(0), className: "hb-chart-rule-strong" })
  ] });
}
function barText(bar, label2, unit) {
  if (bar.total) return `${label2}, total ${fmt(bar.to, unit)}`;
  const step = bar.to - bar.from;
  return `${label2}, ${step < 0 ? "minus" : "plus"} ${fmt(Math.abs(step), unit)}, balance ${fmt(bar.to, unit)}`;
}
function nameOf2(spec, layout) {
  const drawn2 = layout.bars.filter((b) => b !== null);
  const title = spec.title ?? "Waterfall";
  if (!drawn2.length) return `${title}: no point with a value`;
  const unit = spec.series[0]?.unit ?? spec.unit;
  return `${title}: ${drawn2.length} of ${spec.x.length} bars, balance ${fmt(drawn2[drawn2.length - 1].to, unit)}`;
}

// src/blocks/chart/Chart.tsx
import { Fragment as Fragment9, jsx as jsx26, jsxs as jsxs23 } from "react/jsx-runtime";
var WIDE_FROM = 60;
function Chart({ spec }) {
  if (spec.type === "gauge") return /* @__PURE__ */ jsx26(Gauge, { spec });
  if (spec.type === "bullet") return /* @__PURE__ */ jsx26(Bullet, { spec });
  if (spec.type === "funnel") return /* @__PURE__ */ jsx26(Funnel, { spec });
  if (spec.type === "pareto") return /* @__PURE__ */ jsx26(Pareto, { spec });
  if (spec.type === "radar") return /* @__PURE__ */ jsx26(Radar, { spec });
  if (spec.type === "control") return /* @__PURE__ */ jsx26(Control, { spec });
  if (spec.type === "bubble") return /* @__PURE__ */ jsx26(Bubble, { spec });
  if (spec.type === "box") return /* @__PURE__ */ jsx26(Box, { spec });
  if (spec.type === "treemap") return /* @__PURE__ */ jsx26(Treemap, { spec });
  if (spec.type === "pie" || spec.type === "donut") return /* @__PURE__ */ jsx26(PieChart, { spec });
  if (spec.type === "scatter") return /* @__PURE__ */ jsx26(ScatterChart, { spec });
  if (spec.type === "waterfall") return /* @__PURE__ */ jsx26(WaterfallChart, { spec });
  if (kindToDraw(spec) === "hbar") return /* @__PURE__ */ jsx26(HBarChart, { spec });
  return /* @__PURE__ */ jsx26(XYChart, { spec });
}
function XYChart({ spec }) {
  const plot = useRef9(null);
  const svg = useRef9(null);
  const width = useWidth(plot);
  const [hover, setHover] = useState11(null);
  const [drill, setDrill] = useState11(null);
  const down = useRef9(null);
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const n = spec.x.length;
  const piled = spec.type === "stacked" || spec.type === "area";
  const bands = useMemo5(() => piled ? stackSeries(spec.series, n) : null, [spec, n, piled]);
  const scales = useMemo5(() => chartScales(spec, bands), [spec, bands]);
  const layout = useMemo5(() => xyLayout(spec, width, scales), [spec, width, scales]);
  const tip = useMemo5(() => hover === null ? null : xyTip(spec, hover, layout), [spec, hover, layout]);
  function pickAt(e) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    const x = (e.clientX - r.left) / r.width * layout.W;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(layout.xAt(i) - x) < Math.abs(layout.xAt(best) - x)) best = i;
    setHover(best);
  }
  function detailAt(i) {
    const t = xyTip(spec, i, layout);
    return { datum: t.title, chartTitle: spec.title, kind: KIND_WORDS[spec.type], rows: t.rows, note: t.note, source: spec.source };
  }
  const open = (i) => i !== null && setDrill({ at: i, detail: detailAt(i) });
  const close = () => {
    setDrill(null);
    svg.current?.focus();
  };
  const pick = (i) => {
    if (i !== null || !drill) setHover(i);
  };
  const multiLegend = spec.type === "combo" || spec.type === "bar" && spec.series.length > 1 || spec.type === "line" && spec.series.length > 1;
  const wide = spec.type === "line" && n >= WIDE_FROM;
  return /* @__PURE__ */ jsxs23(Fragment9, { children: [
    /* @__PURE__ */ jsxs23("figure", { className: `hb-card hb-chart${wide ? " hb-chart-wide" : ""}`, children: [
      /* @__PURE__ */ jsx26(Headline, { spec, hover }),
      /* @__PURE__ */ jsxs23("div", { ref: plot, className: "hb-chart-plot", children: [
        /* @__PURE__ */ jsxs23(
          "svg",
          {
            ref: svg,
            width: "100%",
            height: layout.H,
            viewBox: `0 0 ${layout.W} ${layout.H}`,
            className: "hb-chart-svg",
            role: "img",
            "aria-label": chartLabel(spec),
            ...pickKeys(n, hover, pick, false, () => open(hover)),
            onPointerDown: (e) => {
              down.current = { x: e.clientX, y: e.clientY };
              pickAt(e);
            },
            onPointerMove: (e) => (e.buttons || e.pointerType === "mouse") && pickAt(e),
            onPointerLeave: () => pick(null),
            onClick: (e) => {
              const d = down.current;
              if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 8) open(hover);
            },
            children: [
              /* @__PURE__ */ jsx26(XLabels, { spec, layout }),
              /* @__PURE__ */ jsx26(AxisTitles, { spec, layout }),
              spec.type === "range" && layout.ticks.length > 0 && /* @__PURE__ */ jsx26(Gridlines, { spec, layout }),
              spec.type === "line" && /* @__PURE__ */ jsx26(LineMarks, { spec, layout, gid, hover }),
              spec.type === "bar" && /* @__PURE__ */ jsx26(BarMarks, { spec, layout, hover }),
              spec.type === "stacked" && bands && /* @__PURE__ */ jsx26(StackMarks, { bands, layout, hover }),
              spec.type === "area" && bands && /* @__PURE__ */ jsx26(AreaMarks, { bands, layout }),
              spec.type === "combo" && /* @__PURE__ */ jsx26(ComboMarks, { spec, layout, hover }),
              spec.type === "histogram" && /* @__PURE__ */ jsx26(HistogramMarks, { spec, layout, hover }),
              spec.type === "range" && /* @__PURE__ */ jsx26(RangeMarks, { spec, layout, hover }),
              (spec.type === "area" || spec.type === "combo") && hover !== null && /* @__PURE__ */ jsx26(Crosshair, { layout, at: hover })
            ]
          }
        ),
        /* @__PURE__ */ jsx26(ChartTip, { tip })
      ] }),
      multiLegend && /* @__PURE__ */ jsx26(ChartLegend, { series: spec.series }),
      piled && spec.series.length > 1 && /* @__PURE__ */ jsx26(ChartLegend, { series: spec.series, at: hover ?? lastIndex(spec), unit: spec.unit }),
      spec.caveat && /* @__PURE__ */ jsx26("div", { className: "hb-chart-caveat", children: spec.caveat }),
      spec.source && /* @__PURE__ */ jsx26("div", { className: "hb-chart-source", children: spec.source })
    ] }),
    drill && /* @__PURE__ */ jsx26(ChartDetail, { detail: drill.detail, onClose: close })
  ] });
}
function lastIndex(spec) {
  const { last } = seriesEnds(spec.series[0].data);
  return last < 0 ? spec.x.length - 1 : last;
}
function headlineAt(spec) {
  if (spec.type !== "histogram") return lastIndex(spec);
  return Math.max(binTotals(spec.series[0].data).tallest, 0);
}
function Headline({ spec, hover }) {
  const piled = spec.type === "stacked" || spec.type === "area";
  const pct = spec.type === "line" ? changePct(spec.series[0].data) : null;
  const shown = hover ?? headlineAt(spec);
  const first = spec.series[0];
  const unit = piled ? spec.unit : first.unit ?? spec.unit;
  const hist = spec.type === "histogram";
  const span = spec.type === "range" ? first.span?.[shown] ?? null : null;
  const counted = hist ? binTotals(first.data) : null;
  const big = hist ? first.data[shown] ?? null : span ? span.now ?? fmtSpan(span.low, span.high, unit) : piled ? totalAt(spec.series, shown) : first.data[shown] ?? null;
  const listed2 = piled ? [] : spec.series.slice(1);
  const withFigure = spec.figure !== false;
  const at2 = [
    hover !== null || hist || span ? String(spec.x[shown]) : "",
    counted ? `${counted.total} counted` : "",
    span && span.now !== null && span.low !== null && span.high !== null ? fmtSpan(span.low, span.high, unit) : ""
  ].filter(Boolean).join(" \xB7 ");
  return /* @__PURE__ */ jsxs23(Fragment9, { children: [
    /* @__PURE__ */ jsxs23("figcaption", { className: "hb-chart-head", children: [
      /* @__PURE__ */ jsx26("span", { className: "hb-chart-title", children: spec.title ?? spec.series[0].name ?? "Chart" }),
      pct !== null && withFigure && /* @__PURE__ */ jsxs23("span", { className: `hb-chip ${pct >= 0 ? "hb-chip-good" : "hb-chip-warn"}`, children: [
        pct >= 0 ? "\u25B2" : "\u25BC",
        " ",
        Math.abs(pct).toFixed(1),
        "%"
      ] })
    ] }),
    withFigure && /* @__PURE__ */ jsxs23("div", { className: "hb-chart-figure", children: [
      /* @__PURE__ */ jsx26("span", { className: "hb-chart-big", children: big === null ? "\u2013" : typeof big === "string" ? big : fmt(big, unit) }),
      /* @__PURE__ */ jsxs23("span", { className: "hb-chart-at", children: [
        at2,
        listed2.map((s, k) => {
          const v = s.data[shown] ?? null;
          return v === null ? null : /* @__PURE__ */ jsxs23("span", { className: "hb-chart-other", children: [
            s.name ? `${s.name} ` : "",
            fmt(v, s.unit ?? spec.unit)
          ] }, k);
        })
      ] })
    ] })
  ] });
}
function XLabels({ spec, layout }) {
  const last = spec.x.length - 1;
  const anchor = (i) => layout.slotted ? "middle" : i === 0 && last > 0 ? "start" : i === last && last > 0 ? "end" : "middle";
  return /* @__PURE__ */ jsx26("g", { children: layout.xLabels.map((i) => /* @__PURE__ */ jsx26("text", { x: layout.xAt(i), y: layout.base + 19, textAnchor: anchor(i), className: "hb-chart-axis", children: String(spec.x[i]) }, i)) });
}
function AxisTitles({ spec, layout }) {
  return /* @__PURE__ */ jsxs23("g", { children: [
    spec.yLabel && /* @__PURE__ */ jsx26("text", { x: layout.left, y: layout.top - 6, className: "hb-chart-axis", children: spec.yLabel }),
    spec.xLabel && /* @__PURE__ */ jsx26("text", { x: layout.left, y: layout.H - 2, className: "hb-chart-axis", children: spec.xLabel })
  ] });
}

// src/blocks/calculator/Calculator.tsx
import { jsx as jsx27, jsxs as jsxs24 } from "react/jsx-runtime";
function Calculator({ title, inputs, outputs, chart }) {
  const [answers, write] = useStoredValue({
    door: "identity",
    initial: () => Object.fromEntries(inputs.map((x) => [x.id, x.value])),
    revive: (saved) => {
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
      const known = new Set(inputs.map((x) => x.id));
      const out = {};
      for (const [id, v] of Object.entries(saved)) {
        if (known.has(id) && typeof v === "number" && isFinite(v)) out[id] = v;
      }
      return out;
    },
    stored: (value) => value
  });
  const values = useMemo6(() => new Map(inputs.map((x) => [x.id, answers[x.id] ?? x.value])), [inputs, answers]);
  const move = (id, v) => write({ ...answers, [id]: v });
  const spec = useMemo6(() => chart ? calcChartSpec(chart, values) : null, [chart, values]);
  return /* @__PURE__ */ jsxs24("div", { className: "hb-card hb-calc", children: [
    title && /* @__PURE__ */ jsx27("div", { className: "hb-card-title", children: /* @__PURE__ */ jsx27(InlineText, { text: title }) }),
    inputs.map((input) => /* @__PURE__ */ jsx27(Slider, { input, value: values.get(input.id) ?? input.value, onMove: (v) => move(input.id, v) }, input.id)),
    outputs.length > 0 && /* @__PURE__ */ jsx27("div", { className: "hb-calc-results", children: outputs.map((o, i) => /* @__PURE__ */ jsx27(Result, { output: o, values }, i)) }),
    spec && /* @__PURE__ */ jsx27(Chart, { spec })
  ] });
}
function Slider({ input, value, onMove }) {
  return /* @__PURE__ */ jsxs24("label", { className: "hb-calc-slider", children: [
    /* @__PURE__ */ jsxs24("span", { className: "hb-calc-head", children: [
      /* @__PURE__ */ jsx27("span", { className: "hb-calc-label", children: /* @__PURE__ */ jsx27(InlineText, { text: input.label }) }),
      /* @__PURE__ */ jsx27("span", { className: "hb-calc-value", children: formatWithUnit(value, input.unit) })
    ] }),
    /* @__PURE__ */ jsx27(
      "input",
      {
        type: "range",
        className: "hb-range",
        min: input.min,
        max: input.max,
        step: input.step,
        value,
        onChange: (e) => onMove(Number(e.target.value))
      }
    ),
    /* @__PURE__ */ jsxs24("span", { className: "hb-calc-ends", children: [
      /* @__PURE__ */ jsx27("span", { children: formatWithUnit(input.min, input.unit) }),
      /* @__PURE__ */ jsx27("span", { children: formatWithUnit(input.max, input.unit) })
    ] })
  ] });
}
function Result({ output, values }) {
  const value = evaluate(output.formula, values);
  return /* @__PURE__ */ jsxs24("div", { className: "hb-calc-result", children: [
    /* @__PURE__ */ jsx27("div", { className: "hb-calc-result-label", children: /* @__PURE__ */ jsx27(InlineText, { text: output.label }) }),
    /* @__PURE__ */ jsx27("div", { className: "hb-calc-result-value", "aria-live": "polite", children: value === null ? "\u2013" : formatWithUnit(value, output.unit) })
  ] });
}

// src/blocks/calculator/read.ts
var MAX_INPUTS = 6;
var MAX_OUTPUTS = 6;
var ID2 = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;
function readCalculator(raw, here) {
  const inputs = [];
  const rawInputs = firstList([raw.inputs, raw.sliders]) ?? [];
  rawInputs.forEach((item, i) => {
    const where = here.at("inputs").at(i);
    const input = readInput(item, where);
    if (!input) return;
    if (inputs.some((x) => x.id === input.id)) {
      where.drop(`input id "${input.id}" is used twice`);
      return;
    }
    inputs.push(input);
  });
  if (!inputs.length) return here.drop("calculator has no usable input");
  const kept = keepFirst(inputs, MAX_INPUTS, here, "inputs");
  const ids = kept.map((x) => x.id);
  const outputs = [];
  const rawOutputs = firstList([raw.outputs, raw.results]) ?? [];
  rawOutputs.forEach((item, i) => {
    const output = readOutput(item, ids, here.at("outputs").at(i));
    if (output) outputs.push(output);
  });
  const title = firstText([raw.title], 80);
  const chart = raw.chart === void 0 ? void 0 : readCalcChart(raw.chart, ids, here.at("chart"));
  return clean({ type: "calculator", title, inputs: kept, outputs: keepFirst(outputs, MAX_OUTPUTS, here, "outputs"), chart });
}
function readInput(item, here) {
  if (!item || typeof item !== "object") return here.drop("input is not an object");
  const id = firstText([item.id, item.name, item.key], 24);
  if (!id || !ID2.test(id) || isHelper(id)) return here.drop(`input needs an id like "p" or "rate" (got ${JSON.stringify(id ?? null)})`);
  const label2 = firstText([item.label, item.title], 40) ?? id;
  const given = num(item.value) ?? num(item.default);
  const min = num(item.min) ?? 0;
  const max = num(item.max) ?? defaultMax(given);
  if (max <= min) return here.drop("input's max must be above its min");
  const step = positive(num(item.step)) ?? niceStep((max - min) / 100);
  const value = Math.min(max, Math.max(min, given ?? min));
  return clean({ id, label: label2, min, max, step, value, unit: firstText([item.unit], 12) });
}
function readOutput(item, ids, here) {
  if (!item || typeof item !== "object") return here.drop("output is not an object");
  const label2 = firstText([item.label, item.title, item.name], 40);
  const formula = firstText([item.formula, item.expr, item.value], 300);
  if (!label2 || !formula) return here.drop("output needs a label and a formula");
  try {
    const unknown = namesIn(parseFormula(formula)).filter((name) => !ids.includes(name));
    if (unknown.length) here.drop(`formula uses ${unknown.join(", ")}, which no input has; shows \u2013`);
  } catch (e) {
    here.drop(`formula can't be read (${e.message}); shows \u2013`);
  }
  return clean({ label: label2, formula, unit: firstText([item.unit], 12) });
}
function defaultMax(value) {
  if (value !== null && value > 0) return value * 2;
  return 100;
}
function positive(v) {
  if (v !== null && v > 0) return v;
  return null;
}
function niceStep(rough) {
  const power = 10 ** Math.floor(Math.log10(rough));
  const scaled = rough / power;
  if (scaled < 1.5) return power;
  if (scaled < 3.5) return 2 * power;
  if (scaled < 7.5) return 5 * power;
  return 10 * power;
}

// src/blocks/calendar/Calendar.tsx
import { useContext as useContext4 } from "react";
import { jsx as jsx28, jsxs as jsxs25 } from "react/jsx-runtime";
var parts = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
var sameDay = (a, b) => a.toDateString() === b.toDateString();
function relativeDay(iso, now) {
  const day = parts(iso);
  if (sameDay(day, now)) return "Today";
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(day, tomorrow)) return "Tomorrow";
  const days = (day.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5;
  if (days > 0 && days < 7) return day.toLocaleDateString("en-GB", { weekday: "long" });
  return `${day.toLocaleDateString("en-GB", { weekday: "short" })} ${day.getDate()} ` + day.toLocaleDateString("en-GB", { month: "short" });
}
function nextEvent(events, iso, now) {
  if (!sameDay(parts(iso), now)) return events[0];
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return events.find((e) => (e.end ?? e.start) > hm) ?? events.at(-1);
}
function Calendar({ date, title, events, week, ask }) {
  const { fill } = useContext4(BlockActions);
  const now = /* @__PURE__ */ new Date();
  const day = parts(date);
  const next = nextEvent(events, date, now);
  return /* @__PURE__ */ jsxs25("div", { className: "hb-card hb-cal", children: [
    /* @__PURE__ */ jsxs25("div", { className: "hb-cal-date", children: [
      /* @__PURE__ */ jsx28("span", { className: "hb-cal-weekday", children: day.toLocaleDateString("en-GB", { weekday: "long" }) }),
      /* @__PURE__ */ jsx28("span", { className: "hb-cal-day", children: day.getDate() }),
      /* @__PURE__ */ jsx28("span", { className: "hb-cal-month", children: day.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) })
    ] }),
    /* @__PURE__ */ jsxs25("div", { className: "hb-cal-mid", children: [
      /* @__PURE__ */ jsxs25("div", { className: "hb-cal-next-row", children: [
        title && /* @__PURE__ */ jsx28("span", { className: "hb-cal-title", children: title }),
        next && /* @__PURE__ */ jsxs25("span", { className: "hb-cal-next", children: [
          /* @__PURE__ */ jsx28("span", { className: "hb-cal-next-when", children: relativeDay(date, now) }),
          /* @__PURE__ */ jsx28("span", { className: "hb-cal-next-time", children: next.end ? `${next.start}\u2013${next.end}` : next.start }),
          /* @__PURE__ */ jsx28("span", { className: "hb-cal-next-title", children: next.title })
        ] }),
        ask && /* @__PURE__ */ jsxs25("button", { type: "button", className: "hb-cal-ask", onClick: () => fill(ask), children: [
          /* @__PURE__ */ jsx28(Icon, { name: "spark", size: 14 }),
          " Ask about it"
        ] })
      ] }),
      events.length ? /* @__PURE__ */ jsx28("ul", { className: "hb-cal-events", children: events.map((e, i) => /* @__PURE__ */ jsxs25("li", { title: e.place, children: [
        /* @__PURE__ */ jsx28("span", { className: "hb-cal-event-time", children: e.start }),
        /* @__PURE__ */ jsx28("span", { className: "hb-cal-event-title", children: e.title })
      ] }, i)) }) : /* @__PURE__ */ jsx28("div", { className: "hb-cal-empty", children: "Nothing planned" })
    ] }),
    week.length > 0 && /* @__PURE__ */ jsx28("ul", { className: "hb-cal-week", "aria-label": "This week", children: week.map((d) => {
      const wd = parts(d.date);
      const cls = [d.date === date ? "is-selected" : "", d.count > 0 ? "has-events" : ""].filter(Boolean).join(" ");
      return /* @__PURE__ */ jsxs25(
        "li",
        {
          className: cls,
          "aria-label": `${wd.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}: ${d.count} events`,
          children: [
            /* @__PURE__ */ jsx28("span", { children: wd.toLocaleDateString("en-GB", { weekday: "narrow" }) }),
            /* @__PURE__ */ jsx28("b", { children: wd.getDate() }),
            /* @__PURE__ */ jsx28("i", { "aria-hidden": "true" })
          ]
        },
        d.date
      );
    }) })
  ] });
}

// src/blocks/calendar/read.ts
var DAY = /^\d{4}-\d{2}-\d{2}$/;
function hhmm(v) {
  const text = firstText([v], 40);
  if (!text) return void 0;
  const m = /(?:T|^)(\d{1,2}):(\d{2})/.exec(text);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : void 0;
}
var dayOf = (v) => {
  const text = firstText([v], 40)?.slice(0, 10);
  return text && DAY.test(text) ? text : void 0;
};
function readCalendar(raw, here) {
  const date = dayOf(raw.date ?? raw.day);
  if (!date) return here.drop("calendar needs date as YYYY-MM-DD");
  const events = [];
  (firstList([raw.events, raw.items]) ?? []).forEach((e, i) => {
    const title = firstText([e?.title, e?.name], 80);
    const start = hhmm(e?.start ?? e?.time);
    if (!title || !start) {
      here.at("events").at(i).drop("event needs a title and a start");
      return;
    }
    events.push(clean({ title, start, end: hhmm(e?.end), place: firstText([e?.place, e?.location], 60) }));
  });
  const week = [];
  (firstList([raw.week]) ?? []).forEach((d) => {
    const day = dayOf(d?.date);
    if (day) week.push({ date: day, count: Math.max(0, num(d?.count) ?? 0) });
  });
  return clean({
    type: "calendar",
    date,
    title: firstText([raw.title], 60),
    events: keepFirst(events.sort((a, b) => a.start.localeCompare(b.start)), 12, here, "events"),
    week: keepFirst(week, 7, here, "week"),
    ask: firstText([raw.ask], 120)
  });
}

// src/blocks/callout/Callout.tsx
import { jsx as jsx29, jsxs as jsxs26 } from "react/jsx-runtime";
var TONE_ICON = { info: "info", tip: "spark", warn: "alert" };
function Callout({ tone: tone4, title, text }) {
  return /* @__PURE__ */ jsxs26("div", { className: `hb-callout hb-callout-${tone4}`, children: [
    /* @__PURE__ */ jsx29("span", { className: "hb-callout-icon", children: /* @__PURE__ */ jsx29(Icon, { name: TONE_ICON[tone4], size: 17, stroke: 2.2 }) }),
    /* @__PURE__ */ jsxs26("div", { className: "hb-callout-body", children: [
      title && /* @__PURE__ */ jsx29("div", { className: "hb-callout-title", children: /* @__PURE__ */ jsx29(InlineText, { text: title }) }),
      /* @__PURE__ */ jsx29("div", { children: /* @__PURE__ */ jsx29(InlineText, { text }) })
    ] })
  ] });
}

// src/blocks/upnext/UpNext.tsx
import { useContext as useContext5 } from "react";

// src/lib/EventArt.tsx
import { useId as useId2 } from "react";
import { jsx as jsx30, jsxs as jsxs27 } from "react/jsx-runtime";
var KIND_BG = {
  medical: { day: ["#d9f4ee", "#c4e2f4"], night: ["#12403f", "#183a5c"] },
  meeting: { day: ["#e4e7ff", "#ccd6ff"], night: ["#23285e", "#2e2f72"] },
  call: { day: ["#dcebff", "#cbe3ff"], night: ["#173a63", "#1c4f7a"] },
  birthday: { day: ["#ffe2ea", "#ffd6bd"], night: ["#5a2236", "#6b3426"] },
  celebration: { day: ["#ffe6f1", "#e8daff"], night: ["#4f2347", "#3a2a6b"] },
  travel: { day: ["#d8edff", "#ffe6cc"], night: ["#173a63", "#5b3a24"] },
  meal: { day: ["#ffecd8", "#ffd9c4"], night: ["#5a3320", "#5a2a2a"] },
  fitness: { day: ["#e0f6e3", "#cdeef0"], night: ["#164a35", "#154548"] },
  card: { day: ["#ece6ff", "#fbe1ea"], night: ["#34296b", "#5a2440"] },
  bill: { day: ["#efe9ff", "#e2ecff"], night: ["#2f2a66", "#23366b"] },
  insurance: { day: ["#dff2eb", "#e6ecff"], night: ["#144636", "#263a66"] },
  delivery: { day: ["#fff0d6", "#f4e1c8"], night: ["#4f3a18", "#4a3423"] },
  school: { day: ["#fff4cc", "#e0eeff"], night: ["#4d4314", "#1f3b63"] },
  show: { day: ["#f3dcff", "#ffd8e8"], night: ["#4a2268", "#5c2242"] },
  general: { day: ["#eef0f6", "#e5e0f5"], night: ["#2a2d3e", "#332c4a"] }
};
function kindVars(kind) {
  const k = KIND_BG[kind] ?? KIND_BG.general;
  return { "--ka": k.day[0], "--kb": k.day[1], "--kda": k.night[0], "--kdb": k.night[1] };
}
function EventArt({ kind, size = 120 }) {
  const id = useId2().replace(/[^a-zA-Z0-9]/g, "");
  const g = (n) => `url(#${id}${n})`;
  return /* @__PURE__ */ jsxs27("svg", { width: size, height: size, viewBox: "0 0 120 120", "aria-hidden": "true", children: [
    /* @__PURE__ */ jsxs27("defs", { children: [
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}a`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#ffffff" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#dfe3ee" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}teal`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#5fd3c4" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#2a8fb0" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}metal`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#f4f6fa" }),
        /* @__PURE__ */ jsx30("stop", { offset: ".5", stopColor: "#b9c1cf" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#7f8898" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}navy`, x1: "0", y1: "0", x2: "0", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#5a6ad8" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#2f3a8f" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}pink`, x1: "0", y1: "0", x2: "0", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#ffb6c8" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#f07a9b" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}cream`, x1: "0", y1: "0", x2: "0", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#fff6e6" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#f6dcb8" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}gold`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#ffe08a" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#f2a33a" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}sky`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#7cc4ff" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#3f7de0" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}violet`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#b7a3ff" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#6f5ae6" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}green`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#8be0a4" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#2fae86" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}kraft`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#e9c592" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#c08a52" })
      ] }),
      /* @__PURE__ */ jsxs27("linearGradient", { id: `${id}coral`, x1: "0", y1: "0", x2: "1", y2: "1", children: [
        /* @__PURE__ */ jsx30("stop", { offset: "0", stopColor: "#ffb08a" }),
        /* @__PURE__ */ jsx30("stop", { offset: "1", stopColor: "#f0636b" })
      ] })
    ] }),
    /* @__PURE__ */ jsx30("ellipse", { cx: "60", cy: "108", rx: "34", ry: "5", fill: "rgba(40,30,60,.12)" }),
    art(kind, g)
  ] });
}
function art(kind, g) {
  switch (kind) {
    case "medical":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M36 18 C30 40 34 56 52 60 C70 56 74 40 68 18", fill: "none", stroke: g("teal"), strokeWidth: "6", strokeLinecap: "round" }),
        /* @__PURE__ */ jsx30("circle", { cx: "36", cy: "16", r: "5", fill: g("metal") }),
        /* @__PURE__ */ jsx30("circle", { cx: "68", cy: "16", r: "5", fill: g("metal") }),
        /* @__PURE__ */ jsx30("path", { d: "M52 60 C52 76 58 88 76 88", fill: "none", stroke: g("teal"), strokeWidth: "6", strokeLinecap: "round" }),
        /* @__PURE__ */ jsx30("circle", { cx: "84", cy: "86", r: "14", fill: g("metal") }),
        /* @__PURE__ */ jsx30("circle", { cx: "84", cy: "86", r: "8", fill: "#dfe6ef", stroke: "#9aa4b4", strokeWidth: "1.5" }),
        /* @__PURE__ */ jsx30("circle", { cx: "80", cy: "82", r: "2.5", fill: "#fff", opacity: ".9" })
      ] });
    case "meeting":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("rect", { x: "46", y: "22", width: "28", height: "16", rx: "6", fill: "none", stroke: "#3a4594", strokeWidth: "5" }),
        /* @__PURE__ */ jsx30("rect", { x: "20", y: "34", width: "80", height: "58", rx: "12", fill: g("navy") }),
        /* @__PURE__ */ jsx30("rect", { x: "20", y: "34", width: "80", height: "22", rx: "12", fill: "#6c7ce6", opacity: ".55" }),
        /* @__PURE__ */ jsx30("rect", { x: "53", y: "52", width: "14", height: "12", rx: "3", fill: g("gold") }),
        /* @__PURE__ */ jsx30("path", { d: "M26 40 h68", stroke: "#fff", strokeOpacity: ".35", strokeWidth: "2", strokeLinecap: "round" })
      ] });
    case "call":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("rect", { x: "16", y: "36", width: "64", height: "48", rx: "12", fill: g("sky") }),
        /* @__PURE__ */ jsx30("path", { d: "M80 52 L104 38 V82 L80 68 Z", fill: "#2f63c4" }),
        /* @__PURE__ */ jsx30("circle", { cx: "34", cy: "50", r: "5", fill: "#fff", opacity: ".85" }),
        /* @__PURE__ */ jsx30("path", { d: "M24 44 h22", stroke: "#fff", strokeOpacity: ".4", strokeWidth: "2", strokeLinecap: "round" })
      ] });
    case "birthday":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("rect", { x: "26", y: "66", width: "68", height: "30", rx: "8", fill: g("pink") }),
        /* @__PURE__ */ jsx30("path", { d: "M26 72 q8 8 17 0 t17 0 t17 0 t17 0", fill: "#fff4f7" }),
        /* @__PURE__ */ jsx30("rect", { x: "36", y: "44", width: "48", height: "24", rx: "7", fill: g("cream") }),
        /* @__PURE__ */ jsx30("path", { d: "M36 50 q6 6 12 0 t12 0 t12 0 t12 0", fill: "#fff" }),
        [48, 60, 72].map((x) => /* @__PURE__ */ jsxs27("g", { children: [
          /* @__PURE__ */ jsx30("rect", { x: x - 2.5, y: "28", width: "5", height: "16", rx: "2", fill: x === 60 ? "#7cc4ff" : "#b7a3ff" }),
          /* @__PURE__ */ jsx30("path", { d: `M${x} 18 q4 5 0 9 q-4 -4 0 -9`, fill: g("gold") })
        ] }, x)),
        /* @__PURE__ */ jsxs27("g", { transform: "translate(96 32)", children: [
          [0, 72, 144, 216, 288].map((r) => /* @__PURE__ */ jsx30("ellipse", { cx: "0", cy: "-7", rx: "4.5", ry: "7", fill: "#ff8fb0", transform: `rotate(${r})` }, r)),
          /* @__PURE__ */ jsx30("circle", { r: "4", fill: g("gold") })
        ] })
      ] });
    case "celebration":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("rect", { x: "24", y: "50", width: "72", height: "46", rx: "8", fill: g("violet") }),
        /* @__PURE__ */ jsx30("rect", { x: "20", y: "38", width: "80", height: "18", rx: "6", fill: "#9b86f5" }),
        /* @__PURE__ */ jsx30("rect", { x: "55", y: "38", width: "10", height: "58", fill: g("gold") }),
        /* @__PURE__ */ jsx30("path", { d: "M60 38 C44 18 30 30 46 38 Z M60 38 C76 18 90 30 74 38 Z", fill: g("gold") })
      ] });
    case "travel":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M20 86 a14 14 0 0 1 22 -12 a18 18 0 0 1 34 4 a12 12 0 0 1 4 24 H26 a12 12 0 0 1 -6 -16 z", fill: "#ffffff", opacity: ".95" }),
        /* @__PURE__ */ jsxs27("g", { transform: "rotate(-18 60 46)", children: [
          /* @__PURE__ */ jsx30("path", { d: "M14 50 C40 44 80 44 104 48 C110 50 110 54 104 56 C80 60 40 60 14 54 Z", fill: g("sky") }),
          /* @__PURE__ */ jsx30("path", { d: "M54 50 L40 24 L50 24 L74 50 Z M54 56 L44 76 L54 76 L72 56 Z", fill: "#2f63c4" }),
          /* @__PURE__ */ jsx30("path", { d: "M18 50 L10 38 L18 38 L28 50 Z", fill: "#2f63c4" }),
          [66, 74, 82, 90].map((x) => /* @__PURE__ */ jsx30("circle", { cx: x, cy: "50", r: "2", fill: "#fff" }, x))
        ] })
      ] });
    case "meal":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M28 50 h56 v26 a22 22 0 0 1 -22 22 h-12 a22 22 0 0 1 -22 -22 z", fill: g("coral") }),
        /* @__PURE__ */ jsx30("path", { d: "M84 56 a12 12 0 0 1 0 24", fill: "none", stroke: "#e5556a", strokeWidth: "6" }),
        /* @__PURE__ */ jsx30("ellipse", { cx: "56", cy: "50", rx: "28", ry: "5", fill: "#7a3b2a", opacity: ".8" }),
        [44, 56, 68].map((x) => /* @__PURE__ */ jsx30("path", { d: `M${x} 40 q-6 -8 0 -14 q6 -6 0 -14`, fill: "none", stroke: "#c9b6d8", strokeWidth: "3", strokeLinecap: "round" }, x))
      ] });
    case "fitness":
      return /* @__PURE__ */ jsxs27("g", { transform: "rotate(-20 60 60)", children: [
        /* @__PURE__ */ jsx30("rect", { x: "34", y: "56", width: "52", height: "8", rx: "4", fill: g("metal") }),
        /* @__PURE__ */ jsx30("rect", { x: "18", y: "40", width: "16", height: "40", rx: "5", fill: g("green") }),
        /* @__PURE__ */ jsx30("rect", { x: "86", y: "40", width: "16", height: "40", rx: "5", fill: g("green") }),
        /* @__PURE__ */ jsx30("rect", { x: "10", y: "48", width: "10", height: "24", rx: "4", fill: "#2a9e7b" }),
        /* @__PURE__ */ jsx30("rect", { x: "100", y: "48", width: "10", height: "24", rx: "4", fill: "#2a9e7b" })
      ] });
    case "card":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M58 16 h36 v70 l-6 -4 l-6 4 l-6 -4 l-6 4 l-6 -4 l-6 4 z", fill: "#fff", stroke: "#e3dcf2" }),
        [30, 40, 50].map((y) => /* @__PURE__ */ jsx30("path", { d: `M64 ${y} h24`, stroke: "#c9c1e0", strokeWidth: "3", strokeLinecap: "round" }, y)),
        /* @__PURE__ */ jsxs27("g", { transform: "rotate(-12 50 70)", children: [
          /* @__PURE__ */ jsx30("rect", { x: "12", y: "50", width: "78", height: "48", rx: "9", fill: g("violet") }),
          /* @__PURE__ */ jsx30("rect", { x: "12", y: "62", width: "78", height: "9", fill: "#4a3bb0", opacity: ".7" }),
          /* @__PURE__ */ jsx30("rect", { x: "22", y: "78", width: "16", height: "11", rx: "2.5", fill: g("gold") }),
          /* @__PURE__ */ jsx30("path", { d: "M56 86 h24", stroke: "#fff", strokeOpacity: ".7", strokeWidth: "3", strokeLinecap: "round" })
        ] })
      ] });
    case "bill":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M30 14 h60 v84 l-7.5 -6 l-7.5 6 l-7.5 -6 l-7.5 6 l-7.5 -6 l-7.5 6 l-7.5 -6 l-7.5 6 z", fill: "#fff", stroke: "#dfe3f0" }),
        /* @__PURE__ */ jsx30("circle", { cx: "60", cy: "40", r: "15", fill: g("violet") }),
        /* @__PURE__ */ jsx30("path", { d: "M60 30 v20 M65 35.5 c0 -2.5 -2.2 -3.5 -5 -3.5 c-3 0 -5 1.5 -5 3.8 c0 5.7 10 2.7 10 8.4 c0 2.4 -2.2 3.8 -5 3.8 c-2.8 0 -5 -1.1 -5 -3.6", fill: "none", stroke: "#fff", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }),
        [64, 72, 80].map((y, i) => /* @__PURE__ */ jsx30("path", { d: `M40 ${y} h${i === 2 ? 22 : 40}`, stroke: "#cfd4e6", strokeWidth: "3", strokeLinecap: "round" }, y))
      ] });
    case "insurance":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M60 14 L94 26 V54 C94 78 78 94 60 102 C42 94 26 78 26 54 V26 Z", fill: g("green") }),
        /* @__PURE__ */ jsx30("path", { d: "M60 22 L86 31 V54 C86 73 74 86 60 93 Z", fill: "#fff", opacity: ".18" }),
        /* @__PURE__ */ jsx30("path", { d: "M44 58 L56 70 L78 46", fill: "none", stroke: "#fff", strokeWidth: "7", strokeLinecap: "round", strokeLinejoin: "round" })
      ] });
    case "delivery":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M60 18 L100 36 V82 L60 100 L20 82 V36 Z", fill: g("kraft") }),
        /* @__PURE__ */ jsx30("path", { d: "M20 36 L60 54 L100 36", fill: "none", stroke: "#a86f3a", strokeWidth: "2" }),
        /* @__PURE__ */ jsx30("path", { d: "M60 54 V100", stroke: "#a86f3a", strokeWidth: "2" }),
        /* @__PURE__ */ jsx30("path", { d: "M40 27 L80 45 V60 L72 56 V49 L33 31 Z", fill: "#f6e2bf" })
      ] });
    case "school":
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("path", { d: "M60 24 L108 44 L60 64 L12 44 Z", fill: g("navy") }),
        /* @__PURE__ */ jsx30("path", { d: "M32 54 V76 C32 84 88 84 88 76 V54 L60 66 Z", fill: "#3a4594" }),
        /* @__PURE__ */ jsx30("path", { d: "M100 47 V74", stroke: g("gold"), strokeWidth: "3" }),
        /* @__PURE__ */ jsx30("circle", { cx: "100", cy: "78", r: "5", fill: g("gold") })
      ] });
    case "show":
      return /* @__PURE__ */ jsxs27("g", { transform: "rotate(-10 60 60)", children: [
        /* @__PURE__ */ jsx30("path", { d: "M14 36 h92 v14 a10 10 0 0 0 0 20 v14 h-92 v-14 a10 10 0 0 0 0 -20 z", fill: g("coral") }),
        /* @__PURE__ */ jsx30("path", { d: "M78 38 v44", stroke: "#fff", strokeOpacity: ".7", strokeWidth: "2.5", strokeDasharray: "4 5" }),
        /* @__PURE__ */ jsx30("path", { d: "M30 52 h36 M30 64 h24", stroke: "#fff", strokeOpacity: ".85", strokeWidth: "4", strokeLinecap: "round" }),
        /* @__PURE__ */ jsx30("path", { d: "M92 52 l3 6 6 1 -4.5 4 1 6 -5.5 -3 -5.5 3 1 -6 -4.5 -4 6 -1 z", fill: g("gold") })
      ] });
    default:
      return /* @__PURE__ */ jsxs27("g", { children: [
        /* @__PURE__ */ jsx30("rect", { x: "22", y: "24", width: "76", height: "74", rx: "14", fill: "#fff", stroke: "#e1e4ef" }),
        /* @__PURE__ */ jsx30("path", { d: "M22 38 a14 14 0 0 1 14 -14 h48 a14 14 0 0 1 14 14 v8 h-76 z", fill: g("coral") }),
        /* @__PURE__ */ jsx30("rect", { x: "38", y: "16", width: "6", height: "16", rx: "3", fill: "#8a91a6" }),
        /* @__PURE__ */ jsx30("rect", { x: "76", y: "16", width: "6", height: "16", rx: "3", fill: "#8a91a6" }),
        [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => /* @__PURE__ */ jsx30("rect", { x: 34 + c * 14, y: 56 + r * 12, width: "8", height: "6", rx: "2", fill: r === 1 && c === 2 ? "#f0636b" : "#d8dceb" }, `${r}${c}`)))
      ] });
  }
}

// src/blocks/upnext/UpNext.tsx
import { jsx as jsx31, jsxs as jsxs28 } from "react/jsx-runtime";
var dayOf2 = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
function Card({ item, compact }) {
  const { fill } = useContext5(BlockActions);
  const day = dayOf2(item.date);
  return /* @__PURE__ */ jsxs28(
    "button",
    {
      type: "button",
      className: "hb-up-card",
      style: kindVars(item.kind),
      onClick: () => fill(item.ask ?? `Tell me about ${item.title}`),
      children: [
        /* @__PURE__ */ jsxs28("span", { className: "hb-up-top", children: [
          /* @__PURE__ */ jsxs28("span", { children: [
            /* @__PURE__ */ jsxs28("span", { className: "hb-up-weekday", children: [
              day.toLocaleDateString("en-GB", { weekday: "short" }),
              item.source && /* @__PURE__ */ jsx31("span", { className: "hb-up-source", title: item.source === "mail" ? "From mail" : "From calendar", children: /* @__PURE__ */ jsx31(Icon, { name: item.source === "mail" ? "mail" : "cal", size: 11, stroke: 2.4 }) })
            ] }),
            /* @__PURE__ */ jsx31("span", { className: "hb-up-day", children: day.getDate() })
          ] }),
          /* @__PURE__ */ jsx31(EventArt, { kind: item.kind, size: compact ? 36 : 56 })
        ] }),
        /* @__PURE__ */ jsx31("span", { className: "hb-up-title", children: item.title }),
        item.state && item.stateText && /* @__PURE__ */ jsx31("span", { className: `hb-up-state hb-up-state-${item.state}`, children: item.stateText }),
        (item.time || item.amount) && /* @__PURE__ */ jsx31("span", { className: "hb-up-meta", children: item.time ?? item.amount })
      ]
    }
  );
}
function UpNext({ title, items, compact }) {
  return /* @__PURE__ */ jsxs28("div", { className: "hb-up", children: [
    title && /* @__PURE__ */ jsx31("div", { className: "hb-up-heading", children: title }),
    /* @__PURE__ */ jsx31("div", { className: compact ? "hb-up-row hb-up-compact" : "hb-up-row", children: items.map((item, i) => /* @__PURE__ */ jsx31(Card, { item, compact }, i)) })
  ] });
}

// src/blocks/upnext/read.ts
var STATES = ["overdue", "today", "soon"];
var ALIASES = {
  flight: "travel",
  trip: "travel",
  train: "travel",
  appointment: "medical",
  dentist: "medical",
  doctor: "medical",
  order: "delivery",
  package: "delivery",
  parcel: "delivery",
  shopping: "delivery",
  payment: "bill",
  invoice: "bill",
  dinner: "meal",
  lunch: "meal",
  brunch: "meal",
  gym: "fitness",
  workout: "fitness",
  run: "fitness",
  wedding: "celebration",
  party: "celebration",
  concert: "show",
  event: "show",
  class: "school"
};
function kindOf(v) {
  const word = firstText([v], 30)?.toLowerCase() ?? "";
  if (word in KIND_BG) return word;
  return ALIASES[word] ?? "general";
}
function readUpNext(raw, here) {
  const items = [];
  (firstList([raw.items, raw.events]) ?? []).forEach((it, i) => {
    const date = firstText([it?.date], 40)?.slice(0, 10);
    const title = firstText([it?.title, it?.name], 80);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) {
      here.at("items").at(i).drop("item needs a date and a title");
      return;
    }
    const source = it?.source === "mail" || it?.source === "calendar" ? it.source : void 0;
    const state = STATES.includes(it?.state) ? it.state : void 0;
    items.push(clean({
      date,
      title,
      kind: kindOf(it?.kind),
      time: firstText([it?.time], 20),
      amount: firstTextOrNumber([it?.amount], 20),
      source,
      ask: firstText([it?.ask], 160),
      state,
      stateText: state ? firstText([it?.stateText], 40) : void 0
    }));
  });
  if (!items.length) return here.drop("upnext has no item with a date and a title");
  return clean({
    type: "upnext",
    title: firstText([raw.title], 60),
    items: keepFirst(items, 12, here, "items"),
    compact: raw.compact === true ? true : void 0
  });
}

// src/blocks/weather/Weather.tsx
import { jsx as jsx32, jsxs as jsxs29 } from "react/jsx-runtime";
var deg = (v) => `${Math.round(v)}\xB0`;
function Weather({ temp, place: place2, condition, high, low }) {
  const range = [high !== void 0 ? `High ${deg(high)}` : null, low !== void 0 ? `${deg(low)} tonight` : null].filter(Boolean).join(" \xB7 ");
  return /* @__PURE__ */ jsxs29("div", { className: "hb-card hb-weather", children: [
    /* @__PURE__ */ jsx32("span", { className: "hb-weather-temp", children: deg(temp) }),
    /* @__PURE__ */ jsxs29("span", { className: "hb-weather-text", children: [
      /* @__PURE__ */ jsx32("span", { className: "hb-weather-where", children: condition ? `${condition} in ${place2}` : place2 }),
      range && /* @__PURE__ */ jsx32("span", { className: "hb-weather-range", children: range })
    ] })
  ] });
}

// src/blocks/weather/read.ts
function readWeather(raw, here) {
  const temp = num(raw.temp);
  const place2 = firstText([raw.place, raw.city], 80);
  if (temp === null || !place2) {
    here.drop("weather needs a temp and a place");
    return null;
  }
  return clean({
    type: "weather",
    temp,
    place: place2,
    condition: firstText([raw.condition, raw.sky], 40),
    high: num(raw.high) ?? void 0,
    low: num(raw.low) ?? void 0
  });
}

// src/blocks/widget/Widget.tsx
import { Fragment as Fragment10, useContext as useContext7, useId as useId3, useMemo as useMemo8, useState as useState14 } from "react";

// src/blocks/kpis/Kpis.tsx
import { jsx as jsx33, jsxs as jsxs30 } from "react/jsx-runtime";
function isYear(k) {
  return typeof k.value === "number" && !k.unit && Number.isInteger(k.value) && k.value >= 1800 && k.value <= 2100;
}
var CURRENCY = /^[$₹€£¥]$/;
function kpiValue(k, { full = false } = {}) {
  if (k.value === null) return "no data";
  if (typeof k.value === "string") return k.value;
  if (isYear(k)) return String(k.value);
  const short2 = !full && Math.abs(k.value) >= SHORT_FROM;
  if (short2 && k.unit && CURRENCY.test(k.unit)) return fmt(k.value, k.unit);
  const money = formatAmount(k.value, k.unit);
  if (money !== null) return money;
  const plain2 = short2 ? fmt(k.value) : formatNumber(k.value, { digits: Math.abs(k.value) >= 1e3 ? 0 : 1 });
  const attached = k.unit === "%" || k.unit?.startsWith("/");
  return attached ? `${plain2}${k.unit}` : k.unit ? `${plain2} ${k.unit}` : plain2;
}
function KpiCard({ item, trendColour }) {
  const shown = kpiValue(item);
  const full = kpiValue(item, { full: true });
  const change = formatChange(item.change, item.change_unit);
  const isText = typeof item.value === "string";
  const empty = item.value === null;
  const valueClass = ["hb-kpi-value", isText ? "hb-kpi-value-text" : "", empty ? "hb-kpi-value-empty" : ""].filter(Boolean).join(" ");
  return /* @__PURE__ */ jsxs30("div", { className: "hb-card hb-kpi", children: [
    /* @__PURE__ */ jsx33("div", { className: "hb-kpi-label", children: item.label }),
    /* @__PURE__ */ jsx33("div", { className: valueClass, title: full !== shown ? full : void 0, children: shown }),
    change && /* @__PURE__ */ jsx33("div", { className: changeClass(item), children: change }),
    item.trend && /* @__PURE__ */ jsx33(Sparkline, { values: item.trend, colour: trendColour })
  ] });
}
function Kpis({ items }) {
  const several = items.filter((k) => k.trend).length >= 2;
  return /* @__PURE__ */ jsx33("div", { className: "hb-kpis", children: items.map((k, i) => /* @__PURE__ */ jsx33(KpiCard, { item: k, trendColour: several ? partColour(i) : void 0 }, i)) });
}
function changeClass(item) {
  const change = item.change ?? 0;
  const direction = change > 0 ? "hb-kpi-up" : change < 0 ? "hb-kpi-down" : "hb-kpi-flat";
  return `hb-kpi-change ${direction}${item.invert_tone ? " hb-kpi-invert" : ""}`;
}
var SPARK_W = 120;
var SPARK_H = 28;
var SPARK_PAD = 2;
function Sparkline({ values, colour }) {
  return /* @__PURE__ */ jsx33("svg", { className: "hb-kpi-spark", viewBox: `0 0 ${SPARK_W} ${SPARK_H}`, preserveAspectRatio: "none", "aria-hidden": "true", children: /* @__PURE__ */ jsx33("path", { d: sparkPath(values), style: colour ? { stroke: colour } : void 0 }) });
}
function sparkPath(values) {
  const known = values.filter((v) => v !== null);
  if (!known.length) return "";
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  const span = SPARK_H - 2 * SPARK_PAD;
  const y = (v) => hi === lo ? SPARK_H / 2 : SPARK_PAD + (1 - (v - lo) / (hi - lo)) * span;
  const x = (i) => i / (values.length - 1) * SPARK_W;
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${round(x(i))} ${round(y(v))}`;
    pen = true;
  });
  return d;
}
function round(n) {
  return Math.round(n * 10) / 10;
}

// src/blocks/source/Source.tsx
import { jsx as jsx34, jsxs as jsxs31 } from "react/jsx-runtime";
function Row({ item, index }) {
  const name = item.url ? /* @__PURE__ */ jsx34("a", { href: item.url, target: "_blank", rel: "noreferrer", children: item.label }) : /* @__PURE__ */ jsx34("span", { children: item.label });
  return /* @__PURE__ */ jsxs31("li", { className: "hb-source-row", children: [
    /* @__PURE__ */ jsx34("span", { className: "hb-source-n", "aria-hidden": "true", children: index + 1 }),
    name,
    item.kind && /* @__PURE__ */ jsx34("span", { className: `hb-source-kind hb-source-kind-${item.kind}`, children: item.kind }),
    item.accessed && /* @__PURE__ */ jsxs31("span", { className: "hb-source-accessed", children: [
      "accessed ",
      item.accessed
    ] }),
    item.note && /* @__PURE__ */ jsx34("span", { className: "hb-source-note", children: item.note })
  ] });
}
function Source({ text, url, title, items }) {
  if (items?.length) {
    return /* @__PURE__ */ jsxs31("div", { className: "hb-source hb-source-list", children: [
      title && /* @__PURE__ */ jsx34("div", { className: "hb-source-head", children: title }),
      /* @__PURE__ */ jsx34("ol", { className: "hb-source-rows", children: items.map((item, i) => /* @__PURE__ */ jsx34(Row, { item, index: i }, `${item.label}-${i}`)) })
    ] });
  }
  if (!text) return null;
  if (!url) return /* @__PURE__ */ jsx34("div", { className: "hb-source", children: text });
  return /* @__PURE__ */ jsx34("div", { className: "hb-source", children: /* @__PURE__ */ jsx34("a", { href: url, target: "_blank", rel: "noreferrer", children: text }) });
}

// src/blocks/table/Table.tsx
import { useState as useState13 } from "react";

// src/blocks/table/StructuredTable.tsx
import { useContext as useContext6, useMemo as useMemo7, useRef as useRef10, useState as useState12 } from "react";

// src/blocks/table/sort.ts
var GAP2 = "\u2013";
function isBlank(cell) {
  return !cell || cell === GAP2;
}
function cellNumber(cell) {
  const plain2 = cell.replace(/,/g, "").replace(/^−/, "-");
  const m = /^([-+]?)[^\d\-+]{0,3}([-+]?\d+(?:\.\d+)?)/.exec(plain2);
  if (!m) return null;
  const n = Number(m[2]);
  return m[1] === "-" ? -n : n;
}
function sortedOrder(rows, sort) {
  const order = rows.map((_, i) => i);
  if (!sort) return order;
  const sign = sort.direction === "up" ? 1 : -1;
  return order.sort((a, b) => {
    const left = rows[a][sort.column] ?? "";
    const right = rows[b][sort.column] ?? "";
    if (isBlank(left) || isBlank(right)) return blanksLast(left, right);
    return sign * compareCells(left, right);
  });
}
function blanksLast(left, right) {
  const leftBlank = isBlank(left), rightBlank = isBlank(right);
  if (leftBlank && rightBlank) return 0;
  if (leftBlank) return 1;
  return -1;
}
function compareCells(left, right) {
  const a = cellNumber(left);
  const b = cellNumber(right);
  if (a !== null && b !== null) return a - b;
  return left.localeCompare(right, void 0, { numeric: true, sensitivity: "base" });
}
function nextSort(sort, column) {
  if (!sort || sort.column !== column) return { column, direction: "up" };
  if (sort.direction === "up") return { column, direction: "down" };
  return null;
}
function isNumberColumn(rows, column) {
  const filled = rows.map((r) => r[column] ?? "").filter((cell) => !isBlank(cell));
  return filled.length > 0 && filled.every((cell) => cellNumber(cell) !== null);
}

// src/blocks/table/cells.ts
function shownCell(cell, column) {
  if (!cell) return "\u2013";
  if (cell.value === void 0) return cell.text;
  if (column.kind === "currency") return formatAmount(cell.value, column.unit) ?? formatNumber(cell.value);
  if (column.kind === "percent") return formatPercent(cell.value);
  if (column.kind === "number" || column.kind === "bar") return formatNumber(cell.value);
  return cell.text;
}
function isChangeColumn(rows, column) {
  if (!isNumberColumn(rows, column) || !rows.some((r) => /^[-+−]/.test(r[column] ?? ""))) return false;
  const filled = rows.map((r) => (r[column] ?? "").trim()).filter((cell) => !isBlank(cell));
  const allPercent = filled.every((cell) => cell.endsWith("%"));
  const allSigned = filled.every((cell) => /^[-+−]/.test(cell) || cellNumber(cell) === 0);
  return allPercent || allSigned;
}
function changeOf(cell) {
  const n = cellNumber(cell);
  if (n === null || n === 0) return null;
  return n > 0 ? "up" : "down";
}
function miniBar(value, largest) {
  const width = largest > 0 ? Math.abs(value) / largest * 50 : 0;
  return { left: value < 0 ? 50 - width : 50, width };
}
var AMOUNT = /^([-+−]?)([$₹€£¥]?)(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?$/;
function bigNumber(cell) {
  const m = AMOUNT.exec(cell.trim());
  if (!m) return null;
  const [, sign, currency, digits, decimals2 = ""] = m;
  if (!currency && !digits.includes(",")) return null;
  const magnitude = Number(digits.replace(/,/g, "") + decimals2);
  if (magnitude < SHORT_FROM) return null;
  const v = sign === "-" || sign === "\u2212" ? -magnitude : magnitude;
  const unit = currency || void 0;
  const plus = sign === "+" ? "+" : "";
  return { short: plus + fmt(v, unit), full: plus + fmt(v, unit, { full: true }) };
}

// src/blocks/table/pick.ts
function rowHaystack(row, columns) {
  const parts2 = [];
  for (const column of columns) {
    const cell = row.cells[column.id];
    if (!cell) continue;
    parts2.push(cell.text, shownCell(cell, column));
    if (cell.value !== void 0) parts2.push(String(cell.value));
  }
  for (const source of row.sources) parts2.push(source.label);
  return parts2.filter(Boolean).join(" ");
}
function rowMatches(row, columns, query) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  return rowHaystack(row, columns).toLowerCase().includes(wanted);
}
function rowKey(row, columns) {
  return JSON.stringify([
    columns.map((column) => {
      const cell = row.cells[column.id];
      return cell ? [column.id, cell.text, cell.value ?? null, cell.url ?? null] : null;
    }),
    row.sources.map((source) => [source.label, source.url ?? null])
  ]);
}
function livePicks(rows, columns, picked) {
  if (!picked.length) return picked;
  const present = new Set(rows.map((row) => rowKey(row, columns)));
  return picked.filter((key) => present.has(key));
}
function selectedRows(rows, columns, picked) {
  const wanted = new Set(picked);
  return rows.filter((row) => wanted.has(rowKey(row, columns)));
}
function rowLine(row, columns) {
  const labels2 = row.sources.map((source) => source.label).join(", ");
  const sourcesColumn = columns.some((column) => column.kind === "sources");
  const cells = columns.map((column) => column.kind === "sources" ? labels2 || shownCell(void 0, column) : shownCell(row.cells[column.id], column));
  if (!sourcesColumn && labels2) cells.push(`[${labels2}]`);
  return cells.join(" | ");
}
function pickedMessage(caption2, columns, rows, picked) {
  const chosen = selectedRows(rows, columns, picked);
  return [
    `${caption2 ? `${caption2}:` : "Table:"}`,
    columns.map((column) => column.label).join(" | "),
    ...chosen.map((row) => rowLine(row, columns))
  ].join("\n");
}

// src/blocks/table/StructuredTable.tsx
import { jsx as jsx35, jsxs as jsxs32 } from "react/jsx-runtime";
var PAGE = 10;
function aggregateValue(rows, a) {
  const values = rows.map((r) => r.cells[a.column]?.value).filter((v) => v !== void 0);
  if (a.op === "count") return values.length;
  if (!values.length) return null;
  if (a.op === "sum") return values.reduce((s, v) => s + v, 0);
  if (a.op === "avg") return values.reduce((s, v) => s + v, 0) / values.length;
  if (a.op === "min") return Math.min(...values);
  return Math.max(...values);
}
function aggregateLabel(op) {
  return { sum: "Total", avg: "Average", min: "Lowest", max: "Highest", count: "Count" }[op];
}
function sendLabel(chosen) {
  return chosen ? "Send" : "Select";
}
function StructuredTable({ caption: caption2, columns, rows, filterable, page, aggregates, interactive }) {
  const [query, setQuery] = useState12("");
  const [at2, setAt] = useState12(page);
  const [picked, setPicked] = useState12([]);
  const [answer, setAnswer] = useState12(null);
  const taps = useRef10(0);
  const { send } = useContext6(BlockActions);
  const live = livePicks(rows, columns, picked);
  if (live.length !== picked.length) setPicked(live);
  const searching = filterable || interactive;
  const filtered = useMemo7(() => {
    if (!searching) return rows;
    return rows.filter((row) => rowMatches(row, columns, query));
  }, [rows, columns, query, searching]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(at2, pages);
  const slice = filtered.slice((current - 1) * PAGE, current * PAGE);
  const rowKeys = useMemo7(() => {
    const seen = /* @__PURE__ */ new Map();
    const byRow = /* @__PURE__ */ new Map();
    for (const row of rows) {
      const base = rowKey(row, columns);
      const copy = seen.get(base) ?? 0;
      seen.set(base, copy + 1);
      byRow.set(row, `${base}#${copy}`);
    }
    return byRow;
  }, [rows, columns]);
  const chosen = selectedRows(rows, columns, picked);
  const message = pickedMessage(caption2, columns, rows, picked);
  const span = columns.length + (interactive ? 1 : 0);
  return /* @__PURE__ */ jsxs32("div", { className: `hb-card hb-table-card hb-table hb-table-structured${interactive ? " hb-table-interactive" : ""}`, children: [
    /* @__PURE__ */ jsxs32("table", { className: "hb-table-grid", children: [
      caption2 && /* @__PURE__ */ jsx35("caption", { className: "hb-table-caption", children: caption2 }),
      /* @__PURE__ */ jsx35("thead", { children: /* @__PURE__ */ jsxs32("tr", { children: [
        interactive && /* @__PURE__ */ jsx35("th", { className: "hb-pick", scope: "col", "aria-label": "Select" }),
        columns.map((c) => /* @__PURE__ */ jsx35("th", { scope: "col", className: c.align ? `hb-align-${c.align}` : void 0, children: c.label }, c.id))
      ] }) }),
      /* @__PURE__ */ jsxs32("tbody", { children: [
        slice.map((row, i) => {
          const key = rowKey(row, columns);
          const first = columns[0] ? shownCell(row.cells[columns[0].id], columns[0]) : "";
          return /* @__PURE__ */ jsxs32("tr", { children: [
            interactive && /* @__PURE__ */ jsx35("td", { className: "hb-pick", children: /* @__PURE__ */ jsx35(
              "input",
              {
                type: "checkbox",
                checked: picked.includes(key),
                onChange: () => {
                  setPicked((p) => p.includes(key) ? p.filter((x) => x !== key) : [...p, key]);
                },
                "aria-label": `Select row ${first || `#${(current - 1) * PAGE + i + 1}`}`
              }
            ) }),
            columns.map((column, ci) => /* @__PURE__ */ jsxs32("td", { className: column.align ? `hb-align-${column.align}` : void 0, children: [
              column.kind === "sources" ? /* @__PURE__ */ jsx35("span", { className: "hb-table-sources", children: row.sources.length ? row.sources.map(
                (s, si) => s.url ? /* @__PURE__ */ jsx35("a", { href: s.url, target: "_blank", rel: "noreferrer", children: s.label }, si) : /* @__PURE__ */ jsx35("span", { children: s.label }, si)
              ) : /* @__PURE__ */ jsx35("span", { className: "hb-table-empty", children: shownCell(void 0, column) }) }) : column.kind === "bar" ? /* @__PURE__ */ jsxs32("span", { className: "hb-table-bar", children: [
                /* @__PURE__ */ jsx35(
                  "span",
                  {
                    className: "hb-table-bar-fill",
                    style: { width: `${Math.min(100, Math.max(0, (row.cells[column.id]?.value ?? 0) / (column.max ?? Math.max(1, ...rows.map((r) => r.cells[column.id]?.value ?? 0))) * 100))}%` }
                  }
                ),
                /* @__PURE__ */ jsx35("span", { className: "hb-table-bar-value", children: shownCell(row.cells[column.id], column) })
              ] }) : column.kind === "badge" ? /* @__PURE__ */ jsx35("span", { className: `hb-chip hb-chip-${row.cells[column.id]?.tone ?? column.tone ?? "plain"}`, children: shownCell(row.cells[column.id], column) }) : column.kind === "link" && row.cells[column.id]?.url ? /* @__PURE__ */ jsx35("a", { href: row.cells[column.id].url, target: "_blank", rel: "noreferrer", children: shownCell(row.cells[column.id], column) }) : /* @__PURE__ */ jsx35("span", { children: shownCell(row.cells[column.id], column) }),
              ci === 0 && row.sources.length > 0 && column.kind !== "sources" && /* @__PURE__ */ jsx35("span", { className: "hb-table-source-hint", "aria-label": `Sources: ${row.sources.map((s) => s.label).join(", ")}`, children: "\u2022" })
            ] }, column.id))
          ] }, rowKeys.get(row) ?? rowKey(row, columns));
        }),
        !slice.length && /* @__PURE__ */ jsx35("tr", { children: /* @__PURE__ */ jsx35("td", { colSpan: span, className: "hb-table-empty-cell", children: searching && query.trim() ? `Nothing matches \u201C${query.trim()}\u201D.` : "No rows match." }) })
      ] }),
      aggregates.length > 0 && /* @__PURE__ */ jsx35("tfoot", { children: /* @__PURE__ */ jsxs32("tr", { children: [
        interactive && /* @__PURE__ */ jsx35("td", { className: "hb-pick" }),
        columns.map((column, ci) => {
          const a = aggregates.find((item) => item.column === column.id);
          if (!a) return /* @__PURE__ */ jsx35("td", {}, column.id);
          const value = aggregateValue(filtered, a);
          return /* @__PURE__ */ jsxs32("td", { children: [
            /* @__PURE__ */ jsx35("span", { className: "hb-table-aggregate-label", children: ci === 0 ? a.label : aggregateLabel(a.op) }),
            value !== null ? ` ${formatNumber(value)}` : ` ${shownCell(void 0, column)}`
          ] }, column.id);
        })
      ] }) })
    ] }),
    (searching || pages > 1 || interactive) && /* @__PURE__ */ jsxs32("div", { className: "hb-table-tools", children: [
      searching && /* @__PURE__ */ jsx35(
        "input",
        {
          type: "search",
          value: query,
          placeholder: "Filter rows",
          "aria-label": "Filter rows",
          onChange: (e) => {
            setQuery(e.target.value);
            setAt(1);
          }
        }
      ),
      interactive && /* @__PURE__ */ jsxs32(
        "button",
        {
          type: "button",
          className: "hb-pill hb-table-send",
          title: chosen.length ? message : "Tick a row, then send it",
          "aria-label": chosen.length ? `Send ${chosen.length} selected ${chosen.length === 1 ? "row" : "rows"} to the chat` : "Select a row to send to the chat",
          disabled: !chosen.length,
          onClick: () => {
            const tap = ++taps.current;
            void send(message, { force: true }).then((where) => {
              if (tap === taps.current) setAnswer({ text: message, where });
            });
          },
          children: [
            /* @__PURE__ */ jsx35(Icon, { name: "spark", size: 14, stroke: 2.2 }),
            /* @__PURE__ */ jsx35("span", { className: "hb-pill-label", children: sendLabel(chosen.length) })
          ]
        }
      ),
      pages > 1 && /* @__PURE__ */ jsxs32("div", { className: "hb-table-pages", children: [
        /* @__PURE__ */ jsx35("button", { type: "button", disabled: current === 1, onClick: () => setAt(Math.max(1, current - 1)), "aria-label": "Previous page", children: "\u2039" }),
        /* @__PURE__ */ jsxs32("span", { children: [
          "Page ",
          current,
          " of ",
          pages
        ] }),
        /* @__PURE__ */ jsx35("button", { type: "button", disabled: current === pages, onClick: () => setAt(Math.min(pages, current + 1)), "aria-label": "Next page", children: "\u203A" })
      ] })
    ] }),
    interactive && /* @__PURE__ */ jsx35("div", { className: "hb-table-status", role: "status", "aria-live": "polite", children: answer && answer.text === message ? SENT_WORDS[answer.where] : "" })
  ] });
}

// src/blocks/table/Table.tsx
import { jsx as jsx36, jsxs as jsxs33 } from "react/jsx-runtime";
var MINI_BARS_FROM = 3;
function Table(props) {
  if ("structured" in props && props.structured) return /* @__PURE__ */ jsx36(StructuredTable, { ...props });
  const { columns, rows, highlight, caption: caption2 } = props;
  const [sort, setSort] = useState13(null);
  const order = sortedOrder(rows, sort);
  const bestRow = highlight && "row" in highlight ? highlight.row : -1;
  const bestColumn = highlight && "column" in highlight ? highlight.column : -1;
  const numeric = columns.map((_, c) => isNumberColumn(rows, c));
  const change = columns.map((_, c) => isChangeColumn(rows, c));
  const largest = columns.map((_, c) => change[c] ? largestChange(rows, c) : 0);
  const withBars = rows.length >= MINI_BARS_FROM;
  const cellClass = (c, text, extra = "") => [
    numeric[c] ? "hb-num" : "",
    c === 0 ? "hb-first" : "",
    c === bestColumn ? "hb-best-col" : "",
    text.length > 28 ? "hb-wrap" : "",
    extra
  ].filter(Boolean).join(" ");
  return /* @__PURE__ */ jsxs33("div", { className: "hb-card hb-table-card", children: [
    caption2 && /* @__PURE__ */ jsx36("div", { className: "hb-chart-title hb-table-caption", children: /* @__PURE__ */ jsx36(InlineText, { text: caption2 }) }),
    /* @__PURE__ */ jsx36("div", { className: "hb-table-scroll", children: /* @__PURE__ */ jsxs33("table", { className: columns.length >= 3 ? "hb-table hb-table-wide" : "hb-table", children: [
      /* @__PURE__ */ jsx36("thead", { children: /* @__PURE__ */ jsx36("tr", { children: columns.map((name, c) => /* @__PURE__ */ jsx36("th", { "aria-sort": ariaSort(sort, c), className: cellClass(c, name, sort?.column === c ? "hb-sorted" : ""), children: /* @__PURE__ */ jsxs33("button", { type: "button", onClick: () => setSort(nextSort(sort, c)), children: [
        /* @__PURE__ */ jsx36("span", { children: name }),
        /* @__PURE__ */ jsx36("span", { className: "hb-sort", "aria-hidden": "true", children: sortMark(sort, c) }),
        c === bestColumn && /* @__PURE__ */ jsx36("span", { className: "hb-chip hb-chip-soft", children: "Best" })
      ] }) }, c)) }) }),
      /* @__PURE__ */ jsxs33("tbody", { children: [
        !rows.length && /* @__PURE__ */ jsx36("tr", { children: /* @__PURE__ */ jsx36("td", { className: "hb-table-empty", colSpan: columns.length, children: "No rows to show." }) }),
        order.map((r) => /* @__PURE__ */ jsx36("tr", { className: r === bestRow ? "hb-best" : void 0, children: rows[r].map((cell, c) => {
          const big = bigNumber(cell);
          const direction = change[c] ? changeOf(cell) : null;
          const bar = change[c] && withBars ? cellNumber(cell) : null;
          return /* @__PURE__ */ jsxs33("td", { className: cellClass(c, cell, direction ? `hb-${direction}` : ""), title: big?.full, children: [
            bar !== null && /* @__PURE__ */ jsx36(MiniBar, { value: bar, largest: largest[c] }),
            big ? big.short : /* @__PURE__ */ jsx36(InlineText, { text: cell }),
            c === 0 && r === bestRow && /* @__PURE__ */ jsx36("span", { className: "hb-chip hb-chip-soft", children: "Best" })
          ] }, c);
        }) }, r))
      ] })
    ] }) })
  ] });
}
function MiniBar({ value, largest }) {
  const { left, width } = miniBar(value, largest);
  return /* @__PURE__ */ jsxs33("span", { className: "hb-mini", "aria-hidden": "true", children: [
    /* @__PURE__ */ jsx36("span", { className: "hb-mini-zero" }),
    /* @__PURE__ */ jsx36("span", { className: "hb-mini-bar", style: { left: `${left}%`, width: `${width}%` } })
  ] });
}
function largestChange(rows, column) {
  return Math.max(0, ...rows.map((r) => Math.abs(cellNumber(r[column]) ?? 0)));
}
function sortMark(sort, column) {
  if (!sort || sort.column !== column) return "\u2195";
  return sort.direction === "up" ? "\u2191" : "\u2193";
}
function ariaSort(sort, column) {
  if (!sort || sort.column !== column) return void 0;
  return sort.direction === "up" ? "ascending" : "descending";
}

// src/blocks/widget/expr.ts
var DIVIDED_BY_ZERO = "divided by zero";
var NON_FINITE = "non-finite result";
var UNKNOWN_REFERENCE = "unknown reference";
var UNKNOWN_OPERATOR = "unknown operator";
var WRONG_OPERAND_TYPE = "wrong operand type";
var ARITY = { add: 2, sub: 2, mul: 2, div: 2, eq: 2, lt: 2, lte: 2, and: 2, or: 2, not: 1, if: 3 };
var OPS = Object.keys(ARITY);
var NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
var PROTO = /* @__PURE__ */ new Set(["__proto__", "prototype", "constructor"]);
var MAX_EXPR_STRING = 200;
var MAX_EXPR_DEPTH = 6;
var ok = (value) => ({ value, error: null });
var fail = (error) => ({ value: null, error });
function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function isNumber(v) {
  return typeof v === "number" && isFinite(v);
}
function isReference(path) {
  if (typeof path !== "string") return false;
  const parts2 = path.split(".");
  if (parts2.length !== 2) return false;
  const [root, key] = parts2;
  if (PROTO.has(root) || PROTO.has(key)) return false;
  return (root === "data" || root === "state" || root === "computed" || root === "item") && NAME.test(key);
}
function computedReferences(expr, found = []) {
  if (!isObject(expr)) return found;
  if (typeof expr.get === "string") {
    const path = expr.get;
    if (path.startsWith("computed.")) found.push(path.slice("computed.".length));
    return found;
  }
  const args = expr.args;
  if (Array.isArray(args)) for (const arg of args) computedReferences(arg, found);
  return found;
}
function checkExpr(expr, depth = 0) {
  if (depth > MAX_EXPR_DEPTH) return "expression nested too deep";
  if (expr === null || typeof expr === "boolean") return null;
  if (typeof expr === "number") return isFinite(expr) ? null : "non-finite literal";
  if (typeof expr === "string") return expr.length <= MAX_EXPR_STRING ? null : "string too long";
  if (!isObject(expr)) return "not an expression";
  if ("get" in expr) return isReference(expr.get) ? null : "bad reference";
  const op = expr.op;
  if (typeof op !== "string" || !Object.hasOwn(ARITY, op)) return "unknown operator";
  const args = expr.args;
  if (!Array.isArray(args) || args.length !== ARITY[op]) return "wrong arity";
  for (const arg of args) {
    const why = checkExpr(arg, depth + 1);
    if (why) return why;
  }
  return null;
}
function evaluate2(expr, scope, resolveComputed) {
  if (expr === null) return ok(null);
  if (typeof expr === "boolean" || typeof expr === "string") return ok(expr);
  if (typeof expr === "number") return isFinite(expr) ? ok(expr) : fail(NON_FINITE);
  if (!isObject(expr)) return fail(WRONG_OPERAND_TYPE);
  if ("get" in expr) return reference(expr.get, scope, resolveComputed);
  const op = expr.op;
  if (typeof op !== "string" || !Object.hasOwn(ARITY, op)) return fail(UNKNOWN_OPERATOR);
  const args = expr.args;
  const arity = ARITY[op];
  if (!Array.isArray(args) || args.length !== arity) return fail(WRONG_OPERAND_TYPE);
  const arg = (i) => evaluate2(args[i], scope, resolveComputed);
  switch (op) {
    case "add":
    case "sub":
    case "mul":
    case "div":
      return arithmetic(op, arg(0), arg(1));
    case "eq":
      return equal(arg(0), arg(1));
    case "lt":
    case "lte":
      return compare(op, arg(0), arg(1));
    case "and":
    case "or":
      return logical(op, arg(0), arg(1));
    case "not": {
      const value = arg(0);
      if (value.error) return value;
      if (value.value === null) return ok(null);
      if (typeof value.value !== "boolean") return fail(WRONG_OPERAND_TYPE);
      return ok(!value.value);
    }
    case "if": {
      const test = arg(0);
      if (test.error) return test;
      if (test.value === null) return ok(null);
      if (typeof test.value !== "boolean") return fail(WRONG_OPERAND_TYPE);
      return arg(test.value ? 1 : 2);
    }
  }
}
function reference(path, scope, resolve) {
  if (!isReference(path)) return fail(UNKNOWN_REFERENCE);
  const [root, key] = path.split(".");
  if (root === "computed" && resolve) {
    const defined = resolve(key);
    if (defined) return defined;
  }
  const bag = root === "data" ? scope.data : root === "state" ? scope.state : root === "computed" ? scope.computed : scope.item;
  if (!isObject(bag) || !Object.hasOwn(bag, key)) return fail(UNKNOWN_REFERENCE);
  const value = bag[key];
  return value === void 0 ? fail(UNKNOWN_REFERENCE) : ok(value);
}
function arithmetic(op, a, b) {
  if (a.error) return a;
  if (b.error) return b;
  if (a.value === null || b.value === null) return ok(null);
  if (!isNumber(a.value) || !isNumber(b.value)) return fail(WRONG_OPERAND_TYPE);
  if (op === "div" && b.value === 0) return fail(DIVIDED_BY_ZERO);
  const value = op === "add" ? a.value + b.value : op === "sub" ? a.value - b.value : op === "mul" ? a.value * b.value : a.value / b.value;
  return isFinite(value) ? ok(value) : fail(NON_FINITE);
}
function equal(a, b) {
  if (a.error) return a;
  if (b.error) return b;
  if (a.value === null || b.value === null) return ok(null);
  if (isNumber(a.value) && isNumber(b.value)) return ok(a.value === b.value);
  if (typeof a.value === "string" && typeof b.value === "string") return ok(a.value === b.value);
  if (typeof a.value === "boolean" && typeof b.value === "boolean") return ok(a.value === b.value);
  if (isPrimitive(a.value) && isPrimitive(b.value)) return ok(false);
  return ok(null);
}
function compare(op, a, b) {
  if (a.error) return a;
  if (b.error) return b;
  if (a.value === null || b.value === null) return ok(null);
  const sameNumbers = isNumber(a.value) && isNumber(b.value);
  const sameStrings = typeof a.value === "string" && typeof b.value === "string";
  if (!sameNumbers && !sameStrings) return fail(WRONG_OPERAND_TYPE);
  const left = a.value;
  const right = b.value;
  return ok(op === "lt" ? left < right : left <= right);
}
function logical(op, a, b) {
  if (a.error) return a;
  if (a.value === null) return ok(null);
  if (typeof a.value !== "boolean") return fail(WRONG_OPERAND_TYPE);
  if (op === "and" && !a.value) return ok(false);
  if (op === "or" && a.value) return ok(true);
  if (b.error) return b;
  if (b.value === null) return ok(null);
  if (typeof b.value !== "boolean") return fail(WRONG_OPERAND_TYPE);
  return ok(op === "and" ? a.value && b.value : a.value || b.value);
}
function isPrimitive(v) {
  return v === null || typeof v === "number" || typeof v === "string" || typeof v === "boolean";
}
function evaluateComputed(definitions, base) {
  const values = {};
  const errors = {};
  const visiting = /* @__PURE__ */ new Set();
  const find = (name) => {
    if (!Object.hasOwn(definitions, name)) return void 0;
    if (Object.hasOwn(values, name)) return { value: values[name], error: errors[name] };
    if (visiting.has(name)) return fail(UNKNOWN_REFERENCE);
    visiting.add(name);
    const result = evaluate2(definitions[name], { ...base, computed: values }, find);
    visiting.delete(name);
    values[name] = result.value;
    errors[name] = result.error;
    return result;
  };
  for (const name of Object.keys(definitions)) find(name);
  return { values, errors };
}

// src/blocks/chart/read.ts
var SCATTER_POINTS = 200;
function readChart(raw, here) {
  const type = chartKind(raw?.kind);
  if (type === "gauge") return wrap(readGauge(raw, here));
  if (type === "box") return wrap(readBox(raw, here));
  if (type === "treemap") return wrap(readTreemap(raw, here));
  const points = type === "scatter" || type === "waterfall";
  const spec = points ? readPoints(raw, type, here) : readSpec(raw);
  if (!spec) return points ? null : here.drop("chart needs x labels and at least one series");
  if (type === "bubble") readNames(raw, spec);
  if (type === "bullet") readScale(raw, spec);
  return { type: "chart", spec };
}
function caption(value, max) {
  if (typeof value !== "string") return void 0;
  const text = value.trim();
  if (!text) return void 0;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}\u2026` : text;
}
function readSpec(d) {
  const rawSeries = Array.isArray(d.series) ? d.series : [];
  const type = chartKind(d.kind);
  const unit = typeof d.unit === "string" ? d.unit : void 0;
  const range = type === "range";
  let seriesInput = rawSeries;
  if (range && Array.isArray(d.points)) {
    const first = rawSeries[0] && typeof rawSeries[0] === "object" ? rawSeries[0] : {};
    if (!Array.isArray(first.points) && !Array.isArray(first.low) && !Array.isArray(first.high)) {
      seriesInput = [{ ...first, points: d.points }, ...rawSeries.slice(1)];
    }
  }
  if (!seriesInput.length) return null;
  let x = Array.isArray(d.x) ? d.x.map(String) : [];
  let series = seriesInput.filter((s) => s && (Array.isArray(s.data) || range && (Array.isArray(s.low) || Array.isArray(s.high) || Array.isArray(s.points)))).slice(0, maxSeries(type)).map((s, k) => range ? readSpanSeries(s, x) : readSeries(s, k, type, unit));
  if (range && !x.length && series[0]?.span?.length) {
    const points = seriesInput[0]?.points;
    x = series[0].span.map((_, i) => {
      const p = Array.isArray(points) ? points[i] : void 0;
      const label2 = p && typeof p === "object" ? p.label ?? p.x : void 0;
      return label2 === void 0 || label2 === null ? `Point ${i + 1}` : String(label2);
    });
  }
  if (!x.length) return null;
  if (!series.length || series.every((s) => s.data.every((v) => v === null))) return null;
  if (type === "pie" || type === "donut") {
    const slices = pieSlices(x, series[0].data);
    if (!slices.x.length) return null;
    x = slices.x;
    series = [{ ...series[0], data: slices.data }];
  }
  const spec = specOf(d, type, x, series, unit);
  if (type === "pie" || type === "donut") readWheel(spec, d, x);
  return spec;
}
function readPoints(d, type, here) {
  let rawSeries = Array.isArray(d.series) ? d.series : [];
  if (Array.isArray(d.points)) {
    const first = rawSeries[0] && typeof rawSeries[0] === "object" ? rawSeries[0] : {};
    if (!Array.isArray(first.points)) rawSeries = [{ ...first, points: d.points }, ...rawSeries.slice(1)];
  }
  if (!rawSeries.length) {
    return here.drop(type === "scatter" ? "scatter needs series with points" : "waterfall needs series with points");
  }
  const series = keepFirst(rawSeries, maxSeries(type), here, `${type} series`).map((s, k) => type === "scatter" ? readScatterSeries(s, k, here) : readWaterfallSeries(s, here));
  if (type === "scatter") {
    if (!scatterPoints(series).length) return here.drop("scatter needs a point with a number on both scales");
    return specOf(d, type, [], series, d.unit);
  }
  const points = series[0].points ?? [];
  if (waterfallBars(points).every((bar) => bar === null)) return here.drop("waterfall needs a point with a value or a total");
  const x = points.map((p, i) => p.label ?? (p.total ? `Total ${i + 1}` : `Step ${i + 1}`));
  return specOf(d, type, x, series, d.unit);
}
function readGauge(d, here) {
  const rawSeries = Array.isArray(d.series) ? d.series : [];
  const first = rawSeries[0] && typeof rawSeries[0] === "object" ? rawSeries[0] : null;
  const data = first && Array.isArray(first.data) ? first.data : null;
  const value = data ? data.map((v) => num(v)).find((v) => v !== null) ?? null : null;
  if (value === null) return here.drop("a gauge needs one number");
  const spec = specOf(d, "gauge", [], [{ data: [value] }], d.unit);
  readScale(d, spec);
  return spec;
}
function readBox(d, here) {
  const rawSeries = Array.isArray(d.series) ? d.series : [];
  const labels2 = Array.isArray(d.x) ? d.x.map(String) : [];
  const groups = rawSeries.filter((s) => s && Array.isArray(s.data)).map((s, k) => ({
    name: typeof s.name === "string" ? s.name : void 0,
    data: s.data.map((v) => num(v)).filter((v) => v !== null),
    label: labels2[k]
  })).filter((g) => g.data.length).slice(0, maxSeries("box"));
  if (!groups.length) return here.drop("a box plot needs a group with numbers");
  return specOf(
    d,
    "box",
    groups.map((g, k) => g.label ?? g.name ?? `Group ${k + 1}`),
    groups.map((g) => ({ name: g.name, data: g.data })),
    d.unit
  );
}
function readTreemap(d, here) {
  const x = Array.isArray(d.x) ? d.x.map(String) : [];
  if (!x.length) return here.drop("a treemap needs x labels");
  const rawSeries = Array.isArray(d.series) ? d.series : [];
  const first = rawSeries.find((s) => s && Array.isArray(s.data));
  let weights = x.map((_, i) => num(first?.data?.[i]));
  let change = Array.isArray(d.change) ? x.map((_, i) => num(d.change[i])) : null;
  if (change && !change.some((v) => v !== null)) change = null;
  const named = String(d.kind ?? "").toLowerCase().replace(/[\s_-]/g, "") === "heatmap";
  if (!change && named && weights.some((v) => v !== null && v < 0)) {
    change = weights;
    weights = null;
  }
  let sizeBy;
  if (change && !(weights && weights.some((v) => v !== null && v > 0))) {
    weights = change.map((v) => v === null ? null : Math.abs(v));
    sizeBy = "move";
  }
  if (!weights || !weights.some((v) => v !== null && v > 0)) return here.drop("a treemap needs a positive size or a change");
  const spec = specOf(d, "treemap", x, [{ name: typeof first?.name === "string" ? first.name : void 0, data: weights }], d.unit);
  if (change) {
    spec.change = change;
    spec.changeUnit = typeof d.changeUnit === "string" ? d.changeUnit : sizeBy && typeof d.unit === "string" ? d.unit : "%";
    if (sizeBy) spec.sizeBy = sizeBy;
  }
  return spec;
}
function readNames(d, spec) {
  if (!Array.isArray(d.labels)) return;
  const names = spec.x.map((_, i) => caption(d.labels[i], 40) ?? "");
  if (names.some(Boolean)) spec.labels = names;
}
function wrap(spec) {
  return spec ? { type: "chart", spec } : null;
}
function readScale(d, spec) {
  for (const key of ["min", "max", "target"]) {
    const value = num(d[key]);
    if (value !== null) spec[key] = value;
  }
  if (Array.isArray(d.bands)) {
    const bands = d.bands.map((b) => num(b)).filter((b) => b !== null);
    if (bands.length) spec.bands = bands;
  }
}
function specOf(d, type, x, series, unit) {
  const spec = {
    type,
    title: typeof d.title === "string" ? d.title : void 0,
    x,
    series,
    unit: typeof unit === "string" ? unit : void 0,
    source: typeof d.source === "string" ? d.source : void 0
  };
  if (typeof d.figure === "boolean") spec.figure = d.figure;
  if (d.tone === "change") spec.tone = "change";
  const caveat = caption(d.caveat, 120);
  if (caveat) spec.caveat = caveat;
  if (type !== "pie" && type !== "donut") {
    const xLabel = caption(d.xLabel, 40);
    const yLabel = caption(d.yLabel, 40);
    const drawn2 = kindToDraw(spec);
    if (xLabel && drawn2 !== "hbar") spec.xLabel = xLabel;
    if (yLabel && drawn2 !== "hbar") spec.yLabel = yLabel;
    if (drawn2 === "hbar") {
      const valueLabel = xLabel ?? yLabel;
      if (valueLabel) spec.xLabel = valueLabel;
    }
  }
  if (d.stepped === true) spec.stepped = true;
  if (typeof d.height === "number" && isFinite(d.height)) spec.height = Math.round(Math.min(480, Math.max(120, d.height)));
  if (d.sortDesc === true && (type === "bar" || type === "hbar")) sortByFirstSeries(spec);
  return spec;
}
function sortByFirstSeries(spec) {
  const values = spec.series[0]?.data ?? [];
  const order = spec.x.map((_, i) => i).sort((a, b) => {
    const av = values[a] ?? null, bv = values[b] ?? null;
    if (av === null && bv === null) return a - b;
    if (av === null) return 1;
    if (bv === null) return -1;
    return bv - av || a - b;
  });
  spec.x = order.map((i) => spec.x[i]);
  spec.series = spec.series.map((s) => ({ ...s, data: order.map((i) => s.data[i] ?? null) }));
}
function readWheel(spec, d, drawnX) {
  const centre = d.center;
  if (centre && typeof centre === "object") {
    const label2 = typeof centre.label === "string" ? centre.label.trim().slice(0, 24) : "";
    const value = typeof centre.value === "string" ? centre.value.trim().slice(0, 12) : typeof centre.value === "number" && isFinite(centre.value) ? String(centre.value).slice(0, 12) : "";
    if (label2 || value) spec.center = { label: label2, value };
  }
  if (!Number.isInteger(d.highlight) || !Array.isArray(d.x)) return;
  const named = d.x[d.highlight];
  if (typeof named === "undefined") return;
  const at2 = drawnX.indexOf(String(named));
  if (at2 < 0) return;
  spec.highlight = at2;
}
function readSeries(s, k, type, chartUnit) {
  const name = typeof s.name === "string" ? s.name : void 0;
  const data = s.data.map((v) => {
    const n = num(v);
    return n !== null && type === "histogram" && n < 0 ? null : n;
  });
  const unit = typeof s.unit === "string" ? s.unit : void 0;
  const right = isOnRightScale(type, k, unit, s.axis, chartUnit);
  return { name, data, unit, right };
}
function readScatterSeries(s, k, here) {
  const raw = Array.isArray(s?.points) ? s.points : [];
  const points = keepFirst(raw, SCATTER_POINTS, here.at(`series.${k}`), "points").flatMap((p, i) => {
    const point = readScatterPoint(p, here.at(`series.${k}.points.${i}`));
    return point ? [point] : [];
  });
  return { name: typeof s?.name === "string" ? s.name : void 0, data: [], points };
}
function readScatterPoint(raw, here) {
  const x = num(raw?.x);
  if (x === null) return here.drop("a point needs a number on both scales");
  return clean({ x, y: num(raw?.y), label: str(raw?.label, 40) });
}
function readWaterfallSeries(s, here) {
  const raw = Array.isArray(s?.points) ? s.points : [];
  const points = raw.flatMap((p, i) => {
    const point = readWaterfallPoint(p, here.at(`points.${i}`));
    return point ? [point] : [];
  });
  return { name: typeof s?.name === "string" ? s.name : void 0, data: [], points };
}
function readWaterfallPoint(raw, here) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return here.drop("a point is an object with a label and a value");
  return clean({ label: str(raw.label, 40), value: num(raw.value), total: raw.total === true ? true : void 0 });
}
function readSpanSeries(s, x) {
  const points = Array.isArray(s.points) ? s.points : null;
  const usePoints = points && !Array.isArray(s.low) && !Array.isArray(s.high);
  const n = usePoints ? points.length : x.length;
  const lows = Array.isArray(s.low) ? s.low : [];
  const highs = Array.isArray(s.high) ? s.high : [];
  const nows = Array.isArray(s.now) ? s.now : [];
  const span = Array.from({ length: n }, (_, i) => {
    const p = usePoints && points[i] && typeof points[i] === "object" ? points[i] : null;
    const a = num(usePoints ? p?.low : lows[i]), b = num(usePoints ? p?.high : highs[i]);
    const now = num(usePoints ? p?.now : nows[i]);
    if (a === null || b === null) return { low: null, high: null, now };
    return a <= b ? { low: a, high: b, now } : { low: b, high: a, now };
  });
  const data = span.map((w) => w.low !== null && w.high !== null ? (w.low + w.high) / 2 : w.now);
  const name = typeof s.name === "string" ? s.name : void 0;
  const unit = typeof s.unit === "string" ? s.unit : void 0;
  return { name, data, unit, right: false, span };
}

// src/blocks/kpis/read.ts
var TREND_FEWEST = 2;
var TREND_MOST = 60;
var MAX_CHIP = 1e15;
function readKpi(item) {
  let value = num(item.value);
  if (value === null) value = str(item.value, 40) ?? null;
  const unit = typeof item.unit === "string" ? item.unit : void 0;
  const fromPrevious = "previous" in item;
  const changeUnit = readChangeUnit(item.change_unit, unit, fromPrevious);
  let change = fromPrevious ? changeFrom(item.previous, value, changeUnit) : num(item.change);
  if (change !== null && Math.abs(change) >= MAX_CHIP) change = null;
  const kpi = { label: item.label, value, unit, change, change_unit: changeUnit };
  if (kpi.unit === void 0) delete kpi.unit;
  if (kpi.change === null) delete kpi.change;
  if (item.invert_tone === true) kpi.invert_tone = true;
  const trend = readTrend(item.trend);
  if (trend) kpi.trend = trend;
  return kpi;
}
function readChangeUnit(written, unit, fromPrevious) {
  if (written === "%" || written === "pt") return written;
  return fromPrevious && unit === "%" ? "pt" : "%";
}
function changeFrom(previous, value, unit) {
  const before = num(previous);
  if (before === null || typeof value !== "number") return null;
  const moved = value - before;
  if (unit === "pt") return moved;
  return before === 0 ? null : moved / Math.abs(before) * 100;
}
function readTrend(v) {
  if (!Array.isArray(v)) return void 0;
  const slots = v.slice(-TREND_MOST).map((x) => num(x));
  const known = slots.filter((n) => n !== null).length;
  return known >= TREND_FEWEST ? slots : void 0;
}
function readKpis(raw, here) {
  if (!Array.isArray(raw.items)) return here.drop("kpis needs items");
  const items = [];
  raw.items.forEach((item, i) => {
    if (!item || typeof item.label !== "string") {
      here.at("items").at(i).drop("item has no label");
      return;
    }
    items.push(readKpi(item));
  });
  if (!items.length) return here.drop("kpis has no item with a label");
  return { type: "kpis", items: keepFirst(items, 4, here, "items") };
}
function readStat(raw, here) {
  const label2 = firstText([raw.label, raw.title], 40);
  if (!label2) return here.drop("stat needs a label");
  return { type: "stat", ...readKpi({ ...raw, label: label2 }) };
}

// src/blocks/source/read.ts
var KINDS = ["web", "file", "tool", "derived"];
var MAX_ITEMS = 32;
var ACCESSED = /^(\d{4}-\d{2}-\d{2})/;
function short(v, max) {
  if (typeof v !== "string") return void 0;
  const s = v.trim();
  return s ? s.slice(0, max) : void 0;
}
function safeUrl(v) {
  const s = short(v, 500);
  return s && /^https?:\/\/[^\s<>]+$/i.test(s) ? s : void 0;
}
function readItem(raw, here) {
  const label2 = short(raw?.label, 80);
  if (!label2) {
    here.drop("source item needs a label");
    return null;
  }
  const kind = KINDS.find((k) => k === raw?.kind);
  const accessed = ACCESSED.exec(short(raw?.accessed, 32) ?? "")?.[1];
  const item = { label: label2 };
  const url = safeUrl(raw?.url);
  const note = short(raw?.note, 160);
  if (url) item.url = url;
  if (kind) item.kind = kind;
  if (accessed) item.accessed = accessed;
  if (note) item.note = note;
  return item;
}
function readSource(raw, here) {
  const title = short(raw.title, 80);
  if (Array.isArray(raw.items)) {
    const items = raw.items.map((item, i) => readItem(item, here.at("items").at(i)));
    const kept = items.filter((item) => item !== null).slice(0, MAX_ITEMS);
    if (raw.items.length > MAX_ITEMS) here.drop("source keeps 32 items");
    if (kept.length) return { type: "source", ...title ? { title } : {}, items: kept };
  }
  const named = [];
  if (Array.isArray(raw.sources)) {
    for (const s of raw.sources) if (s && short(s.name ?? s.title ?? s.label, 80)) named.push(s);
  }
  let text = short(raw.text, 500) ?? "";
  if (!text) text = named.map((s) => short(s.name ?? s.title ?? s.label, 80)).join(" \xB7 ");
  if (!text) return here.drop("source needs text");
  const candidates = [raw.url, ...named.map((s) => s.url)];
  const url = candidates.find((u) => typeof u === "string" && /^https?:\/\/[^\s<>]+$/i.test(u.trim()));
  return { type: "source", text, ...url ? { url: String(url).trim().slice(0, 500) } : {}, ...title ? { title } : {} };
}

// src/blocks/table/read.ts
var MAX_COLUMNS = 8;
var MAX_ROWS = 30;
var KINDS2 = ["text", "number", "currency", "percent", "date", "badge", "link", "bar", "sources"];
var OPS2 = ["sum", "avg", "min", "max", "count"];
var TONES = ["accent", "good", "warn", "neutral"];
function isObject2(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function plain(v, max) {
  if (typeof v !== "string") return void 0;
  const s = v.trim();
  return s ? s.slice(0, max) : void 0;
}
function safeUrl2(v) {
  const s = plain(v, 500);
  return s && /^https?:\/\/[^\s<>]+$/i.test(s) ? s : void 0;
}
function readSources(raw) {
  if (!Array.isArray(raw)) return [];
  const sources = [];
  for (const item of raw.slice(0, 4)) {
    const label2 = isObject2(item) ? firstText([item.label, item.name, item.title], 40) : plain(item, 40);
    if (!label2) continue;
    const source = { label: label2 };
    const url = safeUrl2(isObject2(item) ? item.url : void 0);
    if (url) source.url = url;
    sources.push(source);
  }
  return sources;
}
function readStructuredColumns(raw, here) {
  const list = Array.isArray(raw) ? raw.slice(0, MAX_COLUMNS) : [];
  const used = /* @__PURE__ */ new Set();
  const columns = list.map((item, i) => {
    if (!isObject2(item)) return { id: `c${i}`, label: plain(item, 40) ?? `Column ${i + 1}`, kind: "text" };
    const label2 = firstText([item.label, item.title, item.name], 40) ?? `Column ${i + 1}`;
    let id = plain(item.id ?? item.key, 40)?.replace(/[^A-Za-z0-9_-]+/g, "-").toLowerCase() ?? `c${i}`;
    if (used.has(id)) id = `${id}-${i}`;
    used.add(id);
    const column = { id, label: label2, kind: KINDS2.find((k) => k === item.kind) ?? "text" };
    const align2 = ["left", "right", "center"].find((a) => a === item.align);
    const tone4 = TONES.find((t) => t === item.tone);
    const max = num(item.max);
    const unit = plain(item.unit, 12);
    if (align2) column.align = align2;
    if (tone4) column.tone = tone4;
    if (max !== null && max > 0) column.max = max;
    if (unit) column.unit = unit;
    return column;
  });
  if (Array.isArray(raw) && raw.length > MAX_COLUMNS) here.drop("table keeps 8 columns");
  return columns;
}
function readStructuredCell(raw, column) {
  if (isObject2(raw)) {
    const value = num(raw.value ?? raw.number);
    const text2 = firstText([raw.text, raw.label, raw.value], 120) ?? "";
    const cell = { text: text2 };
    if (value !== null) cell.value = value;
    const url = safeUrl2(raw.url ?? raw.href);
    if (url) cell.url = url;
    const tone4 = TONES.find((t) => t === raw.tone);
    if (tone4) cell.tone = tone4;
    return cell.text || cell.value !== void 0 ? cell : null;
  }
  if (column.kind === "sources") return null;
  if (typeof raw === "number") return { text: String(raw), value: raw };
  const text = plain(raw, 120);
  if (!text) return null;
  if (column.kind === "number" || column.kind === "currency" || column.kind === "percent" || column.kind === "bar") {
    const n = Number(text.replace(/,/g, ""));
    return isFinite(n) ? { text, value: n } : null;
  }
  return { text };
}
function asColumnId(key) {
  return key.replace(/[^A-Za-z0-9_-]+/g, "-").toLowerCase();
}
function keyAt(values, column) {
  if (values[column.id] != null) return column.id;
  if (values[column.label] != null) return column.label;
  return Object.keys(values).find((key) => values[key] != null && asColumnId(key) === column.id);
}
function readAggregates(raw, columns, here) {
  if (!Array.isArray(raw)) return [];
  const aggregates = [];
  raw.slice(0, 4).forEach((item, i) => {
    const id = plain(isObject2(item) ? item.column ?? item.id : void 0, 40);
    const column = columns.find((c) => c.id === id) ?? columns[i];
    if (!column) {
      here.drop("aggregate points to an unknown column");
      return;
    }
    const op = OPS2.find((o) => o === (isObject2(item) ? item.op : void 0)) ?? "sum";
    const label2 = firstText([isObject2(item) ? item.label : void 0, column.label], 20) ?? op;
    aggregates.push({ column: column.id, op, label: label2 });
  });
  return aggregates;
}
function readStructuredTable(raw, here, caption2) {
  const typedColumns = Array.isArray(raw.columns) && raw.columns.every((column) => isObject2(column) && plain(column.id, 40));
  if (raw.interactive === true && !typedColumns) {
    return here.drop("interactive needs a column object with an id for every column");
  }
  if (raw.interactive === true) {
    const ids = raw.columns.map((column) => plain(column.id, 40));
    if (new Set(ids).size !== ids.length) return here.drop("interactive needs a different id for every column");
  }
  const columns = readStructuredColumns(raw.columns, here.at("columns"));
  if (!columns.length) return here.drop("table needs columns");
  const rawRows = Array.isArray(raw.rows) ? raw.rows : [];
  const rows = [];
  rawRows.slice(0, MAX_ROWS).forEach((row) => {
    const cells = {};
    let hasCell = false;
    const sources = readSources(isObject2(row) ? row.sources ?? row.sourceIds : void 0);
    columns.forEach((column, ci) => {
      const values = isObject2(row) && isObject2(row.cells) ? row.cells : row;
      const written = isObject2(values) ? values : null;
      const key = written ? keyAt(written, column) : void 0;
      const value = written && key !== void 0 ? written[key] : Array.isArray(values) ? values[ci] : void 0;
      if (column.kind === "sources") {
        sources.push(...readSources(Array.isArray(value) ? value : value ? [value] : []));
        return;
      }
      const cell = readStructuredCell(value, column);
      if (cell) {
        cells[column.id] = cell;
        hasCell = true;
      }
    });
    if (hasCell || sources.length) rows.push({ cells, sources });
  });
  if (rawRows.length > MAX_ROWS) here.drop("table keeps 30 rows");
  if (!rows.length) return here.drop("table needs at least one row");
  const page = num(raw.page);
  return clean({
    type: "table",
    caption: caption2,
    structured: true,
    columns,
    rows,
    filterable: raw.filterable === true,
    interactive: raw.interactive === true,
    page: page !== null && page >= 1 && page <= 10 ? Math.floor(page) : 1,
    aggregates: readAggregates(raw.aggregates, columns, here.at("aggregates"))
  });
}
function readTable(raw, here) {
  const caption2 = firstText([raw.caption, raw.title], 100);
  const structured = Array.isArray(raw.columns) && raw.columns.some(isObject2) || raw.filterable === true || raw.page !== void 0 || Array.isArray(raw.aggregates);
  if (structured) return readStructuredTable(raw, here, caption2);
  const rawRows = firstList([raw.rows, raw.data]) ?? [];
  let columns = readColumns(firstList([raw.columns, raw.headers, raw.header]));
  let rowsToRead = rawRows;
  if (!columns.length) {
    const first = rawRows[0];
    if (Array.isArray(first)) {
      columns = readColumns(first);
      rowsToRead = rawRows.slice(1);
    } else if (first && typeof first === "object") {
      columns = readColumns(Object.keys(first));
    }
  }
  if (!columns.length) return here.drop("table needs columns");
  columns = keepFirst(columns, MAX_COLUMNS, here.at("columns"), "columns");
  const rows = [];
  rowsToRead.forEach((row, i) => {
    const cells = readRow(row, columns, here.at("rows").at(i));
    if (cells) rows.push(cells);
  });
  if (!rows.length) here.drop("table has no rows");
  const kept = keepFirst(rows, MAX_ROWS, here.at("rows"), "rows");
  const highlight = readHighlight(raw.highlight, columns, kept, here.at("highlight"));
  return clean({ type: "table", columns, rows: kept, highlight, caption: caption2 });
}
function readColumns(list) {
  if (!list) return [];
  return list.map((c) => {
    if (c && typeof c === "object") return firstText([c.label, c.name, c.title], 40) ?? "";
    return textOrNumber(c, 40) ?? "";
  });
}
function readRow(row, columns, here) {
  let cells;
  if (Array.isArray(row)) {
    cells = row;
  } else if (row && typeof row === "object") {
    cells = cellsByColumnName(row, columns);
  } else {
    return here.drop("row is not a list of cells");
  }
  if (cells.length > columns.length) return here.drop(`row has ${cells.length} cells, table has ${columns.length} columns`);
  const out = cells.map(cellText);
  while (out.length < columns.length) out.push("");
  return out;
}
function cellsByColumnName(row, columns) {
  const byLowerName = new Map(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
  return columns.map((c) => byLowerName.get(c.toLowerCase()));
}
function cellText(v) {
  if (v === null) return "\u2013";
  if (v === true) return "Yes";
  if (v === false) return "No";
  return textOrNumber(v, 120) ?? "";
}
function readHighlight(v, columns, rows, here) {
  if (v === void 0 || v === null) return void 0;
  let found;
  if (num(v) !== null) {
    found = { row: v };
  } else if (typeof v === "string") {
    found = highlightByName(v, columns, rows);
  } else if (typeof v === "object") {
    if (num(v.row) !== null) found = { row: v.row };
    const column = num(v.column) ?? num(v.col);
    if (!found && column !== null) found = { column };
  }
  if (!found) {
    here.drop("highlight should be {row: n} or {column: n}");
    return void 0;
  }
  const inRange = "row" in found ? isIndex(found.row, rows.length) : isIndex(found.column, columns.length);
  if (!inRange) {
    here.drop("highlight is outside the table");
    return void 0;
  }
  return found;
}
function highlightByName(name, columns, rows) {
  const wanted = str(name)?.toLowerCase();
  const row = rows.findIndex((r) => r[0].toLowerCase() === wanted);
  if (row >= 0) return { row };
  const column = columns.findIndex((c) => c.toLowerCase() === wanted);
  if (column >= 0) return { column };
  return void 0;
}
function isIndex(n, length) {
  return Number.isInteger(n) && n >= 0 && n < length;
}

// src/blocks/widget/read.ts
var WIDGET_VERSION = 1;
var MAX_STATE = 16;
var MAX_COMPUTED = 32;
var MAX_NODES = 200;
var MAX_DEPTH2 = 8;
var MAX_REPEAT_ITEMS = 100;
var MAX_FILL_FIELDS = 8;
var NAME2 = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
var PROTO2 = /* @__PURE__ */ new Set(["__proto__", "prototype", "constructor"]);
var FORBIDDEN_KEYS = /* @__PURE__ */ new Set(["fetch", "tool", "tools", "include"]);
var INVALID_EXPR = /* @__PURE__ */ Symbol("invalid expression");
var GAPS = ["xs", "sm", "md", "lg"];
var TONES2 = ["muted", "good", "warn", "bad", "info"];
var CONTROLS = ["number", "slider", "select", "checkbox", "text"];
var EMBED_KINDS = ["stat", "bar", "chart", "table", "source"];
function isObject3(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function ident(v) {
  return typeof v === "string" && NAME2.test(v) ? v : void 0;
}
function gap(v) {
  return GAPS.includes(v) ? v : void 0;
}
function tone2(v) {
  return TONES2.includes(v) ? v : void 0;
}
function readWidget(raw, here) {
  if (!isObject3(raw)) return here.drop("widget must be an object");
  if (raw.version !== WIDGET_VERSION) return here.drop("widget version must be 1");
  const id = ident(raw.id);
  if (!id) return here.drop("widget needs an id");
  const title = firstText([raw.title], 120);
  if (!title) return here.drop("widget needs a title");
  const data = readData(raw.data, here.at("data"));
  if (!data) return null;
  const state = readState(raw.state, here.at("state"));
  if (!state) return null;
  const computed = readComputed(raw.computed, here.at("computed"));
  if (!computed) return null;
  if (!Array.isArray(raw.view)) return here.drop("widget needs a view list");
  const context = { data, state, seen: /* @__PURE__ */ new Set(), budget: { used: 0 }, depth: 1, inRepeat: false };
  const view = readNodes(raw.view, here.at("view"), context);
  return { type: "widget", version: WIDGET_VERSION, id, title, data, state, computed, view };
}
function readData(raw, here) {
  if (raw === void 0 || raw === null) return {};
  if (!isObject3(raw)) return here.drop("widget data must be an object");
  const why = forbidden(raw, 0);
  if (why) return here.drop(why);
  return raw;
}
function forbidden(value, depth) {
  if (depth > 12) return "widget data is nested too deep";
  if (Array.isArray(value)) {
    for (const item of value) {
      const why = forbidden(item, depth + 1);
      if (why) return why;
    }
    return null;
  }
  if (!isObject3(value)) return null;
  if (value.type === "include") return "widget data can't carry an include block";
  for (const [key, inner] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) return `widget data can't carry "${key}"`;
    const why = forbidden(inner, depth + 1);
    if (why) return why;
  }
  return null;
}
function readState(raw, here) {
  if (raw === void 0 || raw === null) return {};
  if (!isObject3(raw)) return here.drop("widget state must be an object");
  const names = Object.keys(raw);
  if (names.length > MAX_STATE) return here.drop(`widget state keeps ${MAX_STATE} entries`);
  const state = {};
  for (const name of names) {
    if (!NAME2.test(name) || PROTO2.has(name)) return here.at(name).drop("state name must be a letter, then letters, digits, _ or -");
    const decl = readDecl(raw[name], here.at(name));
    if (!decl) return null;
    state[name] = decl;
  }
  return state;
}
function readDecl(raw, here) {
  if (!isObject3(raw)) return here.drop("a state entry must be an object");
  const label2 = firstText([raw.label], 40);
  if (!label2) return here.drop("a state entry needs a label");
  if (raw.type === "number") {
    const initial = num(raw.initial);
    const min = num(raw.min);
    const max = num(raw.max);
    const step = num(raw.step);
    if (initial === null || min === null || max === null || step === null) return here.drop("a number needs finite initial, min, max and step");
    if (min > max) return here.drop("a number's min is above its max");
    if (initial < min || initial > max) return here.drop("a number's initial is outside min and max");
    if (step <= 0) return here.drop("a number's step must be above zero");
    return { type: "number", label: label2, initial, min, max, step };
  }
  if (raw.type === "string") {
    if (typeof raw.initial !== "string") return here.drop("a string's initial must be text");
    const maxLength = num(raw.maxLength);
    if (maxLength === null || maxLength < 1 || !Number.isInteger(maxLength)) return here.drop("a string needs a whole maxLength above zero");
    if (raw.initial.length > maxLength) return here.drop("a string's initial is longer than maxLength");
    const decl = { type: "string", label: label2, initial: raw.initial, maxLength };
    const options = readOptions(raw.options, maxLength, here);
    if (options) {
      if (!options.includes(raw.initial)) return here.drop("a string's initial must be one of the options");
      decl.options = options;
    }
    return decl;
  }
  if (raw.type === "boolean") {
    if (typeof raw.initial !== "boolean") return here.drop("a boolean's initial must be true or false");
    return { type: "boolean", label: label2, initial: raw.initial };
  }
  return here.drop('a state entry type must be "number", "string" or "boolean"');
}
function readOptions(raw, maxLength, here) {
  if (raw === void 0) return void 0;
  if (!Array.isArray(raw)) {
    here.drop("options must be a list of text");
    return void 0;
  }
  const options = [];
  for (const option of raw) {
    const text = str(option, maxLength);
    if (text === void 0) {
      here.drop("an option must be text within maxLength");
      continue;
    }
    if (!options.includes(text)) options.push(text);
  }
  if (options.length > 24) here.drop("options keeps 24 entries");
  return options.slice(0, 24);
}
function readComputed(raw, here) {
  if (raw === void 0 || raw === null) return {};
  if (!isObject3(raw)) return here.drop("widget computed must be an object");
  const names = Object.keys(raw);
  if (names.length > MAX_COMPUTED) return here.drop(`widget computed keeps ${MAX_COMPUTED} entries`);
  const computed = {};
  for (const name of names) {
    if (!NAME2.test(name) || PROTO2.has(name)) return here.at(name).drop("computed name must be a letter, then letters, digits, _ or -");
    const why = checkExpr(raw[name]);
    if (why) return here.at(name).drop(`computed "${name}": ${why}`);
    computed[name] = raw[name];
  }
  const cycle = findCycle(computed);
  if (cycle) return here.drop(`computed has a cycle through "${cycle}"`);
  return computed;
}
function findCycle(computed) {
  const state = /* @__PURE__ */ new Map();
  const walk = (name) => {
    if (state.get(name) === "done") return null;
    if (state.get(name) === "open") return name;
    state.set(name, "open");
    for (const next of computedReferences(computed[name])) {
      if (!Object.hasOwn(computed, next)) continue;
      const found = walk(next);
      if (found) return found;
    }
    state.set(name, "done");
    return null;
  };
  for (const name of Object.keys(computed)) {
    const found = walk(name);
    if (found) return found;
  }
  return null;
}
function readNodes(list, here, context) {
  const nodes = [];
  list.forEach((raw, i) => {
    const node = readNode(raw, here.at(i), context);
    if (node) nodes.push(node);
  });
  return nodes;
}
function readNode(raw, here, context) {
  if (!isObject3(raw)) return here.drop("an element must be an object");
  if (context.depth > MAX_DEPTH2) return here.drop(`widget elements nest ${MAX_DEPTH2} deep`);
  if (context.budget.used >= MAX_NODES) return here.drop(`widget keeps ${MAX_NODES} elements`);
  const id = ident(raw.id);
  if (!id) return here.drop("an element needs an id (a letter, then letters, digits, _ or -)");
  if (context.seen.has(id)) return here.drop(`element id "${id}" is used twice`);
  context.seen.add(id);
  context.budget.used += 1;
  switch (raw.kind) {
    case "stack":
    case "row":
    case "grid":
    case "surface":
      return readBox2(raw, here, context, id);
    case "text":
      return readText2(raw, here, id);
    case "number":
      return readNumber(raw, here, id);
    case "badge":
      return readBadge2(raw, here, id);
    case "divider":
      return { kind: "divider", id };
    case "image":
      return readImage2(raw, here, id);
    case "link":
      return readLink2(raw, here, id);
    case "input":
      return readInput2(raw, here, context, id);
    case "button":
      return readButton2(raw, here, context, id);
    case "when":
      return readWhen(raw, here, context, id);
    case "repeat":
      return readRepeat(raw, here, context, id);
    case "block":
      return readEmbedded(raw, here, id);
    default:
      return here.drop(`unknown element kind "${String(raw.kind)}"`);
  }
}
function readBox2(raw, here, context, id) {
  if (!Array.isArray(raw.children)) return here.drop(`${raw.kind} needs a children list`);
  const children = readNodes(raw.children, here.at("children"), { ...context, depth: context.depth + 1 });
  const box = { id, gap: gap(raw.gap), children };
  if (raw.kind === "grid") {
    const columns = num(raw.columns) ?? 2;
    if (!Number.isInteger(columns) || columns < 1 || columns > 4) return here.drop("a grid has 1 to 4 columns");
    return { kind: "grid", ...box, columns };
  }
  return { kind: raw.kind, ...box };
}
function readText2(raw, here, id) {
  const text = str(raw.text, 600);
  const expr = readExpr(raw.expr);
  if (expr === INVALID_EXPR) return here.drop("text expression is malformed");
  if (text === void 0 && expr === void 0) return here.drop("text needs text or an expression");
  return cleanNode({ kind: "text", id, text, expr, tone: tone2(raw.tone) });
}
function readNumber(raw, here, id) {
  const expr = readExpr(raw.expr);
  if (expr === INVALID_EXPR) return here.drop("number expression is malformed");
  if (expr === void 0) return here.drop("number needs an expression");
  return cleanNode({ kind: "number", id, expr, label: str(raw.label, 40), unit: str(raw.unit, 12), tone: tone2(raw.tone) });
}
function readBadge2(raw, here, id) {
  const text = str(raw.text, 40);
  const expr = readExpr(raw.expr);
  if (expr === INVALID_EXPR) return here.drop("badge expression is malformed");
  if (text === void 0 && expr === void 0) return here.drop("badge needs text or an expression");
  return cleanNode({ kind: "badge", id, text, expr, tone: tone2(raw.tone) });
}
function readImage2(raw, here, id) {
  const url = https(raw.url);
  if (!url) return here.drop("image needs a literal https url");
  const alt = str(raw.alt, 200);
  if (!alt) return here.drop("image needs alt text");
  return { kind: "image", id, url, alt };
}
function readLink2(raw, here, id) {
  const url = https(raw.url);
  if (!url) return here.drop("link needs a literal https url");
  const text = str(raw.text, 80);
  if (!text) return here.drop("link needs text");
  return { kind: "link", id, text, url };
}
function readInput2(raw, here, context, id) {
  const control = CONTROLS.includes(raw.control) ? raw.control : null;
  if (!control) return here.drop("input control must be number, slider, select, checkbox or text");
  const name = stateName(raw.state);
  if (!name || !Object.hasOwn(context.state, name)) return here.drop("input needs a declared state name");
  const decl = context.state[name];
  const expected = control === "number" || control === "slider" ? "number" : control === "checkbox" ? "boolean" : "string";
  if (decl.type !== expected) return here.drop(`a ${control} input needs a ${expected} state entry`);
  if (control === "select" && (!("options" in decl) || !decl.options?.length)) return here.drop("a select input needs options on its state entry");
  if (control === "text" && "options" in decl && decl.options?.length) return here.drop("a text input can't change a state with options");
  const label2 = str(raw.label, 40);
  if (!label2) return here.drop("input needs a visible label");
  return { kind: "input", id, control, state: name, label: label2 };
}
function readButton2(raw, here, context, id) {
  const label2 = str(raw.label, 60);
  if (!label2) return here.drop("button needs a label");
  const action = readAction(raw.action, here.at("action"), context);
  if (!action) return null;
  return { kind: "button", id, label: label2, action };
}
function readAction(raw, here, context) {
  if (!isObject3(raw)) return here.drop("button needs an action");
  if (raw.op === "reset") return { op: "reset" };
  if (raw.op === "set") {
    const name = stateName(raw.state);
    if (!name || !Object.hasOwn(context.state, name)) return here.drop("set needs a declared state name");
    const value = readExpr(raw.value);
    if (value === INVALID_EXPR) return here.drop("set value expression is malformed");
    if (value === void 0) return here.drop("set needs a value expression");
    return { op: "set", state: name, value };
  }
  if (raw.op === "fill") {
    const message = str(raw.message, 300);
    if (!message) return here.drop("fill needs a message");
    if (actsBeforeTheModel(message)) return here.drop("a fill message can't start with / @ or ! or carry @-references");
    const fields = readFillFields(raw.fields, context, here);
    if (!fields) return null;
    return { op: "fill", message, fields };
  }
  return here.drop("a button action must be set, reset or fill");
}
function readFillFields(raw, context, here) {
  if (raw === void 0) return [];
  if (!Array.isArray(raw)) return here.drop("fill fields must be a list of state names");
  const fields = [];
  for (const entry2 of raw) {
    const name = stateName(entry2);
    if (!name || !Object.hasOwn(context.state, name)) return here.drop("fill fields must name declared state entries");
    if (!fields.includes(name)) fields.push(name);
  }
  if (fields.length > MAX_FILL_FIELDS) return here.drop(`fill keeps ${MAX_FILL_FIELDS} fields`);
  return fields;
}
function readWhen(raw, here, context, id) {
  const test = readExpr(raw.test);
  if (test === INVALID_EXPR) return here.drop("when test expression is malformed");
  if (test === void 0) return here.drop("when needs a test expression");
  if (!Array.isArray(raw.then)) return here.drop("when needs a then list");
  if (raw.else !== void 0 && !Array.isArray(raw.else)) return here.drop("else must be a list");
  const branch = { ...context, depth: context.depth + 1 };
  return {
    kind: "when",
    id,
    test,
    then: readNodes(raw.then, here.at("then"), branch),
    else: Array.isArray(raw.else) ? readNodes(raw.else, here.at("else"), branch) : []
  };
}
function readRepeat(raw, here, context, id) {
  if (context.inRepeat) return here.drop("a repeat cannot nest inside another repeat");
  const items = readExpr(raw.items);
  if (items === INVALID_EXPR) return here.drop("repeat items expression is malformed");
  const path = items === void 0 ? "" : items.get;
  if (!isReference(path) || !path.startsWith("data.")) return here.drop("repeat items must reference a data list");
  const list = context.data[path.slice("data.".length)];
  if (!Array.isArray(list)) return here.drop("repeat items must reference a data list");
  const key = ident(raw.key);
  if (!key) return here.drop("repeat needs a key field name");
  if (!Array.isArray(raw.template) || !raw.template.length) return here.drop("repeat needs a template list");
  if (raw.empty !== void 0 && !Array.isArray(raw.empty)) return here.drop("repeat empty must be a list");
  if (list.length > MAX_REPEAT_ITEMS) here.drop(`repeat keeps the first ${MAX_REPEAT_ITEMS} items`);
  const shown = list.slice(0, MAX_REPEAT_ITEMS);
  if (shown.length && !itemsKeyed({ key }, shown)) return here.drop(`repeat needs a unique "${key}" on every item`);
  const branch = { ...context, depth: context.depth + 1, inRepeat: true };
  return {
    kind: "repeat",
    id,
    items,
    key,
    template: readNodes(raw.template, here.at("template"), branch),
    empty: Array.isArray(raw.empty) ? readNodes(raw.empty, here.at("empty"), branch) : []
  };
}
function repeatItems(block, node) {
  const path = node.items.get;
  const value = block.data[path.slice("data.".length)];
  return Array.isArray(value) ? value.slice(0, MAX_REPEAT_ITEMS) : [];
}
function readEmbedded(raw, here, id) {
  if (!isObject3(raw.spec)) return here.drop("block needs a spec object");
  const kind = raw.spec.type;
  if (kind === "include" || kind === "widget") return here.drop(`widget can't embed ${kind}`);
  if (!EMBED_KINDS.includes(kind)) {
    return here.drop("widget can embed stat, bar, chart, table or source");
  }
  const embed = kind;
  const bindings = readBindings(raw.bindings, embed, raw.spec, here.at("bindings"));
  if (bindings === null) return null;
  const structural = cloneJson(raw.spec);
  for (const pointer of Object.keys(bindings)) {
    writeBinding(structural, pointer.split("/").slice(1), bindingPlaceholder(embed));
  }
  if (!readEmbed(embed, structural)) return here.drop(`embedded ${embed} doesn't read`);
  return { kind: "block", id, spec: raw.spec, bindings };
}
function readBindings(raw, kind, spec, here) {
  if (raw === void 0) return {};
  if (!isObject3(raw)) return here.drop("bindings must be an object of pointer \u2192 expression");
  const bindings = {};
  for (const [pointer, expr] of Object.entries(raw)) {
    const target = bindingTarget(pointer, kind);
    if (!target) {
      here.drop(`binding "${pointer}" is not allowed on ${kind}`);
      continue;
    }
    const value = readExpr(expr);
    if (value === INVALID_EXPR) {
      here.drop(`binding "${pointer}" is not a valid expression`);
      continue;
    }
    if (value === void 0) {
      here.drop(`binding "${pointer}" needs an expression`);
      continue;
    }
    if (!target.exists(spec)) {
      here.drop(`binding "${pointer}" points outside the ${kind}`);
      continue;
    }
    bindings[pointer] = value;
  }
  return bindings;
}
function bindingPlaceholder(kind) {
  return kind === "bar" || kind === "stat" || kind === "chart" ? 0 : " ";
}
function bindingTarget(pointer, kind) {
  if (kind === "stat") return pointer === "/value" ? { exists: () => true } : null;
  if (kind === "bar") {
    if (pointer === "/value" || pointer === "/max") return { exists: () => true };
    return null;
  }
  if (kind === "chart") {
    const match = /^\/series\/(\d+)\/data\/(\d+)$/.exec(pointer);
    if (!match) return null;
    const series = Number(match[1]);
    const point = Number(match[2]);
    return {
      exists: (spec) => {
        const list = spec.series;
        if (!Array.isArray(list) || !isObject3(list[series])) return false;
        const data = list[series].data;
        return Array.isArray(data) && point < data.length;
      }
    };
  }
  if (kind === "table") {
    const match = /^\/rows\/(\d+)\/(\d+|[A-Za-z0-9_-]+)$/.exec(pointer);
    if (!match) return null;
    const row = Number(match[1]);
    const cell = match[2];
    return {
      exists: (spec) => {
        const rows = spec.rows;
        if (!Array.isArray(rows)) return false;
        const one = rows[row];
        if (Array.isArray(one)) return Number(cell) < one.length;
        return isObject3(one);
      }
    };
  }
  return null;
}
function readExpr(raw) {
  if (raw === void 0) return void 0;
  return checkExpr(raw) === null ? raw : INVALID_EXPR;
}
function stateName(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  const name = text.startsWith("state.") ? text.slice("state.".length) : text;
  return NAME2.test(name) && !PROTO2.has(name) ? name : void 0;
}
function cleanNode(node) {
  return Object.fromEntries(Object.entries(node).filter(([, value]) => value !== void 0));
}
function applyBindings(spec, bindings, scope, resolve) {
  const out = cloneJson(spec);
  const errors = [];
  for (const [pointer, expr] of Object.entries(bindings)) {
    const result = evaluate2(expr, scope, resolve);
    const segments = pointer.split("/").slice(1);
    if (result.error) {
      errors.push(`${pointer}: ${result.error}`);
      if (segments[0] !== "max") writeBinding(out, segments, null);
      continue;
    }
    const why = writeBinding(out, segments, result.value);
    if (why) errors.push(`${pointer}: ${why}`);
  }
  return { spec: out, errors };
}
function writeBinding(spec, segments, value) {
  const head = segments[0];
  if (head === "value" || head === "max") {
    if (value === null) {
      if (head !== "value") return "max needs a number";
      spec[head] = null;
      return null;
    }
    if (typeof value !== "number" || !isFinite(value)) return "not a finite number";
    if (head === "max" && value <= 0) return "max must be above zero";
    spec[head] = value;
    return null;
  }
  if (head === "series" && segments.length === 4) {
    if (value !== null && (typeof value !== "number" || !isFinite(value))) return "a chart point must be a number or null";
    const series = spec.series;
    if (!Array.isArray(series)) return "the chart has no series";
    const one = series[Number(segments[1])];
    if (!isObject3(one) || !Array.isArray(one.data)) return "the chart point is outside the series";
    one.data[Number(segments[3])] = value;
    return null;
  }
  if (head === "rows" && segments.length === 3) {
    const cell = value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
    if (!cell) return "not a table cell";
    const rows = spec.rows;
    if (!Array.isArray(rows)) return "the table has no rows";
    const row = rows[Number(segments[1])];
    if (Array.isArray(row)) {
      row[Number(segments[2])] = value;
      return null;
    }
    if (isObject3(row)) {
      const cells = isObject3(row.cells) ? row.cells : row;
      cells[segments[2]] = value;
      return null;
    }
    return "the table row is outside the table";
  }
  return "not an allowed binding target";
}
function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}
function readEmbed(kind, spec) {
  const here = new Trail();
  switch (kind) {
    case "stat":
      return readStat(spec, here);
    case "bar":
      return readBar(spec, here);
    case "chart":
      return readChart(spec, here);
    case "table":
      return readTable(spec, here);
    case "source":
      return readSource(spec, here);
  }
}
function itemKey(node, item) {
  if (!isObject3(item)) return null;
  const value = item[node.key];
  if (typeof value === "string" && value) return value;
  if (typeof value === "number" && isFinite(value)) return String(value);
  return null;
}
function itemsKeyed(node, items) {
  const keys = /* @__PURE__ */ new Set();
  for (const item of items) {
    const key = itemKey(node, item);
    if (key === null || keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}
function snapNumber(decl, value) {
  const stepped = decl.min + Math.round((value - decl.min) / decl.step) * decl.step;
  return Math.min(decl.max, Math.max(decl.min, stepped));
}
function initialState(state) {
  return Object.fromEntries(Object.entries(state).map(([name, decl]) => [name, decl.type === "number" ? snapNumber(decl, decl.initial) : decl.initial]));
}

// src/blocks/widget/Widget.tsx
import { Fragment as Fragment11, jsx as jsx37, jsxs as jsxs34 } from "react/jsx-runtime";
function Widget({ block }) {
  return /* @__PURE__ */ jsx37(WidgetState, { block }, block.id);
}
function WidgetState({ block }) {
  const { fill } = useContext7(BlockActions);
  const uid = `hb-widget-${useId3().replace(/[^A-Za-z0-9_-]/g, "")}`;
  const [values, setValues] = useState14(() => initialState(block.state));
  const computed = useMemo8(() => evaluateComputed(block.computed, { data: block.data, state: values }), [block, values]);
  const resolve = (name) => Object.hasOwn(block.computed, name) ? { value: computed.values[name], error: computed.errors[name] ?? null } : void 0;
  const context = {
    block,
    values,
    computed: computed.values,
    uid,
    resolve,
    set: (name, value) => setValues((all) => ({ ...all, [name]: value })),
    reset: () => setValues(initialState(block.state)),
    fill
  };
  return /* @__PURE__ */ jsx37("div", { className: "hb-widget", role: "group", "aria-label": block.title, children: drawNodes(block.view, context, null, []) });
}
function drawNodes(nodes, context, item, path) {
  return nodes.map((node) => /* @__PURE__ */ jsx37(Fragment10, { children: drawNode(node, context, item, path) }, `${path.join("/")}/${node.id}`));
}
function drawNode(node, context, item, path) {
  const scope = { data: context.block.data, state: context.values, computed: context.computed, item };
  const evalHere = (expr) => evaluate2(expr ?? null, scope, context.resolve);
  const here = [...path, node.id];
  switch (node.kind) {
    case "stack":
    case "row":
    case "surface":
      return /* @__PURE__ */ jsx37("div", { className: `hb-widget-${node.kind} hb-widget-gap-${node.gap ?? "md"}`, children: drawNodes(node.children, context, item, here) });
    case "grid":
      return /* @__PURE__ */ jsx37("div", { className: `hb-widget-grid hb-widget-grid-${node.columns} hb-widget-gap-${node.gap ?? "md"}`, children: drawNodes(node.children, context, item, here) });
    case "text": {
      const result = node.text !== void 0 ? { value: node.text, error: null } : evalHere(node.expr);
      return /* @__PURE__ */ jsxs34("div", { className: `hb-widget-text hb-widget-tone-${node.tone ?? "plain"}`, children: [
        /* @__PURE__ */ jsx37(InlineText, { text: shownText(result.value) }),
        result.error && /* @__PURE__ */ jsxs34("span", { className: "hb-widget-note", role: "note", children: [
          " ",
          result.error
        ] })
      ] });
    }
    case "number": {
      const result = evalHere(node.expr);
      return /* @__PURE__ */ jsxs34("div", { className: `hb-widget-figure hb-widget-tone-${node.tone ?? "plain"}`, children: [
        node.label && /* @__PURE__ */ jsx37("div", { className: "hb-widget-figure-label", children: node.label }),
        /* @__PURE__ */ jsx37("div", { className: "hb-widget-figure-value", children: result.error ? "unavailable" : typeof result.value === "number" ? formatWithUnit(result.value, node.unit) : shownText(result.value) }),
        result.error && /* @__PURE__ */ jsx37("div", { className: "hb-widget-note", role: "note", children: result.error })
      ] });
    }
    case "badge": {
      const result = node.text !== void 0 ? { value: node.text, error: null } : evalHere(node.expr);
      return /* @__PURE__ */ jsxs34("div", { className: "hb-widget-badge", children: [
        /* @__PURE__ */ jsx37("span", { className: `hb-chip ${chipClass(node.tone)}`, children: shownText(result.value) }),
        result.error && /* @__PURE__ */ jsxs34("span", { className: "hb-widget-note", role: "note", children: [
          " ",
          result.error
        ] })
      ] });
    }
    case "divider":
      return /* @__PURE__ */ jsx37("div", { className: "hb-divider", role: "separator" });
    case "image":
      return /* @__PURE__ */ jsx37("figure", { className: "hb-image", children: /* @__PURE__ */ jsx37("img", { src: node.url, alt: node.alt, loading: "lazy", referrerPolicy: "no-referrer" }) });
    case "link":
      return /* @__PURE__ */ jsx37(LinkLine, { type: "link", text: node.text, url: node.url });
    case "input":
      return drawInput(node.state, node.control, node.label, context, here);
    case "button":
      return /* @__PURE__ */ jsx37("div", { className: "hb-widget-button", children: /* @__PURE__ */ jsx37("button", { type: "button", className: "hb-pill", onClick: () => runAction(node.action, context, item, scope), children: node.label }) });
    case "when": {
      const result = evalHere(node.test);
      const branch = result.value === true ? node.then : result.value === false ? node.else : [];
      return /* @__PURE__ */ jsxs34(Fragment11, { children: [
        drawNodes(branch, context, item, here),
        result.error && /* @__PURE__ */ jsx37("div", { className: "hb-widget-note", role: "note", children: result.error })
      ] });
    }
    case "repeat": {
      const items = repeatItems(context.block, node);
      if (!items.length) return /* @__PURE__ */ jsx37(Fragment11, { children: drawNodes(node.empty, context, item, here) });
      return /* @__PURE__ */ jsx37("div", { className: "hb-widget-repeat", children: items.map((entry2, i) => {
        const key = itemKey(node, entry2) ?? String(i);
        const next = entry2 !== null && typeof entry2 === "object" && !Array.isArray(entry2) ? entry2 : null;
        return /* @__PURE__ */ jsx37(Fragment10, { children: drawNodes(node.template, context, next, [...here, key]) }, key);
      }) });
    }
    case "block":
      return /* @__PURE__ */ jsx37(Embedded, { spec: node.spec, bindings: node.bindings, scope, resolve: context.resolve });
  }
}
function drawInput(name, control, label2, context, here) {
  const decl = context.block.state[name];
  const id = `${context.uid}-${here.join("-")}`;
  const value = context.values[name];
  if (!decl) return null;
  if (control === "checkbox" && decl.type === "boolean") {
    return /* @__PURE__ */ jsxs34("label", { className: "hb-widget-field hb-widget-check", htmlFor: id, children: [
      /* @__PURE__ */ jsx37("input", { id, type: "checkbox", checked: value === true, onChange: (e) => context.set(name, e.target.checked) }),
      /* @__PURE__ */ jsx37("span", { className: "hb-widget-label", children: label2 })
    ] });
  }
  if (decl.type === "number" && (control === "number" || control === "slider")) {
    const current = snapNumber(decl, typeof value === "number" ? value : decl.initial);
    return /* @__PURE__ */ jsxs34("label", { className: "hb-widget-field", htmlFor: id, children: [
      /* @__PURE__ */ jsxs34("span", { className: "hb-widget-field-head", children: [
        /* @__PURE__ */ jsx37("span", { className: "hb-widget-label", children: label2 }),
        /* @__PURE__ */ jsx37("span", { className: "hb-widget-value", children: formatNumber(current) })
      ] }),
      /* @__PURE__ */ jsx37(
        "input",
        {
          id,
          className: control === "slider" ? "hb-range" : "hb-input",
          type: control === "slider" ? "range" : "number",
          min: decl.min,
          max: decl.max,
          step: decl.step,
          value: current,
          onChange: (e) => {
            const next = Number(e.target.value);
            if (e.target.value !== "" && isFinite(next)) context.set(name, snapNumber(decl, next));
          }
        }
      )
    ] });
  }
  if (decl.type === "string" && control === "select") {
    return /* @__PURE__ */ jsxs34("label", { className: "hb-widget-field", htmlFor: id, children: [
      /* @__PURE__ */ jsx37("span", { className: "hb-widget-label", children: label2 }),
      /* @__PURE__ */ jsx37("select", { id, className: "hb-input", value: typeof value === "string" ? value : decl.initial, onChange: (e) => context.set(name, e.target.value), children: (decl.options ?? []).map((option) => /* @__PURE__ */ jsx37("option", { value: option, children: option }, option)) })
    ] });
  }
  if (decl.type === "string") {
    return /* @__PURE__ */ jsxs34("label", { className: "hb-widget-field", htmlFor: id, children: [
      /* @__PURE__ */ jsx37("span", { className: "hb-widget-label", children: label2 }),
      /* @__PURE__ */ jsx37(
        "input",
        {
          id,
          className: "hb-input",
          type: "text",
          maxLength: decl.maxLength,
          value: typeof value === "string" ? value : decl.initial,
          onChange: (e) => context.set(name, e.target.value.slice(0, decl.maxLength))
        }
      )
    ] });
  }
  return null;
}
function typedValue(decl, value) {
  if (decl.type === "number") return typeof value === "number" && isFinite(value) ? snapNumber(decl, value) : null;
  if (decl.type === "boolean") return typeof value === "boolean" ? value : null;
  if (typeof value !== "string") return null;
  const text = value.slice(0, decl.maxLength);
  if (decl.options && !decl.options.includes(text)) return null;
  return text;
}
function runAction(action, context, item, scope) {
  if (action.op === "reset") {
    context.reset();
    return;
  }
  if (action.op === "fill") {
    context.fill(fillMessage(action, context));
    return;
  }
  const decl = context.block.state[action.state];
  if (!decl) return;
  const result = evaluate2(action.value, { ...scope, item }, context.resolve);
  if (result.error || result.value === null) return;
  const value = typedValue(decl, result.value);
  if (value !== null) context.set(action.state, value);
}
function fillMessage(action, context) {
  const lines = action.fields.map((name) => {
    const decl = context.block.state[name];
    return `${decl?.label ?? name}: ${shownText(context.values[name])}`;
  });
  return lines.length ? `${action.message}

${lines.join("\n")}` : action.message;
}
function shownText(value) {
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "true" : "false";
  return "unknown";
}
function chipClass(tone4) {
  if (tone4 === "good") return "hb-chip-good";
  if (tone4 === "warn") return "hb-chip-warn";
  if (tone4 === "bad") return "hb-widget-chip-bad";
  if (tone4 === "info") return "hb-chip-soft";
  return "hb-chip-plain";
}
function Embedded({ spec, bindings, scope, resolve }) {
  const { spec: bound2, errors } = applyBindings(spec, bindings, scope, resolve);
  const block = readEmbed(spec.type, bound2);
  return /* @__PURE__ */ jsxs34(Fragment11, { children: [
    block && drawn(block),
    errors.map((why) => /* @__PURE__ */ jsx37("div", { className: "hb-widget-note", role: "note", children: why }, why))
  ] });
}
function drawn(block) {
  switch (block.type) {
    case "stat":
      return /* @__PURE__ */ jsx37(KpiCard, { item: block });
    case "bar":
      return /* @__PURE__ */ jsx37(Bar, { ...block });
    case "chart":
      return /* @__PURE__ */ jsx37(Chart, { spec: block.spec });
    case "table":
      return /* @__PURE__ */ jsx37(Table, { ...block });
    case "source":
      return /* @__PURE__ */ jsx37(Source, { ...block });
  }
}

// src/blocks/callout/read.ts
var TONES3 = {
  info: "info",
  note: "info",
  neutral: "info",
  tip: "tip",
  success: "tip",
  good: "tip",
  idea: "tip",
  warn: "warn",
  warning: "warn",
  caution: "warn",
  danger: "warn",
  alert: "warn",
  error: "warn"
};
function readCallout(raw, here) {
  const toneWord = firstText([raw.tone, raw.variant], 20)?.toLowerCase() ?? "info";
  const tone4 = TONES3[toneWord] ?? "info";
  let title = firstText([raw.title], 80);
  let text = firstWords([raw.text, raw.body, raw.message, raw.content], 400);
  if (!text && title) {
    text = title;
    title = void 0;
  }
  if (!text) return here.drop("callout needs text");
  return clean({ type: "callout", tone: tone4, title, text });
}

// src/blocks/cards/Cards.tsx
import { useContext as useContext8 } from "react";
import { jsx as jsx38, jsxs as jsxs35 } from "react/jsx-runtime";
var STATUS_TONE = { active: "good", done: "good", parked: "warn", archived: "neutral" };
var RING_STROKE = {
  good: "var(--hb-good)",
  warn: "var(--hb-warn)",
  bad: "var(--hb-warn)",
  neutral: "var(--hb-accent)"
};
function spanFillsRow(layout) {
  return layout === 2 || layout === "auto";
}
function Cards({ items, columns, shelves }) {
  const layout = columns === 1 ? 1 : columns === 2 ? 2 : columns === 3 ? 3 : "auto";
  if (shelves && shelves.length) {
    return /* @__PURE__ */ jsx38("div", { className: "hb-cards-shelves", children: shelves.map((shelf, i) => /* @__PURE__ */ jsx38(Shelf, { shelf, layout }, i)) });
  }
  return /* @__PURE__ */ jsx38(Wall, { cards: items ?? [], layout });
}
function Wall({ cards, layout }) {
  const hero = spanFillsRow(layout) && cards.some((card) => card.span === 2);
  const grid = /* @__PURE__ */ jsx38("div", { className: hero ? `hb-cards hb-cards-${layout} hb-cards-hero` : `hb-cards hb-cards-${layout}`, children: cards.map((card, i) => /* @__PURE__ */ jsx38(Card2, { card, layout }, i)) });
  return layout === 3 || hero ? /* @__PURE__ */ jsx38("div", { className: "hb-cards-frame", children: grid }) : grid;
}
function Shelf({ shelf, layout }) {
  return /* @__PURE__ */ jsxs35("section", { className: "hb-card-shelf", "aria-label": shelf.label, children: [
    /* @__PURE__ */ jsx38("h4", { className: "hb-card-shelf-label", children: shelf.label }),
    /* @__PURE__ */ jsx38(Wall, { cards: shelf.items, layout })
  ] });
}
function Card2({ card, layout }) {
  const { send } = useContext8(BlockActions);
  const band = card.ring || card.metrics && card.metrics.length;
  const action = card.action;
  const secondary = card.secondary;
  const wide = card.span === 2 && spanFillsRow(layout);
  return /* @__PURE__ */ jsxs35("article", { className: wide ? "hb-card hb-card-wide" : "hb-card", "aria-label": cardLabel(card), children: [
    /* @__PURE__ */ jsxs35("header", { className: "hb-card-head", children: [
      /* @__PURE__ */ jsx38("div", { className: "hb-card-titles", children: /* @__PURE__ */ jsx38("h3", { className: "hb-card-title", children: card.title }) }),
      card.status && /* @__PURE__ */ jsx38("span", { className: `hb-card-chip hb-tone-${STATUS_TONE[card.status] ?? "neutral"}`, children: card.status }),
      card.tags && card.tags.length > 0 && /* @__PURE__ */ jsx38("ul", { className: "hb-card-tags", "aria-label": "tags", children: card.tags.map((tag, i) => /* @__PURE__ */ jsx38("li", { className: "hb-card-tag", children: tag }, i)) })
    ] }),
    band && /* @__PURE__ */ jsxs35("div", { className: "hb-card-band", children: [
      card.ring && /* @__PURE__ */ jsx38(Ring, { ring: card.ring }),
      card.metrics && card.metrics.length > 0 && /* @__PURE__ */ jsx38("dl", { className: "hb-card-metrics", children: card.metrics.map((m, i) => /* @__PURE__ */ jsxs35("div", { className: "hb-card-metric", children: [
        /* @__PURE__ */ jsx38("dt", { children: m.label }),
        /* @__PURE__ */ jsxs35("dd", { className: isUnknownWord(m.value) ? "hb-tone-neutral" : `hb-tone-${m.tone ?? "neutral"}`, children: [
          /* @__PURE__ */ jsx38("span", { className: "hb-card-value", children: m.value }),
          m.trend && m.trend.length > 1 && /* @__PURE__ */ jsx38(Sparkline2, { values: m.trend })
        ] })
      ] }, i)) })
    ] }),
    /* @__PURE__ */ jsx38(Facts, { card }),
    /* @__PURE__ */ jsx38(NeedsLine, { card }),
    (card.freshness || card.stale || action || secondary) && /* @__PURE__ */ jsxs35("footer", { className: "hb-card-foot", children: [
      /* @__PURE__ */ jsx38("span", { className: card.stale ? "hb-card-fresh hb-card-fresh-dim" : "hb-card-fresh", children: card.freshness ?? "" }),
      card.stale && /* @__PURE__ */ jsx38("span", { className: "hb-card-stale", children: "stale" }),
      (action || secondary) && /* @__PURE__ */ jsxs35("span", { className: "hb-card-acts", children: [
        action && (action.run ? /* @__PURE__ */ jsx38("button", { type: "button", className: "hb-card-action", onClick: () => send(action.run), children: action.label }) : action.url ? /* @__PURE__ */ jsx38("a", { className: "hb-card-action", href: action.url, target: "_blank", rel: "noreferrer", children: action.label }) : null),
        secondary && (secondary.run ? /* @__PURE__ */ jsx38("button", { type: "button", className: "hb-card-secondary", onClick: () => send(secondary.run), children: secondary.label }) : secondary.url ? /* @__PURE__ */ jsx38("a", { className: "hb-card-secondary", href: secondary.url, target: "_blank", rel: "noreferrer", children: secondary.label }) : null)
      ] })
    ] })
  ] });
}
function Facts({ card }) {
  const rows = [
    ["owner", card.owner],
    ["milestone", card.milestone],
    ["trend", card.trend],
    ["budget", card.budget],
    ["ARR", card.arr]
  ];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return /* @__PURE__ */ jsx38("dl", { className: "hb-card-facts", children: shown.map(([k, v]) => /* @__PURE__ */ jsxs35("div", { children: [
    /* @__PURE__ */ jsx38("dt", { children: k }),
    /* @__PURE__ */ jsx38("dd", { className: k === "trend" ? trendTone(v) : void 0, children: v })
  ] }, k)) });
}
function trendTone(v) {
  const t = v.trim();
  const down = t.startsWith("-") || /down|▼|↓/i.test(t);
  const up = t.startsWith("+") || /up|▲|↑/i.test(t);
  return `hb-tone-${down ? "bad" : up ? "good" : "neutral"}`;
}
function NeedsLine({ card }) {
  if (card.needs?.text) {
    return /* @__PURE__ */ jsxs35("p", { className: `hb-card-needs hb-tone-${card.needs.tone ?? "warn"}`, children: [
      /* @__PURE__ */ jsx38("span", { className: "hb-card-dot" }),
      card.needs.text
    ] });
  }
  if (!cardIsUnknown(card)) return null;
  return /* @__PURE__ */ jsxs35("p", { className: "hb-card-needs hb-tone-neutral", children: [
    /* @__PURE__ */ jsx38("span", { className: "hb-card-dot" }),
    "unknown"
  ] });
}
var RING_BOX = { sm: 52, md: 64 };
function Ring({ ring }) {
  const r = 16;
  const circumference = 2 * Math.PI * r;
  const arc2 = circumference / 4 * 0.9;
  const centre = ring.label ?? (ring.at !== void 0 ? ring.stages[ring.at] : "unknown");
  const stroke = RING_STROKE[ring.tone ?? "neutral"] ?? "var(--hb-accent)";
  const small = ring.size === "sm";
  const box = RING_BOX[small ? "sm" : "md"];
  return /* @__PURE__ */ jsxs35("div", { className: small ? "hb-card-ring-wrap hb-card-ring-wrap-sm" : "hb-card-ring-wrap", children: [
    /* @__PURE__ */ jsxs35(
      "svg",
      {
        className: small ? "hb-card-ring hb-card-ring-sm" : "hb-card-ring",
        viewBox: "0 0 40 40",
        width: box,
        height: box,
        role: "img",
        "aria-label": ringLabel(ring),
        children: [
          /* @__PURE__ */ jsx38("title", { children: ringLabel(ring) }),
          ring.stages.map((_, i) => {
            const current = ring.at === i;
            return /* @__PURE__ */ jsx38(
              "circle",
              {
                cx: "20",
                cy: "20",
                r,
                fill: "none",
                stroke: current ? stroke : "var(--hb-line-strong, var(--hb-line))",
                strokeOpacity: current ? 1 : 0.55,
                strokeWidth: current ? 4.6 : 3,
                strokeLinecap: "round",
                strokeDasharray: `${arc2} ${circumference - arc2}`,
                transform: `rotate(${i * 90 - 90} 20 20)`
              },
              i
            );
          })
        ]
      }
    ),
    /* @__PURE__ */ jsx38("span", { className: "hb-card-ring-caption", title: centre, children: centre })
  ] });
}
var SPARK_W2 = 64;
var SPARK_H2 = 20;
function sparkPath2(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = 1.5;
  const span = SPARK_H2 - 2 * pad;
  const y = (v) => hi === lo ? SPARK_H2 / 2 : pad + (1 - (v - lo) / (hi - lo)) * span;
  const x = (i) => i / (values.length - 1) * SPARK_W2;
  return values.map((v, i) => `${i ? "L" : "M"}${round2(x(i))} ${round2(y(v))}`).join("");
}
function round2(n) {
  return Math.round(n * 10) / 10;
}
function Sparkline2({ values }) {
  return /* @__PURE__ */ jsx38("svg", { className: "hb-card-spark", viewBox: `0 0 ${SPARK_W2} ${SPARK_H2}`, preserveAspectRatio: "none", "aria-hidden": "true", children: /* @__PURE__ */ jsx38("path", { d: sparkPath2(values) }) });
}
function isUnknownWord(value) {
  return value.trim().toLowerCase() === "unknown";
}
function cardIsUnknown(card) {
  const metricUnknown = (card.metrics ?? []).some((m) => isUnknownWord(m.value));
  const ringUnknown = card.ring?.label ? isUnknownWord(card.ring.label) : false;
  return metricUnknown || ringUnknown;
}
function ringLabel(ring) {
  const path = `Lifecycle ${ring.stages.join(" to ")}`;
  const now = ring.at !== void 0 ? `, now ${ring.stages[ring.at]}` : "";
  const health = ring.label ? `, health ${ring.label}` : "";
  return `${path}${now}${health}`;
}
function cardLabel(card) {
  const status3 = card.status ? `, ${card.status}` : "";
  const needs = card.needs?.text ? `, needs you: ${card.needs.text}` : "";
  const tags = card.tags && card.tags.length ? `, ${card.tags.join(", ")}` : "";
  const stale = card.stale ? ", stale" : "";
  return `${card.title}${status3}${needs}${tags}${stale}`;
}

// src/blocks/cards/read.ts
var MAX_CARDS = 14;
var MAX_METRICS = 3;
var MAX_TAGS = 3;
var TAG_CHARS = 24;
var STATUSES = ["active", "parked", "done", "archived"];
var TONES4 = ["good", "warn", "bad", "neutral"];
var TREND_FEWEST2 = 2;
var TREND_MOST2 = 60;
function tone3(v) {
  if (typeof v !== "string") return void 0;
  const word = v.trim().toLowerCase();
  return TONES4.includes(word) ? word : void 0;
}
function status(v) {
  if (typeof v !== "string") return void 0;
  const word = v.trim().toLowerCase();
  return STATUSES.includes(word) ? word : void 0;
}
function ringSize(v) {
  if (typeof v !== "string") return void 0;
  const word = v.trim().toLowerCase();
  return word === "sm" ? "sm" : word === "md" ? "md" : void 0;
}
function readCards(raw, here) {
  const list = firstList([raw.items, raw.cards]);
  const read = list ? readList(list, here.at("items")) : [];
  const items = read.length ? read : void 0;
  const shelves = !items && Array.isArray(raw.shelves) ? readShelves(raw.shelves, here.at("shelves")) : void 0;
  if (!items && !shelves) return here.drop("cards needs items or shelves");
  const columns = raw.columns === 1 ? 1 : raw.columns === 2 ? 2 : raw.columns === 3 ? 3 : void 0;
  return clean({ type: "cards", columns, items, shelves });
}
function readList(list, here) {
  const items = [];
  list.forEach((item, i) => {
    const card = readCard(item);
    if (!card) {
      here.at(i).drop("card has no title");
      return;
    }
    const bad = [card.action, card.secondary].find((a) => a?.run && actsBeforeTheModel(a.run));
    if (bad) {
      here.at(i).drop(NO_SEND);
      return;
    }
    items.push(card);
  });
  return items.length ? keepFirst(items, MAX_CARDS, here, "cards") : [];
}
function readShelves(raw, here) {
  const shelves = [];
  raw.forEach((shelf, i) => {
    const label2 = shelf && typeof shelf === "object" ? str(shelf.label, 60) : void 0;
    if (!label2) {
      here.at(i).drop("shelf has no label");
      return;
    }
    const items = Array.isArray(shelf.items) ? readList(shelf.items, here.at(i).at("items")) : [];
    if (!items.length) {
      here.at(i).drop("shelf has no card with a title");
      return;
    }
    shelves.push({ label: label2, items });
  });
  return shelves.length ? shelves : void 0;
}
function readCard(item) {
  if (!item || typeof item !== "object") return null;
  const title = str(item.title, 80);
  if (!title) return null;
  return clean({
    title,
    id: str(item.id, 40),
    status: status(item.status),
    span: item.span === 1 || item.span === 2 ? item.span : void 0,
    ring: readRing(item.ring),
    metrics: readMetrics(item.metrics),
    needs: readNeeds(item.needs),
    freshness: str(item.freshness, 60),
    stale: typeof item.stale === "boolean" ? item.stale : void 0,
    tags: readTags(item.tags),
    action: readAction2(item.action),
    secondary: readAction2(item.secondary),
    owner: str(item.owner, 40),
    milestone: str(item.milestone, 60),
    trend: str(item.trend, 20),
    budget: str(item.budget, 40),
    arr: str(item.arr, 40)
  });
}
function wholeWord(v) {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : void 0;
}
function readRing(v) {
  if (!v || typeof v !== "object" || !Array.isArray(v.stages)) return void 0;
  const stages = v.stages.filter((s) => typeof s === "string" && s.trim() !== "").map((s) => s.trim()).slice(0, 4);
  if (stages.length !== 4) return void 0;
  const at2 = Number.isInteger(v.at) && v.at >= 0 && v.at <= 3 ? v.at : void 0;
  const size = ringSize(v.size);
  return clean({ stages, at: at2, label: wholeWord(v.label), tone: tone3(v.tone), size });
}
function readMetrics(v) {
  if (!Array.isArray(v)) return void 0;
  const out = [];
  for (const m of v) {
    if (!m || typeof m !== "object") continue;
    const label2 = str(m.label, 60);
    const value = str(m.value, 60) ?? (num(m.value) !== null ? String(m.value) : void 0);
    if (!label2 || value === void 0) continue;
    out.push(clean({ label: label2, value, tone: tone3(m.tone), trend: readTrend2(m.trend) }));
    if (out.length >= MAX_METRICS) break;
  }
  return out.length ? out : void 0;
}
function readTrend2(v) {
  if (!Array.isArray(v)) return void 0;
  const numbers2 = v.map(num).filter((n) => n !== null);
  return numbers2.length >= TREND_FEWEST2 ? numbers2.slice(-TREND_MOST2) : void 0;
}
function readTags(v) {
  if (!Array.isArray(v)) return void 0;
  const tags = [];
  for (const tag of v) {
    const text = str(tag, TAG_CHARS);
    if (text) tags.push(text);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags.length ? tags : void 0;
}
function readNeeds(v) {
  if (!v || typeof v !== "object") return void 0;
  const text = str(v.text, 160);
  return text ? clean({ text, tone: tone3(v.tone) }) : void 0;
}
function readAction2(v) {
  if (!v || typeof v !== "object") return void 0;
  const label2 = str(v.label, 60);
  if (!label2) return void 0;
  return clean({ label: label2, run: str(v.run, 300), url: safeLink(v.url) });
}

// src/blocks/tasks/Tasks.tsx
import { useContext as useContext9 } from "react";
import { Fragment as Fragment12, jsx as jsx39, jsxs as jsxs36 } from "react/jsx-runtime";
var GLYPH = { todo: "\u25CB", doing: "\u25D0", blocked: "\u2715", done: "\u25CF" };
var STATUS_TONE2 = { todo: "neutral", doing: "good", blocked: "bad", done: "good" };
var PRIORITY_TONE = { low: "neutral", med: "warn", high: "bad" };
function Tasks({ items, title }) {
  const { send } = useContext9(BlockActions);
  return /* @__PURE__ */ jsxs36("figure", { className: "hb-tasks", children: [
    title && /* @__PURE__ */ jsx39("figcaption", { className: "hb-chart-title", children: title }),
    /* @__PURE__ */ jsx39("ul", { className: "hb-task-list", children: items.map((task, i) => /* @__PURE__ */ jsx39(Task, { task, onRun: task.run ? () => send(task.run) : void 0 }, i)) })
  ] });
}
function Task({ task, onRun }) {
  const status3 = task.status ?? "todo";
  const body = /* @__PURE__ */ jsxs36(Fragment12, { children: [
    /* @__PURE__ */ jsx39("span", { className: `hb-task-box hb-tone-${STATUS_TONE2[status3]}`, "aria-hidden": "true", children: GLYPH[status3] }),
    /* @__PURE__ */ jsxs36("span", { className: "hb-task-text", children: [
      /* @__PURE__ */ jsx39("span", { className: `hb-task-title${status3 === "done" ? " hb-task-done" : ""}`, children: task.title }),
      (task.owner || task.due || task.priority) && /* @__PURE__ */ jsxs36("span", { className: "hb-task-meta", children: [
        task.owner && /* @__PURE__ */ jsx39("span", { className: "hb-task-owner", children: task.owner }),
        task.due && /* @__PURE__ */ jsx39("span", { className: "hb-task-due", children: task.due }),
        task.priority && /* @__PURE__ */ jsx39("span", { className: `hb-task-prio hb-tone-${PRIORITY_TONE[task.priority]}`, children: task.priority })
      ] }),
      task.note && /* @__PURE__ */ jsx39("span", { className: "hb-task-note", children: task.note })
    ] })
  ] });
  const label2 = `${task.title}, ${status3}${task.owner ? `, ${task.owner}` : ""}`;
  return /* @__PURE__ */ jsx39("li", { className: "hb-task", "aria-label": label2, children: onRun ? /* @__PURE__ */ jsx39("button", { type: "button", className: "hb-task-hit", onClick: onRun, children: body }) : /* @__PURE__ */ jsx39("div", { className: "hb-task-hit hb-task-static", children: body }) });
}

// src/blocks/tasks/read.ts
var MAX_TASKS = 40;
var STATUSES2 = ["todo", "doing", "blocked", "done"];
var PRIORITIES = ["low", "med", "high"];
function status2(v) {
  if (typeof v !== "string") return void 0;
  const w = v.trim().toLowerCase();
  return STATUSES2.includes(w) ? w : void 0;
}
function priority(v) {
  if (typeof v !== "string") return void 0;
  const w = v.trim().toLowerCase();
  return PRIORITIES.includes(w) ? w : void 0;
}
function readTasks(raw, here) {
  const list = Array.isArray(raw.items) ? raw.items : void 0;
  if (!list) return here.drop("tasks needs items");
  const items = [];
  list.forEach((item, i) => {
    const title = item && typeof item === "object" ? str(item.title, 140) : void 0;
    if (!title) {
      here.at("items").at(i).drop("task needs a title");
      return;
    }
    if (actsBeforeTheModel(item.run)) {
      here.at("items").at(i).drop(NO_SEND);
      return;
    }
    items.push(clean({
      title,
      owner: str(item.owner, 40),
      due: str(item.due, 40),
      status: status2(item.status),
      priority: priority(item.priority),
      note: str(item.note, 200),
      run: str(item.run, 300)
    }));
  });
  if (!items.length) return here.drop("tasks has no titled task");
  return clean({ type: "tasks", title: str(raw.title, 80), items: keepFirst(items, MAX_TASKS, here, "tasks") });
}

// src/blocks/result/Result.tsx
import { jsx as jsx40, jsxs as jsxs37 } from "react/jsx-runtime";
function Result2({ title, body, sources, model }) {
  return /* @__PURE__ */ jsxs37("figure", { className: "hb-result", children: [
    title && /* @__PURE__ */ jsx40("figcaption", { className: "hb-result-title", children: title }),
    /* @__PURE__ */ jsx40("p", { className: "hb-result-body", children: body }),
    sources && sources.length > 0 && /* @__PURE__ */ jsx40("ul", { className: "hb-result-sources", children: sources.map((s, i) => /* @__PURE__ */ jsx40("li", { children: s.url ? /* @__PURE__ */ jsx40("a", { href: s.url, target: "_blank", rel: "noreferrer", children: s.label }) : s.label }, i)) }),
    model && /* @__PURE__ */ jsxs37("div", { className: "hb-result-model", children: [
      "by ",
      model
    ] })
  ] });
}

// src/blocks/result/read.ts
var MAX_SOURCES = 6;
function readResult(raw, here) {
  const body = str(raw.body, 2e3);
  if (!body) return here.drop("result needs body text");
  const sources = Array.isArray(raw.sources) ? raw.sources.map((s) => {
    const label2 = s && typeof s === "object" ? str(s.label, 80) : void 0;
    return label2 ? clean({ label: label2, url: https(s.url) }) : null;
  }).filter(Boolean).slice(0, MAX_SOURCES) : [];
  return clean({
    type: "result",
    title: str(raw.title, 80),
    body,
    sources: sources.length ? sources : void 0,
    model: str(raw.model, 60)
  });
}

// src/blocks/suggestions/Suggestions.tsx
import { useContext as useContext10 } from "react";
import { jsx as jsx41, jsxs as jsxs38 } from "react/jsx-runtime";
function Suggestions({ items, title }) {
  const { send } = useContext10(BlockActions);
  return /* @__PURE__ */ jsxs38("figure", { className: "hb-suggestions", children: [
    title && /* @__PURE__ */ jsx41("figcaption", { className: "hb-chart-title", children: title }),
    /* @__PURE__ */ jsx41("ul", { className: "hb-sug-list", children: items.map((s, i) => /* @__PURE__ */ jsxs38("li", { className: "hb-sug", children: [
      /* @__PURE__ */ jsx41("span", { className: "hb-sug-text", children: s.text }),
      s.reason && /* @__PURE__ */ jsx41("span", { className: "hb-sug-reason", children: s.reason }),
      (s.accept || s.skip) && /* @__PURE__ */ jsxs38("span", { className: "hb-sug-actions", children: [
        s.accept && /* @__PURE__ */ jsx41("button", { type: "button", className: "hb-sug-btn hb-sug-accept", onClick: () => send(s.accept), children: "Accept" }),
        s.skip && /* @__PURE__ */ jsx41("button", { type: "button", className: "hb-sug-btn hb-sug-skip", onClick: () => send(s.skip), children: "Skip" })
      ] })
    ] }, i)) })
  ] });
}

// src/blocks/suggestions/read.ts
var MAX_SUG = 20;
function readSuggestions(raw, here) {
  const list = Array.isArray(raw.items) ? raw.items : void 0;
  if (!list) return here.drop("suggestions needs items");
  const items = [];
  list.forEach((item, i) => {
    if (!item || typeof item !== "object") {
      here.at("items").at(i).drop("suggestion needs text");
      return;
    }
    const text = str(item.text, 200);
    if (!text) {
      here.at("items").at(i).drop("suggestion needs text");
      return;
    }
    if (actsBeforeTheModel(item.accept) || actsBeforeTheModel(item.skip)) {
      here.at("items").at(i).drop(NO_SEND);
      return;
    }
    items.push(clean({ text, reason: str(item.reason, 200), accept: str(item.accept, 300), skip: str(item.skip, 300) }));
  });
  if (!items.length) return here.drop("suggestions has no suggestion with text");
  return clean({ type: "suggestions", title: str(raw.title, 80), items: keepFirst(items, MAX_SUG, here, "suggestions") });
}

// src/blocks/checklist/Checklist.tsx
import { useId as useId4 } from "react";
import { jsx as jsx42, jsxs as jsxs39 } from "react/jsx-runtime";
var STATE_WORDS = {
  pending: void 0,
  active: "In progress",
  blocked: "Blocked",
  skipped: "Skipped"
};
function segmentName(item, on) {
  const state = on ? "done" : item.state ? STATE_WORDS[item.state]?.toLowerCase() ?? item.state : "not started";
  const sources = item.sourceIds?.length ? `, sources ${item.sourceIds.join(", ")}` : "";
  return `${item.text}, ${state}${sources}`;
}
function Checklist({ title, numbered, items, ticked, path, density }) {
  const [ticks, tap] = useSavedTicks(path, ticked, items.length);
  const uid = useId4();
  const done = ticks.length;
  const allDone = done === items.length;
  const open = items.filter((_, i) => !ticks.includes(i));
  const blocked = open.filter((item) => item.state === "blocked").length;
  const skipped = open.filter((item) => item.state === "skipped").length;
  const pointer = items.some((item) => item.state) ? pointerAt(items, ticks) : -1;
  function row(item, index) {
    const on = ticks.includes(index);
    const state = on ? void 0 : item.state;
    const word = state ? STATE_WORDS[state] : void 0;
    const labelId = `${uid}-label-${index}`;
    const wordId = word ? `${uid}-state-${index}` : void 0;
    const ownerId = item.owner ? `${uid}-owner-${index}` : void 0;
    const noteId = item.note ? `${uid}-note-${index}` : void 0;
    const sourceId = item.sourceIds?.length ? `${uid}-source-${index}` : void 0;
    const describedBy = [wordId, ownerId, noteId, sourceId].filter(Boolean).join(" ") || void 0;
    const classes = ["hb-check", on ? "hb-check-on" : state ? `hb-check-${state}` : "", pointer === index ? "hb-check-pointer" : ""];
    return /* @__PURE__ */ jsx42("div", { className: "hb-checklist-row", children: /* @__PURE__ */ jsxs39(
      "button",
      {
        type: "button",
        role: "checkbox",
        "aria-checked": on,
        "aria-current": pointer === index ? "step" : void 0,
        "aria-labelledby": labelId,
        "aria-describedby": describedBy,
        onClick: () => tap(index),
        className: classes.join(" ").trim(),
        children: [
          /* @__PURE__ */ jsx42("span", { className: "hb-check-mark", children: on ? /* @__PURE__ */ jsx42(Icon, { name: "check", size: 13, stroke: 3 }) : numbered ? index + 1 : null }),
          /* @__PURE__ */ jsxs39("span", { className: "hb-check-text", children: [
            /* @__PURE__ */ jsxs39("span", { className: "hb-check-line", children: [
              /* @__PURE__ */ jsx42("span", { className: "hb-check-label", id: labelId, children: /* @__PURE__ */ jsx42(InlineText, { text: item.text }) }),
              word && /* @__PURE__ */ jsx42("span", { className: "hb-check-state", id: wordId, children: word }),
              item.owner && /* @__PURE__ */ jsx42("span", { className: "hb-check-owner", id: ownerId, children: item.owner })
            ] }),
            item.note && /* @__PURE__ */ jsx42("span", { className: "hb-check-note", id: noteId, children: item.note }),
            item.sourceIds?.length && /* @__PURE__ */ jsxs39("span", { className: "hb-check-source", id: sourceId, children: [
              "sources ",
              item.sourceIds.join(", ")
            ] })
          ] })
        ]
      }
    ) }, index);
  }
  return /* @__PURE__ */ jsxs39("div", { className: "hb-card hb-checklist", children: [
    /* @__PURE__ */ jsxs39("div", { className: "hb-checklist-head", children: [
      title && /* @__PURE__ */ jsx42("span", { className: "hb-card-title", children: /* @__PURE__ */ jsx42(InlineText, { text: title }) }),
      /* @__PURE__ */ jsx42("span", { className: allDone ? "hb-checklist-count hb-checklist-count-done" : "hb-checklist-count", "aria-live": "polite", children: countText(done, items.length, blocked, skipped) })
    ] }),
    /* @__PURE__ */ jsx42("div", { className: "hb-checklist-track", "aria-hidden": "true", children: /* @__PURE__ */ jsx42("span", { className: "hb-checklist-fill", style: { transform: `scaleX(${done / (items.length || 1)})` } }) }),
    density === "compact" && /* @__PURE__ */ jsx42("div", { className: "hb-checklist-compact", role: "group", "aria-label": title ?? "Phases", children: items.map((item, index) => {
      const on = ticks.includes(index);
      const state = on ? void 0 : item.state;
      const classes = [
        "hb-check-seg",
        on ? "hb-check-on" : state ? `hb-check-${state}` : "",
        pointer === index ? "hb-check-pointer" : ""
      ];
      return /* @__PURE__ */ jsx42(
        "button",
        {
          type: "button",
          role: "checkbox",
          "aria-checked": on,
          "aria-current": pointer === index ? "step" : void 0,
          "aria-label": segmentName(item, on),
          title: segmentName(item, on),
          onClick: () => tap(index),
          className: classes.join(" ").trim(),
          children: /* @__PURE__ */ jsx42("span", { className: "hb-sr", children: segmentName(item, on) })
        },
        index
      );
    }) }),
    density !== "compact" && segmentsOf(items).map(
      (segment, si) => segment.label ? /* @__PURE__ */ jsxs39("div", { className: "hb-checklist-group", role: "group", "aria-labelledby": `${uid}-group-${si}`, children: [
        /* @__PURE__ */ jsx42("div", { className: "hb-checklist-group-label", id: `${uid}-group-${si}`, children: /* @__PURE__ */ jsx42(InlineText, { text: segment.label }) }),
        segment.rows.map(({ item, index }) => row(item, index))
      ] }, si) : /* @__PURE__ */ jsx42("div", { className: "hb-checklist-plain", children: segment.rows.map(({ item, index }) => row(item, index)) }, si)
    )
  ] });
}
function countText(done, total, blocked, skipped) {
  const head = done === total ? "All done" : `${done} of ${total} done`;
  const beside = [blocked ? `${blocked} blocked` : "", skipped ? `${skipped} skipped` : ""].filter(Boolean);
  return beside.length ? `${head}, ${beside.join(", ")}` : head;
}
function pointerAt(items, ticks) {
  const open = (i) => !ticks.includes(i);
  const active = items.findIndex((item, i) => item.state === "active" && open(i));
  if (active >= 0) return active;
  return items.findIndex((item, i) => item.state === "pending" && open(i));
}
function segmentsOf(items) {
  const segments = [];
  items.forEach((item, index) => {
    const last = segments[segments.length - 1];
    const row = { item, index };
    if (item.group) {
      if (last?.label === item.group) last.rows.push(row);
      else segments.push({ label: item.group, rows: [row] });
    } else if (last && !last.label) last.rows.push(row);
    else segments.push({ rows: [row] });
  });
  return segments;
}
function useSavedTicks(path, ticked, count2) {
  const [ticks, setTicks] = useStoredValue({
    path,
    door: "always",
    initial: () => ticked,
    revive: (saved) => readTicks(saved, count2),
    stored: (value) => value
  });
  return [ticks, (i) => setTicks(toggleTick(ticks, i))];
}

// src/blocks/checklist/read.ts
var STATE_RULE = "item state is pending, active, done, blocked or skipped";
var STATE_ALIASES = {
  pending: "pending",
  todo: "pending",
  "to do": "pending",
  active: "active",
  "in progress": "active",
  doing: "active",
  done: "done",
  complete: "done",
  completed: "done",
  blocked: "blocked",
  skipped: "skipped"
};
var MAX_ITEMS2 = 40;
function readChecklist(raw, here) {
  const found = collectItems(raw, here);
  if (!found.length) return here.drop("checklist has no item with text");
  const kept = keepFirst(found, MAX_ITEMS2, here, "items");
  const items = [];
  const ticked = [];
  kept.forEach((item, i) => {
    items.push(clean({
      text: item.text,
      group: item.group,
      id: item.id,
      state: item.state,
      owner: item.owner,
      note: item.note,
      sourceIds: item.sourceIds
    }));
    if (item.done) ticked.push(i);
  });
  const numbered = raw.numbered === true || raw.ordered === true;
  const title = firstText([raw.title, raw.label], 80);
  const density = readDensity(raw.density);
  return clean({ type: "checklist", title, numbered, items, ticked, path: here.path, density });
}
function collectItems(raw, here) {
  const found = [];
  const flat = firstList([raw.items, raw.tasks, raw.steps]);
  flat?.forEach((item, i) => {
    const read = readItem2(item, void 0, here.at("items").at(i));
    if (read) found.push(read);
    else here.at("items").at(i).drop("item has no text");
  });
  const groups = firstList([raw.groups, raw.sections]) ?? [];
  groups.forEach((g, gi) => {
    const label2 = firstText([g?.label, g?.title, g?.name], 60);
    const list = firstList([g?.items, g?.tasks]) ?? [];
    list.forEach((item, i) => {
      const read = readItem2(item, label2, here.at("groups").at(gi).at("items").at(i));
      if (read) found.push(read);
      else here.at("groups").at(gi).at("items").at(i).drop("item has no text");
    });
  });
  return found;
}
function readItem2(item, groupLabel, here) {
  if (typeof item === "string") {
    const text2 = firstText([item], 160);
    if (!text2) return null;
    return { text: text2, group: groupLabel, done: false };
  }
  if (!item || typeof item !== "object") return null;
  const text = firstText([item.text, item.title, item.label, item.name], 160);
  if (!text) return null;
  const group = firstText([item.group, item.section, item.category], 60) ?? groupLabel;
  const id = typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 40) : void 0;
  const state = readState2(item.state, here);
  return {
    text,
    group,
    id,
    done: item.done === true || item.checked === true || state === "done",
    state: state === "done" ? void 0 : state,
    owner: firstText([item.owner], 40),
    note: firstText([item.note], 120),
    sourceIds: readSourceIds(item.sourceIds ?? item.sources, here)
  };
}
function readSourceIds(raw, here) {
  if (!Array.isArray(raw)) return void 0;
  const ids = raw.map((id) => typeof id === "string" && id.trim() ? id.trim().slice(0, 40) : void 0).filter((id) => id !== void 0).slice(0, 4);
  if (raw.length > 4) here.drop("item keeps 4 source ids");
  return ids.length ? ids : void 0;
}
function readDensity(raw) {
  return typeof raw === "string" && raw.trim().toLowerCase() === "compact" ? "compact" : void 0;
}
function readState2(raw, here) {
  if (raw === void 0 || raw === null) return void 0;
  if (typeof raw === "string") {
    const found = STATE_ALIASES[raw.trim().toLowerCase()];
    if (found) return found;
  }
  here.drop(STATE_RULE);
  return void 0;
}

// src/blocks/flip/Flip.tsx
import { useState as useState15 } from "react";

// src/blocks/flip/columns.ts
function flipColumns(cards) {
  if (cards <= 4) return Math.max(1, cards);
  const lastRow = (cols) => cards % cols || cols;
  return lastRow(3) / 3 > lastRow(4) / 4 ? 3 : 4;
}

// src/blocks/flip/Flip.tsx
import { jsx as jsx43, jsxs as jsxs40 } from "react/jsx-runtime";
function Flip({ title, cards }) {
  const [turned, setTurned] = useState15(() => cards.map(() => false));
  const toggle = (i) => setTurned((was) => was.map((t, k) => k === i ? !t : t));
  const tall = cards.some((c) => c.image);
  return /* @__PURE__ */ jsxs40("div", { className: "hb-flip", children: [
    title && /* @__PURE__ */ jsx43("div", { className: "hb-card-title", children: title }),
    /* @__PURE__ */ jsx43(
      "div",
      {
        className: tall ? "hb-flip-grid hb-flip-tall" : "hb-flip-grid",
        style: { "--hb-flip-cols": flipColumns(cards.length) },
        children: cards.map((c, i) => /* @__PURE__ */ jsx43(Card3, { card: c, place: `${i + 1} of ${cards.length}`, turned: turned[i] === true, onTurn: () => toggle(i) }, i))
      }
    )
  ] });
}
function Card3({ card, place: place2, turned, onTurn }) {
  const [photoFailed, setPhotoFailed] = useState15(false);
  const photo = card.image && !photoFailed ? card.image : void 0;
  const label2 = turned ? `${card.front}: ${card.back}` : `${card.front}, tap to see the answer`;
  return /* @__PURE__ */ jsx43("button", { type: "button", className: "hb-flip-card", onClick: onTurn, "aria-pressed": turned, "aria-label": label2, children: /* @__PURE__ */ jsxs40("span", { className: turned ? "hb-flip-inner hb-flip-turned" : "hb-flip-inner", children: [
    /* @__PURE__ */ jsxs40("span", { className: "hb-flip-face hb-flip-front", children: [
      /* @__PURE__ */ jsx43("span", { className: "hb-flip-label", children: place2 }),
      /* @__PURE__ */ jsx43("span", { className: "hb-flip-question", children: /* @__PURE__ */ jsx43(InlineText, { text: card.front }) }),
      /* @__PURE__ */ jsxs40("span", { className: "hb-flip-foot", children: [
        /* @__PURE__ */ jsx43("span", { children: "Tap to turn" }),
        /* @__PURE__ */ jsx43("span", { "aria-hidden": "true", children: "\u21BB" })
      ] })
    ] }),
    /* @__PURE__ */ jsxs40("span", { className: "hb-flip-face hb-flip-back", children: [
      photo && /* @__PURE__ */ jsx43("img", { src: photo, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onError: () => setPhotoFailed(true) }),
      /* @__PURE__ */ jsx43("span", { className: "hb-flip-label", children: "Answer" }),
      /* @__PURE__ */ jsx43("span", { className: "hb-flip-answer", children: /* @__PURE__ */ jsx43(InlineText, { text: card.back }) })
    ] })
  ] }) });
}

// src/blocks/flip/read.ts
var FRONT_MAX = 140;
var BACK_MAX = 260;
function readFlip(raw, here) {
  const rawCards = Array.isArray(raw.cards) ? raw.cards : [];
  const cards = [];
  rawCards.forEach((c, i) => {
    const front = firstWords([c?.front, c?.question], FRONT_MAX);
    const back = firstWords([c?.back, c?.answer], BACK_MAX);
    if (!front || !back) {
      here.at("cards").at(i).drop("card needs a front and a back");
      return;
    }
    cards.push(clean({ front, back, image: https(c.image) }));
  });
  if (!cards.length) return here.drop("flip has no cards");
  return clean({ type: "flip", title: str(raw.title, 60), cards: keepFirst(cards, 12, here, "cards") });
}

// src/blocks/flow/Flow.tsx
import { Fragment as Fragment13, useId as useId5, useLayoutEffect as useLayoutEffect3, useMemo as useMemo9, useRef as useRef11, useState as useState16 } from "react";

// src/lib/motion.ts
function lessMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// src/blocks/flow/packet.ts
function packetPath(a, b, backward) {
  const across = b.left >= a.right - 1 || a.left >= b.right - 1;
  const middle = (e) => ({ x: (e.left + e.right) / 2, y: (e.top + e.bottom) / 2 });
  if (!backward) {
    return across ? [{ x: a.right, y: middle(a).y }, { x: b.left, y: middle(a).y }] : [{ x: middle(a).x, y: a.bottom }, { x: middle(b).x, y: b.top }];
  }
  if (across) {
    const start2 = { x: middle(a).x, y: a.top };
    const end2 = { x: middle(b).x, y: b.top };
    return arc(start2, { x: (start2.x + end2.x) / 2, y: Math.min(a.top, b.top) - 40 }, end2);
  }
  const start = { x: a.right, y: middle(a).y };
  const end = { x: b.right, y: middle(b).y };
  return arc(start, { x: Math.max(a.right, b.right) + 34, y: (start.y + end.y) / 2 }, end);
}
function arc(a, control, b, count2 = 16) {
  return Array.from({ length: count2 + 1 }, (_, k) => {
    const t = k / count2;
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * control.x + t * t * b.x, y: u * u * a.y + 2 * u * t * control.y + t * t * b.y };
  });
}

// src/blocks/flow/walk.ts
function flowState(nodes, groups, steps, at2) {
  const holds = nodes.map((n) => n.holds ?? []);
  const place2 = (id) => id === void 0 ? -1 : nodes.findIndex((n) => n.id === id);
  const moving = isMoving(nodes, steps);
  let seen = /* @__PURE__ */ new Set();
  let layers = groups.map(() => 0);
  let lit;
  for (const step of steps.slice(0, at2 + 1)) {
    const i = place2(step.node);
    if (i === 0 && seen.size) {
      seen = /* @__PURE__ */ new Set();
      layers = groups.map(() => 0);
    }
    if (i >= 0) seen.add(i);
    for (const [id, chips] of Object.entries(step.holds ?? {})) {
      const k = place2(id);
      if (k >= 0) holds[k] = chips;
    }
    const g = groups.findIndex((gr) => i >= gr.from && i <= gr.to);
    if (g >= 0) {
      const most = groups[g].count ?? Infinity;
      layers[g] = Math.min(most, Math.max(1, layers[g]) + (step.tick ?? 0));
    }
    lit = i >= 0 ? i : void 0;
  }
  return { holds, seen: moving && steps.length ? seen : null, lit, layers };
}
function isMoving(nodes, steps) {
  return nodes.some((n) => n.holds) || steps.some((s) => s.holds || s.send || s.tick);
}

// src/blocks/flow/Flow.tsx
import { Fragment as Fragment14, jsx as jsx44, jsxs as jsxs41 } from "react/jsx-runtime";
var NODE_MIN = 88;
var ARROW = 24;
var FRAME = 16;
var HOLDS_MIN = 104;
var SEND_MS = 420;
var TICK_MS = 260;
var TICK_TOTAL_MS = 3e3;
var NO_STEPS = [];
function fitsAcross(nodes, groups, width, holds = false) {
  return nodes * (holds ? HOLDS_MIN : NODE_MIN) + (nodes - 1) * ARROW + groups * FRAME <= width;
}
function pieces(count2, groups) {
  const out = [];
  for (let i = 0; i < count2; i++) {
    const group = groups.find((g) => g.from === i);
    if (group) {
      out.push({ start: i, end: group.to, group });
      i = group.to;
    } else out.push({ start: i, end: i });
  }
  return out;
}
function Flow({ id, title, direction, nodes, groups = [] }) {
  const box = useRef11(null);
  const packet = useRef11(null);
  const boxes = useRef11([]);
  const width = useWidth(box);
  const [open, setOpen] = useState16(null);
  const walk = useWalk(id);
  const steps = walk?.steps ?? NO_STEPS;
  const target = useMemo9(() => flowState(nodes, groups, steps, walk?.at ?? 0), [nodes, groups, steps, walk?.at]);
  const travelling = useTravel(walk, nodes, groups, target, packet, boxes, box);
  const state = travelling ?? target;
  const moving = isMoving(nodes, steps);
  const holds = state.holds.some((h) => h.length > 0);
  const panelId = useId5();
  const down = direction === "down" || !fitsAcross(nodes.length, groups.length, width, holds);
  const shown = open === null ? void 0 : nodes[open];
  const node = (n, i, arrow) => /* @__PURE__ */ jsxs41("li", { className: "hb-flow-step", children: [
    arrow && /* @__PURE__ */ jsx44(Arrow, {}),
    /* @__PURE__ */ jsx44(
      NodeBox,
      {
        node: n,
        chips: state.holds[i],
        lit: state.lit === i,
        idle: state.seen !== null && !state.seen.has(i),
        open: open === i,
        panelId,
        boxRef: (el) => {
          boxes.current[i] = el;
        },
        onTap: () => setOpen((was) => was === i ? null : i)
      }
    )
  ] }, i);
  function onKeyDown(e) {
    if (e.key === "Escape" && open !== null) setOpen(null);
  }
  return /* @__PURE__ */ jsxs41("div", { className: "hb-card hb-flow", onKeyDown, children: [
    title && /* @__PURE__ */ jsx44("div", { className: "hb-card-title", children: title }),
    /* @__PURE__ */ jsxs41("div", { ref: box, className: "hb-flow-box", children: [
      /* @__PURE__ */ jsx44("ol", { className: `hb-flow-chain ${down ? "hb-flow-down" : "hb-flow-right"}`, children: pieces(nodes.length, groups).map(({ start, end, group }) => group ? /* @__PURE__ */ jsxs41("li", { className: "hb-flow-step", style: { flexGrow: end - start + 1 }, children: [
        start > 0 && /* @__PURE__ */ jsx44(Arrow, {}),
        /* @__PURE__ */ jsxs41("div", { className: "hb-flow-group", children: [
          /* @__PURE__ */ jsxs41("div", { className: "hb-flow-group-head", children: [
            /* @__PURE__ */ jsx44("span", { className: "hb-flow-group-label", children: group.label }),
            group.count !== void 0 && /* @__PURE__ */ jsx44(Counter, { layer: state.layers[groups.indexOf(group)], count: group.count })
          ] }),
          /* @__PURE__ */ jsx44("ol", { className: "hb-flow-chain", children: nodes.slice(start, end + 1).map((n, k) => node(n, start + k, k > 0)) })
        ] })
      ] }, start) : /* @__PURE__ */ jsx44(Fragment13, { children: node(nodes[start], start, start > 0) }, start)) }),
      moving && walk && /* @__PURE__ */ jsx44("div", { ref: packet, className: "hb-flow-packet", "aria-hidden": "true" })
    ] }),
    shown?.note && /* @__PURE__ */ jsxs41("div", { id: panelId, className: "hb-flow-panel", role: "region", "aria-label": shown.label, children: [
      /* @__PURE__ */ jsx44("div", { className: "hb-flow-panel-title", children: shown.label }),
      /* @__PURE__ */ jsx44("p", { className: "hb-flow-note", children: /* @__PURE__ */ jsx44(InlineText, { text: shown.note }) })
    ] })
  ] });
}
function Counter({ layer, count: count2 }) {
  return /* @__PURE__ */ jsx44("span", { className: "hb-chip hb-chip-soft hb-flow-count", children: layer ? `layer ${layer} of ${count2}` : `\xD7 ${count2}` });
}
function useTravel(walk, nodes, groups, target, packet, boxes, frame) {
  const [travelling, setTravelling] = useState16(null);
  useLayoutEffect3(() => {
    const step = walk && walk.from !== null && walk.at === walk.from + 1 ? walk.steps[walk.at] : void 0;
    const dot = packet.current;
    if (!walk || !step || !(step.send || step.tick) || !dot || typeof dot.animate !== "function" || lessMotion()) {
      setTravelling(null);
      return;
    }
    const before = flowState(nodes, groups, walk.steps, walk.from);
    let live = true;
    let flight = null;
    const edges = (i) => {
      const el = boxes.current[i];
      const outer = frame.current?.getBoundingClientRect();
      if (!el || !outer) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left - outer.left, top: r.top - outer.top, right: r.right - outer.left, bottom: r.bottom - outer.top };
    };
    const hop = async (from, to, ms) => {
      const a = edges(from);
      const b = edges(to);
      if (!a || !b) return live;
      const path = packetPath(a, b, to <= from);
      dot.style.opacity = "1";
      flight = dot.animate(path.map((p) => ({ transform: `translate(${p.x}px, ${p.y}px)` })), { duration: ms, easing: "ease-in-out", fill: "forwards" });
      try {
        await flight.finished;
        return live;
      } catch {
        return false;
      } finally {
        dot.style.opacity = "0";
      }
    };
    setTravelling(before);
    (async () => {
      const g = step.tick ? groups.findIndex((gr) => target.lit !== void 0 && target.lit >= gr.from && target.lit <= gr.to) : -1;
      if (g >= 0) {
        const { from: first, to: last } = groups[g];
        const ms = Math.min(TICK_MS, TICK_TOTAL_MS / (2 * step.tick));
        for (let k = 1; k <= step.tick; k++) {
          const layers = before.layers.map((v, j) => j === g ? Math.min(groups[g].count ?? Infinity, Math.max(1, v) + k) : v);
          if (!await hop(last, first, ms)) return;
          setTravelling({ ...before, lit: first, layers });
          if (!await hop(first, last, ms)) return;
          setTravelling({ ...before, lit: last, layers });
        }
      }
      if (step.send && before.lit !== void 0 && target.lit !== void 0 && !await hop(before.lit, target.lit, SEND_MS)) return;
      if (live) setTravelling(null);
    })();
    return () => {
      live = false;
      flight?.cancel();
    };
  }, [walk]);
  return travelling;
}
function NodeBox({ node, chips, lit, idle, open, panelId, boxRef, onTap }) {
  const className = `hb-flow-node${lit ? " hb-flow-lit" : ""}${open ? " hb-flow-open" : ""}${idle ? " hb-flow-idle" : ""}`;
  const holds = chips.length > 0 && /* @__PURE__ */ jsx44(Chips, { chips }, JSON.stringify(chips));
  const inside2 = /* @__PURE__ */ jsxs41(Fragment14, { children: [
    node.icon && /* @__PURE__ */ jsx44("span", { className: "hb-flow-icon", children: /* @__PURE__ */ jsx44(Icon, { name: node.icon, size: 14 }) }),
    /* @__PURE__ */ jsx44("span", { className: "hb-flow-label", children: node.label })
  ] });
  if (!node.note) return /* @__PURE__ */ jsxs41("div", { ref: boxRef, className, "aria-current": lit ? "step" : void 0, children: [
    inside2,
    holds
  ] });
  return /* @__PURE__ */ jsxs41(
    "button",
    {
      ref: boxRef,
      type: "button",
      className,
      "aria-expanded": open,
      "aria-controls": open ? panelId : void 0,
      "aria-current": lit ? "step" : void 0,
      onClick: onTap,
      children: [
        inside2,
        /* @__PURE__ */ jsx44("span", { className: "hb-flow-more", "aria-hidden": "true", children: open ? "\u2212" : "+" }),
        holds
      ]
    }
  );
}
function Chips({ chips }) {
  return /* @__PURE__ */ jsx44("span", { className: "hb-flow-holds", children: chips.map((c, k) => /* @__PURE__ */ jsx44("span", { className: c.accent ? "hb-flow-chip hb-flow-chip-accent" : "hb-flow-chip", children: c.text }, k)) });
}
function Arrow() {
  return /* @__PURE__ */ jsx44("span", { className: "hb-flow-arrow", "aria-hidden": "true", children: /* @__PURE__ */ jsx44(
    "svg",
    {
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      children: /* @__PURE__ */ jsx44("path", { d: "M4 12h15M13 6l6 6-6 6" })
    }
  ) });
}

// src/blocks/flow/read.ts
var MAX_NODES2 = 10;
var MAX_GROUPS = 3;
var MAX_CHIPS = 10;
var CHIP = 16;
var NO_RUN = "group needs a label and a run of node ids next to each other";
function readFlow(raw, here) {
  const list = firstList([raw.nodes, raw.stages]) ?? [];
  const nodes = [];
  const seen = /* @__PURE__ */ new Set();
  list.forEach((n, i) => {
    const label2 = firstText([n?.label, n?.title, n?.name], 40);
    if (!label2) {
      here.at("nodes").at(i).drop("node needs a label");
      return;
    }
    let id = slug(n.id);
    if (id !== void 0 && seen.has(id)) id = void 0;
    if (id !== void 0) seen.add(id);
    const holds = readChips(n.holds, here.at("nodes").at(i).at("holds"));
    nodes.push(clean({ id, label: label2, icon: icon(n.icon), note: firstText([n.note, n.text, n.description], 280), holds }));
  });
  if (nodes.length < 2) return here.drop("flow needs at least 2 nodes");
  const kept = keepFirst(nodes, MAX_NODES2, here, "nodes");
  const groups = readGroups(raw.groups, kept, here);
  return clean({
    type: "flow",
    id: slug(raw.id),
    title: str(raw.title, 80),
    direction: raw.direction === "down" ? "down" : "right",
    nodes: kept,
    groups: groups.length ? groups : void 0
  });
}
function readGroups(rawGroups, nodes, here) {
  if (!Array.isArray(rawGroups)) return [];
  const groups = [];
  const taken = /* @__PURE__ */ new Set();
  rawGroups.forEach((g, j) => {
    const at2 = here.at("groups").at(j);
    const label2 = str(g?.label, 40);
    const ids = Array.isArray(g?.nodes) ? g.nodes : [];
    const spots = ids.map((id) => nodes.findIndex((n) => n.id !== void 0 && n.id === id));
    const from = spots[0];
    const isRun = spots.length > 0 && spots.every((p, k) => p >= 0 && p === from + k);
    if (!label2 || !isRun) {
      at2.drop(NO_RUN);
      return;
    }
    if (spots.some((p) => taken.has(p))) {
      at2.drop("groups can't share nodes");
      return;
    }
    spots.forEach((p) => taken.add(p));
    const count2 = num(g.count);
    const counted = count2 !== null && Number.isInteger(count2) && count2 >= 2 && count2 <= 100 ? count2 : void 0;
    if (g.count !== void 0 && counted === void 0) at2.drop("count is a whole number from 2 to 100; left out");
    groups.push(clean({ label: label2, from, to: spots[spots.length - 1], count: counted }));
  });
  return keepFirst(groups, MAX_GROUPS, here, "groups");
}
function readChips(raw, here) {
  if (!Array.isArray(raw)) return void 0;
  const chips = [];
  for (const c of raw) {
    const text = textOrNumber(c && typeof c === "object" ? c.text : c, CHIP);
    if (text !== void 0) chips.push(clean({ text, accent: c?.tone === "accent" ? true : void 0 }));
  }
  return keepFirst(chips, MAX_CHIPS, here, "chips");
}

// src/blocks/form/Form.tsx
import { useContext as useContext11 } from "react";

// src/blocks/form/read.ts
var MAX_FIELDS = 12;
var MAX_OPTIONS = 60;
var LABEL = 100;
var OPTION = 80;
var NOTE = 80;
var GROUP = 40;
var END = 20;
var PLACEHOLDER = 60;
var TEXT_VALUE = 500;
var KINDS3 = ["select", "radio", "checkbox", "text", "slider"];
var FIELD_ID = /^[A-Za-z_][\w-]{0,39}$/;
var RESERVED_IDS = ["__proto__", "constructor", "prototype"];
var KIND_NAMES = {
  select: "select",
  dropdown: "select",
  radio: "radio",
  choice: "radio",
  checkbox: "checkbox",
  checkboxes: "checkbox",
  multi: "checkbox",
  multiselect: "checkbox",
  text: "text",
  input: "text",
  textarea: "text",
  slider: "slider",
  range: "slider"
};
function readForm(raw, here) {
  const rawFields = firstList([raw.fields, raw.inputs, raw.questions]);
  if (!rawFields) return here.drop("form needs fields");
  const fields = [];
  rawFields.forEach((item, i) => {
    const where = here.at("fields").at(i);
    const field = readField(item, where);
    if (!field) return;
    if (fields.some((f) => f.id === field.id)) {
      where.drop(`field id "${field.id}" is used twice`);
      return;
    }
    fields.push(field);
  });
  if (!fields.length) return here.drop("form has no usable field");
  const title = firstText([raw.title, raw.label], 80);
  const id = formIdFrom(firstText([raw.id, raw.name], 60), title);
  const submit = firstText([raw.submit, raw.button], 24) ?? "Send";
  return clean({ type: "form", id, title, submit, fields: keepFirst(fields, MAX_FIELDS, here, "fields"), path: here.path });
}
function formIdFrom(id, title) {
  if (id) return id;
  const slug2 = (title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return slug2 || "form-1";
}
function shortLabel2(text, max = LABEL) {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const lastSpace = room.lastIndexOf(" ");
  const atWord = lastSpace > max / 2 ? room.slice(0, lastSpace) : room;
  return `${atWord.trimEnd()}\u2026`;
}
function readField(item, here) {
  if (!item || typeof item !== "object") return here.drop("field is not an object");
  const named = String(item.kind ?? item.type ?? "").trim().toLowerCase();
  const kind = KIND_NAMES[named];
  if (!kind) return here.drop(`field kind "${named}" isn't one of ${KINDS3.join(", ")}`);
  const id = firstText([item.id, item.name, item.key], 200);
  if (!id) return here.drop("field needs an id");
  if (!FIELD_ID.test(id)) return here.drop('field id must be a word like "where" (letters, digits, _ or -)');
  if (RESERVED_IDS.includes(id)) return here.drop(`field id "${id}" is reserved`);
  const whole2 = firstText([item.label, item.title], 400);
  const group = firstText([item.group, item.section], GROUP);
  const base = clean({ id, label: whole2 ? shortLabel2(whole2) : id, group, required: item.required === true });
  if (kind === "text") return readTextField(item, named, base);
  if (kind === "slider") return readSlider(item, base, here);
  const options = readOptions2(firstList([item.options, item.choices]) ?? [], here);
  if (!options.length) return here.drop(`${kind} needs options`);
  const values = options.map((o) => o.value);
  if (kind === "checkbox") {
    const ticked = prefilledList(item.value).map((v) => String(v)).filter((v) => values.includes(v));
    return { ...base, kind, options, value: [...new Set(ticked)] };
  }
  const given = firstTextOrNumber([item.value, item.default]);
  const value = given !== void 0 && values.includes(given) ? given : void 0;
  return clean({ ...base, kind, options, value });
}
function prefilledList(value) {
  if (Array.isArray(value)) return value;
  if (value === void 0) return [];
  return [value];
}
function readOptions2(list, here) {
  const options = [];
  for (const o of list) {
    const isObject5 = !!o && typeof o === "object";
    const value = isObject5 ? firstTextOrNumber([o.value, o.id, o.label], OPTION) : firstTextOrNumber([o], OPTION);
    if (value === void 0 || options.some((x) => x.value === value)) continue;
    const label2 = (isObject5 ? firstText([o.label, o.name], OPTION) : void 0) ?? value;
    const note = isObject5 ? firstText([o.note, o.description], NOTE) : void 0;
    options.push(clean({ value, label: label2, note }));
  }
  return keepFirst(options, MAX_OPTIONS, here, "options");
}
function readTextField(item, named, base) {
  const placeholder = firstText([item.placeholder, item.hint], PLACEHOLDER);
  const multiline = item.multiline === true || named === "textarea";
  const value = firstText([item.value, item.default], TEXT_VALUE);
  return clean({ ...base, kind: "text", placeholder, multiline, value });
}
function readSlider(item, base, here) {
  const min = num(item.min) ?? 0;
  const max = num(item.max) ?? 100;
  if (min >= max) return here.drop("slider needs min below max");
  const given = num(item.step);
  const step = given !== null && given > 0 ? given : niceStep((max - min) / 100);
  const value = onStep(num(item.value) ?? num(item.default) ?? min, min, max, step);
  return clean({ ...base, kind: "slider", min, max, step, value, unit: firstText([item.unit], 12), ends: readEnds(item.ends) });
}
function readEnds(v) {
  if (!Array.isArray(v) || v.length !== 2) return void 0;
  const left = firstText([v[0]], END);
  const right = firstText([v[1]], END);
  return left && right ? [left, right] : void 0;
}
function onStep(value, min, max, step) {
  const inRange = Math.min(max, Math.max(min, value));
  const snapped = Math.min(max, min + Math.round((inRange - min) / step) * step);
  return Number(snapped.toFixed(Math.max(decimals(step), decimals(min))));
}
function decimals(n) {
  const text = String(n);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

// src/blocks/form/formMessage.ts
function startingValues(form) {
  const values = {};
  for (const f of form.fields) {
    if (f.kind === "checkbox") values[f.id] = [...f.value];
    else if (f.kind === "slider") values[f.id] = f.value;
    else if (f.kind === "text") values[f.id] = f.value ?? "";
    else values[f.id] = f.value ?? null;
  }
  return values;
}
function hasValue(value) {
  if (typeof value === "number") return true;
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === "string" && value.trim() !== "";
}
function canSend(form, values, sent) {
  if (sent) return false;
  return form.fields.every((f) => !f.required || hasValue(values[f.id]));
}
function answerWords(field, value) {
  if (!hasValue(value ?? null)) return "";
  if (field.kind === "slider") return formatWithUnit(value, field.unit);
  if (field.kind === "text") return String(value).trim().split(/\s*\n\s*/).join(" / ");
  const labelOf = (v) => field.options.find((o) => o.value === v)?.label ?? v;
  if (field.kind === "checkbox") return value.map(labelOf).join(", ");
  return labelOf(String(value));
}
function startsGroup(fields, i) {
  const group = fields[i].group;
  if (!group) return false;
  return fields[i - 1]?.group !== group;
}
function answerMessage(form, values) {
  const lines = [form.title ? `Form: ${form.title} (${form.id})` : `Form: ${form.id}`];
  form.fields.forEach((f, i) => {
    if (startsGroup(form.fields, i)) lines.push(`\u2014 ${f.group} \u2014`);
    lines.push(`${f.label}: ${answerWords(f, values[f.id]) || "(none)"}`);
  });
  return lines.join("\n");
}

// src/blocks/form/sentForm.ts
function sentRecord(values) {
  return { sent: true, values: { ...values } };
}
function readSent(saved, form) {
  if (!saved || typeof saved !== "object" || saved.sent !== true) return null;
  const given = saved.values;
  const values = startingValues(form);
  if (!given || typeof given !== "object" || Array.isArray(given)) return values;
  for (const field of form.fields) {
    if (!Object.prototype.hasOwnProperty.call(given, field.id)) continue;
    const kept = fitting(field, given[field.id]);
    if (kept !== void 0) values[field.id] = kept;
  }
  return values;
}
function draftFits(saved, form) {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
  const given = saved;
  const values = startingValues(form);
  for (const field of form.fields) {
    if (!Object.prototype.hasOwnProperty.call(given, field.id)) continue;
    const kept = fitting(field, given[field.id]);
    if (kept !== void 0) values[field.id] = kept;
  }
  return values;
}
function fitting(field, value) {
  if (field.kind === "slider") return typeof value === "number" && isFinite(value) ? onStep(value, field.min, field.max, field.step) : void 0;
  if (field.kind === "text") return typeof value === "string" && value.length <= TEXT_VALUE ? value : void 0;
  const options = field.options.map((o) => o.value);
  if (field.kind === "checkbox") {
    if (!Array.isArray(value)) return void 0;
    return options.filter((o) => value.includes(o));
  }
  if (value === null) return null;
  return typeof value === "string" && options.includes(value) ? value : void 0;
}

// src/blocks/form/Form.tsx
import { jsx as jsx45, jsxs as jsxs42 } from "react/jsx-runtime";
function Form(form) {
  const { send } = useContext11(BlockActions);
  const [draft, writeDraft] = useStoredValue({
    door: "identity",
    field: "~v",
    initial: () => startingValues(form),
    revive: (saved) => draftFits(saved, form),
    stored: (value) => value
  });
  const [record, setRecord] = useStoredValue({
    path: form.path,
    door: "always",
    initial: () => null,
    revive: (saved) => readSent(saved, form) !== null ? saved : null,
    stored: (value) => value
  });
  const sent = record !== null;
  const answers = record !== null ? readSent(record, form) : null;
  const values = answers ?? draft;
  const ready = canSend(form, values, sent);
  function onSend() {
    if (!ready) return;
    setRecord(sentRecord(values));
    send(answerMessage(form, values));
  }
  return /* @__PURE__ */ jsxs42(
    "form",
    {
      className: sent ? "hb-card hb-form hb-form-sent" : "hb-card hb-form",
      "aria-disabled": sent,
      onSubmit: (e) => {
        e.preventDefault();
        onSend();
      },
      children: [
        form.title && /* @__PURE__ */ jsx45("div", { className: "hb-card-title", children: /* @__PURE__ */ jsx45(InlineText, { text: form.title }) }),
        /* @__PURE__ */ jsx45("fieldset", { disabled: sent, children: form.fields.map((field, i) => /* @__PURE__ */ jsxs42("div", { children: [
          startsGroup(form.fields, i) && /* @__PURE__ */ jsx45("div", { className: "hb-form-group", children: /* @__PURE__ */ jsx45(InlineText, { text: field.group }) }),
          /* @__PURE__ */ jsx45(
            FieldView,
            {
              field,
              value: values[field.id],
              onChange: (v) => writeDraft({ ...values, [field.id]: v })
            }
          )
        ] }, field.id)) }),
        /* @__PURE__ */ jsxs42("div", { className: "hb-form-foot", children: [
          sent && /* @__PURE__ */ jsx45("span", { className: "hb-form-done", children: "\u2713 Sent" }),
          /* @__PURE__ */ jsx45("button", { type: "submit", className: "hb-pill hb-pill-solid", disabled: !ready, children: form.submit })
        ] })
      ]
    }
  );
}
function FieldView({ field, value, onChange }) {
  if (field.kind === "slider") {
    const at2 = typeof value === "number" ? value : field.value;
    return /* @__PURE__ */ jsxs42("label", { className: "hb-form-field", children: [
      /* @__PURE__ */ jsxs42("span", { className: "hb-calc-head", children: [
        /* @__PURE__ */ jsx45("span", { className: "hb-calc-label", children: /* @__PURE__ */ jsx45(InlineText, { text: field.label }) }),
        /* @__PURE__ */ jsx45("span", { className: "hb-calc-value", children: formatWithUnit(at2, field.unit) })
      ] }),
      /* @__PURE__ */ jsx45(
        "input",
        {
          type: "range",
          className: "hb-range",
          min: field.min,
          max: field.max,
          step: field.step,
          value: at2,
          onChange: (e) => onChange(Number(e.target.value))
        }
      ),
      field.ends && /* @__PURE__ */ jsxs42("span", { className: "hb-form-ends", children: [
        /* @__PURE__ */ jsx45("span", { children: field.ends[0] }),
        /* @__PURE__ */ jsx45("span", { children: field.ends[1] })
      ] })
    ] });
  }
  if (field.kind === "text") {
    const text = typeof value === "string" ? value : "";
    const props = { className: "hb-input", value: text, maxLength: TEXT_VALUE, placeholder: field.placeholder };
    return /* @__PURE__ */ jsxs42("label", { className: "hb-form-field", children: [
      /* @__PURE__ */ jsx45("span", { className: "hb-form-label", children: /* @__PURE__ */ jsx45(InlineText, { text: field.label }) }),
      field.multiline ? /* @__PURE__ */ jsx45("textarea", { ...props, rows: 3, onChange: (e) => onChange(e.target.value) }) : /* @__PURE__ */ jsx45("input", { type: "text", ...props, onChange: (e) => onChange(e.target.value) })
    ] });
  }
  if (field.kind === "select") {
    const chosen = field.options.find((o) => o.value === value);
    return /* @__PURE__ */ jsxs42("label", { className: "hb-form-field", children: [
      /* @__PURE__ */ jsx45("span", { className: "hb-form-label", children: /* @__PURE__ */ jsx45(InlineText, { text: field.label }) }),
      /* @__PURE__ */ jsxs42("select", { className: "hb-input", value: chosen ? chosen.value : "", onChange: (e) => onChange(e.target.value), children: [
        !chosen && /* @__PURE__ */ jsx45("option", { value: "", disabled: true, children: "Choose\u2026" }),
        field.options.map((o) => /* @__PURE__ */ jsx45("option", { value: o.value, children: o.label }, o.value))
      ] }),
      chosen?.note && /* @__PURE__ */ jsx45("span", { className: "hb-form-note", children: chosen.note })
    ] });
  }
  return /* @__PURE__ */ jsx45(Pills, { field, value, onChange });
}
function Pills({ field, value, onChange }) {
  const isRadio = field.kind === "radio";
  const picked = isRadio ? [String(value ?? "")] : Array.isArray(value) ? value : [];
  function tap(option) {
    if (isRadio) return onChange(option.value);
    const ticked = picked.includes(option.value) ? picked.filter((v) => v !== option.value) : [...picked, option.value];
    onChange(field.options.map((o) => o.value).filter((v) => ticked.includes(v)));
  }
  return /* @__PURE__ */ jsxs42("div", { className: "hb-form-field", role: isRadio ? "radiogroup" : "group", "aria-label": field.label, children: [
    /* @__PURE__ */ jsx45("span", { className: "hb-form-label", children: /* @__PURE__ */ jsx45(InlineText, { text: field.label }) }),
    /* @__PURE__ */ jsx45("div", { className: "hb-options", children: field.options.map((o) => {
      const on = picked.includes(o.value);
      return /* @__PURE__ */ jsxs42(
        "button",
        {
          type: "button",
          role: isRadio ? "radio" : "checkbox",
          "aria-checked": on,
          onClick: () => tap(o),
          className: on ? "hb-option hb-option-on" : "hb-option",
          children: [
            o.label,
            o.note && /* @__PURE__ */ jsx45("span", { className: "hb-option-note", children: o.note })
          ]
        },
        o.value
      );
    }) })
  ] });
}

// src/blocks/heatmap/Heatmap.tsx
import { Fragment as Fragment15, useState as useState17 } from "react";

// src/blocks/heatmap/heatmapColour.ts
var FAINT = 10;
var DEEP = 70;
function rangeOf(values) {
  let low = Infinity;
  let high = -Infinity;
  for (const row of values) {
    for (const v of row) {
      if (v === null) continue;
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
  }
  if (low === Infinity) return { low: 0, high: 0 };
  return { low, high };
}
function cellColour(value, range, scale) {
  if (value === null) return "var(--hb-well)";
  let colour;
  let share;
  if (scale === "diverging") {
    const biggest = Math.max(Math.abs(range.low), Math.abs(range.high));
    colour = value < 0 ? "--hb-warn" : "--hb-good";
    share = biggest === 0 ? 0 : Math.abs(value) / biggest;
  } else {
    const span = range.high - range.low;
    colour = "--hb-accent";
    share = span === 0 ? 1 : (value - range.low) / span;
  }
  const percent = Math.round(FAINT + (DEEP - FAINT) * share);
  return `color-mix(in srgb, var(${colour}) ${percent}%, transparent)`;
}
function cellText2(value, unit) {
  if (value === null) return "\u2013";
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (!unit) return text;
  if (unit === "%") return `${text}%`;
  return `${text} ${unit}`;
}

// src/blocks/heatmap/Heatmap.tsx
import { jsx as jsx46, jsxs as jsxs43 } from "react/jsx-runtime";
var SHOW_NUMBERS_UP_TO = 6;
function Heatmap({ title, rows, cols, values, unit, scale }) {
  const [picked, setPicked] = useState17(null);
  const range = rangeOf(values);
  const numbersInCells = cols.length <= SHOW_NUMBERS_UP_TO;
  return /* @__PURE__ */ jsxs43("div", { className: "hb-card hb-heatmap", children: [
    title && /* @__PURE__ */ jsx46("div", { className: "hb-card-title", children: title }),
    /* @__PURE__ */ jsxs43(
      "div",
      {
        className: "hb-heat-grid",
        style: { gridTemplateColumns: `minmax(0, max-content) repeat(${cols.length}, minmax(0, 1fr))` },
        role: "table",
        "aria-label": title ?? "Heat map",
        children: [
          /* @__PURE__ */ jsx46("span", {}),
          cols.map((c, j) => /* @__PURE__ */ jsx46("span", { className: "hb-heat-col", role: "columnheader", children: c }, j)),
          rows.map((r, i) => /* @__PURE__ */ jsxs43(Fragment15, { children: [
            /* @__PURE__ */ jsx46("span", { className: "hb-heat-row", role: "rowheader", children: r }),
            cols.map((c, j) => {
              const v = values[i][j];
              return /* @__PURE__ */ jsx46(
                "button",
                {
                  type: "button",
                  className: "hb-heat-cell",
                  style: { background: cellColour(v, range, scale) },
                  onClick: () => setPicked({ row: i, col: j }),
                  "aria-label": `${r}, ${c}: ${v === null ? "no data" : cellText2(v, unit)}`,
                  children: numbersInCells && v !== null ? cellText2(v, unit) : ""
                },
                j
              );
            })
          ] }, i))
        ]
      }
    ),
    picked && /* @__PURE__ */ jsxs43("div", { className: "hb-heat-picked", children: [
      rows[picked.row],
      " \xB7 ",
      cols[picked.col],
      ": ",
      /* @__PURE__ */ jsx46("b", { children: cellText2(values[picked.row][picked.col], unit) })
    ] })
  ] });
}

// src/blocks/heatmap/read.ts
var MAX_SIDE = 12;
function readHeatmap(raw, here) {
  const cols = labels(raw.cols);
  const rowLabels = labels(raw.rows);
  const rawValues = Array.isArray(raw.values) ? raw.values : [];
  if (!cols.length || !rowLabels.length || !rawValues.length) return here.drop("heatmap needs rows, cols and values");
  const keptCols = keepFirst(cols, MAX_SIDE, here, "cols");
  const rows = [];
  const values = [];
  rowLabels.forEach((label2, i) => {
    const cells = rawValues[i];
    if (!Array.isArray(cells)) {
      here.at("values").at(i).drop(`no values for row "${label2}"`);
      return;
    }
    if (cells.length < keptCols.length) {
      here.at("values").at(i).drop(`row "${label2}" has ${cells.length} values, the heatmap has ${keptCols.length} columns`);
      return;
    }
    rows.push(label2);
    values.push(keptCols.map((_, j) => num(cells[j])));
  });
  if (!rows.length) return here.drop("heatmap has no usable row");
  const keptRows = keepFirst(rows, MAX_SIDE, here, "rows");
  const keptValues = values.slice(0, keptRows.length);
  return clean({
    type: "heatmap",
    title: str(raw.title, 80),
    rows: keptRows,
    cols: keptCols,
    values: keptValues,
    unit: str(raw.unit, 12),
    scale: scaleOf(raw.scale, keptValues)
  });
}
function labels(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    const text = textOrNumber(item, 24);
    if (text !== void 0) out.push(text);
  }
  return out;
}
function scaleOf(asked, values) {
  if (asked === "sequential" || asked === "diverging") return asked;
  const anyNegative = values.some((row) => row.some((v) => v !== null && v < 0));
  return anyNegative ? "diverging" : "sequential";
}

// src/blocks/images/Images.tsx
import { useEffect as useEffect3, useState as useState18 } from "react";
import { jsx as jsx47, jsxs as jsxs44 } from "react/jsx-runtime";
var GRID_FROM = 4;
function Images({ block }) {
  const [failed, setFailed] = useState18(/* @__PURE__ */ new Set());
  const [open, setOpen] = useState18(null);
  const shown = block.images.filter((p) => !failed.has(p.url));
  if (!shown.length) return null;
  const fail2 = (url) => setFailed((before) => new Set(before).add(url));
  const grid = shown.length >= GRID_FROM;
  const download = (p) => /* @__PURE__ */ jsx47(
    "a",
    {
      className: "hb-photo-download",
      href: p.url,
      download: p.caption || "photo",
      "aria-label": `Download ${p.caption ?? "photo"}`,
      onClick: (e) => e.stopPropagation(),
      children: /* @__PURE__ */ jsx47("span", { "aria-hidden": "true", children: "\u2193" })
    }
  );
  return /* @__PURE__ */ jsxs44("figure", { className: grid ? "hb-photos hb-photos-grid" : "hb-photos", children: [
    block.title && /* @__PURE__ */ jsx47("figcaption", { className: "hb-chart-title", children: block.title }),
    /* @__PURE__ */ jsx47("div", { className: "hb-photo-strip", children: shown.map((p) => grid ? /* @__PURE__ */ jsxs44("div", { className: "hb-photo", children: [
      /* @__PURE__ */ jsx47("button", { type: "button", className: "hb-photo-open", onClick: () => setOpen(p), "aria-label": p.caption ?? "Open photo", children: /* @__PURE__ */ jsx47("img", { src: p.url, alt: p.caption ?? "", loading: "lazy", referrerPolicy: "no-referrer", onError: () => fail2(p.url) }) }),
      /* @__PURE__ */ jsxs44("div", { className: "hb-photo-text", children: [
        /* @__PURE__ */ jsxs44("button", { type: "button", className: "hb-photo-label", onClick: () => setOpen(p), children: [
          p.caption && /* @__PURE__ */ jsx47("span", { className: "hb-photo-caption", children: p.caption }),
          p.source && /* @__PURE__ */ jsx47("span", { className: "hb-photo-source", children: p.source })
        ] }),
        download(p)
      ] })
    ] }, p.url) : /* @__PURE__ */ jsxs44("div", { className: "hb-photo", children: [
      /* @__PURE__ */ jsxs44("button", { type: "button", className: "hb-photo-open", onClick: () => setOpen(p), "aria-label": p.caption ?? "Open photo", children: [
        /* @__PURE__ */ jsx47("img", { src: p.url, alt: p.caption ?? "", loading: "lazy", referrerPolicy: "no-referrer", onError: () => fail2(p.url) }),
        (p.caption || p.source) && /* @__PURE__ */ jsxs44("span", { className: "hb-photo-text", children: [
          p.caption && /* @__PURE__ */ jsx47("span", { className: "hb-photo-caption", children: p.caption }),
          p.source && /* @__PURE__ */ jsx47("span", { className: "hb-photo-source", children: p.source })
        ] })
      ] }),
      download(p)
    ] }, p.url)) }),
    open && /* @__PURE__ */ jsx47(Overlay, { photo: open, onClose: () => setOpen(null) })
  ] });
}
function Overlay({ photo, onClose }) {
  useEffect3(() => {
    const layer = pushLayer();
    const onKey = (e) => {
      if (e.key !== "Escape" || !isTopLayer(layer)) return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popLayer(layer);
    };
  }, [onClose]);
  return /* @__PURE__ */ jsxs44("div", { className: "hb-photo-overlay", role: "dialog", "aria-label": photo.caption ?? "Photo", onClick: onClose, children: [
    /* @__PURE__ */ jsx47("img", { src: photo.url, alt: photo.caption ?? "", referrerPolicy: "no-referrer" }),
    (photo.caption || photo.source) && /* @__PURE__ */ jsxs44("div", { className: "hb-photo-overlay-text", children: [
      photo.caption,
      photo.source && /* @__PURE__ */ jsxs44("span", { children: [
        " \xB7 ",
        photo.source
      ] })
    ] })
  ] });
}

// src/blocks/images/read.ts
function readImages(raw, here) {
  const list = Array.isArray(raw.images) ? raw.images : Array.isArray(raw.photos) ? raw.photos : [];
  const photos = [];
  list.forEach((p, i) => {
    const url = https(p?.url) ?? https(p?.src);
    if (!url) {
      here.at("images").at(i).drop("photo needs an https url");
      return;
    }
    photos.push(clean({ url, caption: firstText([p.caption, p.alt, p.title], 120), source: firstText([p.source, p.credit], 60) }));
  });
  if (!photos.length) return here.drop("images has no https photo");
  return clean({ type: "images", title: str(raw.title, 60), images: keepFirst(photos, 12, here, "photos") });
}

// src/blocks/layout/Containers.tsx
import { isValidElement as isValidElement2, useState as useState19 } from "react";

// src/core/drawSlot.tsx
import { isValidElement, useLayoutEffect as useLayoutEffect4, useRef as useRef12 } from "react";

// src/core/slotDraw.ts
var statuses = /* @__PURE__ */ new WeakMap();
function setSlotStatus(element, state, origin = "test") {
  statuses.set(element, { state, origin });
}
function getSlotStatus(element) {
  return statuses.get(element);
}
function settleSlots(slots) {
  if (slots.some((slot) => slot.state === "loading")) return null;
  return slots.map((slot) => slot.state === "ready" ? slot.value : null);
}

// src/core/drawSlot.tsx
import { jsx as jsx48 } from "react/jsx-runtime";
function slotKey(child, i) {
  const k = isValidElement(child) ? child.key : null;
  return `s:${k ?? i}`;
}
function DrawSlot({ child }) {
  const ref = useRef12(null);
  useLayoutEffect4(() => {
    const node = ref.current;
    if (!node) return;
    const publish = () => setSlotStatus(node, node.firstElementChild ? "ready" : "skipped", "renderer");
    publish();
    const observer = new MutationObserver(publish);
    observer.observe(node, { childList: true });
    return () => observer.disconnect();
  }, []);
  return /* @__PURE__ */ jsx48("div", { ref, className: "hb-slot", style: { display: "contents" }, children: child });
}
function slotList2(nodes) {
  const items = Array.isArray(nodes) ? nodes : [nodes];
  return items.map((child, i) => /* @__PURE__ */ jsx48(DrawSlot, { child }, slotKey(child, i)));
}

// src/blocks/layout/Containers.tsx
import { jsx as jsx49, jsxs as jsxs45 } from "react/jsx-runtime";
function cellKey(child, i) {
  const k = isValidElement2(child) ? child.key : null;
  return `c:${k ?? i}`;
}
var OWN_WIDTH_KINDS = ["badge", "button", "link"];
function Row2({ kinds, children }) {
  return /* @__PURE__ */ jsx49("div", { className: "hb-row", children: children.map((child, i) => /* @__PURE__ */ jsx49("div", { className: OWN_WIDTH_KINDS.includes(kinds[i]) ? "hb-row-cell hb-row-cell-own" : "hb-row-cell", children: child }, cellKey(child, i))) });
}
function Grid({ children }) {
  return /* @__PURE__ */ jsx49("div", { className: "hb-grid", children: children.map((child, i) => /* @__PURE__ */ jsx49("div", { className: "hb-grid-cell", children: child }, cellKey(child, i))) });
}
function Columns({ children }) {
  return /* @__PURE__ */ jsx49("div", { className: "hb-columns", children: children.map((child, i) => /* @__PURE__ */ jsx49("div", { className: "hb-column", children: child }, cellKey(child, i))) });
}
function Section({ title, collapsed, children }) {
  const [open, setOpen] = useState19(!collapsed);
  if (!collapsed) {
    return /* @__PURE__ */ jsxs45("div", { className: "hb-card hb-section", children: [
      title && /* @__PURE__ */ jsx49("div", { className: "hb-card-title", children: /* @__PURE__ */ jsx49(InlineText, { text: title }) }),
      /* @__PURE__ */ jsx49("div", { className: "hb-section-body", children: slotList2(children) })
    ] });
  }
  return /* @__PURE__ */ jsxs45("div", { className: "hb-card hb-section", children: [
    /* @__PURE__ */ jsxs45("button", { type: "button", className: "hb-section-toggle", onClick: () => setOpen(!open), "aria-expanded": open, children: [
      /* @__PURE__ */ jsx49("span", { className: "hb-card-title", children: /* @__PURE__ */ jsx49(InlineText, { text: title ?? "" }) }),
      /* @__PURE__ */ jsx49(
        "svg",
        {
          className: open ? "hb-chevron hb-chevron-open" : "hb-chevron",
          width: "18",
          height: "18",
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "2.2",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          children: /* @__PURE__ */ jsx49("path", { d: "M9 6l6 6-6 6" })
        }
      )
    ] }),
    open && /* @__PURE__ */ jsx49("div", { className: "hb-section-body hb-appear", children: slotList2(children) })
  ] });
}

// src/blocks/layout/read.ts
var WIDE_KINDS = [
  "chart",
  "timeline",
  "images",
  "table",
  "section",
  "grid",
  "list",
  "heatmap",
  "flip",
  "progress",
  "streak",
  "actions",
  "tiles",
  "checklist",
  "calculator",
  "form"
];
var MAX_IN_ROW = 3;
var MAX_IN_GRID = 6;
var MAX_COLUMNS2 = 3;
function readContainer(raw, here, depth, readChild) {
  const kind = raw.type;
  const list = firstList([raw.children, raw.items, raw.blocks, raw.content]) ?? [];
  const deepestAllowed = kind === "section" || kind === "columns" ? 0 : 1;
  const flatten = depth > deepestAllowed;
  const childDepth = flatten ? depth : depth + 1;
  let children = [];
  list.forEach((child, i) => {
    children.push(...readChild(child, here.at("children").at(i), childDepth));
  });
  if (!children.length) {
    here.drop(`${kind} has no children it can draw`);
    return [];
  }
  const title = firstText([raw.title, raw.label], 60);
  if (flatten) {
    here.drop(`${kind} nested too deep; drawn in place`);
    if (kind === "section" && title) return [{ type: "heading", text: title }, ...children];
    return children;
  }
  if (kind === "section") {
    const collapsed = raw.collapsed === true;
    let shownTitle = title;
    if (!shownTitle && collapsed) shownTitle = "Details";
    return [clean({ type: "section", title: shownTitle, collapsed, children })];
  }
  if (kind === "columns") {
    if (children.length === 1) return children;
    return [{ type: "columns", children: keepFirst(children, MAX_COLUMNS2, here, "children") }];
  }
  const wide = children.find((b) => WIDE_KINDS.includes(b.type));
  if (kind === "row" && wide) {
    here.drop(`a ${wide.type} can't sit in a row; drawn as a stack`);
    return children;
  }
  if (children.length === 1) return children;
  if (kind === "row") {
    children = keepFirst(children, MAX_IN_ROW, here, "children");
    return [{ type: "row", children }];
  }
  children = keepFirst(children, MAX_IN_GRID, here, "children");
  return [{ type: "grid", children }];
}

// src/blocks/layout/readTabs.ts
var MAX_TABS = 6;
var MAX_LABEL = 30;
var MAX_BADGE = 999;
function readTabs(raw, here, depth, readChild, inTab = false) {
  const list = firstList([raw.tabs, raw.items]) ?? [];
  const flatten = depth > 0 || inTab;
  const tabs = [];
  for (let i = 0; i < list.length; i++) {
    const tab = readTab(list[i], here.at("tabs").at(i), depth, readChild);
    if (!tab) continue;
    tabs.push(tab);
    if (flatten) break;
  }
  if (!tabs.length) {
    here.drop("tabs has no tab it can draw");
    return [];
  }
  if (flatten) {
    here.drop("tabs go at the top level only; first tab drawn in place");
    return tabs[0].children;
  }
  if (tabs.length === 1) {
    here.drop("tabs has only one tab; drawn in place");
    return tabs[0].children;
  }
  return [{ type: "tabs", tabs: keepFirst(tabs, MAX_TABS, here, "tabs") }];
}
function readTab(item, here, depth, readChild) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return here.drop("tab is not an object");
  const label2 = firstText([item.label, item.title], MAX_LABEL);
  if (!label2) return here.drop("tab needs a label");
  const children = readTabChildren(firstList([item.children, item.items, item.blocks, item.content]) ?? [], here, depth, readChild);
  if (!children.length) return here.drop("tab has no children it can draw");
  const badge = item.badge;
  return Number.isInteger(badge) && badge >= 1 && badge <= MAX_BADGE ? { label: label2, children, badge } : { label: label2, children };
}
function readTabChildren(list, here, depth, readChild) {
  const out = [];
  list.forEach((child, i) => {
    const at2 = here.at("children").at(i);
    if (depth === 0 && child?.type === "tabs") out.push(...readTabs(child, at2, 0, readChild, true));
    else out.push(...readChild(child, at2, depth));
  });
  return out;
}

// src/blocks/layout/Tabs.tsx
import { useId as useId6, useRef as useRef13 } from "react";
import { jsx as jsx50, jsxs as jsxs46 } from "react/jsx-runtime";
function tabAfterKey(current, count2, key) {
  if (key === "ArrowRight") return (current + 1) % count2;
  if (key === "ArrowLeft") return (current - 1 + count2) % count2;
  return current;
}
function Tabs({ labels: labels2, badges = [], panel }) {
  const [answer, pick] = useStoredValue({
    door: "identity",
    initial: () => 0,
    revive: (saved) => Number.isInteger(saved) && saved >= 0 ? saved : null,
    stored: (value) => value
  });
  const picked = answer < labels2.length ? answer : 0;
  const buttons = useRef13([]);
  const base = useId6().replace(/[^a-zA-Z0-9]/g, "");
  const onKey = (e) => {
    const next = tabAfterKey(picked, labels2.length, e.key);
    if (next === picked) return;
    e.preventDefault();
    pick(next);
    buttons.current[next]?.focus();
  };
  return /* @__PURE__ */ jsxs46("div", { className: "hb-tabs", children: [
    /* @__PURE__ */ jsx50("div", { className: "hb-tab-bar", role: "tablist", onKeyDown: onKey, children: labels2.map((label2, i) => /* @__PURE__ */ jsxs46(
      "button",
      {
        type: "button",
        role: "tab",
        id: `${base}-tab-${i}`,
        "aria-controls": `${base}-panel`,
        "aria-selected": i === picked,
        tabIndex: i === picked ? 0 : -1,
        className: i === picked ? "hb-tab hb-tab-on" : "hb-tab",
        ref: (el) => {
          buttons.current[i] = el;
        },
        onClick: () => pick(i),
        "aria-label": badges[i] ? `${label2}, ${badges[i]} open` : void 0,
        children: [
          /* @__PURE__ */ jsx50(InlineText, { text: label2 }),
          badges[i] ? /* @__PURE__ */ jsx50("span", { className: "hb-tab-badge", "aria-hidden": "true", children: badges[i] }) : null
        ]
      },
      i
    )) }),
    /* @__PURE__ */ jsx50("div", { className: "hb-tab-panel hb-appear", role: "tabpanel", id: `${base}-panel`, "aria-labelledby": `${base}-tab-${picked}`, children: slotList2(panel(picked)) }, picked)
  ] });
}

// src/blocks/list/List.tsx
import { useContext as useContext12, useState as useState20 } from "react";

// src/blocks/list/rowAvatar.ts
var AVATAR_COLOURS = [1, 3, 8, 4, 6];
function rowLead(item, ranked, photoFailed) {
  if (item.image && !photoFailed) return "image";
  if (item.icon) return "icon";
  if (ranked) return "none";
  if (initialOf(item.title) === null) return "none";
  return "initial";
}
function initialOf(title) {
  const first = title.match(/[\p{L}\p{N}]/u);
  if (!first) return null;
  return first[0].toLocaleUpperCase();
}
function avatarColour(title) {
  const name = title.replaceAll("**", "").split(" \xB7 ")[0].trim().toLowerCase();
  let hash = 0;
  for (const ch of name) {
    hash = (hash * 31 + ch.codePointAt(0)) % 1000003;
  }
  return `var(--hb-chart-${AVATAR_COLOURS[hash % AVATAR_COLOURS.length]})`;
}

// src/blocks/list/List.tsx
import { Fragment as Fragment16, jsx as jsx51, jsxs as jsxs47 } from "react/jsx-runtime";
function List({ title, ranked, items, max }) {
  const hasBars = items.some((item) => item.bar !== void 0);
  const ceiling = max ?? Math.max(0, ...items.map((item) => item.bar ?? 0));
  return /* @__PURE__ */ jsxs47("div", { className: hasBars ? "hb-card hb-list hb-list-bars" : "hb-card hb-list", children: [
    title && /* @__PURE__ */ jsx51("div", { className: "hb-list-heading", children: /* @__PURE__ */ jsx51(InlineText, { text: title }) }),
    items.map((item, i) => /* @__PURE__ */ jsx51(ListRow, { item, rank: ranked ? i + 1 : null, ceiling }, i))
  ] });
}
function ListRow({ item, rank, ceiling }) {
  const { send } = useContext12(BlockActions);
  const [photoFailed, setPhotoFailed] = useState20(false);
  const lead = rowLead(item, rank !== null, photoFailed);
  const width = ceiling > 0 ? Math.max(0, Math.min(1, (item.bar ?? 0) / ceiling)) * 100 : 0;
  const body = /* @__PURE__ */ jsxs47(Fragment16, { children: [
    rank !== null && /* @__PURE__ */ jsx51("span", { className: "hb-list-rank", children: rank }),
    lead === "image" && /* @__PURE__ */ jsx51("img", { className: "hb-list-photo", src: item.image, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onError: () => setPhotoFailed(true) }),
    lead === "icon" && item.icon && /* @__PURE__ */ jsx51("span", { className: "hb-list-icon", children: /* @__PURE__ */ jsx51(Icon, { name: item.icon, size: 17, stroke: 2.2 }) }),
    lead === "initial" && /* @__PURE__ */ jsx51("span", { className: "hb-list-initial", style: { background: avatarColour(item.title) }, "aria-hidden": "true", children: initialOf(item.title) }),
    /* @__PURE__ */ jsxs47("span", { className: "hb-list-body", children: [
      /* @__PURE__ */ jsx51("span", { className: "hb-list-title", children: /* @__PURE__ */ jsx51(InlineText, { text: item.title }) }),
      item.subtitle && /* @__PURE__ */ jsx51("span", { className: "hb-list-subtitle", children: /* @__PURE__ */ jsx51(InlineText, { text: item.subtitle }) })
    ] }),
    (item.bar !== void 0 || item.value) && /* @__PURE__ */ jsxs47("span", { className: "hb-list-tail", children: [
      item.bar !== void 0 && /* @__PURE__ */ jsx51("span", { className: "hb-list-bar", "aria-hidden": "true", children: /* @__PURE__ */ jsx51("span", { className: "hb-list-bar-fill", style: { width: `${width}%` } }) }),
      item.value && /* @__PURE__ */ jsx51("span", { className: "hb-list-value", children: /* @__PURE__ */ jsx51(InlineText, { text: item.value }) })
    ] }),
    (item.run || item.url) && /* @__PURE__ */ jsx51(Chevron, {})
  ] });
  if (item.run) {
    const run = item.run;
    return /* @__PURE__ */ jsx51("button", { type: "button", className: "hb-list-row hb-list-link hb-list-button", title: run, onClick: () => send(run), children: body });
  }
  if (item.url) {
    return /* @__PURE__ */ jsx51("a", { className: "hb-list-row hb-list-link", href: item.url, target: "_blank", rel: "noreferrer", children: body });
  }
  return /* @__PURE__ */ jsx51("div", { className: "hb-list-row", children: body });
}
function Chevron() {
  return /* @__PURE__ */ jsx51(
    "svg",
    {
      className: "hb-list-chevron",
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2.2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: /* @__PURE__ */ jsx51("path", { d: "M9 6l6 6-6 6" })
    }
  );
}

// src/blocks/layers/Layers.tsx
import { useEffect as useEffect5, useRef as useRef14, useState as useState22 } from "react";

// src/lib/canvas.ts
import { useEffect as useEffect4, useState as useState21 } from "react";
function fitCanvas(canvas, height) {
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const tall = height ?? canvas.clientHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(tall * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width, height: tall };
}
function colourOf2(el, token) {
  const before = el.style.color;
  el.style.color = `var(${token})`;
  const colour = getComputedStyle(el).color;
  el.style.color = before;
  return colour;
}
function useTheme() {
  const [version2, setVersion] = useState21(0);
  useEffect4(() => {
    const bump = () => setVersion((v) => v + 1);
    const watcher = typeof MutationObserver === "undefined" ? null : new MutationObserver(bump);
    watcher?.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const scheme = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    scheme?.addEventListener?.("change", bump);
    return () => {
      watcher?.disconnect();
      scheme?.removeEventListener?.("change", bump);
    };
  }, []);
  return version2;
}

// src/blocks/layers/geometry.ts
var SLAB = { width: 2.4, depth: 1.5, thick: 0.16, gap: 0.34, open: 0.5, pull: 0.6 };
function rotate([x, y, z], yaw, pitch) {
  const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
  const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
  return { x: x1, y: y * Math.cos(pitch) - z1 * Math.sin(pitch), depth: y * Math.sin(pitch) + z1 * Math.cos(pitch) };
}
function stackShapes(n, open, yaw, pitch, width, height) {
  const tall = n * SLAB.thick + (n - 1) * SLAB.gap + SLAB.open;
  const reach = Math.hypot(SLAB.width, SLAB.depth + SLAB.pull);
  const scale = Math.min(width * 0.6 / reach, height * 0.9 / (tall * Math.cos(pitch) + reach * Math.sin(pitch)));
  const cx = width * 0.36;
  const cy = height / 2;
  const screen = ([x, y, z]) => {
    const r = rotate([x, y - tall / 2, z], yaw, pitch);
    return { x: cx + r.x * scale, y: cy - r.y * scale };
  };
  const w = SLAB.width / 2;
  const d = SLAB.depth / 2;
  let floor = 0;
  return Array.from({ length: n }, (_, i) => {
    const z = (open[i] ?? 0) * SLAB.pull;
    const room = SLAB.open * (open[i] ?? 0) / 2;
    const bottom = floor + room;
    const top = bottom + SLAB.thick;
    floor = top + SLAB.gap + room;
    const face = (corners, strength) => ({ corners: corners.map(screen), strength });
    const faces = [];
    const side = Math.sin(yaw) > 0 ? -w : w;
    if (Math.sin(yaw) !== 0) faces.push(face([[side, bottom, z - d], [side, bottom, z + d], [side, top, z + d], [side, top, z - d]], 0.62));
    faces.push(face([[-w, bottom, z + d], [w, bottom, z + d], [w, top, z + d], [-w, top, z + d]], 0.5));
    const roof = face([[-w, top, z - d], [w, top, z - d], [w, top, z + d], [-w, top, z + d]], 0.22);
    faces.push(roof);
    const edge = roof.corners.reduce((a, b) => b.x > a.x ? b : a);
    return { faces, label: { x: edge.x + 12, y: edge.y + 2 } };
  });
}
function inside(corners, x, y) {
  let hit = false;
  for (let a = 0, b = corners.length - 1; a < corners.length; b = a++) {
    const p = corners[a];
    const q = corners[b];
    if (p.y > y !== q.y > y && x < (q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x) hit = !hit;
  }
  return hit;
}
function slabAt(shapes, x, y) {
  for (let k = shapes.length - 1; k >= 0; k--) {
    if (shapes[k].faces.some((f) => inside(f.corners, x, y))) return k;
  }
  return null;
}

// src/blocks/layers/Layers.tsx
import { jsx as jsx52, jsxs as jsxs48 } from "react/jsx-runtime";
var TURN = 40;
var START_YAW = 28;
var PITCH = 30;
var OPEN_MS = 340;
var TONE_TOKEN = {
  blue: "--hb-chart-1",
  amber: "--hb-chart-2",
  green: "--hb-chart-3",
  violet: "--hb-chart-4",
  accent: "--hb-accent",
  grey: "--hb-muted"
};
var rad = (deg3) => deg3 * Math.PI / 180;
function Layers({ title, caption: caption2, layers }) {
  const canvas = useRef14(null);
  const shapes = useRef14([]);
  const drag = useRef14(null);
  const [at2, setAt] = useState22(0);
  const [yaw, setYaw] = useState22(START_YAW);
  const open = useOpening(at2, layers.length);
  const width = useWidth(canvas);
  const theme = useTheme();
  const layer = layers[at2];
  const go = (i) => setAt(Math.max(0, Math.min(layers.length - 1, i)));
  const turn = (by) => setYaw((was) => Math.max(-TURN, Math.min(TURN, was + by)));
  useEffect5(() => {
    const el = canvas.current;
    const fit = el && fitCanvas(el);
    if (!el || !fit) return;
    shapes.current = stackShapes(layers.length, open, rad(yaw), rad(PITCH), fit.width, fit.height);
    paint(fit.ctx, el, fit.width, fit.height, shapes.current, layers.map((l) => l.tone), layers.map((l) => l.label), open);
  }, [open, yaw, width, theme, layers]);
  function onPointerDown(e) {
    drag.current = { x: e.clientX, moved: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    drag.current = { x: e.clientX, moved: drag.current.moved + Math.abs(dx) };
    turn(dx * 0.5);
  }
  function onPointerUp(e) {
    if (drag.current && drag.current.moved < 5) {
      const box = e.currentTarget.getBoundingClientRect();
      const hit = slabAt(shapes.current, e.clientX - box.left, e.clientY - box.top);
      if (hit !== null) go(hit);
    }
    drag.current = null;
  }
  function onCanvasKey(e) {
    const moves = {
      ArrowLeft: () => turn(-5),
      ArrowRight: () => turn(5),
      ArrowUp: () => go(at2 + 1),
      ArrowDown: () => go(at2 - 1)
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    moves[e.key]();
  }
  function onSideKey(e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    go(at2 + (e.key === "ArrowRight" ? 1 : -1));
  }
  const plainNote = layer.note ? ` ${layer.note.replace(/\*\*/g, "")}` : "";
  return /* @__PURE__ */ jsxs48("div", { className: "hb-card hb-layers", children: [
    title && /* @__PURE__ */ jsx52("div", { className: "hb-card-title", children: title }),
    /* @__PURE__ */ jsxs48("div", { className: "hb-layers-body", children: [
      /* @__PURE__ */ jsxs48("div", { className: "hb-layers-stage", children: [
        /* @__PURE__ */ jsx52(
          "canvas",
          {
            ref: canvas,
            className: "hb-layers-canvas",
            tabIndex: 0,
            role: "img",
            "aria-label": `${title ?? "Layers"} in 3D, ${layer.label} pulled out, ${at2 + 1} of ${layers.length}.${plainNote}`,
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onPointerCancel: () => {
              drag.current = null;
            },
            onKeyDown: onCanvasKey
          }
        ),
        /* @__PURE__ */ jsx52("p", { className: "hb-layers-hint", children: "Drag the drawing, or use \u2190 \u2192 on it, to turn it; \u2191 \u2193 change the slab." }),
        caption2 && /* @__PURE__ */ jsx52("p", { className: "hb-layers-caption", children: caption2 })
      ] }),
      /* @__PURE__ */ jsxs48("div", { className: "hb-layers-side", onKeyDown: onSideKey, children: [
        /* @__PURE__ */ jsxs48("div", { className: "hb-steps-head", children: [
          /* @__PURE__ */ jsx52("div", { className: "hb-steps-title", children: layer.label }),
          /* @__PURE__ */ jsx52("span", { className: "hb-steps-place", children: `${at2 + 1} of ${layers.length}` })
        ] }),
        /* @__PURE__ */ jsx52("div", { className: "hb-steps-body", "aria-live": "polite", children: layer.note && /* @__PURE__ */ jsx52("p", { className: "hb-steps-text", children: /* @__PURE__ */ jsx52(InlineText, { text: layer.note }) }) }),
        /* @__PURE__ */ jsx52("div", { className: "hb-steps-foot", children: /* @__PURE__ */ jsxs48("div", { className: "hb-steps-moves", children: [
          /* @__PURE__ */ jsx52("button", { type: "button", className: "hb-pill", disabled: at2 === 0, onClick: () => go(at2 - 1), children: "Back" }),
          /* @__PURE__ */ jsx52("button", { type: "button", className: "hb-pill hb-pill-solid", disabled: at2 === layers.length - 1, onClick: () => go(at2 + 1), children: "Next" })
        ] }) }),
        /* @__PURE__ */ jsx52("ol", { className: "hb-layers-list", "aria-label": "Slabs", children: layers.map((l, i) => /* @__PURE__ */ jsx52("li", { children: /* @__PURE__ */ jsx52("button", { type: "button", className: "hb-layers-slab", "aria-pressed": i === at2, onClick: () => go(i), children: l.label }) }, i)) })
      ] })
    ] })
  ] });
}
function useOpening(at2, n) {
  const [open, setOpen] = useState22(() => Array.from({ length: n }, (_, i) => i === at2 ? 1 : 0));
  const now = useRef14(open);
  now.current = open;
  useEffect5(() => {
    const target = Array.from({ length: n }, (_, i) => i === at2 ? 1 : 0);
    if (lessMotion() || typeof requestAnimationFrame !== "function") return setOpen(target);
    const from = now.current;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const p = Math.min(1, (time - start) / OPEN_MS);
      const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      setOpen(target.map((v, k) => (from[k] ?? 0) + (v - (from[k] ?? 0)) * eased));
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [at2, n]);
  return open;
}
function paint(ctx, el, width, height, shapes, tones, labels2, open) {
  const surface = colourOf2(el, "--hb-surface");
  const ink = colourOf2(el, "--hb-ink");
  const accent = colourOf2(el, "--hb-accent");
  const font = getComputedStyle(el).fontFamily || "system-ui";
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 1;
  ctx.textBaseline = "middle";
  shapes.forEach((shape, i) => {
    const lit = (open[i] ?? 0) > 0.5;
    const tone4 = lit ? accent : colourOf2(el, TONE_TOKEN[tones[i]]);
    shape.faces.forEach((face, f) => {
      const roof = f === shape.faces.length - 1;
      ctx.beginPath();
      face.corners.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath();
      ctx.shadowColor = accent;
      ctx.shadowBlur = lit && roof ? 18 * (open[i] ?? 0) : 0;
      ctx.globalAlpha = 1;
      ctx.fillStyle = surface;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = roof && lit ? 0.45 : face.strength;
      ctx.fillStyle = tone4;
      ctx.fill();
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = ink;
      ctx.stroke();
    });
    ctx.globalAlpha = lit ? 1 : 0.65;
    ctx.fillStyle = lit ? accent : ink;
    ctx.font = `${lit ? 700 : 600} 12.5px ${font}`;
    ctx.fillText(labels2[i], shape.label.x, shape.label.y);
  });
  ctx.globalAlpha = 1;
}

// src/blocks/layers/read.ts
var TONES5 = ["blue", "amber", "green", "violet", "accent", "grey"];
function readLayers(raw, here) {
  const layers = [];
  (firstList([raw.layers, raw.levels]) ?? []).forEach((l, i) => {
    const label2 = firstText([l?.label, l?.title, l?.name], 24);
    if (!label2) return here.at("layers").at(i).drop("layer needs a label");
    const tone4 = TONES5.includes(l.tone) ? l.tone : "blue";
    layers.push(clean({ label: label2, tone: tone4, note: firstText([l.note, l.text, l.description], 280) }));
  });
  if (layers.length < 2) return here.drop("layers needs at least 2 slabs");
  return clean({
    type: "layers",
    title: str(raw.title, 80),
    caption: str(raw.caption, 200),
    layers: keepFirst(layers, 12, here, "layers")
  });
}

// src/blocks/list/read.ts
var MAX_ITEMS3 = 12;
function readList2(raw, here) {
  const list = firstList([raw.items, raw.rows]);
  if (!list) return here.drop("list needs items");
  const items = [];
  list.forEach((item, i) => {
    const row = readListItem(item);
    if (!row) {
      here.at("items").at(i).drop("row has no title");
      return;
    }
    if (actsBeforeTheModel(row.run)) {
      here.at("items").at(i).drop(NO_SEND);
      return;
    }
    items.push(row);
  });
  if (!items.length) return here.drop("list has no row with a title");
  const ranked = raw.ranked === true || raw.numbered === true;
  const max = typeof raw.max === "number" && isFinite(raw.max) && raw.max > 0 ? raw.max : void 0;
  return clean({
    type: "list",
    title: firstText([raw.title], 60),
    ranked,
    max,
    items: keepFirst(items, MAX_ITEMS3, here, "rows")
  });
}
function readListItem(item) {
  if (typeof item === "string") {
    const title2 = firstText([item], 80);
    return title2 ? { title: title2 } : null;
  }
  if (!item || typeof item !== "object") return null;
  const named = firstText([item.title, item.name, item.label], 80);
  const title = named ?? firstText([item.text], 160);
  if (!title) return null;
  const textUnder = named ? item.text : void 0;
  const bar = typeof item.bar === "number" && isFinite(item.bar) && item.bar >= 0 ? item.bar : void 0;
  return clean({
    title,
    subtitle: firstWords([item.subtitle, item.description, item.detail, item.note, textUnder], 160),
    value: valueOf2(item, bar),
    bar,
    icon: icon(item.icon),
    image: https(item.image),
    run: firstText([item.run], 300),
    url: https(item.url)
  });
}
function valueOf2(item, bar) {
  for (const field of ["value", "price", "rating", "score", "meta", "badge"]) {
    if (!(field in item)) continue;
    if (item[field] === null) return "\u2013";
    const text = firstTextOrNumber([item[field]], 30);
    if (text !== void 0) return text;
  }
  return bar === void 0 ? void 0 : firstTextOrNumber([bar], 30);
}

// src/blocks/progress/Progress.tsx
import { Fragment as Fragment17, jsx as jsx53, jsxs as jsxs49 } from "react/jsx-runtime";
function trackShare(value, goal, steps) {
  if (value === null || goal === null) return 0;
  if (!steps.length) return Math.max(0, Math.min(1, value / goal));
  if (value <= steps[0].at) return 0;
  for (let k = 1; k < steps.length; k++) {
    if (value < steps[k].at) return (k - 1 + (value - steps[k - 1].at) / (steps[k].at - steps[k - 1].at)) / (steps.length - 1);
  }
  return 1;
}
function amountOf(value, goal, unit) {
  const left = value === null ? "no data" : fmt(value, unit);
  if (goal === null) return value === null ? "no data / no data" : `${left} / no data`;
  const plain2 = fmt(goal);
  const joined = fmt(goal, unit);
  if (!unit || joined !== plain2 && joined !== `${plain2} ${unit}`) return `${left} / ${joined}`;
  return `${value === null ? left : fmt(value)} / ${plain2} ${unit}`;
}
function percentOf(value, goal) {
  if (value === null || goal === null) return 0;
  return Math.round(Math.max(0, Math.min(1, value / goal)) * 100);
}
function zoneTone(value, thresholds, fallback = "good", goal = Infinity) {
  if (value === null) return fallback;
  const toned = thresholds.filter((t) => t.tone !== void 0).sort((a, b) => a.at - b.at);
  if (!toned.length) return fallback;
  let from = 0;
  let last;
  for (const mark of toned) {
    const to = Math.min(mark.at, goal);
    if (to <= from) continue;
    if (value <= to) return mark.tone;
    from = to;
    last = mark.tone;
  }
  return last ?? fallback;
}
var place = (at2, goal) => at2 === null || goal === null ? 0 : Math.max(0, Math.min(1, at2 / goal));
var pctOf = (share) => `${Math.round(share * 1e4) / 100}%`;
function bandsOf(thresholds, goal) {
  const bands = [];
  let from = 0;
  for (const t of [...thresholds].sort((a, b) => a.at - b.at)) {
    if (!t.tone) continue;
    const to = Math.max(from, place(t.at, goal));
    if (to > from) bands.push({ from, to, tone: t.tone });
    from = to;
  }
  return bands;
}
function Progress({ title, value, goal, unit, steps, shape = "line", show_percent, tone: tone4, thresholds = [], segments = [] }) {
  const marks = thresholds.length ? thresholds : [];
  const checkpoints = marks.length ? [] : steps;
  const ring = shape === "circle" || shape === "dashboard";
  const share = ring ? place(value, goal) : trackShare(value, goal, checkpoints);
  const percent = percentOf(value, goal);
  const active = zoneTone(value, marks, tone4 ?? "good", goal ?? Infinity);
  return /* @__PURE__ */ jsxs49("div", { className: `hb-card hb-progress hb-progress-tone-${active}`, children: [
    /* @__PURE__ */ jsxs49("div", { className: "hb-progress-head", children: [
      /* @__PURE__ */ jsx53("span", { className: "hb-progress-icon", children: /* @__PURE__ */ jsx53(Icon, { name: "trophy", size: 19, stroke: 2.2 }) }),
      /* @__PURE__ */ jsx53("span", { className: "hb-card-title", children: title }),
      /* @__PURE__ */ jsxs49("span", { className: "hb-progress-amount", children: [
        /* @__PURE__ */ jsx53(Icon, { name: "flame", size: 15, stroke: 2.2 }),
        amountOf(value, goal, unit)
      ] }),
      show_percent && !ring && /* @__PURE__ */ jsxs49("span", { className: "hb-progress-pct", children: [
        percent,
        "%"
      ] })
    ] }),
    ring ? /* @__PURE__ */ jsx53(Ring2, { shape, share, percent: show_percent ? percent : null, marks, segments, goal }) : segments.length ? /* @__PURE__ */ jsx53(Segments, { segments, goal, unit }) : checkpoints.length ? /* @__PURE__ */ jsx53(Checkpoints, { steps: checkpoints, value, share, unit }) : /* @__PURE__ */ jsx53(Bar2, { share, marks, goal, unit })
  ] });
}
function Bar2({ share, marks, goal, unit }) {
  const bands = bandsOf(marks, goal);
  const track = `hb-progress-track${marks.length ? " hb-progress-track-zoned" : ""}`;
  const body = /* @__PURE__ */ jsxs49(Fragment17, { children: [
    /* @__PURE__ */ jsxs49("div", { className: track, children: [
      bands.map((b, k) => /* @__PURE__ */ jsx53(
        "span",
        {
          className: `hb-progress-band hb-progress-band-${b.tone}`,
          style: { left: pctOf(b.from), width: pctOf(b.to - b.from) }
        },
        k
      )),
      /* @__PURE__ */ jsx53("span", { className: "hb-progress-fill", style: { width: pctOf(share) } })
    ] }),
    marks.map((m, k) => /* @__PURE__ */ jsx53("span", { className: "hb-progress-mark", style: { left: pctOf(place(m.at, goal)) } }, k)),
    /* @__PURE__ */ jsx53(MarkLabels, { marks, goal, unit })
  ] });
  return marks.length ? /* @__PURE__ */ jsx53("div", { className: "hb-progress-line", children: body }) : body;
}
function MarkLabels({ marks, goal, unit }) {
  const labelled = marks.filter((m) => m.label !== void 0);
  if (!labelled.length) return null;
  return /* @__PURE__ */ jsx53("div", { className: "hb-progress-mark-labels", children: labelled.map((m, k) => /* @__PURE__ */ jsx53("span", { style: { left: pctOf(Math.min(0.96, Math.max(0.04, place(m.at, goal)))) }, children: typeof m.label === "number" ? fmt(m.label, unit) : m.label }, k)) });
}
function Segments({ segments, goal, unit }) {
  let at2 = 0;
  const parts2 = segments.map((s, k) => {
    const from = at2;
    at2 = Math.min(1, at2 + (goal === null ? 0 : Math.max(0, s.value / goal)));
    return { key: k, left: from, width: at2 - from, label: s.label, value: s.value, tone: s.tone ?? "good" };
  });
  return /* @__PURE__ */ jsxs49(Fragment17, { children: [
    /* @__PURE__ */ jsx53("div", { className: "hb-progress-track hb-progress-track-zoned hb-progress-track-parts", children: parts2.filter((p) => p.width > 0).map((p) => /* @__PURE__ */ jsx53(
      "span",
      {
        className: `hb-progress-seg hb-progress-seg-${p.tone}`,
        style: { left: pctOf(p.left), width: pctOf(p.width) }
      },
      p.key
    )) }),
    parts2.some((p) => p.label) && /* @__PURE__ */ jsx53("div", { className: "hb-legend", children: parts2.filter((p) => p.label).map((p) => /* @__PURE__ */ jsxs49("span", { className: "hb-legend-item", children: [
      /* @__PURE__ */ jsx53("i", { className: `hb-legend-dot hb-progress-dot-${p.tone}` }),
      p.label,
      /* @__PURE__ */ jsx53("span", { className: "hb-legend-value", children: fmt(p.value, unit) })
    ] }, p.key)) })
  ] });
}
function Checkpoints({ steps, value, share, unit }) {
  const n = steps.length;
  const edge = `${50 / n}%`;
  const span = (n - 1) / n * 100;
  return /* @__PURE__ */ jsxs49(Fragment17, { children: [
    /* @__PURE__ */ jsxs49("div", { className: "hb-progress-nodes", children: [
      /* @__PURE__ */ jsx53("span", { className: "hb-progress-track hb-progress-track-steps", style: { left: edge, right: edge } }),
      /* @__PURE__ */ jsx53("span", { className: "hb-progress-fill hb-progress-fill-steps", style: { left: edge, width: `${span * share}%` } }),
      steps.map((s, k) => {
        const done = value !== null && value >= s.at;
        return /* @__PURE__ */ jsx53("span", { className: done ? "hb-progress-node hb-progress-node-done" : "hb-progress-node", style: { left: `${(k + 0.5) / n * 100}%` }, children: /* @__PURE__ */ jsx53(Icon, { name: done ? "check" : "lock", size: 12, stroke: 2.6 }) }, k);
      })
    ] }),
    /* @__PURE__ */ jsx53("div", { className: "hb-progress-labels", style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }, children: steps.map((s, k) => /* @__PURE__ */ jsx53("span", { children: typeof s.label === "number" ? fmt(s.label, unit) : s.label }, k)) })
  ] });
}
var RING_R = 50;
function spot(at2, radius, shape) {
  const start = shape === "dashboard" ? -135 : 0;
  const sweep = shape === "dashboard" ? 270 : 360;
  const angle = (start + sweep * at2) * Math.PI / 180;
  return [60 + radius * Math.sin(angle), 60 - radius * Math.cos(angle)];
}
function ringLength(shape) {
  return 2 * Math.PI * RING_R * (shape === "dashboard" ? 270 / 360 : 1);
}
function startTurn(shape) {
  return `rotate(${shape === "dashboard" ? 135 : -90} 60 60)`;
}
function Ring2({ shape, share, percent, marks, segments, goal }) {
  const length = ringLength(shape);
  const track = shape === "dashboard" ? /* @__PURE__ */ jsx53("path", { className: "hb-progress-ring-track", d: "M 25 95 A 50 50 0 1 1 95 95" }) : /* @__PURE__ */ jsx53("circle", { className: "hb-progress-ring-track", cx: "60", cy: "60", r: RING_R });
  let at2 = 0;
  const parts2 = segments.map((s) => {
    const from = at2;
    at2 = Math.min(1, at2 + (goal === null ? 0 : Math.max(0, s.value / goal)));
    return { from, to: at2, tone: s.tone ?? "good" };
  });
  return /* @__PURE__ */ jsxs49("div", { className: `hb-progress-ring${shape === "dashboard" ? " hb-progress-ring-dash" : ""}`, children: [
    /* @__PURE__ */ jsxs49("svg", { viewBox: "0 0 120 120", "aria-hidden": "true", children: [
      track,
      parts2.length ? parts2.filter((p) => p.to > p.from).map((p, k) => /* @__PURE__ */ jsx53(
        "circle",
        {
          className: `hb-progress-ring-fill hb-progress-ring-${p.tone}`,
          cx: "60",
          cy: "60",
          r: RING_R,
          transform: startTurn(shape),
          strokeDasharray: `${length * (p.to - p.from)} ${length}`,
          strokeDashoffset: -length * p.from
        },
        k
      )) : /* @__PURE__ */ jsx53(
        "circle",
        {
          className: "hb-progress-ring-fill",
          cx: "60",
          cy: "60",
          r: RING_R,
          transform: startTurn(shape),
          strokeDasharray: `${length * share} ${length}`
        }
      ),
      marks.map((m, k) => {
        const [x1, y1] = spot(place(m.at, goal), RING_R - 9, shape);
        const [x2, y2] = spot(place(m.at, goal), RING_R + 9, shape);
        return /* @__PURE__ */ jsx53("line", { className: "hb-progress-ring-mark", x1, y1, x2, y2 }, k);
      })
    ] }),
    percent !== null && /* @__PURE__ */ jsxs49("span", { className: "hb-progress-ring-pct", children: [
      percent,
      "%"
    ] })
  ] });
}

// src/blocks/progress/read.ts
var TONES6 = {
  good: "good",
  success: "good",
  positive: "good",
  ok: "good",
  warn: "warn",
  warning: "warn",
  caution: "warn",
  bad: "bad",
  danger: "bad",
  negative: "bad",
  error: "bad"
};
var SHAPES = { line: "line", bar: "line", circle: "circle", ring: "circle", dashboard: "dashboard", gauge: "dashboard" };
function progressTone(v) {
  return typeof v === "string" ? TONES6[v.toLowerCase()] : void 0;
}
function progressShape(v) {
  return typeof v === "string" ? SHAPES[v.toLowerCase()] : void 0;
}
function readStep(raw, here) {
  const label2 = str(raw?.label, 28) ?? num(raw?.label);
  const at2 = num(raw?.at);
  if (label2 === void 0 || label2 === null || at2 === null) {
    return here.drop("checkpoint needs a label and a number `at`");
  }
  return { label: label2, at: at2 };
}
function readThreshold(raw, here) {
  const at2 = num(raw?.at);
  if (at2 === null) return here.drop("threshold needs a number `at`");
  const label2 = str(raw?.label, 28) ?? num(raw?.label);
  return clean({ at: at2, label: label2 === null ? void 0 : label2, tone: progressTone(raw?.tone) });
}
function readSegment(raw, here) {
  const value = num(raw?.value);
  if (value === null || value < 0) return here.drop("segment needs a number `value` of 0 or more");
  return clean({ value, label: str(raw?.label, 28), tone: progressTone(raw?.tone) });
}
function readProgress(raw, here) {
  const title = str(raw.title, 40);
  if (!title) return here.drop("progress needs a title");
  const value = num(raw.value);
  if (value === null && raw.value !== null) return here.drop("progress needs a numeric value");
  const goal = num(raw.goal);
  if (goal === null && raw.goal !== null) return here.drop("progress needs a goal above 0");
  if (goal !== null && goal <= 0) return here.drop("progress needs a goal above 0");
  const thresholds = [];
  const rawThresholds = Array.isArray(raw.thresholds) ? raw.thresholds : [];
  rawThresholds.forEach((t, i) => {
    const mark = readThreshold(t, here.at("thresholds").at(i));
    if (mark) thresholds.push(mark);
  });
  thresholds.sort((a, b) => a.at - b.at);
  const steps = [];
  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  if (thresholds.length && rawSteps.length) {
    here.at("steps").drop("thresholds replace steps");
  } else {
    rawSteps.forEach((st, i) => {
      const step = readStep(st, here.at("steps").at(i));
      if (step) steps.push(step);
    });
    steps.sort((a, b) => a.at - b.at);
  }
  const segments = [];
  const rawSegments = Array.isArray(raw.segments) ? raw.segments : [];
  rawSegments.forEach((s, i) => {
    const segment = readSegment(s, here.at("segments").at(i));
    if (segment) segments.push(segment);
  });
  return clean({
    type: "progress",
    title,
    value,
    goal,
    unit: str(raw.unit, 12),
    shape: progressShape(raw.shape),
    show_percent: raw.show_percent === true ? true : void 0,
    tone: progressTone(raw.tone),
    steps: keepFirst(steps, 6, here, "checkpoints"),
    thresholds: thresholds.length ? keepFirst(thresholds, 6, here, "thresholds") : void 0,
    segments: segments.length ? keepFirst(segments, 5, here, "segments") : void 0
  });
}

// src/blocks/simulate/read.ts
var ID3 = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;
var MAX_INPUTS2 = 4;
var MAX_VALUES = 8;
var MAX_PILES = 3;
var MAX_STEPS = 1e3;
var MAX_SECONDS = 60;
var DEFAULT_SECONDS = 10;
function readSimulate(raw, here) {
  const t = readTime(raw.t);
  if (!t) return here.drop("t needs a name (not a helper's) and to above 0");
  const taken = /* @__PURE__ */ new Set([t.name]);
  const values = [];
  const rawValues = raw.values && typeof raw.values === "object" && !Array.isArray(raw.values) ? raw.values : {};
  for (const [name, v] of Object.entries(rawValues)) {
    const n = num(v);
    if (!ID3.test(name) || isHelper(name) || taken.has(name) || n === null) {
      here.at("values").drop(`value "${name}" left out: a new name and a number, please`);
      continue;
    }
    taken.add(name);
    values.push([name, n]);
  }
  const inputs = [];
  (firstList([raw.inputs, raw.sliders]) ?? []).forEach((item, i) => {
    const input = readInput(item, here.at("inputs").at(i));
    if (!input) return;
    if (taken.has(input.id)) return here.at("inputs").at(i).drop(`name "${input.id}" is used twice`);
    taken.add(input.id);
    inputs.push(input);
  });
  const view = raw.view && typeof raw.view === "object" ? raw.view : {};
  const piles = [];
  (firstList([view.piles, view.series, raw.piles, raw.series]) ?? []).forEach((p, i) => {
    const pile = readPile(p, taken, here.at("view").at("piles").at(i));
    if (pile) piles.push(pile);
  });
  if (!piles.length) return here.drop("simulate has no pile it can work out");
  const per = num(view.per);
  return clean({
    type: "simulate",
    title: firstText([raw.title], 80),
    t,
    inputs: keepFirst(inputs, MAX_INPUTS2, here, "inputs"),
    values: keepFirst(values, MAX_VALUES, here, "values"),
    view: view.kind === "chart" ? "chart" : "dots",
    per: per !== null && per > 0 ? per : void 0,
    start: str(view.start, 40),
    piles: keepFirst(piles, MAX_PILES, here, "piles"),
    unit: str(raw.unit, 12),
    source: str(raw.source, 120)
  });
}
function readTime(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = str(raw.name, 24);
  const to = num(raw.to);
  if (!name || !ID3.test(name) || isHelper(name) || to === null || to <= 0) return null;
  const given = num(raw.step);
  const step = Math.max(given !== null && given > 0 ? given : 1, to / MAX_STEPS);
  const speed = num(raw.speed);
  const seconds = speed !== null && speed > 0 ? Math.min(MAX_SECONDS, to / speed) : DEFAULT_SECONDS;
  return clean({ name, to, step, unit: str(raw.unit, 12), seconds });
}
function readPile(p, names, here) {
  const name = firstText([p?.name, p?.label], 40);
  const formula = firstText([p?.formula, p?.expr], 300);
  if (!name || !formula) return here.drop("pile needs a name and a formula");
  try {
    const unknown = namesIn(parseFormula(formula)).filter((n) => !names.has(n));
    if (unknown.length) return here.drop(`formula uses ${unknown.join(", ")}, which nothing gives`);
  } catch (e) {
    return here.drop(`formula can't be read (${e.message})`);
  }
  return clean({ name, formula, adds: firstText([p.adds], 40) });
}

// src/blocks/simulate/Simulate.tsx
import { useEffect as useEffect7, useMemo as useMemo10, useRef as useRef17, useState as useState23 } from "react";

// src/blocks/simulate/Piles.tsx
import { useEffect as useEffect6, useRef as useRef15 } from "react";

// src/blocks/simulate/sim.ts
var MAX_DOTS = 600;
var DEFAULT_DOTS = 150;
function whole(t, step) {
  return Math.round(Math.floor(t / step + 1e-9) * step * 1e9) / 1e9;
}
function timesOf(to, step) {
  const out = [];
  for (let k = 0; k * step <= to + 1e-9; k++) out.push(whole(k * step, step));
  return out;
}
function niceAbove(v) {
  const power = 10 ** Math.floor(Math.log10(v));
  const m = v / power;
  return (m <= 1 + 1e-9 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * power;
}
function dotPer(per, most) {
  if (!(most > 0)) return per ?? 1;
  if (per !== void 0 && most / per <= MAX_DOTS) return per;
  return niceAbove(most / (per === void 0 ? DEFAULT_DOTS : MAX_DOTS));
}
function dotColour(n, start, counts, k) {
  const bands = [start, ...counts.slice(0, k + 1)];
  const band = bands.findIndex((limit) => n < limit);
  return band < 0 ? k + 1 : band;
}

// src/blocks/simulate/Piles.tsx
import { Fragment as Fragment18, jsx as jsx54, jsxs as jsxs50 } from "react/jsx-runtime";
var GROW_MS = 280;
var DOT = 14;
function Piles({ piles, amounts, start, per, most, playing, unit, label: label2 }) {
  const counts = amounts.map((a) => Math.max(0, Math.round((a ?? 0) / per)));
  const startDots = Math.max(0, Math.round(start / per));
  const tallest = Math.max(1, ...most.map((m) => Math.round(m / per)));
  return /* @__PURE__ */ jsxs50(Fragment18, { children: [
    /* @__PURE__ */ jsx54("div", { className: "hb-sim-piles", children: piles.map((pile, k) => /* @__PURE__ */ jsx54(
      Pile,
      {
        k,
        name: pile.name,
        amount: amounts[k],
        counts,
        startDots,
        tallest,
        playing,
        unit
      },
      k
    )) }),
    /* @__PURE__ */ jsxs50("div", { className: "hb-legend", children: [
      /* @__PURE__ */ jsxs50("span", { className: "hb-legend-item", children: [
        /* @__PURE__ */ jsx54("i", { className: "hb-legend-dot", style: { background: partColour(0) } }),
        `${label2 ?? "Start"} (a dot is ${fmt(per, unit, { full: true })})`
      ] }),
      piles.map((pile, k) => /* @__PURE__ */ jsxs50("span", { className: "hb-legend-item", children: [
        /* @__PURE__ */ jsx54("i", { className: "hb-legend-dot", style: { background: partColour(k + 1) } }),
        pile.adds ?? pile.name
      ] }, k))
    ] })
  ] });
}
function Pile({ k, name, amount, counts, startDots, tallest, playing, unit }) {
  const canvas = useRef15(null);
  const born = useRef15([]);
  const width = useWidth(canvas);
  const theme = useTheme();
  const count2 = counts[k];
  const cols = Math.max(20, Math.floor(width / DOT));
  const size = width / cols;
  const height = Math.ceil(tallest / cols) * size;
  const shown = amount === null ? "\u2013" : fmt(amount, unit, { full: true });
  useEffect6(() => {
    const el = canvas.current;
    if (!el) return;
    const grow = playing && !lessMotion();
    let frame = 0;
    const draw = () => {
      const fit = fitCanvas(el, height);
      if (!fit) return;
      const now = performance.now();
      const palette = [1, 2, 3, 4].map((i) => colourOf2(el, `--hb-chart-${i}`));
      born.current.length = Math.min(born.current.length, count2);
      while (born.current.length < count2) born.current.push(grow ? now : 0);
      let growing = false;
      fit.ctx.clearRect(0, 0, fit.width, fit.height);
      for (let n = 0; n < count2; n++) {
        const g = Math.min(1, (now - born.current[n]) / GROW_MS);
        if (g < 1) growing = true;
        fit.ctx.fillStyle = palette[dotColour(n, startDots, counts, k)];
        fit.ctx.beginPath();
        fit.ctx.arc(n % cols * size + size / 2, fit.height - (Math.floor(n / cols) * size + size / 2), size * 0.38 * g, 0, Math.PI * 2);
        fit.ctx.fill();
      }
      if (growing) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [count2, counts.join(), startDots, width, height, theme]);
  return /* @__PURE__ */ jsxs50("div", { className: "hb-sim-pile", children: [
    /* @__PURE__ */ jsx54("div", { className: "hb-sim-pile-name", children: name }),
    /* @__PURE__ */ jsx54("div", { className: "hb-sim-amount", children: shown }),
    /* @__PURE__ */ jsx54("canvas", { ref: canvas, className: "hb-sim-canvas", style: { height }, role: "img", "aria-label": `${name}: ${shown}, ${count2} dots` })
  ] });
}

// src/blocks/simulate/SimChart.tsx
import { useRef as useRef16 } from "react";
import { jsx as jsx55, jsxs as jsxs51 } from "react/jsx-runtime";
var HEIGHT = 220;
var PAD = { left: 52, right: 12, top: 10, bottom: 22 };
function SimChart({ piles, lines, times, index, unit }) {
  const box = useRef16(null);
  const width = useWidth(box);
  const to = times[times.length - 1];
  const top = Math.max(1e-9, ...lines.flat().map((v) => v ?? 0));
  const yStep = niceAbove(top / 4);
  const yMax = Math.ceil(top / yStep) * yStep;
  const xStep = niceAbove(to / 5);
  const x = (t) => PAD.left + t / to * (width - PAD.left - PAD.right);
  const y = (v) => HEIGHT - PAD.bottom - v / yMax * (HEIGHT - PAD.top - PAD.bottom);
  const yTicks = Array.from({ length: Math.round(yMax / yStep) + 1 }, (_, k) => k * yStep);
  const xTicks = Array.from({ length: Math.floor(to / xStep + 1e-9) + 1 }, (_, k) => k * xStep);
  const now = times[index];
  const label2 = piles.map((p, k) => `${p.name} ${valueText(lines[k][index], unit)}`).join(", ");
  return /* @__PURE__ */ jsxs51("div", { ref: box, className: "hb-sim-chart", children: [
    /* @__PURE__ */ jsxs51("svg", { width: "100%", height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}`, role: "img", "aria-label": `Line chart at ${fmt(now)}: ${label2}`, children: [
      yTicks.map((v) => /* @__PURE__ */ jsxs51("g", { children: [
        /* @__PURE__ */ jsx55("line", { x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v), className: "hb-sim-grid" }),
        /* @__PURE__ */ jsx55("text", { x: PAD.left - 6, y: y(v) + 4, textAnchor: "end", children: fmt(v, unit) })
      ] }, v)),
      xTicks.map((t) => /* @__PURE__ */ jsx55("text", { x: x(t), y: HEIGHT - 6, textAnchor: "middle", children: fmt(t) }, t)),
      piles.map((_, k) => {
        const runs = lineRuns(lines[k].slice(0, index + 1).map((v, i) => v === null ? null : [x(times[i]), y(v)]));
        const last = lines[k][index];
        return /* @__PURE__ */ jsxs51("g", { style: { color: partColour(k + 1) }, children: [
          runs.map((run, j) => /* @__PURE__ */ jsx55("polyline", { points: run.pts.map(([cx, cy]) => `${cx.toFixed(1)},${cy.toFixed(1)}`).join(" "), className: "hb-sim-line" }, j)),
          last !== null && /* @__PURE__ */ jsx55("circle", { cx: x(now), cy: y(last), r: 4.5, className: "hb-sim-point" })
        ] }, k);
      })
    ] }),
    /* @__PURE__ */ jsx55("div", { className: "hb-legend", children: piles.map((p, k) => /* @__PURE__ */ jsxs51("span", { className: "hb-legend-item", children: [
      /* @__PURE__ */ jsx55("i", { className: "hb-legend-dot", style: { background: partColour(k + 1) } }),
      p.name,
      /* @__PURE__ */ jsx55("span", { className: "hb-legend-value", children: valueText(lines[k][index], unit) })
    ] }, k)) })
  ] });
}
function valueText(v, unit) {
  return v === null || v === void 0 ? "\u2013" : fmt(v, unit, { full: true });
}

// src/blocks/simulate/Simulate.tsx
import { jsx as jsx56, jsxs as jsxs52 } from "react/jsx-runtime";
function Simulate(block) {
  const { title, t: time, inputs, values: fixed, piles, unit, source } = block;
  const root = useRef17(null);
  const clock = useRef17(time.to);
  const [answers, write] = useStoredValue({
    door: "identity",
    initial: () => Object.fromEntries(inputs.map((x) => [x.id, x.value])),
    revive: (saved) => {
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
      const known = new Set(inputs.map((x) => x.id));
      const out = {};
      for (const [id, v] of Object.entries(saved)) {
        if (known.has(id) && typeof v === "number" && isFinite(v)) out[id] = v;
      }
      return out;
    },
    stored: (value) => value
  });
  const sliders = useMemo10(() => new Map(Object.entries(answers)), [answers]);
  const [view, setView] = useStoredValue({
    door: "identity",
    field: "~view",
    initial: () => block.view,
    revive: (saved) => saved === "dots" || saved === "chart" ? saved : null,
    stored: (value) => value
  });
  const [at2, setAt] = useState23(time.to);
  const [playing, setPlaying] = useState23(false);
  const trees = useMemo10(() => piles.map((p) => parseFormula(p.formula)), [piles]);
  const names = useMemo10(() => new Map([...fixed, ...sliders]), [fixed, sliders]);
  const times = useMemo10(() => timesOf(time.to, time.step), [time]);
  const lines = useMemo10(() => valuesOver(trees, names, time.name, times), [trees, names, time.name, times]);
  const most = useMemo10(() => {
    const tops = new Map([...fixed, ...inputs.map((x) => [x.id, x.max])]);
    const high = valuesOver(trees, tops, time.name, [time.to]);
    return trees.map((_, k) => Math.max(0, high[k][0] ?? 0, ...lines[k].map((v) => v ?? 0)));
  }, [trees, fixed, inputs, lines, time]);
  const per = dotPer(block.per, most.reduce((a, b) => a + b, 0));
  const index = Math.round(at2 / time.step);
  const amounts = lines.map((line) => line[index] ?? null);
  usePlay(playing, () => setPlaying(false), clock, time, setAt);
  usePauseWhenHidden(root, playing, () => setPlaying(false));
  function play() {
    if (playing) return setPlaying(false);
    if (clock.current >= time.to) {
      clock.current = 0;
      setAt(0);
    }
    setPlaying(true);
  }
  function scrub(v) {
    setPlaying(false);
    clock.current = v;
    setAt(v);
  }
  return /* @__PURE__ */ jsxs52("div", { ref: root, className: "hb-card hb-sim", children: [
    /* @__PURE__ */ jsxs52("div", { className: "hb-sim-head", children: [
      title && /* @__PURE__ */ jsx56("div", { className: "hb-card-title", children: /* @__PURE__ */ jsx56(InlineText, { text: title }) }),
      /* @__PURE__ */ jsxs52("div", { className: "hb-sim-switch", role: "group", "aria-label": "View", children: [
        /* @__PURE__ */ jsx56("button", { type: "button", "aria-pressed": view === "dots", onClick: () => setView("dots"), children: "Dots" }),
        /* @__PURE__ */ jsx56("button", { type: "button", "aria-pressed": view === "chart", onClick: () => setView("chart"), children: "Line chart" })
      ] })
    ] }),
    /* @__PURE__ */ jsxs52("div", { className: "hb-sim-controls", children: [
      /* @__PURE__ */ jsxs52("button", { type: "button", className: "hb-pill hb-pill-solid hb-sim-play", onClick: play, children: [
        /* @__PURE__ */ jsx56("svg", { width: "14", height: "14", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "currentColor", children: /* @__PURE__ */ jsx56("path", { d: playing ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5.5v13l10.5-6.5z" }) }),
        playing ? "Pause" : "Play"
      ] }),
      /* @__PURE__ */ jsxs52("label", { className: "hb-calc-slider hb-sim-time", children: [
        /* @__PURE__ */ jsxs52("span", { className: "hb-calc-head", children: [
          /* @__PURE__ */ jsx56("span", { className: "hb-calc-label", children: time.unit ? capital(time.unit) : time.name }),
          /* @__PURE__ */ jsx56("span", { className: "hb-calc-value", children: `${fmt(at2)} of ${fmt(time.to)}` })
        ] }),
        /* @__PURE__ */ jsx56(
          "input",
          {
            type: "range",
            className: "hb-range",
            min: 0,
            max: time.to,
            step: time.step,
            value: at2,
            "aria-label": time.unit ?? time.name,
            onChange: (e) => scrub(Number(e.target.value))
          }
        )
      ] }),
      inputs.map((input) => /* @__PURE__ */ jsx56(
        Slider,
        {
          input,
          value: sliders.get(input.id) ?? input.value,
          onMove: (v) => write({ ...answers, [input.id]: v })
        },
        input.id
      ))
    ] }),
    view === "dots" ? /* @__PURE__ */ jsx56(Piles, { piles, amounts, start: lines[0][0] ?? 0, per, most, playing, unit, label: block.start }) : /* @__PURE__ */ jsx56(SimChart, { piles, lines, times, index, unit }),
    source && /* @__PURE__ */ jsx56(Source, { text: source })
  ] });
}
function capital(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
function valuesOver(trees, names, tName, times) {
  const budget = newBudget(MAX_CHART_WORK);
  return trees.map((tree) => times.map((t) => evaluate(tree, new Map(names).set(tName, t), budget)));
}
function usePlay(playing, stop, clock, time, show) {
  useEffect7(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      clock.current = Math.min(time.to, clock.current + (now - last) / 1e3 * (time.to / time.seconds));
      last = now;
      show(whole(clock.current, time.step));
      if (clock.current >= time.to) return stop();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
}
function usePauseWhenHidden(root, playing, pause) {
  useEffect7(() => {
    if (!playing || !root.current || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(([entry2]) => {
      if (!entry2.isIntersecting) pause();
    });
    watcher.observe(root.current);
    return () => watcher.disconnect();
  }, [playing]);
}

// src/blocks/steps/read.ts
function readSteps(raw, here) {
  const list = firstList([raw.items, raw.steps]) ?? [];
  const items = [];
  list.forEach((s, i) => {
    const title = firstText([s?.title, s?.label], 80);
    if (!title) {
      here.at("items").at(i).drop("step needs a title");
      return;
    }
    const tick = num(s.tick);
    items.push(clean({
      title,
      text: firstText([s.text, s.body, s.description], 600),
      node: slug(s.node),
      image: https(s.image),
      holds: readHolds(s.holds, here.at("items").at(i).at("holds")),
      send: s.send === true ? true : void 0,
      tick: tick !== null && Number.isInteger(tick) && tick >= 1 && tick <= 20 ? tick : void 0
    }));
  });
  if (!items.length) return here.drop("steps has no titled step");
  return clean({ type: "steps", title: str(raw.title, 80), for: slug(raw.for) ?? slug(raw.flow), items: keepFirst(items, 12, here, "steps") });
}
function readHolds(raw, here) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return void 0;
  const holds = {};
  for (const [key, value] of Object.entries(raw).slice(0, 10)) {
    const id = slug(key);
    const chips = id === void 0 ? void 0 : readChips(value, here.at(id));
    if (id !== void 0 && chips !== void 0) holds[id] = chips;
  }
  return Object.keys(holds).length ? holds : void 0;
}

// src/blocks/steps/Steps.tsx
import { useEffect as useEffect8, useRef as useRef18, useState as useState24 } from "react";
import { jsx as jsx57, jsxs as jsxs53 } from "react/jsx-runtime";
function Steps({ title, for: flow, items }) {
  const [at2, setAt] = useState24(0);
  const [failed, setFailed] = useState24(() => /* @__PURE__ */ new Set());
  const setWalk = useSetWalk();
  const before = useRef18(null);
  const step = items[at2];
  const go = (to) => setAt(Math.max(0, Math.min(items.length - 1, to)));
  useEffect8(() => {
    if (flow !== void 0) setWalk(flow, { steps: items, at: at2, from: before.current });
    before.current = at2;
  }, [flow, items, at2, setWalk]);
  useEffect8(() => () => {
    if (flow !== void 0) setWalk(flow, void 0);
  }, [flow, setWalk]);
  function onKeyDown(e) {
    if (e.key === "ArrowRight") go(at2 + 1);
    else if (e.key === "ArrowLeft") go(at2 - 1);
    else return;
    e.preventDefault();
  }
  const photo = step.image && !failed.has(at2) ? step.image : void 0;
  return /* @__PURE__ */ jsxs53("div", { className: "hb-card hb-steps", role: "group", "aria-label": title ?? "Steps", onKeyDown, children: [
    /* @__PURE__ */ jsxs53("div", { className: "hb-steps-head", children: [
      title && /* @__PURE__ */ jsx57("div", { className: "hb-card-title", children: title }),
      /* @__PURE__ */ jsx57("span", { className: "hb-steps-place", children: `${at2 + 1} of ${items.length}` })
    ] }),
    /* @__PURE__ */ jsxs53("div", { className: "hb-steps-body", "aria-live": "polite", children: [
      /* @__PURE__ */ jsx57("div", { className: "hb-steps-title", children: step.title }),
      step.text && /* @__PURE__ */ jsx57("p", { className: "hb-steps-text", children: /* @__PURE__ */ jsx57(InlineText, { text: step.text }) }),
      photo && /* @__PURE__ */ jsx57(
        "img",
        {
          className: "hb-steps-photo",
          src: photo,
          alt: "",
          loading: "lazy",
          referrerPolicy: "no-referrer",
          onError: () => setFailed((was) => new Set(was).add(at2))
        },
        at2
      )
    ] }),
    /* @__PURE__ */ jsxs53("div", { className: "hb-steps-foot", children: [
      /* @__PURE__ */ jsx57("div", { className: "hb-steps-dots", children: items.map((s, i) => /* @__PURE__ */ jsx57(
        "button",
        {
          type: "button",
          className: i === at2 ? "hb-steps-dot hb-steps-dot-on" : "hb-steps-dot",
          "aria-label": `Step ${i + 1}: ${s.title}`,
          "aria-current": i === at2 ? "step" : void 0,
          onClick: () => go(i)
        },
        i
      )) }),
      /* @__PURE__ */ jsxs53("div", { className: "hb-steps-moves", children: [
        /* @__PURE__ */ jsx57("button", { type: "button", className: "hb-pill", disabled: at2 === 0, onClick: () => go(at2 - 1), children: "Back" }),
        /* @__PURE__ */ jsx57("button", { type: "button", className: "hb-pill hb-pill-solid", disabled: at2 === items.length - 1, onClick: () => go(at2 + 1), children: "Next" })
      ] })
    ] })
  ] });
}

// src/blocks/streak/read.ts
function readStreak(raw, here) {
  const count2 = num(raw.count);
  if (count2 === null) return here.drop("streak needs a numeric count");
  const days = [];
  const rawDays = Array.isArray(raw.days) ? raw.days : [];
  rawDays.forEach((d, i) => {
    const label3 = str(d?.label, 4);
    if (!label3) {
      here.at("days").at(i).drop("day has no label");
      return;
    }
    days.push(clean({ label: label3, date: str(d.date, 3), done: d.done === true, today: d.today === true }));
  });
  const label2 = str(raw.label, 30) ?? "Current streak";
  const unit = str(raw.unit, 12) ?? "days";
  return { type: "streak", count: count2, label: label2, unit, days: keepFirst(days, 7, here, "days") };
}

// src/blocks/streak/Streak.tsx
import { jsx as jsx58, jsxs as jsxs54 } from "react/jsx-runtime";
function unitFor(count2, unit) {
  if (count2 === 1 && unit.endsWith("s")) return unit.slice(0, -1);
  return unit;
}
function Streak({ count: count2, label: label2, unit, days }) {
  return /* @__PURE__ */ jsxs54("div", { className: "hb-card hb-streak", children: [
    /* @__PURE__ */ jsxs54("div", { className: "hb-streak-head", children: [
      /* @__PURE__ */ jsxs54("div", { children: [
        /* @__PURE__ */ jsx58("div", { className: "hb-streak-label", children: label2 }),
        /* @__PURE__ */ jsxs54("div", { className: "hb-streak-count", children: [
          formatNumber(count2, { digits: 3 }),
          " ",
          /* @__PURE__ */ jsx58("span", { children: unitFor(count2, unit) })
        ] })
      ] }),
      /* @__PURE__ */ jsx58("span", { className: "hb-streak-medal", children: /* @__PURE__ */ jsx58(Icon, { name: "star", size: 24, stroke: 2.4 }) })
    ] }),
    days.length > 0 && /* @__PURE__ */ jsx58("div", { className: "hb-streak-week", style: { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }, children: days.map((d, k) => /* @__PURE__ */ jsxs54("div", { className: d.today ? "hb-streak-day hb-streak-today" : "hb-streak-day", children: [
      /* @__PURE__ */ jsx58("span", { className: "hb-streak-day-label", children: d.label }),
      d.done ? /* @__PURE__ */ jsx58("span", { className: "hb-streak-done", children: /* @__PURE__ */ jsx58(Icon, { name: "check", size: 15, stroke: 2.6 }) }) : /* @__PURE__ */ jsx58("span", { className: "hb-streak-date", children: d.date ?? "\xB7" }),
      /* @__PURE__ */ jsx58("span", { className: "hb-streak-dot" })
    ] }, k)) })
  ] });
}

// src/blocks/tiles/read.ts
var MAX_TILES = 8;
var SUBTITLE_MAX = 120;
var TITLE_FIELDS = ["title", "label", "name", "caption", "text"];
var MORE_FIELDS = ["subtitle", "value", "text", "caption", "note", "description"];
function cutSubtitle(text) {
  const cut2 = cutAtWord(text, SUBTITLE_MAX);
  if (cut2 === text) return cut2;
  const room = text.slice(0, SUBTITLE_MAX - 1);
  const lastSpace = room.search(/\s\S*$/);
  if (lastSpace > SUBTITLE_MAX / 2) return cut2;
  const whole2 = room.slice(0, Math.max(lastSpace, 0)).replace(/[\s,;:.–—-]+$/, "");
  return whole2 ? `${whole2}\u2026` : "";
}
function readTiles(raw, here) {
  const list = firstList([raw.items, raw.tiles]);
  if (!list) return here.drop("tiles needs items");
  const items = [];
  list.forEach((item, i) => {
    const tile = readTile(item);
    if (!tile) {
      here.at("items").at(i).drop("tile has no title");
      return;
    }
    if (actsBeforeTheModel(tile.ask) || actsBeforeTheModel(tile.run)) {
      here.at("items").at(i).drop(NO_SEND);
      return;
    }
    items.push(tile);
  });
  if (!items.length) return here.drop("tiles has no item with a title");
  return { type: "tiles", items: keepFirst(items, MAX_TILES, here, "tiles") };
}
function readTile(item) {
  if (!item || typeof item !== "object") return null;
  const titleField = TITLE_FIELDS.find((f) => str(item[f]) !== void 0);
  if (!titleField) return null;
  const more = [];
  for (const f of MORE_FIELDS) {
    const text = textOrNumber(item[f], Infinity);
    if (f !== titleField && text !== void 0) more.push(text);
  }
  const subtitle = more.length ? cutSubtitle(more.join(" \xB7 ")) || void 0 : void 0;
  return clean({
    title: str(item[titleField], 40),
    subtitle,
    image: https(item.image),
    icon: icon(item.icon),
    ask: str(item.ask, 300),
    run: str(item.run, 300)
  });
}

// src/blocks/tiles/Tiles.tsx
import { useContext as useContext13, useState as useState25 } from "react";
import { Fragment as Fragment19, jsx as jsx59, jsxs as jsxs55 } from "react/jsx-runtime";
var WASHES = [1, 4, 8, 3, 6];
function Tiles({ items }) {
  return /* @__PURE__ */ jsx59("div", { className: "hb-tiles", children: items.map((tile, i) => /* @__PURE__ */ jsx59(Tile, { tile, wash: WASHES[i % WASHES.length] }, i)) });
}
function tapOf(tile, send, fill) {
  if (tile.run) return () => send(tile.run);
  if (tile.ask) return () => fill(tile.ask);
  return void 0;
}
function Tile({ tile, wash }) {
  const { send, fill } = useContext13(BlockActions);
  const [photoFailed, setPhotoFailed] = useState25(false);
  const tap = tapOf(tile, send, fill);
  const colour = `var(--hb-chart-${wash})`;
  const content = /* @__PURE__ */ jsxs55(Fragment19, { children: [
    tile.image && !photoFailed && /* @__PURE__ */ jsx59("img", { src: tile.image, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onError: () => setPhotoFailed(true) }),
    tile.icon && /* @__PURE__ */ jsx59("span", { className: "hb-tile-icon", children: /* @__PURE__ */ jsx59(Icon, { name: tile.icon, size: 18, stroke: 2.2 }) }),
    /* @__PURE__ */ jsxs55("span", { className: "hb-tile-text", children: [
      /* @__PURE__ */ jsx59("span", { className: "hb-tile-title", children: tile.title }),
      tile.subtitle && /* @__PURE__ */ jsx59("span", { className: "hb-tile-subtitle", children: tile.subtitle })
    ] })
  ] });
  const style = { background: `linear-gradient(140deg, ${colour}, color-mix(in srgb, ${colour} 55%, #140c24))` };
  return tap ? /* @__PURE__ */ jsx59("button", { type: "button", className: "hb-tile", onClick: tap, title: tile.run, style, children: content }) : /* @__PURE__ */ jsx59("div", { className: "hb-tile hb-tile-static", style, children: content });
}

// src/blocks/timeline/read.ts
var TIME_MAX = 12;
function readTimeline(raw, here) {
  const found = groupsOf(raw, here);
  if (!found) return here.drop("timeline needs groups");
  const groups = [];
  found.forEach(({ group: g, at: at2 }) => {
    const list = firstList([g?.items, g?.events, g?.stops, g?.steps]);
    if (!list) {
      at2.drop("group has no items list");
      return;
    }
    const stops = [];
    list.forEach((it, i) => {
      const stop = readStop(it);
      if (!stop) {
        at2.at("items").at(i).drop("stop has no title");
        return;
      }
      stops.push(stop);
    });
    if (!stops.length) {
      at2.drop("group has no stop with a title");
      return;
    }
    groups.push({ label: str(g.label, 50) ?? "", items: keepFirst(stops, 12, at2, "stops") });
  });
  if (!groups.length) return here.drop("timeline has no group with a stop");
  return clean({ type: "timeline", title: str(raw.title, 60), groups: keepFirst(groups, 14, here, "groups") });
}
function groupsOf(raw, here) {
  if (Array.isArray(raw.groups)) {
    return raw.groups.map((group, gi) => ({ group, at: here.at("groups").at(gi) }));
  }
  const flat = firstList([raw.events, raw.items, raw.steps, raw.stops]);
  if (!flat) return null;
  return [{ group: { label: "", items: flat }, at: here }];
}
function readStop(it) {
  if (!it || typeof it !== "object") return null;
  let title = firstText([it.title, it.name, it.label, it.activity, it.event], 80);
  let time = str(it.time, 60);
  const note = firstWords([it.note, it.text, it.description, it.detail], 160);
  if (!title && time && time.length > TIME_MAX) {
    title = time;
    time = void 0;
  }
  if (!title) return null;
  return clean({ time: time?.slice(0, TIME_MAX), title, place: firstText([it.place, it.location], 60), note, icon: icon(it.icon) });
}

// src/blocks/briefing/Briefing.tsx
import { Fragment as Fragment20, jsx as jsx60, jsxs as jsxs56 } from "react/jsx-runtime";
var deg2 = (v) => `${Math.round(v)}\xB0`;
function Line({ counts }) {
  const parts2 = [];
  if (counts.need) {
    if (counts.overdue) parts2.push(/* @__PURE__ */ jsxs56("span", { className: "hb-brief-bad", children: [
      counts.overdue,
      " overdue"
    ] }, "o"));
    parts2.push(/* @__PURE__ */ jsxs56("span", { children: [
      counts.need,
      " need you"
    ] }, "n"));
  } else {
    parts2.push(/* @__PURE__ */ jsx60("span", { children: "Nothing needs you today" }, "n"));
  }
  const handled = counts.handled ? /* @__PURE__ */ jsxs56("span", { className: "hb-brief-good", children: [
    "\u2713 ",
    counts.handled,
    " handled"
  ] }) : null;
  const joined = parts2.flatMap((p, i) => i ? [", ", p] : [p]);
  return /* @__PURE__ */ jsxs56("p", { className: "hb-brief-line", children: [
    joined,
    handled && /* @__PURE__ */ jsxs56(Fragment20, { children: [
      ", and ",
      handled
    ] }),
    "."
  ] });
}
function Briefing({ greeting, date, place: place2, temp, condition, high, low, sky, counts }) {
  const range = [high !== void 0 ? `H ${deg2(high)}` : null, low !== void 0 ? `L ${deg2(low)}` : null].filter(Boolean).join(" \xB7 ");
  return /* @__PURE__ */ jsxs56("section", { className: `hb-brief hb-brief-${sky}`, children: [
    /* @__PURE__ */ jsxs56("div", { className: "hb-brief-top", children: [
      /* @__PURE__ */ jsxs56("div", { className: "hb-brief-hello", children: [
        (date || place2) && /* @__PURE__ */ jsx60("span", { className: "hb-brief-date", children: [date, place2].filter(Boolean).join(" \xB7 ") }),
        /* @__PURE__ */ jsx60("h2", { children: greeting })
      ] }),
      temp !== void 0 && /* @__PURE__ */ jsxs56("div", { className: "hb-brief-wx", children: [
        /* @__PURE__ */ jsx60("span", { className: "hb-brief-temp", children: deg2(temp) }),
        /* @__PURE__ */ jsx60("span", { className: "hb-brief-sky", children: [condition, range].filter(Boolean).join(" \xB7 ") })
      ] })
    ] }),
    /* @__PURE__ */ jsx60(Line, { counts })
  ] });
}

// src/blocks/briefing/read.ts
var SKIES = ["clear", "cloud", "rain", "snow", "storm", "fog", "night"];
var count = (v) => {
  const n = num(v);
  return n !== null && n >= 0 ? Math.floor(n) : 0;
};
function readBriefing(raw, here) {
  const greeting = firstText([raw.greeting], 80);
  if (!greeting) return here.drop("briefing needs a greeting");
  const c = raw.counts ?? {};
  return clean({
    type: "briefing",
    greeting,
    date: firstText([raw.date], 40),
    place: firstText([raw.place], 60),
    temp: num(raw.temp) ?? void 0,
    condition: firstText([raw.condition], 40),
    high: num(raw.high) ?? void 0,
    low: num(raw.low) ?? void 0,
    sky: SKIES.includes(raw.sky) ? raw.sky : "clear",
    counts: { overdue: count(c.overdue), need: count(c.need), handled: count(c.handled) }
  });
}

// src/blocks/prepared/Prepared.tsx
import { useContext as useContext14, useState as useState26 } from "react";
import { jsx as jsx61, jsxs as jsxs57 } from "react/jsx-runtime";
function IdeaCard({ idea, group }) {
  const { fill } = useContext14(BlockActions);
  const [broken, setBroken] = useState26(false);
  return /* @__PURE__ */ jsxs57("button", { type: "button", className: "hb-prep-idea", onClick: () => fill(`Tell me more about ${idea.title} for ${group}`), children: [
    !broken && /* @__PURE__ */ jsx61("img", { src: idea.photo, alt: "", loading: "lazy", onError: () => setBroken(true) }),
    /* @__PURE__ */ jsxs57("span", { className: "hb-prep-cap", children: [
      idea.title,
      idea.note && /* @__PURE__ */ jsx61("small", { children: idea.note })
    ] })
  ] });
}
function GroupView({ group }) {
  const { fill } = useContext14(BlockActions);
  return /* @__PURE__ */ jsxs57("article", { className: "hb-prep-group", children: [
    /* @__PURE__ */ jsxs57("div", { className: "hb-prep-head", children: [
      /* @__PURE__ */ jsx61("span", { className: "hb-prep-title", children: group.title }),
      group.date && /* @__PURE__ */ jsx61("span", { className: "hb-prep-date", children: group.date })
    ] }),
    /* @__PURE__ */ jsx61("div", { className: "hb-prep-grid", children: group.ideas.map((idea, i) => /* @__PURE__ */ jsx61(IdeaCard, { idea, group: group.title }, i)) }),
    group.ask && /* @__PURE__ */ jsx61("button", { type: "button", className: "hb-prep-ask", onClick: () => fill(group.ask.text), children: group.ask.label })
  ] });
}
function Prepared({ groups }) {
  return /* @__PURE__ */ jsxs57("div", { className: "hb-prep", children: [
    /* @__PURE__ */ jsx61("span", { className: "hb-prep-label", children: "Prepared for you" }),
    groups.map((g, i) => /* @__PURE__ */ jsx61(GroupView, { group: g }, i))
  ] });
}

// src/blocks/prepared/read.ts
function readPrepared(raw, here) {
  const groups = [];
  (Array.isArray(raw.groups) ? raw.groups : []).slice(0, 2).forEach((g, i) => {
    const title = firstText([g?.title], 60);
    const ideas = (Array.isArray(g?.ideas) ? g.ideas : []).map((x) => {
      const t = firstText([x?.title], 40);
      const photo = https(x?.photo);
      if (!t || !photo || actsBeforeTheModel(t)) return null;
      return clean({ title: t, note: firstText([x?.note], 80), photo, link: https(x?.link) });
    }).filter(Boolean).slice(0, 4);
    if (!title || ideas.length < 2) {
      here.at("groups").at(i).drop("a group needs a title and 2-4 ideas");
      return;
    }
    const label2 = firstText([g?.ask?.label], 40);
    const text = firstText([g?.ask?.text], 160);
    groups.push(clean({
      title,
      date: firstText([g?.date], 30),
      ideas,
      ask: label2 && text && !actsBeforeTheModel(text) ? { label: label2, text } : void 0
    }));
  });
  if (!groups.length) return here.drop("prepared has no group with ideas");
  return { type: "prepared", groups };
}

// src/blocks/tracker/read.ts
var STATES2 = ["overdue", "today", "soon", "open"];
var KINDS4 = ["closed", "tracking", "protected"];
var texts = (v, n, max) => (Array.isArray(v) ? v : []).map((x) => firstText([x], max)).filter((x) => Boolean(x)).slice(0, n);
function details(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const d = clean({
    from: firstText([raw.from], 120),
    received: firstText([raw.received], 40),
    about: texts(raw.about, 4, 60),
    trail: texts(raw.trail, 8, 80)
  });
  return d.from || d.about.length || d.trail.length ? d : void 0;
}
function readTracker(raw, here) {
  const need = [];
  (Array.isArray(raw.need) ? raw.need : []).slice(0, 20).forEach((c, i) => {
    const id = firstText([c?.id], 40);
    const title = firstText([c?.title], 80);
    if (!id || !title) {
      here.at("need").at(i).drop("card needs an id and a title");
      return;
    }
    const help = firstText([c?.help], 120);
    const url = https(c?.link?.url);
    const label2 = firstText([c?.link?.label], 40);
    need.push(clean({
      id,
      title,
      amount: firstText([c?.amount], 20),
      state: STATES2.includes(c?.state) ? c.state : "open",
      stateText: firstText([c?.stateText], 60),
      help: help && !actsBeforeTheModel(help) ? help : void 0,
      link: url && label2 ? { label: label2, url } : void 0,
      details: details(c?.details)
    }));
  });
  const handled = [];
  (Array.isArray(raw.handled) ? raw.handled : []).slice(0, 6).forEach((r, i) => {
    const id = firstText([r?.id], 40);
    const title = firstText([r?.title], 80);
    if (!id || !title || !KINDS4.includes(r?.kind)) {
      here.at("handled").at(i).drop("row needs an id, a title, a kind");
      return;
    }
    handled.push(clean({
      id,
      title,
      amount: firstText([r?.amount], 20),
      kind: r.kind,
      verb: firstText([r?.verb], 30) ?? "",
      why: firstText([r?.why], 120),
      reopen: r?.reopen === true ? true : void 0,
      details: details(r?.details)
    }));
  });
  return { type: "tracker", need, handled };
}

// src/blocks/tracker/Tracker.tsx
import { useContext as useContext15, useEffect as useEffect9, useState as useState27 } from "react";
import { Fragment as Fragment21, jsx as jsx62, jsxs as jsxs58 } from "react/jsx-runtime";
var VIEW_KEY = "hermes-genui.tracker.view";
var SEEN_KEY = "hermes-genui.tracker.handled";
function stored2(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
  }
}
function More({ d }) {
  if (!d) return null;
  return /* @__PURE__ */ jsxs58("details", { className: "hb-tr-details", children: [
    /* @__PURE__ */ jsx62("summary", { children: "Details" }),
    /* @__PURE__ */ jsxs58("dl", { children: [
      d.from && /* @__PURE__ */ jsxs58(Fragment21, { children: [
        /* @__PURE__ */ jsx62("dt", { children: "From" }),
        /* @__PURE__ */ jsx62("dd", { children: d.from })
      ] }),
      d.received && /* @__PURE__ */ jsxs58(Fragment21, { children: [
        /* @__PURE__ */ jsx62("dt", { children: "Received" }),
        /* @__PURE__ */ jsx62("dd", { children: d.received })
      ] }),
      d.about.length > 0 && /* @__PURE__ */ jsxs58(Fragment21, { children: [
        /* @__PURE__ */ jsx62("dt", { children: "About" }),
        /* @__PURE__ */ jsx62("dd", { children: d.about.join(" \xB7 ") })
      ] }),
      d.trail.length > 0 && /* @__PURE__ */ jsxs58(Fragment21, { children: [
        /* @__PURE__ */ jsx62("dt", { children: "So far" }),
        /* @__PURE__ */ jsx62("dd", { children: d.trail.join(" \u2192 ") })
      ] })
    ] })
  ] });
}
function CardView({ card }) {
  const { fill } = useContext15(BlockActions);
  return /* @__PURE__ */ jsxs58("article", { className: `hb-tr-card hb-tr-${card.state}`, children: [
    /* @__PURE__ */ jsxs58("div", { className: "hb-tr-top", children: [
      /* @__PURE__ */ jsx62("span", { className: "hb-tr-title", children: card.title }),
      card.amount && /* @__PURE__ */ jsx62("span", { className: "hb-tr-amount", children: card.amount })
    ] }),
    card.stateText && /* @__PURE__ */ jsx62("span", { className: `hb-tr-pill hb-tr-pill-${card.state}`, children: card.stateText }),
    (card.link || card.help) && /* @__PURE__ */ jsxs58("div", { className: "hb-tr-acts", children: [
      card.link && /* @__PURE__ */ jsxs58("a", { className: "hb-tr-go", href: card.link.url, target: "_blank", rel: "noreferrer", children: [
        card.link.label,
        " \u2197"
      ] }),
      card.help && /* @__PURE__ */ jsx62("button", { type: "button", className: "hb-tr-help", onClick: () => fill(card.help), children: card.help })
    ] }),
    /* @__PURE__ */ jsx62(More, { d: card.details })
  ] });
}
function RowView({ row, onReopen }) {
  return /* @__PURE__ */ jsxs58("article", { className: `hb-tr-row hb-tr-${row.kind}`, children: [
    /* @__PURE__ */ jsxs58("div", { className: "hb-tr-top", children: [
      /* @__PURE__ */ jsxs58("span", { className: "hb-tr-title", children: [
        row.title,
        row.amount ? ` \xB7 ${row.amount}` : ""
      ] }),
      /* @__PURE__ */ jsx62("span", { className: "hb-tr-verb", children: row.kind === "closed" ? `\u2713 ${row.verb}` : row.verb })
    ] }),
    row.why && /* @__PURE__ */ jsx62("span", { className: "hb-tr-why", children: row.why }),
    row.reopen && /* @__PURE__ */ jsx62("button", { type: "button", className: "hb-tr-link", onClick: () => onReopen(row.id), children: "Reopen" }),
    /* @__PURE__ */ jsx62(More, { d: row.details })
  ] });
}
function Tracker({ need, handled }) {
  const { rest } = useContext15(BlockActions);
  const [view, setView] = useState27(() => stored2(VIEW_KEY) === "done" ? "done" : "need");
  const [reopened, setReopened] = useState27([]);
  const [pulse, setPulse] = useState27(false);
  const rows = handled.filter((r) => !reopened.includes(r.id));
  useEffect9(() => {
    const before = Number(stored2(SEEN_KEY));
    store(SEEN_KEY, String(handled.length));
    if (stored2(SEEN_KEY) !== null && Number.isFinite(before) && handled.length > before && before > 0) setPulse(true);
  }, [handled.length]);
  const choose = (v) => {
    setView(v);
    store(VIEW_KEY, v);
  };
  const reopen = (id) => {
    setReopened((ids) => [...ids, id]);
    void rest?.(`/assistant/items/${id}`, { method: "POST", body: { status: "suggested" } });
  };
  const red = need.some((c) => c.state === "overdue");
  return /* @__PURE__ */ jsxs58("div", { className: "hb-tr", children: [
    /* @__PURE__ */ jsxs58("div", { className: "hb-tr-switch", role: "tablist", "aria-label": "Needs you or handled", children: [
      /* @__PURE__ */ jsxs58("button", { type: "button", role: "tab", "aria-selected": view === "need", onClick: () => choose("need"), children: [
        "Needs you ",
        /* @__PURE__ */ jsx62("span", { className: `hb-tr-badge${red ? " hb-tr-badge-red" : ""}`, children: need.length })
      ] }),
      /* @__PURE__ */ jsxs58("button", { type: "button", role: "tab", "aria-selected": view === "done", onClick: () => choose("done"), children: [
        "Handled ",
        /* @__PURE__ */ jsxs58("span", { className: `hb-tr-badge hb-tr-badge-green${pulse ? " hb-tr-pulse" : ""}`, children: [
          "\u2713 ",
          rows.length
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx62("div", { className: "hb-tr-list", role: "tabpanel", children: view === "need" ? need.length ? need.map((c) => /* @__PURE__ */ jsx62(CardView, { card: c }, c.id)) : /* @__PURE__ */ jsx62("p", { className: "hb-tr-empty", children: "Nothing needs you right now." }) : rows.length ? rows.map((r) => /* @__PURE__ */ jsx62(RowView, { row: r, onReopen: reopen }, r.id)) : /* @__PURE__ */ jsx62("p", { className: "hb-tr-empty", children: "When a payment, renewal or delivery mail arrives, it lands here with the reason." }) })
  ] });
}

// src/blocks/timeline/Timeline.tsx
import { jsx as jsx63, jsxs as jsxs59 } from "react/jsx-runtime";
function Timeline({ title, groups }) {
  return /* @__PURE__ */ jsxs59("div", { className: "hb-card hb-timeline", children: [
    title && /* @__PURE__ */ jsx63("div", { className: "hb-card-title", children: title }),
    groups.map((g, gi) => /* @__PURE__ */ jsxs59("div", { className: "hb-timeline-group", children: [
      g.label && /* @__PURE__ */ jsx63("span", { className: "hb-chip hb-chip-soft", children: g.label }),
      g.items.map((s, k) => {
        const last = k === g.items.length - 1;
        return /* @__PURE__ */ jsxs59("div", { className: "hb-stop", children: [
          /* @__PURE__ */ jsx63("span", { className: "hb-stop-time", children: s.time ?? "" }),
          /* @__PURE__ */ jsxs59("span", { className: "hb-stop-rail", children: [
            /* @__PURE__ */ jsx63("span", { className: "hb-stop-dot", children: s.icon ? /* @__PURE__ */ jsx63(Icon, { name: s.icon, size: 12, stroke: 2.4 }) : /* @__PURE__ */ jsx63("span", { className: "hb-stop-pip" }) }),
            !last && /* @__PURE__ */ jsx63("span", { className: "hb-stop-line" })
          ] }),
          /* @__PURE__ */ jsxs59("div", { className: last ? "hb-stop-body" : "hb-stop-body hb-stop-body-gap", children: [
            /* @__PURE__ */ jsx63("div", { className: "hb-stop-title", children: s.title }),
            s.place && /* @__PURE__ */ jsxs59("div", { className: "hb-stop-place", children: [
              /* @__PURE__ */ jsx63(Icon, { name: "pin", size: 12, stroke: 2.2 }),
              s.place
            ] }),
            s.note && /* @__PURE__ */ jsx63("div", { className: "hb-stop-note", children: s.note })
          ] })
        ] }, k);
      })
    ] }, gi))
  ] });
}

// src/registry.tsx
import { jsx as jsx64 } from "react/jsx-runtime";
var REGISTRY = {
  chart: { read: readChart, Component: ({ block }) => /* @__PURE__ */ jsx64(Chart, { spec: block.spec }) },
  kpis: { read: readKpis, Component: ({ block }) => /* @__PURE__ */ jsx64(Kpis, { items: block.items }) },
  source: { read: readSource, Component: ({ block }) => /* @__PURE__ */ jsx64(Source, { ...block }) },
  timeline: { read: readTimeline, Component: ({ block }) => /* @__PURE__ */ jsx64(Timeline, { ...block }) },
  images: { read: readImages, Component: ({ block }) => /* @__PURE__ */ jsx64(Images, { block }) },
  callout: { read: readCallout, Component: ({ block }) => /* @__PURE__ */ jsx64(Callout, { ...block }) },
  calendar: { read: readCalendar, Component: ({ block }) => /* @__PURE__ */ jsx64(Calendar, { ...block }) },
  upnext: { read: readUpNext, Component: ({ block }) => /* @__PURE__ */ jsx64(UpNext, { ...block }) },
  weather: { read: readWeather, Component: ({ block }) => /* @__PURE__ */ jsx64(Weather, { ...block }) },
  widget: { read: readWidget, Component: ({ block }) => /* @__PURE__ */ jsx64(Widget, { block }) },
  briefing: { read: readBriefing, Component: ({ block }) => /* @__PURE__ */ jsx64(Briefing, { ...block }) },
  tracker: { read: readTracker, Component: ({ block }) => /* @__PURE__ */ jsx64(Tracker, { ...block }) },
  prepared: { read: readPrepared, Component: ({ block }) => /* @__PURE__ */ jsx64(Prepared, { ...block }) },
  table: { read: readTable, Component: ({ block }) => /* @__PURE__ */ jsx64(Table, { ...block }) },
  list: { read: readList2, Component: ({ block }) => /* @__PURE__ */ jsx64(List, { ...block }) },
  progress: { read: readProgress, Component: ({ block }) => /* @__PURE__ */ jsx64(Progress, { ...block }) },
  streak: { read: readStreak, Component: ({ block }) => /* @__PURE__ */ jsx64(Streak, { ...block }) },
  heatmap: { read: readHeatmap, Component: ({ block }) => /* @__PURE__ */ jsx64(Heatmap, { ...block }) },
  flip: { read: readFlip, Component: ({ block }) => /* @__PURE__ */ jsx64(Flip, { ...block }) },
  flow: { read: readFlow, Component: ({ block }) => /* @__PURE__ */ jsx64(Flow, { ...block }) },
  steps: { read: readSteps, Component: ({ block }) => /* @__PURE__ */ jsx64(Steps, { ...block }) },
  layers: { read: readLayers, Component: ({ block }) => /* @__PURE__ */ jsx64(Layers, { ...block }) },
  heading: { read: readHeading, Component: ({ block }) => /* @__PURE__ */ jsx64(Heading, { text: block.text }) },
  text: { read: readText, Component: ({ block }) => /* @__PURE__ */ jsx64(Text, { text: block.text }) },
  stat: { read: readStat, Component: ({ block }) => /* @__PURE__ */ jsx64(KpiCard, { item: block }) },
  divider: { read: readDivider, Component: () => /* @__PURE__ */ jsx64(Divider, {}) },
  badge: { read: readBadge, Component: ({ block }) => /* @__PURE__ */ jsx64(Badge, { ...block }) },
  link: { read: readLink, Component: ({ block }) => /* @__PURE__ */ jsx64(LinkLine, { ...block }) },
  image: { read: readImage, Component: ({ block }) => /* @__PURE__ */ jsx64(Picture, { ...block }) },
  bar: { read: readBar, Component: ({ block }) => /* @__PURE__ */ jsx64(Bar, { ...block }) },
  actions: { read: readActions, Component: ({ block }) => /* @__PURE__ */ jsx64(Actions, { items: block.items }) },
  button: { read: readButton, Component: ({ block }) => /* @__PURE__ */ jsx64(Button, { ...block }) },
  tiles: { read: readTiles, Component: ({ block }) => /* @__PURE__ */ jsx64(Tiles, { items: block.items }) },
  cards: { read: readCards, Component: ({ block }) => /* @__PURE__ */ jsx64(Cards, { ...block }) },
  tasks: { read: readTasks, Component: ({ block }) => /* @__PURE__ */ jsx64(Tasks, { ...block }) },
  result: { read: readResult, Component: ({ block }) => /* @__PURE__ */ jsx64(Result2, { ...block }) },
  suggestions: { read: readSuggestions, Component: ({ block }) => /* @__PURE__ */ jsx64(Suggestions, { ...block }) },
  checklist: { read: readChecklist, Component: ({ block }) => /* @__PURE__ */ jsx64(Checklist, { ...block }) },
  calculator: { read: readCalculator, Component: ({ block }) => /* @__PURE__ */ jsx64(Calculator, { ...block }) },
  simulate: { read: readSimulate, Component: ({ block }) => /* @__PURE__ */ jsx64(Simulate, { ...block }) },
  form: { read: readForm, Component: ({ block }) => /* @__PURE__ */ jsx64(Form, { ...block }) },
  row: { read: readContainer, Component: ({ block, draw }) => /* @__PURE__ */ jsx64(Row2, { kinds: block.children.map((c) => c.type), children: draw(block.children) }) },
  section: { read: readContainer, Component: ({ block, draw }) => /* @__PURE__ */ jsx64(Section, { title: block.title, collapsed: block.collapsed, children: draw(block.children) }) },
  grid: { read: readContainer, Component: ({ block, draw }) => /* @__PURE__ */ jsx64(Grid, { children: draw(block.children) }) },
  columns: { read: readContainer, Component: ({ block, draw }) => /* @__PURE__ */ jsx64(Columns, { children: draw(block.children) }) },
  tabs: { read: readTabs, Component: ({ block, draw }) => /* @__PURE__ */ jsx64(Tabs, { labels: block.tabs.map((t) => t.label), badges: block.tabs.map((t) => t.badge), panel: (i) => draw(block.tabs[i].children) }) }
};

// src/core/FollowUps.tsx
import { useContext as useContext16, useRef as useRef19, useState as useState28 } from "react";
import { jsx as jsx65, jsxs as jsxs60 } from "react/jsx-runtime";
var PENDING_WORD = "Pending\u2026";
function FollowUps({ items }) {
  const { send } = useContext16(BlockActions);
  const [said, setSaid] = useState28(null);
  const taps = useRef19(0);
  return /* @__PURE__ */ jsxs60("div", { className: "hb-followups", children: [
    items.map((f, i) => /* @__PURE__ */ jsxs60(
      "button",
      {
        type: "button",
        className: "hb-pill",
        title: f.run,
        onClick: () => {
          const tap = ++taps.current;
          setSaid("pending");
          send(f.run, { force: true }).then((where) => {
            if (tap === taps.current) setSaid(where);
          });
        },
        children: [
          /* @__PURE__ */ jsx65(Icon, { name: "spark", size: 14, stroke: 2.2 }),
          /* @__PURE__ */ jsx65("span", { className: "hb-followup-label", children: f.label })
        ]
      },
      i
    )),
    /* @__PURE__ */ jsx65("span", { className: "hb-followups-said", role: "status", "aria-live": "polite", children: said === "pending" ? PENDING_WORD : said ? SENT_WORDS[said] : "" })
  ] });
}

// src/core/readBlocks.ts
var BLOCK_TYPES = Object.keys(REGISTRY);
function readBlocksNoted(data) {
  let list = data;
  let boardVersion;
  let boardUpdatedAt;
  let boardLinks;
  let boardAlign;
  let boardTextAlign;
  let boardFollowUps;
  const top = new Trail();
  if (isObject4(list) && Array.isArray(list.blocks)) {
    if (typeof list.type !== "string") {
      boardVersion = version(list.version);
      boardUpdatedAt = str(list.updated_at, 40);
      boardLinks = readBoardLinks(list.links, top.at("links"));
      boardAlign = align(list.align);
      boardTextAlign = align(list.text_align);
      boardFollowUps = readFollowUps(list.follow_ups, top.at("follow_ups"));
    }
    list = list.blocks;
  }
  if (isObject4(list) && typeof list.type === "string") list = [list];
  const blocks = [];
  if (Array.isArray(list)) {
    list.forEach((raw, i) => {
      blocks.push(...readOne(raw, top.at(i), 0));
    });
  }
  const noted = { blocks, dropped: top.dropped };
  if (boardVersion !== void 0) noted.version = boardVersion;
  if (boardUpdatedAt !== void 0) noted.updatedAt = boardUpdatedAt;
  if (boardLinks !== void 0) noted.links = boardLinks;
  if (boardAlign !== void 0) noted.align = boardAlign;
  if (boardTextAlign !== void 0) noted.textAlign = boardTextAlign;
  if (boardFollowUps !== void 0) noted.followUps = boardFollowUps;
  return noted;
}
function readBlocks(data) {
  return readBlocksNoted(data).blocks;
}
function alignOf(block) {
  return block.align;
}
function textAlignOf(block) {
  return block.text_align;
}
function isObject4(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function readBoardLinks(value, here) {
  if (!Array.isArray(value)) return void 0;
  const items = [];
  value.forEach((item, i) => {
    const id = boardId(typeof item === "string" ? item : item?.id);
    if (!id) {
      here.at(i).drop("a link must name a board by its address");
      return;
    }
    const note = typeof item === "object" && item !== null ? str(item.note, 80) : void 0;
    items.push(note ? { id, note } : { id });
  });
  const kept = keepFirst(items, 3, here, "links");
  return kept.length ? kept : void 0;
}
function readFollowUps(value, here) {
  if (!Array.isArray(value)) return void 0;
  const items = [];
  value.forEach((item, i) => {
    const label2 = firstText([item?.label, item?.text], Infinity);
    const run = firstText([item?.run, item?.ask, item?.message], Infinity);
    if (!label2 || !run) {
      here.at(i).drop("button needs a label and a run message");
      return;
    }
    if (actsBeforeTheModel(run)) {
      here.at(i).drop(NO_SEND);
      return;
    }
    items.push({ label: label2, run });
  });
  const kept = keepFirst(items, 4, here, "follow-ups");
  return kept.length ? kept : void 0;
}
function readOne(raw, here, depth) {
  if (!isObject4(raw)) {
    here.drop("not a block object");
    return [];
  }
  const kind = raw.type;
  const entry2 = Object.hasOwn(REGISTRY, kind) ? REGISTRY[kind] : void 0;
  if (!entry2) {
    here.drop(`unknown type "${kind}"`);
    return [];
  }
  const read = entry2.read(raw, here, depth, readOne);
  if (!read) return [];
  const blocks = Array.isArray(read) ? read : [read];
  const asked = align(raw.align);
  if (asked) {
    for (const block of blocks) if (alignOf(block) === void 0) Object.assign(block, { align: asked });
  }
  const askedText = align(raw.text_align);
  if (askedText) {
    for (const block of blocks) if (textAlignOf(block) === void 0) {
      Object.assign(block, { text_align: askedText });
    }
  }
  return blocks;
}

// src/core/Blocks.tsx
import { jsx as jsx66, jsxs as jsxs61 } from "react/jsx-runtime";
var AlignScope = createContext4({ board: void 0, text: void 0 });
var TEXT_BEARING = /* @__PURE__ */ new Set(["heading", "text", "stat", "callout"]);
function BlockView({ block }) {
  const entry2 = REGISTRY[block.type];
  if (!entry2) return null;
  const { Component } = entry2;
  return /* @__PURE__ */ jsx66(Contained, { block, children: /* @__PURE__ */ jsx66(Component, { block, draw: drawAll }) });
}
var Contained = class extends ReactComponent {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error, _info) {
    console.error(`hermes-genui: a "${this.props.block.type}" block failed to draw`, this.props.block, error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return /* @__PURE__ */ jsx66("p", { className: "hb-block-failed", role: "note", children: "This part couldn't be drawn." });
  }
};
function blockKey(b, i, carried2) {
  const asked = carriedKey(b);
  if (asked !== void 0) {
    noteMounted(b, asked);
    return asked;
  }
  if (carried2) {
    const fresh = mintKey(b);
    noteMounted(b, fresh);
    return fresh;
  }
  noteMounted(b, String(i));
  return i;
}
function Slotted({ block, flat }) {
  const parent = useContext17(BlockSlot);
  const slot = parent === null ? flat : `${parent}/${flat}`;
  return /* @__PURE__ */ jsx66(BlockSlot.Provider, { value: slot, children: /* @__PURE__ */ jsx66(Placed, { block }) });
}
function drawAll(blocks) {
  const seen = /* @__PURE__ */ new Map();
  const carried2 = blocks.some((b) => carriedKey(b) !== void 0);
  return blocks.map((b, i) => {
    const id = identityOf(b);
    const occ = seen.get(id) ?? 0;
    seen.set(id, occ + 1);
    return /* @__PURE__ */ jsx66(Slotted, { block: b, flat: `${id}:${occ}` }, blockKey(b, i, carried2));
  });
}
function Placed({ block }) {
  const { board, text } = useContext17(AlignScope);
  const at2 = alignOf(block) ?? board ?? "left";
  const ta = TEXT_BEARING.has(block.type) ? textAlignOf(block) ?? text ?? "left" : "left";
  const view = /* @__PURE__ */ jsx66(BlockView, { block });
  if (at2 === "left" && ta === "left") return view;
  const cls = ["hb-place"];
  if (at2 !== "left") cls.push(`hb-place-${at2}`);
  if (ta !== "left") cls.push(`hb-ta-${ta}`);
  return /* @__PURE__ */ jsx66(
    "div",
    {
      className: cls.join(" "),
      ...at2 !== "left" ? { "data-align": at2 } : {},
      ...ta !== "left" ? { "data-text-align": ta } : {},
      children: view
    }
  );
}
function Blocks({ blocks, boardAlign, boardTextAlign, live, boardFollowUps }) {
  const parts2 = showsSourceBlock(blocks) ? [] : provenanceParts(blocks);
  return /* @__PURE__ */ jsx66(AlignScope.Provider, { value: { board: boardAlign, text: boardTextAlign }, children: /* @__PURE__ */ jsxs61("div", { className: "hb-blocks", children: [
    /* @__PURE__ */ jsx66(FlowLightBoard, { children: slotList2(drawAll(blocks)) }),
    !!boardFollowUps?.length && /* @__PURE__ */ jsx66(FollowUps, { items: boardFollowUps }),
    (parts2.length > 0 || live === true) && /* @__PURE__ */ jsx66(ProvenanceFooter, { parts: parts2, live })
  ] }) });
}
function showsSourceBlock(blocks) {
  return blocks.some((b) => b.type === "source");
}
var PROVENANCE_PARTS = 8;
var IS_DATE = /^\d{4}-\d{2}-\d{2}$/;
function foldWord(v) {
  return v.replace(/\s+/g, " ").trim();
}
function provenanceParts(blocks) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  const say = (raw) => {
    const word = raw ? foldWord(raw) : "";
    if (!word || seen.has(word)) return;
    seen.add(word);
    out.push(word);
  };
  for (const b of blocks) {
    if (b.type !== "source") continue;
    if (b.items?.length) for (const item of b.items) {
      say(item.label);
      say(item.accessed);
    }
    else say(b.text);
  }
  return out;
}
function ProvenanceFooter({ parts: parts2, live }) {
  const nodes = [];
  const join = (key, node) => {
    if (nodes.length) {
      nodes.push(/* @__PURE__ */ jsx66("span", { className: "hb-provenance-dot", "aria-hidden": "true", children: "\xB7" }, `${key}-dot`));
    }
    nodes.push(/* @__PURE__ */ jsx66(Fragment22, { children: node }, key));
  };
  for (const [i, word] of parts2.entries()) {
    if (i >= PROVENANCE_PARTS) {
      join("more", /* @__PURE__ */ jsx66("span", { className: "hb-provenance-more", children: "\u2026" }));
      break;
    }
    join(`part-${i}`, /* @__PURE__ */ jsx66("span", { className: IS_DATE.test(word) ? "hb-provenance-time" : "hb-provenance-source", children: word }));
  }
  if (live === true) join("live", /* @__PURE__ */ jsx66("span", { className: "hb-provenance-badge", "data-live": "live", children: "Live" }));
  return /* @__PURE__ */ jsx66("div", { className: "hb-provenance", children: nodes });
}

// src/core/boardRoster.ts
var entries = /* @__PURE__ */ new Map();
function entry(id) {
  let e = entries.get(id);
  if (!e) entries.set(id, e = { owner: null, pointers: [], meta: {}, listeners: /* @__PURE__ */ new Set(), pokers: /* @__PURE__ */ new Set() });
  return e;
}
function shout(e) {
  for (const cb of e.listeners) cb();
}
function claim(id, token) {
  const e = entry(id);
  if (e.owner === token) return true;
  if (e.pointers.includes(token)) return false;
  if (e.owner === null) {
    e.owner = token;
    shout(e);
    return true;
  }
  e.pointers.push(token);
  return false;
}
function release(id, token) {
  const e = entries.get(id);
  if (e !== void 0) {
    if (e.owner === token) {
      e.owner = e.pointers.shift() ?? null;
      shout(e);
    } else {
      const at2 = e.pointers.indexOf(token);
      if (at2 >= 0) e.pointers.splice(at2, 1);
    }
    if (e.owner === null && e.pointers.length === 0 && e.listeners.size === 0 && e.pokers.size === 0) {
      entries.delete(id);
      return true;
    }
  }
  return !occupied(id);
}
function occupied(id) {
  const e = entries.get(id);
  return e !== void 0 && (e.owner !== null || e.pointers.length > 0);
}
function owns(id, token) {
  const e = entries.get(id);
  return !!e && e.owner === token;
}
function listed(id, token) {
  const e = entries.get(id);
  return !!e && (e.owner === token || e.pointers.includes(token));
}
function setMeta(id, meta) {
  const e = entry(id);
  const same = e.meta.version === meta.version && e.meta.updatedAt === meta.updatedAt;
  e.meta = meta;
  if (!same) shout(e);
}
function getMeta(id) {
  return entry(id).meta;
}
function poke(id) {
  const e = entry(id);
  if (e && e.owner !== null) for (const cb of e.pokers) cb();
}
function onPoke(id, cb) {
  const e = entry(id);
  e.pokers.add(cb);
  return () => {
    e.pokers.delete(cb);
    if (e.owner === null && e.pointers.length === 0 && e.listeners.size === 0 && e.pokers.size === 0) {
      entries.delete(id);
    }
  };
}
function subscribe(id, cb) {
  const e = entry(id);
  e.listeners.add(cb);
  return () => {
    e.listeners.delete(cb);
    if (e.owner === null && e.pointers.length === 0 && e.listeners.size === 0 && e.pokers.size === 0) {
      entries.delete(id);
    }
  };
}

// src/core/LivingBoards.tsx
import { useContext as useContext18, useEffect as useEffect10, useState as useState29 } from "react";
import { jsx as jsx67, jsxs as jsxs62 } from "react/jsx-runtime";
var HISTORY_SHOWN = 4;
function LiveRow({ id, version: version2, updatedAt, links, viewing, onShow, canReach }) {
  const older = version2 != null ? Array.from({ length: Math.min(version2 - 1, HISTORY_SHOWN) }, (_, i) => version2 - 1 - i) : [];
  return /* @__PURE__ */ jsxs62("div", { className: "hb-live", "data-board": id, children: [
    /* @__PURE__ */ jsxs62("div", { className: "hb-live-line", children: [
      /* @__PURE__ */ jsx67("span", { className: "hb-live-mark", "aria-hidden": "true", children: "\u21BB" }),
      version2 != null && /* @__PURE__ */ jsx67("span", { className: "hb-live-version", children: viewing === null ? `v${version2}` : `viewing v${viewing}` }),
      updatedAt && viewing === null && /* @__PURE__ */ jsx67("span", { className: "hb-live-when", children: updatedAt.slice(0, 10) }),
      /* @__PURE__ */ jsxs62("code", { className: "hb-live-addr", children: [
        "#",
        id
      ] }),
      canReach && older.map((n) => /* @__PURE__ */ jsxs62(
        "button",
        {
          type: "button",
          className: "hb-live-history",
          "aria-pressed": viewing === n,
          onClick: () => onShow(viewing === n ? null : n),
          children: [
            "v",
            n,
            " \u21A9"
          ]
        },
        n
      )),
      viewing !== null && /* @__PURE__ */ jsx67("button", { type: "button", className: "hb-live-back", onClick: () => onShow(null), children: "current" })
    ] }),
    !!links?.length && /* @__PURE__ */ jsxs62("div", { className: "hb-links", children: [
      /* @__PURE__ */ jsx67("span", { className: "hb-links-label", children: "linked across time \xB7 AI-suggested" }),
      links.map((l) => /* @__PURE__ */ jsx67(LinkChip, { link: l }, l.id))
    ] })
  ] });
}
function LinkChip({ link }) {
  const [open, setOpen] = useState29(false);
  return /* @__PURE__ */ jsxs62("div", { className: "hb-link", children: [
    /* @__PURE__ */ jsx67(
      "button",
      {
        type: "button",
        className: "hb-link-chip",
        "aria-expanded": open,
        title: link.note ? `${link.note} \u2014 board #${link.id}` : `board #${link.id}`,
        onClick: () => setOpen((o) => !o),
        children: link.note ?? `#${link.id}`
      }
    ),
    open && /* @__PURE__ */ jsx67(LinkedBoard, { link })
  ] });
}
function LinkedBoard({ link }) {
  const actions = useContext18(BlockActions);
  const rest = actions.rest;
  const [board, setBoard] = useState29("loading");
  useEffect10(() => {
    if (!rest) {
      setBoard(null);
      return;
    }
    let live = true;
    rest(`/blocks/${link.id}`).then((data) => {
      const noted = readBlocksNoted(data);
      if ((noted.version ?? 0) >= 2) markLiving(link.id);
      if (live) setBoard(noted.blocks.length ? noted.blocks : null);
    }).catch(() => {
      if (live) setBoard(null);
    });
    return () => {
      live = false;
    };
  }, [link.id, rest]);
  if (board === "loading") {
    return /* @__PURE__ */ jsxs62("div", { className: "hb-linked hb-linked-loading", children: [
      "Fetching #",
      link.id,
      " from the store\u2026"
    ] });
  }
  if (!board) {
    return /* @__PURE__ */ jsxs62("div", { className: "hb-linked hb-linked-gone", children: [
      "#",
      link.id,
      " is not a board on this machine."
    ] });
  }
  return /* @__PURE__ */ jsxs62("div", { className: "hb-linked", "data-linked": link.id, children: [
    /* @__PURE__ */ jsxs62("div", { className: "hb-linked-head", children: [
      /* @__PURE__ */ jsx67("span", { "aria-hidden": "true", children: "\u25C8" }),
      /* @__PURE__ */ jsx67("span", { children: link.note ? link.note : "linked board" }),
      /* @__PURE__ */ jsxs62("code", { children: [
        "#",
        link.id
      ] })
    ] }),
    /* @__PURE__ */ jsx67(BlockActions.Provider, { value: { ...actions, blockId: link.id }, children: /* @__PURE__ */ jsx67(Blocks, { blocks: board }) })
  ] });
}
function LivePointer({ id, address }) {
  const meta = getMeta(address);
  return /* @__PURE__ */ jsxs62("div", { className: "hb-tag hb-live-pointer", "data-pointer": id, children: [
    /* @__PURE__ */ jsx67("span", { className: "hb-live-mark", "aria-hidden": "true", children: "\u21BB" }),
    /* @__PURE__ */ jsxs62("span", { children: [
      "The same live board",
      meta.version ? ` \xB7 v${meta.version}` : "",
      " \u2014 its live view is where its first tag stands above."
    ] }),
    /* @__PURE__ */ jsxs62("code", { className: "hb-live-addr", children: [
      "#",
      id
    ] })
  ] });
}

// src/host/ExportChrome.tsx
import { useContext as useContext19, useEffect as useEffect11, useLayoutEffect as useLayoutEffect5, useRef as useRef20, useState as useState30 } from "react";

// src/lib/csv.ts
function csvCell(value) {
  const safe = isRiskText(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
function isRiskText(value) {
  return /^[=+\-@\t\r]/.test(value);
}
function csvOf(headers, rows) {
  return [headers, ...rows].map((line) => line.map(csvCell).join(",") + "\r\n").join("");
}

// src/lib/export.ts
var PNG_SCALE = 2;
var PNG_PAD = 14;
var LINE_RATIO = 1.4;
var LINE_GAP = 6;
var SWATCH = 12;
var SWATCH_GAP = 6;
var MINUS = "\u2013";
function measureLine(line) {
  return line.swatch ? SWATCH + SWATCH_GAP : 0;
}
function pngMetrics(lines, measure, svgWidth, svgHeight) {
  const textWidth2 = lines.reduce((widest2, l) => Math.max(widest2, measure(l) + measureLine(l)), 0);
  const textHeight = lines.length ? lines.reduce((h, l) => h + l.size * LINE_RATIO, 0) + (lines.length - 1) * LINE_GAP : 0;
  return {
    width: Math.round(Math.max(svgWidth, textWidth2)) + PNG_PAD * 2,
    height: Math.round(svgHeight + textHeight) + PNG_PAD * 2
  };
}
function fontOf(cs) {
  const size = Number.parseFloat(cs.fontSize) || 14;
  const parts2 = [cs.fontStyle !== "normal" ? cs.fontStyle : "", cs.fontWeight, `${size}px`, cs.fontFamily];
  return { font: parts2.filter(Boolean).join(" "), size };
}
function captionLines(figure) {
  const out = [];
  const line = (el, text, swatch) => {
    if (!el || !text.trim()) return;
    const cs = getComputedStyle(el);
    const { font, size } = fontOf(cs);
    out.push({ text, font, colour: cs.color, size, ...swatch ? { swatch } : {} });
  };
  const title = figure.querySelector(".hb-chart-title");
  line(title, title?.textContent?.trim() ?? "");
  const figureEl = figure.querySelector(".hb-chart-figure");
  line(figureEl, (figureEl?.textContent ?? "").trim());
  for (const item of figure.querySelectorAll(".hb-legend-item")) {
    const swatch = item.querySelector(".hb-legend-dot");
    const words = [...item.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE || n.classList?.contains("hb-legend-value") || n.classList?.contains("hb-legend-note")).map((n) => (n.textContent ?? "").trim()).filter(Boolean).join(" ");
    line(item, words, swatch ? getComputedStyle(swatch).backgroundColor : void 0);
  }
  for (const row of figure.querySelectorAll(".hb-pie-legend tr")) {
    if (!row.querySelector(".hb-pie-swatch")) continue;
    const sw = row.querySelector(".hb-pie-swatch i");
    const words = [...row.querySelectorAll("td")].filter((td) => !td.classList.contains("hb-pie-swatch")).map((td) => (td.textContent ?? "").trim()).filter(Boolean).join(" ");
    line(row, words, sw ? getComputedStyle(sw).backgroundColor : void 0);
  }
  const axis = figure.querySelector(".hb-chart-axis-note");
  line(axis, axis?.textContent?.trim() ?? "");
  const caveat = figure.querySelector(".hb-chart-caveat");
  line(caveat, caveat?.textContent?.trim() ?? "");
  const source = figure.querySelector(".hb-chart-source");
  line(source, source?.textContent?.trim() ?? "");
  return out;
}
var RGB = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/;
var SRGB = /color\(\s*srgb\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*(?:\/\s*(-?[\d.]+))?\s*\)/;
var TRANSPARENT = /^rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/;
function parseColour(value) {
  const m = RGB.exec(value);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === void 0 ? 1 : Number(m[4])];
  const s = SRGB.exec(value);
  if (!s) return null;
  const ch = (v) => Math.round(Math.min(Math.max(Number(v), 0), 1) * 255);
  return [ch(s[1]), ch(s[2]), ch(s[3]), s[4] === void 0 ? 1 : Math.min(Math.max(Number(s[4]), 0), 1)];
}
function over(fg, bg) {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a))
  ];
}
function opaqueBackdrop(el) {
  const layers = [];
  let base = [255, 255, 255];
  for (let node = el; node; node = node.parentElement) {
    const cs = getComputedStyle(node);
    const value = cs.backgroundColor;
    if (value && value !== "transparent" && !TRANSPARENT.test(value)) {
      const rgb = parseColour(value);
      if (!rgb) continue;
      if (rgb[3] >= 1) {
        base = [rgb[0], rgb[1], rgb[2]];
        break;
      }
      layers.push(rgb);
    }
  }
  let out = base;
  for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
  return out;
}
var SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
function esc(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function hbarSvg(figure, spec) {
  const box = figure.querySelector(".hb-hbar-box");
  const grid = box?.querySelector(".hb-hbar-grid");
  if (!box || !grid) return null;
  const rows = spec.x.map(String);
  const labelEls = [...grid.querySelectorAll(".hb-hbar-label")];
  const trackEls = [...grid.querySelectorAll(".hb-hbar-tracks")];
  const valueEls = [...grid.querySelectorAll(".hb-hbar-values")];
  if (!labelEls.length || labelEls.length !== rows.length || trackEls.length !== rows.length || valueEls.length !== rows.length) return null;
  const base = box.getBoundingClientRect();
  if (base.width < 2 || base.height < 2) return null;
  const rel = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
  };
  const TRANSPARENT_PAINT = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0\s*\)$/;
  const pictureW = Math.ceil(base.width);
  const pictureH = Math.ceil(base.height);
  const fit = (r) => {
    const x = Math.max(r.x, 0);
    const y = Math.max(r.y, 0);
    return { x, y, w: Math.max(Math.min(r.x + r.w, pictureW) - x, 1), h: Math.max(Math.min(r.y + r.h, pictureH) - y, 1) };
  };
  const sample = (el) => {
    if (!el) return "";
    const value = getComputedStyle(el).backgroundColor;
    return value && value !== "transparent" && !TRANSPARENT_PAINT.test(value) && !TRANSPARENT.test(value) ? value : "";
  };
  const look = (el, fallback) => {
    const cs = getComputedStyle(el);
    return {
      family: (cs.fontFamily || "sans-serif").replaceAll('"', "'"),
      size: cs.fontSize || "12px",
      ink: cs.color || fallback
    };
  };
  const parts2 = [];
  rows.forEach((_row, i) => {
    const lr = rel(labelEls[i]);
    const lf = look(labelEls[i], "#222");
    const labelWord = (labelEls[i].textContent ?? "").trim() || rows[i];
    parts2.push(`<text data-label="${i}" x="${lr.x.toFixed(1)}" y="${(lr.y + lr.h / 2).toFixed(1)}" dominant-baseline="central" font-family="${esc(lf.family)}" font-size="${esc(lf.size)}" fill="${esc(lf.ink)}">${esc(labelWord)}</text>`);
    const tracks = [...trackEls[i].querySelectorAll(".hb-hbar-track")];
    tracks.forEach((track, k) => {
      const zero = track.querySelector(".hb-hbar-zero");
      if (zero) {
        const zr = fit(rel(zero));
        parts2.push(`<rect data-zero="${i}:${k}" x="${zr.x.toFixed(1)}" y="${zr.y.toFixed(1)}" width="${zr.w.toFixed(1)}" height="${zr.h.toFixed(1)}" fill="${esc(sample(zero) || "#999")}"/>`);
      }
      const bar = track.querySelector(".hb-hbar-bar");
      if (!bar) return;
      const br = fit(rel(bar));
      parts2.push(`<rect data-bar="${i}:${k}" x="${br.x.toFixed(1)}" y="${br.y.toFixed(1)}" width="${br.w.toFixed(1)}" height="${br.h.toFixed(1)}" rx="3" fill="${esc(sample(bar) || "#888")}"/>`);
    });
    const spans = [...valueEls[i].querySelectorAll("span")];
    spans.forEach((span, k) => {
      const vr = rel(span);
      const vf = look(span, "#222");
      const word = (span.textContent ?? "").trim() || MINUS;
      parts2.push(`<text data-word="${i}:${k}" x="${(vr.x + vr.w).toFixed(1)}" y="${(vr.y + vr.h / 2).toFixed(1)}" text-anchor="end" dominant-baseline="central" font-family="${esc(vf.family)}" font-size="${esc(vf.size)}" fill="${esc(vf.ink)}">${esc(word)}</text>`);
    });
  });
  return { width: pictureW, height: pictureH, body: parts2.join("") };
}
var PAINT = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "fill-opacity",
  "stroke-opacity",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
  "letter-spacing",
  "paint-order",
  "vector-effect"
];
function serializeSvg(svg) {
  const clone = svg.cloneNode(true);
  const sources = [svg, ...svg.querySelectorAll("*")];
  const copies = [clone, ...clone.querySelectorAll("*")];
  const box = svg.getBoundingClientRect();
  const px = (which, view) => {
    if (view > 0) return String(Math.round(view));
    const attr = (svg.getAttribute(which) ?? "").trim();
    const stated = Number.parseFloat(attr);
    if (attr && !attr.endsWith("%") && Number.isFinite(stated) && stated > 0) return String(Math.round(stated));
    const vb = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4) {
      const side = vb[which === "width" ? 2 : 3];
      if (Number.isFinite(side) && side > 0) return String(Math.round(side));
    }
    return "640";
  };
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", px("width", box.width));
  clone.setAttribute("height", px("height", box.height));
  for (const [i, src] of sources.entries()) {
    const dst = copies[i];
    if (!dst) continue;
    const cs = getComputedStyle(src);
    if (cs.display === "none" || cs.visibility === "hidden") {
      dst.remove();
      continue;
    }
    for (const prop of PAINT) {
      const value = cs.getPropertyValue(prop);
      if (value) dst.style.setProperty(prop, value);
    }
  }
  return new XMLSerializer().serializeToString(clone);
}
async function loadImage(src) {
  const url = URL.createObjectURL(new Blob([src], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function canvasPng(canvas) {
  return new Promise((done) => canvas.toBlob((blob) => done(blob), "image/png"));
}
async function chartPng(figure, opts = {}) {
  const backdrop = opaqueBackdrop(figure);
  const svg = figure.querySelector("svg");
  let svgWidth = 0;
  let svgHeight = 0;
  let document_;
  if (svg) {
    const box = svg.getBoundingClientRect();
    const stated = (which) => {
      const raw = Number.parseFloat(svg.getAttribute(which) ?? "");
      return Number.isFinite(raw) && raw > 0 ? raw : 640;
    };
    svgWidth = Math.round(box.width || stated("width"));
    svgHeight = Math.round(box.height || stated("height"));
    document_ = serializeSvg(svg);
  } else if (opts.spec) {
    const picture = hbarSvg(figure, opts.spec);
    if (!picture) return null;
    svgWidth = Math.round(picture.width);
    svgHeight = Math.round(picture.height);
    document_ = `<svg ${SVG_NS} width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">` + picture.body + "</svg>";
  } else {
    return null;
  }
  const lines = captionLines(figure);
  const probe = document.createElement("canvas").getContext("2d");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!probe || !ctx) return null;
  const measure = (l) => {
    probe.font = l.font;
    return probe.measureText(l.text).width;
  };
  const { width, height } = pngMetrics(lines, measure, svgWidth, svgHeight);
  const img = await loadImage(document_);
  if (!img) return null;
  canvas.width = Math.round(width * PNG_SCALE);
  canvas.height = Math.round(height * PNG_SCALE);
  ctx.scale(PNG_SCALE, PNG_SCALE);
  const [r, g, b] = backdrop;
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fillRect(0, 0, width, height);
  const textHeight = lines.reduce((h, l) => h + l.size * LINE_RATIO, 0) + (lines.length ? (lines.length - 1) * LINE_GAP : 0);
  let y = PNG_PAD;
  ctx.textBaseline = "top";
  for (const l of lines) {
    if (l.swatch) {
      ctx.fillStyle = l.swatch;
      ctx.fillRect(PNG_PAD, y + Math.max(0, (l.size * LINE_RATIO - SWATCH) / 2), SWATCH, SWATCH);
    }
    ctx.font = l.font;
    ctx.fillStyle = l.colour;
    ctx.fillText(l.text, PNG_PAD + measureLine(l), y);
    y += l.size * LINE_RATIO + LINE_GAP;
  }
  ctx.drawImage(img, PNG_PAD, PNG_PAD + textHeight, svgWidth, svgHeight);
  return canvasPng(canvas);
}
function isStructuredTable(block) {
  return "structured" in block && block.structured === true;
}
function tableWords(block) {
  if (isStructuredTable(block)) {
    const headers = block.columns.map((col) => col.label);
    const numberFamily = /* @__PURE__ */ new Set(["number", "currency", "percent", "bar"]);
    const rows = block.rows.map((row) => block.columns.map((col) => {
      if (col.kind === "sources") return row.sources.map((s) => s.label).join(", ");
      const cell = row.cells[col.id];
      if (!cell) return "";
      if (numberFamily.has(col.kind) && cell.value !== void 0 && cell.value !== null) return String(cell.value);
      return cell.text;
    }));
    return { headers, rows };
  }
  return { headers: block.columns, rows: block.rows };
}
function tableCsvBlob(block) {
  const { headers, rows } = tableWords(block);
  return new Blob([`\uFEFF${csvOf(headers, rows)}`], { type: "text/csv;charset=utf-8" });
}
function markdownFile(body) {
  const head = body.trimEnd();
  return head ? `${head}
` : "";
}
function jsonFile(stored3) {
  return `${JSON.stringify(stored3, null, 2)}
`;
}
function fileBase(name, fallback) {
  const slug2 = (name ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]+/g, "").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return slug2 || fallback;
}
function chartFileBase(figure) {
  return fileBase(figure.querySelector(".hb-chart-title")?.textContent ?? "", "chart");
}
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 6e4);
}

// src/host/ExportChrome.tsx
import { Fragment as Fragment23, jsx as jsx68, jsxs as jsxs63 } from "react/jsx-runtime";
var CONTAINER = ["row", "section", "grid", "columns", "tabs"];
var EXPORT_BTN = 26;
var EXPORT_INSET = 8;
var GLOBAL_GUTTER = 40;
var GLOBAL_BAND = 80;
var GLOBAL_GAP = 6;
function cornerOf(block, tag) {
  const b = { left: block.left - tag.left, top: block.top - tag.top, right: block.right - tag.left };
  const tagW = Math.round(tag.right - tag.left);
  let left = Math.round(b.right) - EXPORT_INSET - EXPORT_BTN;
  const top = Math.round(b.top) + EXPORT_INSET;
  const bandLeft = tagW - GLOBAL_GUTTER;
  if (left + EXPORT_BTN > bandLeft && top < GLOBAL_BAND) left = bandLeft - EXPORT_BTN - GLOBAL_GAP;
  const minLeft = Math.round(b.left) + 2;
  const maxLeft = Math.round(b.right) - EXPORT_BTN - 2;
  left = maxLeft >= minLeft ? Math.min(Math.max(left, minLeft), maxLeft) : minLeft;
  return { left: Math.max(left, 0), top: Math.max(top, 0) };
}
function useExportChrome(args) {
  const { blocks, stored: stored3, boardId: boardId2, drawnVersion, getBoard, getHost } = args;
  const actions = useContext19(BlockActions);
  const [found, setFound] = useState30([]);
  const foundRef = useRef20([]);
  const [pending, setPending] = useState30(false);
  const pendingRef = useRef20(false);
  const [lit, setLit] = useState30(null);
  const [said, setSaid] = useState30(null);
  const [open, setOpen] = useState30(false);
  const menuEpoch = useRef20(0);
  const [failed, setFailed] = useState30(null);
  const menuButtonRef = useRef20(null);
  const menuRef = useRef20(null);
  function scan() {
    const board = getBoard();
    const host2 = getHost();
    let unresolved = false;
    const setUnresolved = (value) => {
      pendingRef.current = value;
      setPending((previous) => previous === value ? previous : value);
    };
    const commit = (out2) => {
      const same = out2.length === foundRef.current.length && out2.every((c, i) => c.root === foundRef.current[i].root && c.block === foundRef.current[i].block && c.left === foundRef.current[i].left && c.top === foundRef.current[i].top);
      if (same) return;
      foundRef.current = out2;
      setFound(out2);
    };
    if (!board || !host2) {
      commit([]);
      setUnresolved(false);
      return;
    }
    const out = [];
    const measure = (block, root, kind) => {
      const r = root.getBoundingClientRect();
      const t = host2.getBoundingClientRect();
      const name = kind === "table" ? block.caption ?? "" : block.spec.title ?? block.spec.series[0]?.name ?? "Chart";
      const at2 = cornerOf(r, t);
      out.push({ block, root, kind, name, left: at2.left, top: at2.top });
    };
    const inspectSlot = (node) => {
      if (getSlotStatus(node)?.state === "loading") return { state: "loading" };
      const child = node.firstElementChild;
      const result = child ? { state: "ready", value: child } : { state: "skipped" };
      setSlotStatus(node, result.state, "renderer");
      return result;
    };
    const slots = (parent) => [...parent.querySelectorAll(":scope > .hb-slot")].map(inspectSlot);
    const drawn2 = (els) => els.map((el) => el ? { state: "ready", value: el } : { state: "skipped" });
    const walk = (list, draws) => {
      const model = list.map((block, i) => {
        const draw = draws[i];
        if (!draw || draw.state === "skipped") return { state: "skipped" };
        if (draw.state === "loading") return { state: "loading" };
        return { state: "ready", value: { block, element: draw.value } };
      });
      const settled = settleSlots(model);
      if (settled === null) unresolved = true;
      const entries2 = settled ?? model.map((slot) => slot.state === "ready" ? slot.value : null);
      entries2.forEach((entry2) => {
        if (!entry2) return;
        const { block, element: el } = entry2;
        if (block.type === "table" || block.type === "chart") {
          measure(block, el, block.type);
          return;
        }
        if (!CONTAINER.includes(block.type)) return;
        const root = el;
        const container = block;
        if (block.type === "tabs") {
          const tabs = [...root.querySelectorAll(":scope > .hb-tab-bar > .hb-tab")];
          const at2 = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
          const panel = root.querySelector(":scope > .hb-tab-panel");
          const children = container.tabs?.[at2 >= 0 ? at2 : 0]?.children ?? [];
          if (panel) walk(children, slots(panel));
          return;
        }
        if (block.type === "section") {
          const body = root.querySelector(":scope > .hb-section-body");
          if (body) walk(container.children ?? [], slots(body));
          return;
        }
        const cellClass = block.type === "grid" ? ".hb-grid-cell" : block.type === "row" ? ".hb-row-cell" : ".hb-column";
        const cells = [...root.querySelectorAll(`:scope > ${cellClass}`)];
        walk(container.children ?? [], drawn2(cells.map((c) => c.firstElementChild)));
      });
    };
    walk(blocks, slots(board));
    setUnresolved(unresolved);
    commit(out);
  }
  const scanRef = useRef20(scan);
  scanRef.current = scan;
  useLayoutEffect5(() => {
    scanRef.current();
  }, [blocks, stored3]);
  useEffect11(() => {
    const board = getBoard();
    if (!board) return;
    const observer = new MutationObserver(() => scanRef.current());
    observer.observe(board, { childList: true, subtree: true });
    const onResize = () => scanRef.current();
    window.addEventListener("resize", onResize);
    const onScroll = () => scanRef.current();
    window.addEventListener("scroll", onScroll, true);
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => scanRef.current());
      ro.observe(board);
    }
    return () => {
      observer.disconnect();
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [getBoard]);
  useEffect11(() => {
    if (!open) return;
    const away = (e) => {
      const node = e.target;
      if (menuRef.current?.contains(node) || menuButtonRef.current?.contains(node)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useEffect11(() => {
    if (open) menuRef.current?.querySelector("button[role='menuitem']")?.focus();
  }, [open]);
  const menuKeys = (e) => {
    const items = [...menuRef.current?.querySelectorAll("button[role='menuitem']") ?? []];
    if (!items.length) return;
    const at2 = items.findIndex((b) => b === document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? (at2 + 1) % items.length : (at2 - 1 + items.length) % items.length;
      items[next].focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      items[e.key === "Home" ? 0 : items.length - 1].focus();
    }
  };
  function light(e) {
    const node = e.target;
    if (node?.closest?.(".hb-export-btn, .hb-export, .hb-export-menu")) return;
    const at2 = found.findIndex((c) => c.root.contains(node));
    setLit(at2 >= 0 ? at2 : null);
  }
  async function runBlock(c) {
    if (pendingRef.current) return;
    setSaid(null);
    if (c.block.type === "table") {
      saveBlob(tableCsvBlob(c.block), `${fileBase(c.block.caption, "table")}.csv`);
      return;
    }
    try {
      const filename = `${chartFileBase(c.root)}.png`;
      const blob = await chartPng(c.root, { spec: c.block.spec });
      if (blob) saveBlob(blob, filename);
      else setSaid(c);
    } catch {
      setSaid(c);
    }
  }
  async function runBoard(kind) {
    const base = `board-${boardId2 ?? "board"}`;
    const epoch = menuEpoch.current;
    const isCurrent = () => epoch === menuEpoch.current;
    const done = () => {
      if (!isCurrent()) return;
      setFailed(null);
      setOpen(false);
      menuButtonRef.current?.focus();
    };
    const fail2 = () => {
      if (isCurrent()) setFailed("Nothing was exported.");
    };
    if (kind === "markdown") {
      if (!boardId2 || !actions.rest || drawnVersion === null) {
        fail2();
        return;
      }
      try {
        const answer = await actions.rest(`/blocks/${boardId2}/markdown?version=${drawnVersion}`);
        const text = answer?.markdown;
        if (typeof text !== "string") {
          fail2();
          return;
        }
        saveBlob(new Blob([markdownFile(text)], { type: "text/markdown;charset=utf-8" }), `${base}.md`);
        done();
      } catch {
        fail2();
      }
      return;
    }
    if (stored3 === null || stored3 === void 0) {
      fail2();
      return;
    }
    saveBlob(new Blob([jsonFile(stored3)], { type: "application/json" }), `${base}.json`);
    done();
  }
  const bind = {
    onPointerMove: (e) => light(e),
    onPointerLeave: () => setLit(null),
    onFocus: (e) => light(e),
    onBlur: (e) => {
      const to = e.relatedTarget;
      if (to?.closest?.(".hb-export-btn, .hb-export, .hb-export-menu")) return;
      setLit(null);
    }
  };
  const menu = /* @__PURE__ */ jsx68(
    "button",
    {
      ref: menuButtonRef,
      type: "button",
      className: "hb-export",
      "aria-label": "Export board",
      "aria-haspopup": "menu",
      "aria-expanded": open,
      onClick: () => {
        menuEpoch.current += 1;
        setOpen((o) => !o);
        setFailed(null);
      },
      children: /* @__PURE__ */ jsx68(IconDownload, {})
    }
  );
  const blurAway = (e) => {
    const to = e.relatedTarget;
    if (!to || !(menuRef.current?.contains(to) || menuButtonRef.current?.contains(to))) setOpen(false);
  };
  const popover = open && /* @__PURE__ */ jsxs63(
    "div",
    {
      ref: menuRef,
      className: "hb-export-menu",
      role: "menu",
      "aria-label": "Export the whole board",
      onKeyDown: menuKeys,
      onBlur: blurAway,
      children: [
        /* @__PURE__ */ jsx68("button", { type: "button", role: "menuitem", onClick: () => void runBoard("markdown"), children: "Markdown" }),
        /* @__PURE__ */ jsx68("button", { type: "button", role: "menuitem", onClick: () => void runBoard("json"), children: "JSON" }),
        failed && /* @__PURE__ */ jsx68("div", { className: "hb-export-failed", role: "status", "aria-live": "polite", children: failed })
      ]
    }
  );
  const saidAt = said ? found.indexOf(said) : -1;
  const layer = /* @__PURE__ */ jsxs63("div", { className: "hb-export-layer", children: [
    found.map((c, i) => /* @__PURE__ */ jsx68(
      "button",
      {
        type: "button",
        className: i === lit ? "hb-export-btn lit" : "hb-export-btn",
        disabled: pending,
        "aria-disabled": pending,
        style: { left: `${c.left}px`, top: `${c.top}px` },
        "aria-label": `Export ${c.kind === "table" ? "table" : "chart"}${c.name ? ` \u201C${c.name}\u201D` : ""} as ${c.kind === "table" ? "CSV" : "PNG"}`,
        onClick: () => void runBlock(c),
        children: /* @__PURE__ */ jsx68(IconDownload, {})
      },
      i
    )),
    saidAt >= 0 && /* @__PURE__ */ jsx68(
      "span",
      {
        className: "hb-export-said",
        role: "status",
        "aria-live": "polite",
        style: { left: `${said.left}px`, top: `${said.top + EXPORT_BTN + 4}px` },
        children: "No picture could be exported."
      }
    )
  ] });
  const whole2 = /* @__PURE__ */ jsxs63(Fragment23, { children: [
    menu,
    popover
  ] });
  return { bind, menu: whole2, layer };
}
function IconDownload() {
  return /* @__PURE__ */ jsx68(
    "svg",
    {
      width: "14",
      height: "14",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: /* @__PURE__ */ jsx68("path", { d: "M12 4v10m0 0l-4-4m4 4l4-4M4 19h16" })
    }
  );
}

// src/host/BlockTag.tsx
import { jsx as jsx69, jsxs as jsxs64 } from "react/jsx-runtime";
var ID_PATTERN = /^[0-9a-f]{8}$/;
function isEnvelopeCarrying(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data) && "stored" in data;
}
function committedVersion(data, said, viewing) {
  if (said !== void 0) return said;
  if (viewing !== null) return viewing;
  const envelope = typeof data === "object" && data !== null && !Array.isArray(data) && Array.isArray(data.blocks) && typeof data.type !== "string";
  return envelope ? 1 : null;
}
var NO_BLOCKS = [];
function BlockTag({ id, streaming, load }) {
  const validId = typeof id === "string" && ID_PATTERN.test(id);
  const actions = useContext20(BlockActions);
  const address = validId ? `${actions.sessionScope ?? ""}|${id}` : "";
  const [state, setState] = useState31({ kind: "loading" });
  const [viewing, setViewing] = useState31(null);
  const [expanded, setExpanded] = useState31(false);
  const hostRef = useRef21(null);
  const expandRef = useRef21(null);
  const closeRef = useRef21(null);
  const drawn2 = useRef21(null);
  const tagRef = useRef21(null);
  const previousId = useRef21(id);
  const self = useRef21(null);
  if (self.current === null) self.current = { token: /* @__PURE__ */ Symbol("hb-tag") };
  const [role, setRole] = useState31("unknown");
  const [refresh, setRefresh] = useState31(0);
  const [, force] = useReducer((x) => x + 1, 0);
  const [live, setLive] = useState31({});
  if (previousId.current !== id) {
    previousId.current = id;
    setState({ kind: "loading" });
    setViewing(null);
    setExpanded(false);
    setRole("unknown");
    setRefresh(0);
    setLive({});
    drawn2.current = null;
  }
  useLayoutEffect6(() => {
    if (streaming || !validId) return;
    const token = self.current.token;
    const claim2 = claim(address, token);
    setRole(claim2 ? "home" : "pointer");
    if (!claim2) poke(address);
    const recompute = () => {
      const mine = owns(address, token);
      setRole(mine ? "home" : listed(address, token) ? "pointer" : "unknown");
      force();
    };
    const unsub = subscribe(address, recompute);
    const offPoke = onPoke(address, () => {
      setViewing(null);
      setRefresh((r) => r + 1);
    });
    return () => {
      unsub();
      offPoke();
      if (release(address, token)) forgetBlock(id);
    };
  }, [address, id, streaming, validId]);
  useEffect12(() => {
    if (streaming || !validId || role !== "home") return;
    let alive = true;
    const ask = viewing === null || !actions.rest ? load(id) : actions.rest(`/blocks/${id}?version=${viewing}`);
    Promise.resolve(ask).then((data) => {
      const {
        blocks,
        version: boardVersion,
        updatedAt: boardUpdatedAt,
        links: boardLinks,
        followUps: boardFollowUps,
        align: boardAlign,
        textAlign: boardTextAlign
      } = readBlocksNoted(data);
      if (!alive) return;
      if (blocks.length) {
        const envelope = isEnvelopeCarrying(data) ? data.stored : data;
        const headless = drawn2.current === null && viewing === null && (boardVersion ?? 0) >= 2;
        const commitDraw = () => {
          if (!alive) return;
          if (drawn2.current) carryBlocks(drawn2.current, blocks);
          if (drawn2.current && viewing === null) void promoteOnUpdate(actions.rest, id, drawn2.current, blocks);
          if (viewing === null && (boardVersion ?? 0) >= 2) markLiving(id);
          drawn2.current = blocks;
          setState({
            kind: "drawn",
            blocks,
            stored: envelope,
            version: committedVersion(data, boardVersion, viewing),
            align: boardAlign,
            textAlign: boardTextAlign,
            followUps: boardFollowUps
          });
          if (viewing === null) {
            setLive({ version: boardVersion, updatedAt: boardUpdatedAt, links: boardLinks });
            setMeta(address, { version: boardVersion, updatedAt: boardUpdatedAt });
          }
        };
        if (headless && actions.rest !== void 0) {
          const rest = actions.rest;
          void migrateArchived(
            rest,
            id,
            async (v) => {
              const answer = await rest(`/blocks/${id}?version=${v}`);
              const read = readBlocksNoted(answer).blocks;
              return read.length > 0 ? read : null;
            },
            blocks,
            boardVersion ?? 2
          ).then(commitDraw, commitDraw);
        } else {
          commitDraw();
        }
      } else if (viewing === null) {
        setState({ kind: "failed" });
      } else {
        setViewing(null);
      }
    }).catch(() => {
      if (!alive) return;
      if (viewing === null) setState({ kind: "failed" });
      else setViewing(null);
    });
    return () => {
      alive = false;
    };
  }, [address, id, streaming, validId, role, refresh, viewing]);
  const close = () => {
    setExpanded(false);
    expandRef.current?.focus();
  };
  useEffect12(() => {
    if (expanded) closeRef.current?.focus();
  }, [expanded]);
  useEffect12(() => {
    if (!expanded) return;
    const layer = pushLayer();
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (!isTopLayer(layer)) return;
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (e.key !== "Tab" || !hostRef.current) return;
      const items = tabbableIn(hostRef.current);
      if (!items.length) return;
      e.preventDefault();
      const active = document.activeElement;
      const at2 = active === null ? -1 : items.indexOf(active);
      const step = e.shiftKey ? -1 : 1;
      const next = at2 === -1 ? e.shiftKey ? items.length - 1 : 0 : (at2 + step + items.length) % items.length;
      items[next].focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popLayer(layer);
    };
  }, [expanded]);
  const chrome = useExportChrome({
    blocks: state.kind === "drawn" ? state.blocks : NO_BLOCKS,
    stored: state.kind === "drawn" ? state.stored : null,
    boardId: id,
    drawnVersion: state.kind === "drawn" ? state.version : null,
    getBoard: () => tagRef.current?.querySelector(".hb-blocks") ?? null,
    getHost: () => tagRef.current
  });
  if (!validId && !streaming) return null;
  if (streaming || role === "unknown") return /* @__PURE__ */ jsx69(Note, { text: "drawing\u2026", pulse: true });
  if (role === "pointer") return /* @__PURE__ */ jsx69(LivePointer, { id, address });
  if (state.kind === "loading") return /* @__PURE__ */ jsx69(Note, { text: "drawing\u2026", pulse: true });
  if (state.kind === "failed") return null;
  return /* @__PURE__ */ jsxs64(BlockActions.Provider, { value: { ...actions, blockId: id }, children: [
    /* @__PURE__ */ jsxs64("div", { className: "hb-tag", ref: tagRef, ...chrome.bind, children: [
      /* @__PURE__ */ jsx69(
        "button",
        {
          ref: expandRef,
          type: "button",
          className: "hb-expand",
          "aria-label": "Expand board",
          "aria-haspopup": "dialog",
          onClick: () => setExpanded(true),
          children: /* @__PURE__ */ jsx69(IconExpand, {})
        }
      ),
      !expanded && chrome.menu,
      /* @__PURE__ */ jsxs64(
        "div",
        {
          ref: hostRef,
          className: expanded ? "hb-board-host hb-board-overlay" : "hb-board-host",
          ...expanded ? { role: "dialog", "aria-modal": "true", "aria-label": "Expanded board" } : {},
          onClick: expanded ? (e) => e.target === e.currentTarget && close() : void 0,
          children: [
            expanded && /* @__PURE__ */ jsx69(
              "button",
              {
                ref: closeRef,
                type: "button",
                className: "hb-overlay-close",
                "aria-label": "Close expanded board",
                onClick: close,
                children: /* @__PURE__ */ jsx69(IconClose, {})
              }
            ),
            /* @__PURE__ */ jsx69(
              Blocks,
              {
                blocks: state.blocks,
                boardAlign: state.align,
                boardTextAlign: state.textAlign,
                boardFollowUps: state.followUps
              }
            )
          ]
        }
      ),
      !expanded && chrome.layer
    ] }),
    (live.version != null || live.links) && /* @__PURE__ */ jsx69(
      LiveRow,
      {
        id,
        version: live.version,
        updatedAt: live.updatedAt,
        links: live.links,
        viewing,
        onShow: setViewing,
        canReach: Boolean(actions.rest)
      }
    )
  ] });
}
function tabbableIn(root) {
  const laidOut = root.getClientRects().length > 0;
  return [...root.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")].filter(
    (el) => el.tabIndex >= 0 && el.getAttribute("type") !== "hidden" && el.disabled !== true && !el.closest("fieldset[disabled]") && !el.closest("[hidden]") && (!laidOut || el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible")
  );
}
function Note({ text, pulse = false }) {
  return /* @__PURE__ */ jsx69("div", { className: pulse ? "hb-state hb-pulse" : "hb-state", children: text });
}
function IconExpand() {
  return /* @__PURE__ */ jsx69(
    "svg",
    {
      width: "15",
      height: "15",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      "aria-hidden": "true",
      children: /* @__PURE__ */ jsx69("path", { d: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" })
    }
  );
}
function IconClose() {
  return /* @__PURE__ */ jsx69(
    "svg",
    {
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      "aria-hidden": "true",
      children: /* @__PURE__ */ jsx69("path", { d: "M6 6l12 12M18 6L6 18" })
    }
  );
}

// src/live/DashboardView.tsx
import { useCallback as useCallback2, useEffect as useEffect13, useRef as useRef22, useState as useState32 } from "react";

// src/live/RefreshBar.tsx
import { jsx as jsx70, jsxs as jsxs65 } from "react/jsx-runtime";
function when(iso, now = /* @__PURE__ */ new Date()) {
  const at2 = new Date(iso);
  const time = at2.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (at2.toDateString() === now.toDateString()) return time;
  return `${at2.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}
function RefreshBar({ label: label2, at: at2, refreshing, error, schedule, onRefresh }) {
  return /* @__PURE__ */ jsxs65("div", { className: "hb-refresh", role: "status", children: [
    /* @__PURE__ */ jsx70("span", { className: "hb-refresh-label", children: label2 }),
    /* @__PURE__ */ jsx70("span", { className: "hb-refresh-when", children: at2 ? `updated ${when(at2)}` : "not filled yet" }),
    schedule && /* @__PURE__ */ jsxs65("span", { className: "hb-refresh-when", children: [
      "\xB7 refreshes ",
      schedule
    ] }),
    error && /* @__PURE__ */ jsx70("span", { className: "hb-refresh-error", children: error }),
    /* @__PURE__ */ jsxs65(
      "button",
      {
        type: "button",
        className: "hb-refresh-button",
        disabled: refreshing,
        onClick: onRefresh,
        "aria-label": refreshing ? "Refreshing" : `Refresh ${label2}`,
        children: [
          /* @__PURE__ */ jsx70("span", { "aria-hidden": "true", children: "\u21BB" }),
          " ",
          refreshing ? "Refreshing\u2026" : "Refresh"
        ]
      }
    )
  ] });
}

// src/live/DashboardView.tsx
import { jsx as jsx71, jsxs as jsxs66 } from "react/jsx-runtime";
function snapshotOf(b) {
  if (b.snapshots) return b.snapshots;
  if (b.at !== void 0 || b.refreshing !== void 0) {
    return { at: b.at ?? null, refreshing: Boolean(b.refreshing), error: b.error ?? null, schedule: b.schedule ?? null };
  }
  return null;
}
var EMPTY = [{ type: "callout", tone: "info", text: "No dashboard yet. Ask Hermes: \u201CCreate my personal dashboard\u201D, or \u201Cput my bills and NVDA on my Today page\u201D." }];
function checklistsByPath(node, found = {}) {
  if (Array.isArray(node)) node.forEach((n) => checklistsByPath(n, found));
  else if (node && typeof node === "object") {
    const block = node;
    if (block.type === "checklist" && typeof block.path === "string" && Array.isArray(block.items)) {
      found[block.path] = block.items.map((i) => i.id);
    }
    Object.values(node).forEach((v) => {
      if (v && typeof v === "object") checklistsByPath(v, found);
    });
  }
  return found;
}
function signature(ids) {
  const text = JSON.stringify(ids);
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = h * 31 + text.charCodeAt(i) | 0;
  return (h >>> 0).toString(36);
}
function DashboardView({ load, fill, saveTicks, post, refreshNow = 0, refresh, refreshLabel = "Snapshot" }) {
  const [board, setBoard] = useState32(null);
  const [missing, setMissing] = useState32(false);
  const live = useRef22(false);
  const lastTicks = useRef22({});
  const reload = useCallback2(async () => {
    try {
      const next = await load();
      if (!next) return;
      setMissing(false);
      const snapshot = snapshotOf(next);
      live.current = Boolean(next.live) || Boolean(snapshot?.refreshing);
      setBoard({
        title: next.title,
        greeting: next.greeting ?? null,
        blocks: readBlocks(next.title ? next.blocks : EMPTY),
        // The host's OWN freshness facts — this view is a kept dashboard that refreshes itself (live from the
        // spec, a job running, or a schedule); no board word and no model judgment feeds this. The badge wears
        // it; the poll timer still uses the narrower `live.current` (a scheduled page keeps its calm 30 s beat).
        live: live.current || Boolean(snapshot?.schedule),
        at: /* @__PURE__ */ new Date(),
        snapshot
      });
    } catch {
      setMissing(true);
    }
  }, [load]);
  useEffect13(() => {
    if (refreshNow) void reload();
  }, [refreshNow, reload]);
  useEffect13(() => {
    let stop = false;
    let timer;
    const tick = async () => {
      if (!(typeof document !== "undefined" && document.hidden)) await reload();
      if (!stop) timer = setTimeout(tick, live.current ? 5e3 : 3e4);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [reload]);
  const send = async (text) => {
    try {
      return await fill(text) === false ? "failed" : "drafted";
    } catch {
      return "failed";
    }
  };
  if (!board) {
    return /* @__PURE__ */ jsx71("div", { className: "hb-blocks hb-dash", children: /* @__PURE__ */ jsx71("p", { className: "hb-dash-sub", children: missing ? "This page isn't in this profile. Switch back to the profile it was made in, or ask Hermes to make it here." : "Loading\u2026" }) });
  }
  const ids = checklistsByPath(board.blocks);
  const sig = signature(ids);
  const rest = async (path, init) => {
    if (init?.method === "POST" && post && path.startsWith("/assistant/items/")) {
      try {
        return await post(path, init);
      } finally {
        void reload();
      }
    }
    if (init?.method !== "PUT") return {};
    const state = init.body?.state ?? {};
    const ticks = {};
    for (const [where, ticked] of Object.entries(state)) {
      const now = Array.isArray(ticked) ? ticked : [];
      const before = new Set(lastTicks.current[`${sig}:${where}`] ?? []);
      const after = new Set(now);
      (ids[where] ?? []).forEach((id, n) => {
        if (id && before.has(n) !== after.has(n)) ticks[id] = after.has(n);
      });
      lastTicks.current[`${sig}:${where}`] = now;
    }
    if (Object.keys(ticks).length) await saveTicks(ticks);
    return { ok: true };
  };
  return /* @__PURE__ */ jsxs66("div", { className: "hb-blocks hb-dash", children: [
    board.blocks[0]?.type !== "briefing" && /* @__PURE__ */ jsxs66("header", { className: "hb-dash-head", children: [
      /* @__PURE__ */ jsx71("div", { className: "hb-dash-date", children: board.at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) }),
      /* @__PURE__ */ jsx71("h1", { children: board.greeting ?? board.title ?? "Today" })
    ] }),
    refresh && board.snapshot && /* @__PURE__ */ jsx71(RefreshBar, { label: refreshLabel, ...board.snapshot, onRefresh: async () => {
      setBoard((b) => b ? { ...b, snapshot: { ...b.snapshot, refreshing: true, error: null } } : b);
      try {
        await refresh();
      } finally {
        void reload();
      }
    } }),
    /* @__PURE__ */ jsx71(BlockActions.Provider, { value: { send, fill, rest, blockId: `dashboard-${sig}` }, children: /* @__PURE__ */ jsx71(Blocks, { blocks: board.blocks, live: board.live }, sig) })
  ] });
}

// src/live/pages.ts
var BOARD_PATH = "/genui-board";
function pageRoutes(register, view) {
  const shown = /* @__PURE__ */ new Map();
  return (list) => {
    const wanted = new Map(list.filter((p) => p.kind === "dashboard" && /^[a-z0-9-]{1,40}$/.test(p.slug)).map((p) => [p.slug, p.title]));
    for (const [slug2, entry2] of shown) {
      if (wanted.get(slug2) !== entry2.title) {
        entry2.off.forEach((off) => off());
        shown.delete(slug2);
      }
    }
    for (const [slug2, title] of wanted) {
      if (shown.has(slug2)) continue;
      const path = `${BOARD_PATH}/${slug2}`;
      shown.set(slug2, { title, off: [
        register({ id: `hermes-genui-page-${slug2}`, area: "routes", title, data: { path }, render: () => view(slug2) }),
        register({
          id: `hermes-genui-page-${slug2}-nav`,
          area: "sidebar.nav",
          data: { codicon: "dashboard", label: title, path }
        })
      ] });
    }
  };
}

// src/live/register.tsx
import { jsx as jsx72 } from "react/jsx-runtime";
var POLL_MS = 5e3;
var TODAY_PATH = "/genui-today";
function registerLive(ctx, fill) {
  let hasDashboard = false;
  let nav = null;
  ctx.register({
    id: "hermes-genui-today",
    area: "routes",
    title: "Today",
    data: { path: TODAY_PATH },
    render: () => /* @__PURE__ */ jsx72(
      DashboardView,
      {
        fill,
        load: () => ctx.rest("/dashboard"),
        post: (path, init) => ctx.rest(path, init),
        saveTicks: async (ticks) => {
          await ctx.rest("/dashboard/state", { method: "PUT", body: { ticks } });
        },
        refresh: async () => {
          await ctx.rest("/pages/today/refresh", { method: "POST" });
        },
        refreshLabel: "Work sections"
      }
    )
  });
  const sync = () => {
    if (hasDashboard && !nav) {
      nav = ctx.register({
        id: "hermes-genui-today-nav",
        area: "sidebar.nav",
        data: { codicon: "pulse", label: "Today", path: TODAY_PATH }
      });
    } else if (!hasDashboard && nav) {
      nav();
      nav = null;
    }
  };
  const checkHead = async () => {
    try {
      const head = await ctx.rest("/dashboard/head");
      hasDashboard = Boolean(head?.title);
      sync();
    } catch {
      hasDashboard = false;
      sync();
    }
  };
  const syncPages = pageRoutes(ctx.register, (slug2) => /* @__PURE__ */ jsx72(
    DashboardView,
    {
      fill,
      load: () => ctx.rest(`/pages/${slug2}`),
      saveTicks: async () => {
      },
      refresh: async () => {
        await ctx.rest(`/pages/${slug2}/refresh`, { method: "POST" });
      }
    }
  ));
  const checkPages = async () => {
    try {
      const listed2 = await ctx.rest("/pages");
      if (Array.isArray(listed2?.pages)) syncPages(listed2.pages);
    } catch {
      syncPages([]);
    }
  };
  const poll = () => Promise.all([checkHead(), checkPages()]);
  void poll();
  ctx.setInterval(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    void poll();
  }, POLL_MS);
}

// src/live/open.ts
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function tryInsert(host2, text) {
  try {
    return Boolean(await host2.composer?.insertText(null, text, { mode: "block" }));
  } catch {
    return false;
  }
}
async function openAndFill(text, host2, { waitMs = 2e3, stepMs = 100 } = {}) {
  let landed = await tryInsert(host2, text);
  if (!landed && host2.navigate) {
    host2.navigate("/");
    for (let waited = 0; !landed && waited < waitMs; waited += stepMs) {
      await sleep(stepMs);
      landed = await tryInsert(host2, text);
    }
  }
  if (landed) host2.composer?.focus(null);
  return landed;
}

// src/styles/tokens.css
var tokens_default = `/* Hermes GenUI: every class starts with hb- so nothing leaks into the app.
   Colours come from Hermes's own theme variables, so blocks follow the active theme (built in or installed) and light
   and dark mode. A theme only gives Hermes a few seed colours; Hermes mixes them into its --ui-* variables, and its own
   buttons, lines and cards use those. Blocks read the same variables, so they match any theme without knowing its
   name. Each one keeps a fallback, for older hosts and pages drawn outside Hermes. */
.hb-blocks {
  --hb-ink: var(--foreground, #1f2328);
  --hb-ink-2: var(--ui-text-secondary, color-mix(in srgb, var(--hb-ink) 80%, transparent));
  --hb-muted: var(--ui-text-tertiary, color-mix(in srgb, var(--hb-ink) 55%, transparent));
  --hb-line: var(--ui-stroke-tertiary, color-mix(in srgb, var(--hb-ink) 10%, transparent));
  --hb-card: var(--ui-bg-card, color-mix(in srgb, var(--hb-ink) 3%, transparent));
  --hb-well: var(--ui-bg-quaternary, color-mix(in srgb, var(--hb-ink) 6%, transparent));
  /* The theme's accent: Hermes's own controls use --ui-accent. Some themes keep a pale "primary" for text on dark
     chrome (Midnight, Ember, Mono, Slate), so the primary is only the fallback. */
  --hb-accent: var(--ui-accent, var(--theme-primary, #2f6fed));
  --hb-accent-soft: color-mix(in srgb, var(--hb-accent) 13%, transparent);
  --hb-accent-ink: color-mix(in srgb, var(--hb-accent) 85%, var(--hb-ink));
  /* Text on a solid accent fill: Hermes picks black or white to read on the theme's accent; white only as a fallback. */
  --hb-on-accent: var(--dt-midground-foreground, #fff);
  --hb-good: var(--ui-success, #1a7f37);
  --hb-warn: #c2410c;
  /* A red for a value in a bad band (a load over its limit): the theme's destructive colour. */
  --hb-bad: var(--ui-danger, var(--dt-destructive, #b42318));
  /* The page behind the blocks, for the few marks that must hide what's under them (a progress checkpoint). */
  --hb-surface: var(--background, Canvas);
  /* A raised card (a chart's hover card). */
  --hb-shadow: 0 8px 28px rgba(15, 20, 30, 0.14), 0 1px 3px rgba(15, 20, 30, 0.1);
  /* One curve for everything that moves: transform, opacity and entrance animations. A colour or border
     fade keeps the browser's own ease, which is right for a tint. */
  --hb-ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
  /* Series colours in the order they are handed out, checked so neighbours stay apart for colour-blind readers:
     blue, amber, green, violet, cyan, red, lime, pink. */
  --hb-chart-1: #4f7cff;
  --hb-chart-2: #f59e0b;
  --hb-chart-3: #10b981;
  --hb-chart-4: #8b5cf6;
  --hb-chart-5: #06b6d4;
  --hb-chart-6: #ef4444;
  --hb-chart-7: #84cc16;
  --hb-chart-8: #ec4899;

  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 8px 0;
  /* A board stops at a comfortable reading width on a wide screen. */
  max-width: 1100px;
  color: var(--hb-ink);
  font-family: var(--dt-font-sans, inherit);
  font-size: 14px;
  line-height: 1.45;
}
/* Dark mode (Hermes puts .dark on the page): the warning orange lightened to read on a dark background, a deeper
   shadow. */
.dark .hb-blocks {
  --hb-warn: #f0883e;
  --hb-bad: var(--ui-danger, var(--dt-destructive, #f0796c));
  --hb-shadow: 0 8px 28px rgba(0, 0, 0, 0.5), 0 1px 3px rgba(0, 0, 0, 0.4);
}
/* A stronger line, for chart axes, checkboxes and inputs. */
.hb-blocks { --hb-line-strong: var(--ui-stroke-secondary, color-mix(in srgb, var(--hb-ink) 18%, transparent)); }
.hb-blocks * { box-sizing: border-box; }
/* The chat wraps text "anywhere", which lets a label in a flex row shrink to one letter per line. Blocks wrap only
   between words (long words still break when they must). */
.hb-blocks { overflow-wrap: break-word; }
/* The chat's prose styles give images, figures and tables their own margins; blocks place their own. */
.hb-blocks img, .hb-blocks figure, .hb-blocks table { margin: 0; }
/* Block placement: a board puts a block off the left by drawing it inside a .hb-place box, which fills the column
   or cell just as the block did and keeps a plain block layout inside. That is the point: a block in a plain block
   context sizes exactly as it sized unwrapped (a capped card stays its cap, a fit-content table keeps hugging), and
   the auto margin then shares out only the space the block left over. A block that fills the width (a long line, a
   table card, prose) shifts by nothing. Never auto-margin a block in a flex column: the margin stops the stretch
   and the block collapses to its content. Left is how blocks sit already, so a board with no ask anywhere grows no
   .hb-place at all.
   The two classes compound on purpose: a block's own root reset (.hb-chart { margin: 0 } in chart.css, the host's
   figure margin in the line above) ties a single placement class on specificity and wins on load order alone \u2014
   block css is joined after tokens. Compounded, the ask (0,2,0) outranks every root reset (0,1,0 and 0,1,1), so a
   chart asked to center centers like every other card (measured in real Chrome: symmetric margins, never flush
   left). Placed cards keep the width caps their own rules give them; those are duplicated through the wrapper in
   each block's css. */
.hb-place { display: flow-root; }
.hb-place.hb-place-center > * { margin-inline: auto; }
.hb-place.hb-place-right > * { margin-inline-start: auto; margin-inline-end: 0; }
/* Text voice: how the words inside a block read (the model's \`text_align\`, the block's word or the board's
   default). The voice is a class on the block's wrapper and reaches the words by inheritance; a text-align only
   moves words that sit in a line box filling the available width, so where a block keeps its words in a
   shrink-wrapped box, the voice first opens that box (below). The box stays exactly where placement put it, and
   only blocks whose draw is words (heading, text, stat, callout) ever carry it. Left is how words read anyway,
   so a board with no ask grows no class and no wrapper. */
.hb-ta-center { text-align: center; }
.hb-ta-right { text-align: right; }
/* The line width a voice needs: text-align is no property of a shrink-wrapped flex item \u2014 a body that hugs its
   words has no free line for the words to travel on. heading and text are block boxes that already fill their
   column; a lone stat card fills its column and its label, value and change lines stretch across the card; only
   the callout sets its words in a non-growing body beside the fixed icon, so where a voice asks, that body is
   opened to the row beside the icon. Scoped to the voice classes on purpose: a callout nobody asked about keeps
   every rect it always had. A new text-bearing kind joins TEXT_BEARING (core/Blocks.tsx) only once its words
   measure at their voice in the Chrome probe (tests/test_layout_alignment.py). */
.hb-ta-center .hb-callout-body, .hb-ta-right .hb-callout-body { flex: 1 1 auto; min-width: 0; }
/* A placed kpis row (maintainer note 2): the cards are no ordinary card \u2014 the row is one grid whose auto-fill
   tracks eat the whole column and park the cards left, so an auto margin on a box that wide never moves
   (and the wrapper, display:flow-root, fills the width by design). Placed, the empty tracks collapse
   (auto-fit) and the used ones gather where the ask put them; the grid's box keeps filling the column and a
   card's own rects stay exactly as the unplaced row measured them. Left asks grow no wrapper at all, so the
   shipped default row is untouched by these rules \u2014 every selector here sits under a placement class. */
.hb-place.hb-place-center > .hb-kpis,
.hb-place.hb-place-right > .hb-kpis { grid-template-columns: repeat(auto-fit, minmax(130px, 200px)); }
.hb-place.hb-place-center > .hb-kpis { justify-content: center; }
.hb-place.hb-place-right > .hb-kpis { justify-content: end; }
/* The follow-up strip: the quiet line of taps (core/FollowUps.tsx) a board grows when its envelope offers
   follow-ups. The row is width:0 + min-width:100% on purpose \u2014 the same trick a shipped tools row uses:
   it fills the board's column without ever contributing its own width to a fit-content hug, so the strip can
   never widen a board that hugs. Pills WRAP their labels and the row WRAPS its pills: the whole message is the
   point of the tap, so no board is too narrow to read one \u2014 height may grow, width never, nothing clips, no
   nowrap and no ellipsis. Pinned in real Chrome by tests/test_follow_ups_chrome.py. */
.hb-followups {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 8px;
  width: 0;
  min-width: 100%;
  box-sizing: border-box;
  padding: 2px 0 0;
}
.hb-followups .hb-pill {
  flex: 0 1 auto;
  min-width: 0;
  min-height: 28px;
  padding: 4px 12px;
  font-size: 12px;
}
.hb-followups .hb-followup-label { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
/* The word the strip says is only ever the host's own answer to the LAST tap (core/FollowUps.tsx), and it
   follows the row's rule: WRAP, never clip \u2014 height may grow, width never. At rest it carries no text and
   costs the board nothing. */
.hb-followups-said {
  flex: 0 1 auto;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  font-size: 12px;
  color: var(--hb-muted);
}

/* The provenance footer: one quiet line a board grows under itself. It speaks only the board's own source
   data that the flow has not already shown \u2014 a board drawing a source block says its sources there, once,
   and the line echoes nothing (maintainer note 2026-11-25) \u2014 plus, when and only when the plugin host itself
   knows this view keeps refreshing (a kept dashboard), the word Live, which stands alone when the page has
   no source block at all (Today's shape). Nothing new is asked of the model; the parts are plain spans of
   the line's own voice. The badge always carries its word; colour (the existing good green for Live) only
   sits beside it. A board with nothing to say and no live host never grows this node at all. */
.hb-provenance {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--hb-muted);
}
.hb-provenance-dot { opacity: 0.7; }
.hb-provenance-badge {
  padding: 0 7px;
  border: 1px solid var(--hb-line-strong);
  border-radius: 999px;
  font-size: 10.5px;
  color: var(--hb-ink-2);
}
.hb-provenance-badge[data-live="live"] {
  color: var(--hb-good);
  border-color: color-mix(in srgb, var(--hb-good) 45%, transparent);
}
`;

// src/styles/shared.css
var shared_default = "/* Pieces several blocks share: cards, chips, pill buttons and the motion they use. */\n/* A block that threw while drawing: a quiet one-line note in its place (core/Blocks.tsx). */\n.hb-block-failed {\n  margin: 0;\n  font-size: 12px;\n  line-height: 18px;\n  color: var(--hb-muted);\n}\n/* Cards */\n.hb-card {\n  background: var(--hb-card);\n  border: 1px solid var(--hb-line);\n  border-radius: 16px;\n  padding: 14px 16px;\n}\n.hb-card-title {\n  font-size: 16px;\n  line-height: 22px;\n  font-weight: 700;\n  letter-spacing: -0.01em;\n}\n/* Chips */\n.hb-chip {\n  display: inline-flex;\n  align-items: center;\n  align-self: flex-start;\n  gap: 4px;\n  padding: 2px 9px;\n  border-radius: 999px;\n  font-size: 12px;\n  font-weight: 600;\n  line-height: 18px;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n.hb-chip-soft { background: var(--hb-accent-soft); color: var(--hb-accent-ink); }\n.hb-chip-good { background: color-mix(in srgb, var(--hb-good) 14%, transparent); color: var(--hb-good); }\n.hb-chip-warn { background: color-mix(in srgb, var(--hb-warn) 13%, transparent); color: var(--hb-warn); }\n.hb-chip-plain { background: var(--hb-well); color: var(--hb-ink-2); }\n/* Pill buttons that act (actions, button, a form's Send): soft for buttons in a reply, solid for a form's Send. */\n.hb-pill {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  min-height: 36px;\n  max-width: 100%;\n  padding: 7px 14px;\n  border: 0;\n  border-radius: 999px;\n  background: var(--hb-accent-soft);\n  color: var(--hb-accent-ink);\n  font: inherit;\n  font-size: 13.5px;\n  font-weight: 600;\n  line-height: 18px;\n  text-align: left;\n  text-decoration: none;\n  cursor: pointer;\n  transition: background 0.15s ease, transform 0.1s var(--hb-ease-out);\n}\n.hb-pill svg { flex: none; }\n.hb-pill:hover { background: color-mix(in srgb, var(--hb-accent) 22%, transparent); }\n.hb-pill:active { transform: scale(0.97); }\n.hb-pill:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-pill-solid { background: var(--hb-accent); color: var(--hb-on-accent); }\n.hb-pill-solid:hover { background: color-mix(in srgb, var(--hb-accent) 86%, #000); }\n.hb-pill:disabled { opacity: 0.45; cursor: default; transform: none; }\n.hb-pill-solid:disabled:hover { background: var(--hb-accent); }\n/* Motion: a panel appearing (section, tabs, photo overlay) and a bar growing (bar, progress). */\n.hb-appear { animation: hb-appear 0.22s var(--hb-ease-out); }\n@keyframes hb-appear { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }\n@keyframes hb-grow { from { transform: scaleX(0); } }\n@media (prefers-reduced-motion: reduce) {\n  .hb-pill { transition: none; }\n  .hb-appear { animation: none; }\n}\n";

// src/host/blockTag.css
var blockTag_default = `/* The block tag's own states */
.hb-state {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
  padding: 10px 14px;
  max-width: 100%;
  border-radius: 14px;
  background: color-mix(in srgb, var(--foreground, #1f2328) 5%, transparent);
  color: var(--ui-text-tertiary, #6b7280);
  font-size: 13px;
}
.hb-pulse { animation: hb-pulse 1.2s ease-in-out infinite; }
@keyframes hb-pulse { 50% { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) {
  .hb-pulse { animation: none; }
}

/* --- Living Boards ---------------------------------------------------------------------------
   The quiet row a live board says under itself, and the pointer a later tag of the same address
   draws instead of a second board. Both sit OUTSIDE .hb-blocks (the board's own DOM is untouched)
   and animate nothing: with no motion of their own there is nothing for prefers-reduced-motion
   to still. Colors ride the app's own variables with fallbacks, as the chrome row's do. */
.hb-live {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  align-items: center;
  margin-top: 10px;
  padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--foreground, #1f2328) 10%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--background, #ffffff) 60%, transparent);
  color: var(--ui-text-tertiary, #6b7280);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.hb-live-line { display: inline-flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.hb-live-mark { color: var(--ui-success, #1a7f37); }
.hb-live-version { font-weight: 600; color: var(--foreground, #1f2328); }
.hb-live-addr {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--foreground, #1f2328) 7%, transparent);
}
.hb-live-history, .hb-live-back, .hb-link-chip {
  border: 1px solid color-mix(in srgb, var(--foreground, #1f2328) 14%, transparent);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 1px 10px;
  cursor: pointer;
}
.hb-live-history[aria-pressed="true"], .hb-link-chip[aria-expanded="true"] {
  border-color: var(--theme-primary, #e0a83c);
  color: var(--foreground, #1f2328);
}
.hb-links { display: inline-flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.hb-links-label { font-style: italic; }
.hb-link { display: contents; }
.hb-linked {
  width: 100%;
  margin-top: 4px;
  padding: 10px 12px;
  border: 1px dashed color-mix(in srgb, var(--foreground, #1f2328) 22%, transparent);
  border-radius: 10px;
}
.hb-linked-head {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
  color: var(--ui-text-tertiary, #6b7280);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.hb-linked-gone { color: var(--ui-text-tertiary, #6b7280); font-style: italic; }
.hb-live-pointer {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin: 6px 0;
  color: var(--ui-text-tertiary, #6b7280);
  font-size: 13px;
  overflow-wrap: anywhere;
}
/* Export affordance (host/ExportChrome.tsx): deterministic host acts \u2014 a chart's PNG (the SVG kinds and
   the DOM-drawn bars alike), a table's CSV, and the whole board's Markdown (from the ONE host writer, the
   /blocks/<id>/markdown door) or JSON (the stored envelope the page already holds). The board menu sits in
   the tag's top corner, in ONE STACK with #72's expand button: the expand owns the
   very top (6px), the board menu rides below it (42px), its popover below both (74px) \u2014 all at the tag's right
   edge, never sharing a spot. A block's own corner control (host/ExportChrome.tsx cornerOf) knows this stack's
   width and band and slides LEFT of it, clamped inside its own block. The per-block corner buttons live in a layer OUTSIDE .hb-blocks: the
   board's drawing stays exactly what it always was, the one mounted instance is never re-rendered by the
   chrome, and the walk pairs data with the elements the reader is looking at. Every exportable block's
   button is ALWAYS in the DOM and in the tab order (keyboard readers reach it without a mouse); at rest
   it is merely invisible and unreachable to the pointer (opacity 0, pointer-events none \u2014 neither keeps
   focus away), and the pointer lights its corner while any focus, especially a keyboard one, shows it
   whole. The menu's word (a failure) and the corner's word (no 2D painting here) WRAP: they may grow
   taller, never wider than their box, the rule every status word here keeps. Controls sit outside
   .hb-blocks, so --hb-* tokens are undefined here: the app tokens, with fallbacks. The tag itself takes
   position:relative and no part in layout beyond what it had \u2014 it only anchors the layer and the menu. */
.hb-export {
  position: absolute;
  top: 42px;
  right: 6px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--foreground, #1f2328) 14%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--background, #ffffff) 85%, transparent);
  color: var(--ui-text-tertiary, #6b7280);
  cursor: pointer;
  opacity: 0;
}

/* Expand / full-screen board (host/BlockTag.tsx): the images strip's full-size overlay pattern, raised to a
   whole board \u2014 the photo scrim's own numbers (fixed, same z, same appear animation) and the same way of
   closing (Escape, the scrim, a close control). One honest correction: a stateless photo may be re-drawn at
   full size, a board may not \u2014 its blocks carry live state. So the host wrapper (.hb-board-host) is a plain
   block container at rest, costing the inline board nothing, and IS the dialog while expanded: the ONE drawn
   .hb-blocks is lifted into it, not duplicated, and settles back into flow on close. The control lives
   OUTSIDE .hb-blocks and out of flow (absolute); it stays quiet until the pointer is on the board or the key
   reaches it. Inside the dialog the board's 1100px reading cap lifts, so full-width blocks ride the wider
   container, while every .hb-blocks > X cap (the 720px cards, the fit-content table) is the board's own rule
   and keeps its number in both views. Chrome measures exactly that (tests/test_expand_fullscreen.py). */
.hb-tag { position: relative; }
.hb-expand {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--foreground, #1f2328) 14%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--background, #ffffff) 85%, transparent);
  color: var(--ui-text-tertiary, #6b7280);
  cursor: pointer;
  opacity: 0;
}
.hb-tag:hover .hb-expand, .hb-expand:focus-visible { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .hb-expand { transition: none; }
}
.hb-board-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px;
  background: rgba(0, 0, 0, 0.82);
  animation: hb-appear 0.18s ease-out;
}
/* The wider container, in the ONE shipped rule: the expanded board box is a single element \u2014 it sheds the
   reading cap and its margin (folded into the panel's own padding) and carries the paper of its own accord.
   The caps are .hb-blocks > X rules, scoped to the blocks themselves \u2014 this selector reaches none of them. */
.hb-board-overlay .hb-blocks {
  box-sizing: border-box;
  width: min(1600px, 100%);
  max-width: none;
  max-height: 100%;
  overflow: auto;
  margin: 0;
  padding: 24px;
  border-radius: 16px;
  background: var(--background, Canvas);
}
/* The expanded box caps its height and scrolls, so its blocks keep their own height: as flex items they would
   otherwise shrink to fit, and a card that clips its overflow (a table) collapses to a thin strip. */
.hb-board-overlay .hb-blocks > *,
.hb-board-overlay .hb-blocks > .hb-slot > * { flex-shrink: 0; }  /* a slot draws no box: its block is the item */
.hb-overlay-close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  cursor: pointer;
}
.hb-overlay-close:hover { background: rgba(0, 0, 0, 0.65); }

.hb-tag:hover .hb-export, .hb-export:focus-visible, .hb-export[aria-expanded="true"] { opacity: 1; }
.hb-export-menu {
  position: absolute;
  top: 74px;
  right: 6px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 150px;
  max-width: 240px;
  padding: 4px;
  border: 1px solid color-mix(in srgb, var(--foreground, #1f2328) 14%, transparent);
  border-radius: 10px;
  background: var(--background, #ffffff);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
}
.hb-export-menu > button {
  display: block;
  width: 100%;
  padding: 6px 10px;
  border: 0;
  border-radius: 7px;
  background: none;
  color: var(--foreground, #1f2328);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.hb-export-menu > button:hover, .hb-export-menu > button:focus-visible {
  background: color-mix(in srgb, var(--foreground, #1f2328) 7%, transparent);
}
.hb-export-failed {
  padding: 4px 10px 6px;
  color: var(--ui-text-tertiary, #6b7280);
  font-size: 12px;
  white-space: normal;
  overflow-wrap: anywhere;
}
.hb-export-layer { position: absolute; inset: 0; z-index: 2; pointer-events: none; }
.hb-export-btn {
  position: absolute;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--foreground, #1f2328) 14%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--background, #ffffff) 88%, transparent);
  color: var(--ui-text-tertiary, #6b7280);
  cursor: pointer;
  opacity: 0;              /* invisible at rest, never in the pointer's way \u2014 and still in the tab order */
  pointer-events: none;
}
.hb-export-btn.lit, .hb-export-btn:hover, .hb-export-btn:focus-visible {
  opacity: 1;
  pointer-events: auto;
  color: var(--foreground, #1f2328);
  background: var(--background, #ffffff);
}
.hb-export-said {
  position: absolute;
  max-width: 220px;
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--background, #ffffff) 90%, transparent);
  color: var(--ui-text-tertiary, #6b7280);
  font-size: 12px;
  white-space: normal;
  overflow-wrap: anywhere;
}
`;

// src/blocks/atoms/atoms.css
var atoms_default = "/* Small pieces: heading, text, divider, badge, link, image, bar */\n.hb-heading { font-size: 16px; line-height: 22px; font-weight: 700; letter-spacing: -0.01em; margin-top: 4px; }\n.hb-text { color: var(--hb-ink-2); }\n.hb-text strong { color: var(--hb-ink); font-weight: 650; }\n.hb-divider { height: 1px; background: var(--hb-line); margin: 2px 0; }\n\n.hb-badge { display: flex; align-items: center; }\n.hb-link a {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  font-size: 14px;\n  font-weight: 600;\n  color: var(--hb-accent-ink);\n  text-decoration: underline;\n  text-underline-offset: 2px;\n}\n.hb-image { margin: 0; display: flex; flex-direction: column; gap: 6px; }\n.hb-image img {\n  display: block;\n  width: 100%;\n  max-height: 300px;\n  object-fit: cover;\n  border: 1px solid var(--hb-line);\n  border-radius: 16px;\n  background: var(--hb-well);\n}\n.hb-image figcaption { padding: 0 4px; font-size: 12px; line-height: 16px; color: var(--hb-muted); }\n.hb-bar { display: flex; flex-direction: column; justify-content: center; gap: 6px; padding: 11px 14px; }\n.hb-bar-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 13px; }\n.hb-bar-label { flex: 1 0 auto; font-weight: 600; color: var(--hb-ink-2); }\n.hb-bar-amount { color: var(--hb-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }\n.hb-bar-track { height: 8px; border-radius: 999px; background: var(--hb-accent-soft); overflow: hidden; }\n.hb-bar-fill { display: block; height: 100%; border-radius: 999px; background: var(--hb-accent); }\n.hb-bar-fill { transform-origin: left; animation: hb-grow 0.9s var(--hb-ease-out); }\n@media (prefers-reduced-motion: reduce) {\n  .hb-bar-fill { animation: none; }\n}\n";

// src/blocks/source/source.css
var source_default = ".hb-source { font-size: 11.5px; color: var(--hb-muted); }\n.hb-source a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }\n.hb-source-list { display: flex; flex-direction: column; gap: 5px; }\n.hb-source-head { color: var(--hb-ink-2); font-weight: 600; }\n.hb-source-rows { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }\n.hb-source-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px; min-width: 0; }\n.hb-source-n { color: var(--hb-muted); font-variant-numeric: tabular-nums; }\n.hb-source-kind {\n  padding: 1px 6px; border-radius: 999px; font-size: 10px; line-height: 15px;\n  background: var(--hb-well); color: var(--hb-ink-2);\n}\n.hb-source-kind-web { background: var(--hb-accent-soft); color: var(--hb-accent-ink); }\n.hb-source-kind-tool { color: var(--hb-good); }\n.hb-source-kind-derived { color: var(--hb-warn); }\n.hb-source-accessed { color: var(--hb-muted); }\n.hb-source-note { flex-basis: 100%; padding-left: 16px; color: var(--hb-ink-2); }\n";

// src/blocks/callout/callout.css
var callout_default = ".hb-callout strong { color: var(--hb-ink); font-weight: 650; }\n.hb-callout {\n  display: flex;\n  gap: 10px;\n  padding: 11px 14px;\n  border-radius: 14px;\n  font-size: 13.5px;\n  line-height: 19px;\n}\n.hb-callout-icon { flex: none; margin-top: 1px; }\n.hb-callout-body { min-width: 0; color: var(--hb-ink-2); }\n.hb-callout-title { font-weight: 700; color: var(--hb-ink); }\n.hb-callout-info { background: var(--hb-accent-soft); }\n.hb-callout-info .hb-callout-icon { color: var(--hb-accent-ink); }\n.hb-callout-tip { background: color-mix(in srgb, var(--hb-good) 11%, transparent); }\n.hb-callout-tip .hb-callout-icon { color: var(--hb-good); }\n.hb-callout-warn { background: color-mix(in srgb, var(--hb-warn) 10%, transparent); }\n.hb-callout-warn .hb-callout-icon { color: var(--hb-warn); }\n";

// src/blocks/kpis/kpis.css
var kpis_default = "/* Headline numbers */\n/* Cards keep a readable width (130-200px) instead of stretching across a wide chat. */\n.hb-kpis {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(130px, 200px));\n  gap: 8px;\n}\n.hb-kpi { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 10px 12px; }\n.hb-kpi-label { font-size: 12px; font-weight: 500; color: var(--hb-muted); }\n.hb-kpi-value {\n  font-size: 22px;\n  line-height: 1.2;\n  font-weight: 650;\n  letter-spacing: -0.01em;\n  font-variant-numeric: tabular-nums;\n  overflow-wrap: anywhere;\n}\n.hb-kpi-value-text { font-size: 15px; font-weight: 700; }\n/* A value nobody measured: the words in the quiet text colour, so the card doesn't read as a figure. */\n.hb-kpi-value-empty { font-size: 15px; font-weight: 600; color: var(--hb-muted); }\n.hb-kpi-change { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }\n.hb-kpi-up { color: var(--hb-good); }\n.hb-kpi-down { color: var(--hb-warn); }\n.hb-kpi-flat { color: var(--hb-muted); }\n/* A card where a fall is the good news (invert_tone): the two directions keep their class and swap their tone. */\n.hb-kpi-change.hb-kpi-invert.hb-kpi-up { color: var(--hb-warn); }\n.hb-kpi-change.hb-kpi-invert.hb-kpi-down { color: var(--hb-good); }\n.hb-kpi-spark { display: block; width: 100%; height: 28px; margin-top: 6px; overflow: visible; }\n.hb-kpi-spark path {\n  fill: none;\n  stroke: var(--hb-chart-1);\n  stroke-width: 1.75;\n  stroke-linejoin: round;\n  stroke-linecap: round;\n  vector-effect: non-scaling-stroke;\n}\n";

// src/blocks/cards/cards.css
var cards_default = `/* Cards: a compact wall of project cards. One border, one radius, one padding per card \u2014 no nested panels. A 2-up grid
   on a wide board, a single column when narrow. Colours are tokens only, so light/dark and every theme follow. */
.hb-cards { display: grid; gap: var(--hb-gap, 10px); align-items: start; }  /* a short card keeps its own height */
/* A board that states columns: 2, and a board that says nothing at all, keep the auto-fit that shipped boards draw. */
.hb-cards-2,
.hb-cards-auto { grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); }
.hb-cards-1 { grid-template-columns: minmax(0, 1fr); }
/* Three up needs about 1100px of THE WALL, not of the window: the same board is drawn in a chat column, in the
   Mission Control pane (~380-700px) and in the webapp, so the wall measures its own frame and collapses to two
   below ~1100px and to one below ~720px. 1099 (not 1100) because a board stops at a 1100px reading width in chat
   (tokens.css): that board is exactly the consumer's ask \u2014 three 360px cards, six on a screen \u2014 and must not
   collapse. The media queries are the fallback for engines without container queries; the container rules come
   last, so a narrow pane wins over a wide window. */
.hb-cards-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (max-width: 1099px) { .hb-cards-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 720px) { .hb-cards-3 { grid-template-columns: minmax(0, 1fr); } }
.hb-cards-frame { container-type: inline-size; }
@container (max-width: 1099px) { .hb-cards-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (max-width: 720px) { .hb-cards-3 { grid-template-columns: minmax(0, 1fr); } }

/* A two-up wall that holds a hero: the hero takes the whole row and the cards beside it sit in exactly two tracks.
   An auto-fit would put three ordinary cards on a 1000px wall, which is not what "2-up beside a hero" means (the spec
   asks for the hero full width and the rest 2-up). The wall measures itself, so a chat column, a narrow pane and the
   webapp all collapse to one track below ~620px \u2014 about the width where two 300px cards stop fitting. */
.hb-cards-2.hb-cards-hero,
.hb-cards-auto.hb-cards-hero { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (max-width: 620px) { .hb-cards-2.hb-cards-hero, .hb-cards-auto.hb-cards-hero { grid-template-columns: minmax(0, 1fr); } }
@container (max-width: 620px) { .hb-cards-2.hb-cards-hero, .hb-cards-auto.hb-cards-hero { grid-template-columns: minmax(0, 1fr); } }

/* Shelves: labelled groups of cards inside one block, each group its own wall. */
.hb-cards-shelves { display: flex; flex-direction: column; gap: 18px; }
.hb-card-shelf { display: flex; flex-direction: column; gap: 8px; }
.hb-card-shelf-label {
  margin: 0;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--hb-muted);
}

.hb-cards > .hb-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: var(--hb-card-pad-y, 14px) var(--hb-card-pad-x, 16px);
  border: 1px solid var(--hb-line);
  border-radius: 14px;
  background: var(--hb-card);
  min-width: 0;
}

/* A card that asks for the whole row (span 2 on a two-up wall): same anatomy, a slightly larger title. */
.hb-card-wide { grid-column: 1 / -1; }
.hb-card-wide .hb-card-title { font-size: 17px; line-height: 22px; }

.hb-card-head { display: flex; align-items: flex-start; gap: 10px; }
.hb-card-titles { min-width: 0; flex: 1; }
:where(.hb-cards > .hb-card) .hb-card-title { margin: 0; font-size: 15.5px; line-height: 20px; font-weight: 650; letter-spacing: -0.01em; }

.hb-card-chip {
  flex: none;
  align-self: flex-start;
  padding: 2px 10px;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  line-height: 18px;
  letter-spacing: 0.02em;
  text-transform: capitalize;
}

/* The status chip is the card's headline word (12px, bold, tone-coloured); the tags beside it are the small print. Up to three tiny tags: muted and unchanging, never the colour of \`needs\`. They truncate
   instead of wrapping, and the row does not exist at all when a card has none. */
.hb-card-tags { display: flex; flex: none; gap: 4px; margin: 0; padding: 0; list-style: none; max-width: 45%; }
.hb-card-tag {
  min-width: 0;
  padding: 1px 6px;
  border: 1px solid var(--hb-line);
  border-radius: 999px;
  background: var(--hb-well);
  color: var(--hb-muted);
  font-size: 10px;
  font-weight: 500;
  line-height: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hb-card-band { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.hb-card-ring-wrap { flex: 0 0 auto; min-width: 64px; max-width: 100%; display: flex; flex-direction: column; align-items: center; }
.hb-card-ring { flex: none; }
.hb-card-ring-caption { margin: 0; text-align: center; white-space: normal; overflow-wrap: break-word; word-break: keep-all; max-width: 100%; hyphens: none; font-size: 11px; line-height: 14px; font-weight: 600; color: var(--hb-ink-2); }
/* The stage word is ONE caption line under the ring (11px, whole). It may be as wide as the card's content; only a label
   with spaces may wrap, and only at the spaces. Never truncated, abbreviated, ellipsised or broken inside a word. */
.hb-card-ring-wrap-sm { min-width: 52px; margin-right: 12px; /* the 12px the small ring gives up stay as margin */ }

.hb-card-metrics { flex: 1 1 120px; min-width: 0; margin: 0; display: flex; flex-direction: column; gap: 3px; }
.hb-card-metric { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 12px; line-height: 16px; }
.hb-card-metric dt { color: var(--hb-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hb-card-metric dd { margin: 0; display: flex; align-items: center; gap: 6px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.hb-card-spark { flex: none; width: 64px; height: 20px; overflow: visible; }
.hb-card-spark path { fill: none; stroke: var(--hb-accent); stroke-width: 1.5; opacity: 0.75; vector-effect: non-scaling-stroke; }

.hb-card-needs { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 12px; line-height: 16px; }
.hb-card-dot { flex: none; width: 7px; height: 7px; border-radius: 999px; background: currentColor; }

.hb-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 2px; }
.hb-card-fresh { font-size: 10.5px; color: var(--hb-muted); }
/* A stale card's figures are old: the freshness line dims and a plain word says so (never colour alone). */
.hb-card-fresh-dim { opacity: 0.65; }
.hb-card-stale {
  flex: none;
  padding: 0 6px;
  border: 1px solid var(--hb-line);
  border-radius: 999px;
  color: var(--hb-muted);
  font-size: 10px;
  font-weight: 600;
  line-height: 15px;
  letter-spacing: 0.02em;
}
.hb-card-acts { display: flex; align-items: center; gap: 8px; margin-left: auto; flex: none; }
.hb-card-action {
  flex: none;
  padding: 3px 9px;
  border: 1px solid var(--hb-line);
  border-radius: 8px;
  background: transparent;
  color: var(--hb-accent-ink);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}
.hb-card-action:hover { background: var(--hb-accent-soft); }
.hb-card-action:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }

/* A card's second action is the quieter one: a plain text link, no border, no fill. */
.hb-card-secondary {
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  color: var(--hb-muted);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.hb-card-secondary:hover { color: var(--hb-accent-ink); }
.hb-card-secondary:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; border-radius: 4px; }

/* Compact boards retighten the card's own rhythm (the padding already follows the density tokens). */
.hb-blocks[data-density="compact"] .hb-cards > .hb-card { gap: 6px; }
.hb-blocks[data-density="compact"] .hb-card-metrics { gap: 2px; }

.hb-tone-good { color: var(--hb-good); }
.hb-tone-warn { color: var(--hb-warn); }
.hb-tone-bad { color: var(--hb-warn); }
.hb-tone-neutral { color: var(--hb-muted); }

@media (prefers-reduced-motion: reduce) {
  .hb-card-action { transition: none; }
}


/* Card facts: owner \xB7 milestone \xB7 trend \xB7 budget \xB7 ARR (only the ones set). */
.hb-card-facts { display: flex; flex-wrap: wrap; gap: 10px 16px; margin: 8px 0 0; padding: 8px 0 0; border-top: 1px dashed var(--hb-line); }
.hb-card-facts > div { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.hb-card-facts dt { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--hb-muted); }
.hb-card-facts dd { margin: 0; font-size: 12px; font-weight: 600; color: var(--hb-ink); }

/* Keep headers and actions inside cards in narrow containers. */
.hb-card-foot { flex-wrap: wrap; }
.hb-card-acts { flex: 0 1 auto; min-width: 0; max-width: 100%; flex-wrap: wrap; }
.hb-card-action, .hb-card-secondary {
  max-width: 100%;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}
.hb-card-head { flex-wrap: wrap; }
.hb-card-titles { flex: 1 1 120px; }
`;

// src/blocks/tasks/tasks.css
var tasks_default = "/* Tasks: work-order / action-item cards. */\n.hb-tasks { margin: 0; padding: 14px 16px 10px; }\n.hb-task-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }\n.hb-task-hit { display: flex; gap: 10px; align-items: flex-start; width: 100%; text-align: left; background: none; border: 0; padding: 6px 8px; border-radius: 10px; font: inherit; color: inherit; }\nbutton.hb-task-hit { cursor: pointer; }\nbutton.hb-task-hit:hover { background: var(--hb-well); }\n.hb-task-box { flex: none; width: 18px; text-align: center; font-size: 13px; font-weight: 700; line-height: 20px; }\n.hb-task-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }\n.hb-task-title { font-size: 13.5px; font-weight: 600; line-height: 19px; }\n.hb-task-done { text-decoration: line-through; color: var(--hb-muted); }\n.hb-task-meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 11px; color: var(--hb-muted); }\n.hb-task-owner { color: var(--hb-ink-2); }\n.hb-task-prio { text-transform: uppercase; letter-spacing: 0.03em; font-weight: 700; font-size: 10px; }\n.hb-task-note { font-size: 11.5px; color: var(--hb-ink-2); }\n";

// src/blocks/result/result.css
var result_default = "/* Result: a delivered result card. */\n.hb-result { margin: 0; padding: 14px 16px 12px; border: 1px solid var(--hb-line); border-radius: 14px; background: var(--hb-card); }\n.hb-result-title { font-size: 14px; font-weight: 650; margin-bottom: 6px; }\n.hb-result-body { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--hb-ink); white-space: pre-wrap; }\n.hb-result-sources { margin: 10px 0 0; padding: 0 0 0 16px; font-size: 11.5px; color: var(--hb-muted); }\n.hb-result-sources a { color: var(--hb-accent-ink); }\n.hb-result-model { margin-top: 8px; font-size: 10.5px; color: var(--hb-muted); }\n";

// src/blocks/suggestions/suggestions.css
var suggestions_default = "/* Suggestions: proposed changes to accept or skip. */\n.hb-suggestions { margin: 0; padding: 14px 16px 10px; }\n.hb-sug-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }\n.hb-sug { display: flex; flex-direction: column; gap: 3px; padding: 9px 11px; border: 1px solid var(--hb-line); border-radius: 10px; background: var(--hb-card); }\n.hb-sug-text { font-size: 13.5px; font-weight: 600; }\n.hb-sug-reason { font-size: 12px; color: var(--hb-muted); }\n.hb-sug-actions { display: flex; gap: 8px; margin-top: 4px; }\n.hb-sug-btn { padding: 3px 11px; border-radius: 8px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid var(--hb-line); background: transparent; }\n.hb-sug-accept { color: var(--hb-good); border-color: color-mix(in srgb, var(--hb-good) 45%, transparent); }\n.hb-sug-accept:hover { background: color-mix(in srgb, var(--hb-good) 12%, transparent); }\n.hb-sug-skip { color: var(--hb-muted); }\n.hb-sug-skip:hover { background: var(--hb-well); }\n.hb-sug-btn:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n";

// src/blocks/timeline/timeline.css
var timeline_default = "/* Timeline */\n.hb-timeline { display: flex; flex-direction: column; gap: 14px; }\n.hb-timeline-group { display: flex; flex-direction: column; }\n.hb-timeline-group > .hb-chip { margin-bottom: 10px; }\n.hb-stop { display: grid; grid-template-columns: 46px 22px 1fr; column-gap: 8px; }\n.hb-stop-time {\n  padding-top: 2px;\n  text-align: right;\n  font-size: 12.5px;\n  font-weight: 600;\n  color: var(--hb-muted);\n  font-variant-numeric: tabular-nums;\n}\n.hb-stop-rail { display: flex; flex-direction: column; align-items: center; }\n.hb-stop-dot {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 22px;\n  height: 22px;\n  border-radius: 999px;\n  background: var(--hb-accent-soft);\n  color: var(--hb-accent-ink);\n}\n.hb-stop-pip { width: 6px; height: 6px; border-radius: 999px; background: var(--hb-accent); }\n.hb-stop-line { flex: 1; width: 1px; margin: 4px 0; background: var(--hb-line); }\n.hb-stop-body { min-width: 0; }\n.hb-stop-body-gap { padding-bottom: 14px; }\n.hb-stop-title { font-size: 14.5px; line-height: 21px; font-weight: 600; }\n.hb-stop-place {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  margin-top: 1px;\n  font-size: 12.5px;\n  color: var(--hb-muted);\n}\n.hb-stop-note { margin-top: 3px; font-size: 13px; line-height: 18px; color: var(--hb-ink-2); }\n";

// src/blocks/layout/layout.css
var layout_default = "/* Containers. A row's small cards (stats, badges) end at the same height; a tall block never sits in a row\n   (layout/read.ts draws that row as a stack). */\n.hb-row { display: flex; flex-wrap: wrap; align-items: stretch; gap: 8px; }\n.hb-row-cell { flex: 1 1 140px; min-width: 0; display: flex; flex-direction: column; }\n.hb-row-cell > * { flex: 1; }\n/* A block placed inside a row cell: the wrapper takes the flex:1 above and the block fills it, ending at the same\n   height it would have sitting there directly. */\n.hb-row-cell > .hb-place > * { height: 100%; }\n/* Grid: each cell keeps its block's own height, top-aligned in its row. */\n.hb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; align-items: start; }\n.hb-grid-cell { min-width: 0; display: flex; flex-direction: column; }\n.hb-row-cell-own { flex: none; align-self: center; }\n.hb-section { display: flex; flex-direction: column; gap: 8px; }\n.hb-section-body { display: flex; flex-direction: column; gap: 10px; }\n.hb-section .hb-card { background: var(--hb-well); border-color: transparent; }\n.hb-section-toggle {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  width: 100%;\n  padding: 0;\n  border: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n}\n.hb-section-toggle .hb-card-title { flex: 1; min-width: 0; }\n.hb-chevron { flex: none; color: var(--hb-muted); transition: transform 0.2s var(--hb-ease-out); }\n.hb-chevron-open { transform: rotate(90deg); }\n/* Tabs: underlined tab buttons in a bar that scrolls sideways when they don't fit, above one panel of blocks. */\n.hb-tabs { display: flex; flex-direction: column; gap: 10px; min-width: 0; }\n.hb-tab-bar {\n  display: flex;\n  gap: 2px;\n  overflow-x: auto;\n  scrollbar-width: none;\n  border-bottom: 1px solid var(--hb-line);\n}\n.hb-tab-bar::-webkit-scrollbar { display: none; }\n.hb-tab {\n  flex: none;\n  margin-bottom: -1px;\n  padding: 7px 12px 8px;\n  border: 0;\n  border-bottom: 2px solid transparent;\n  border-radius: 8px 8px 0 0;\n  background: none;\n  color: var(--hb-muted);\n  font: inherit;\n  font-size: 13.5px;\n  font-weight: 600;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: color 0.15s, border-color 0.15s, background 0.15s;\n}\n.hb-tab:hover { color: var(--hb-ink-2); background: var(--hb-well); }\n.hb-tab-on, .hb-tab-on:hover { color: var(--hb-accent-ink); border-bottom-color: var(--hb-accent); background: none; }\n.hb-tab:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: -2px; }\n.hb-tab-badge { display: inline-block; min-width: 18px; margin-left: 6px; padding: 0 5px; border-radius: 99px;\n  background: var(--hb-well); color: var(--hb-ink-2); font-size: 11px; line-height: 18px; text-align: center;\n  font-variant-numeric: tabular-nums; vertical-align: 1px; }\n.hb-tab-on .hb-tab-badge { background: var(--hb-accent); color: var(--hb-on-accent); }\n.hb-tab-panel { display: flex; flex-direction: column; gap: 10px; min-width: 0; }\n\n/* Columns: dashboards side by side, each block at its own height (a short card beside a tall one stays short). */\n.hb-columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); gap: 10px; align-items: start; }\n.hb-column { min-width: 0; display: flex; flex-direction: column; gap: 10px; }\n/* Beside other blocks a table's card fills its column or cell (on its own it hugs its columns); a place around it\n   changes nothing about that. */\n:is(.hb-column, .hb-grid-cell) > .hb-table-card,\n:is(.hb-column, .hb-grid-cell) > .hb-place > .hb-table-card { width: auto; }\n";

// src/blocks/chart/chart.css
var chart_default = "/* Charts are drawn at their real width and fill their place inside a layout block (a column, a cell, a tab). At the\n   top of a reply, placed or not, they stop at 720px; a long line (60+ points) takes the board's full width. */\n.hb-chart { margin: 0; padding: 14px 16px 10px; }\n.hb-blocks > .hb-chart:not(.hb-chart-wide),\n.hb-blocks > .hb-place > .hb-chart:not(.hb-chart-wide),\n.hb-blocks > .hb-slot > .hb-chart:not(.hb-chart-wide),\n.hb-blocks > .hb-slot > .hb-place > .hb-chart:not(.hb-chart-wide) { max-width: 720px; }\n.hb-chart-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }\n.hb-chart-title {\n  display: block;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 13px;\n  font-weight: 600;\n  color: var(--hb-muted);\n}\n.hb-chart-figure { display: flex; align-items: baseline; gap: 8px; margin-top: 2px; min-width: 0; }\n.hb-chart-big {\n  font-size: 28px;\n  line-height: 1.15;\n  font-weight: 800;\n  letter-spacing: -0.03em;\n  font-variant-numeric: tabular-nums;\n}\n.hb-chart-at {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 12px;\n  color: var(--hb-muted);\n  font-variant-numeric: tabular-nums;\n}\n.hb-chart-other { margin-left: 8px; }\n.hb-chart-plot { position: relative; margin-top: 8px; }\n.hb-chart-svg { display: block; width: 100%; overflow: visible; touch-action: none; user-select: none; }\n.hb-chart-svg:focus-visible, .hb-pie-svg:focus-visible, .hb-hbar-grid:focus-visible {\n  outline: 2px solid var(--hb-accent);\n  outline-offset: 4px;\n  border-radius: 4px;\n}\n.hb-chart-source { margin-top: 2px; text-align: right; font-size: 11px; color: var(--hb-muted); }\n.hb-chart-caveat { margin-top: 6px; font-size: 11px; line-height: 1.35; color: var(--hb-muted); overflow-wrap: anywhere; }\n.hb-chart-axis-note { margin-top: 4px; font-size: 11px; color: var(--hb-muted); }\n\n/* Marks and text inside the drawings */\n.hb-chart-axis, .hb-chart-tick { font-size: 11px; fill: var(--hb-muted); font-variant-numeric: tabular-nums; }\n.hb-chart-value { font-size: 11.5px; font-weight: 500; fill: var(--hb-ink-2); font-variant-numeric: tabular-nums; }\n.hb-chart-end { font-size: 11.5px; font-weight: 600; fill: var(--hb-ink); font-variant-numeric: tabular-nums; }\n/* Text drawn over lines (a change line's Start label): a rim of the page's colour behind the letters. */\n.hb-chart-halo { paint-order: stroke; stroke: var(--hb-surface); stroke-width: 3px; stroke-linejoin: round; }\n.hb-chart-rule { stroke: var(--hb-line); }\n.hb-chart-rule-strong { stroke: var(--hb-line-strong); }\n/* A waterfall's connector: the balance carried across to the next bar. A guide, so the gridline's colour, not the\n   darker one an axis takes. */\n.hb-waterfall-link { stroke: var(--hb-line); stroke-width: 1; }\n.hb-chart-dot { stroke: var(--hb-surface); stroke-width: 2; }\n/* Where a column has no value: a tick on the baseline in the no-data colour, so an unknown is not read as a zero. */\n.hb-chart-gap { fill: var(--hb-well); }\n/* A range's band: its series colour, soft, with the line colour as its edge. */\n.hb-chart-band { fill-opacity: 0.2; stroke: var(--hb-line-strong); stroke-width: 1.25; }\n.hb-chart-svg g, .hb-hbar-bar { transition: opacity 0.15s var(--hb-ease-out); }\n.hb-chart-draw { animation: hb-chart-draw 1.2s var(--hb-ease-out) forwards; }\n@keyframes hb-chart-draw { to { stroke-dashoffset: 0; } }\n\n/* The hover card (ChartTip) */\n.hb-tip {\n  position: absolute;\n  top: 0;\n  left: 0;\n  z-index: 5;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  min-width: 120px;\n  padding: 8px 10px;\n  border: 1px solid var(--hb-line);\n  border-radius: 8px;\n  background: var(--hb-surface);\n  box-shadow: var(--hb-shadow);\n  color: var(--hb-ink);\n  font-size: 12.5px;\n  line-height: 1.35;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n  pointer-events: none;\n  opacity: 0;\n  transition: opacity 120ms var(--hb-ease-out);\n}\n.hb-tip-on { opacity: 1; }\n.hb-tip-title, .hb-tip-note { font-size: 11.5px; color: var(--hb-muted); }\n.hb-tip-row { display: flex; align-items: center; gap: 8px; }\n.hb-tip-row i { flex: none; width: 8px; height: 8px; border-radius: 2px; }\n.hb-tip-name { flex: 1; color: var(--hb-ink-2); }\n.hb-tip-value { margin-left: 12px; font-weight: 600; }\n\n@media (prefers-reduced-motion: reduce) {\n  .hb-chart-draw { animation: none; stroke-dashoffset: 0; }\n  .hb-tip, .hb-chart-svg g, .hb-hbar-bar, .hb-slice, .hb-pie-legend tr { transition: none; }\n}\n\n.hb-legend {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px 12px;\n  margin-top: 6px;\n  font-size: 12px;\n  line-height: 16px;\n  color: var(--hb-muted);\n}\n.hb-legend-item { display: inline-flex; align-items: center; gap: 6px; }\n.hb-legend-dot { flex: none; width: 10px; height: 10px; border-radius: 999px; }\n.hb-legend-value { color: var(--hb-ink-2); font-variant-numeric: tabular-nums; }\n\n/* Pie and donut: the legend sits beside the drawing from 440px wide, below it when narrower. It stops at 420px so\n   amounts stay near their names when the donut fills a wide section. */\n.hb-pie { container-type: inline-size; }\n.hb-pie-body { position: relative; display: flex; flex-direction: column; gap: 14px; margin-top: 10px; }\n@container (min-width: 440px) {\n  .hb-pie-body { flex-direction: row; align-items: center; gap: 20px; }\n  .hb-pie-body .hb-pie-svg { margin: 0; }\n}\n.hb-pie-svg { display: block; flex: none; margin: 0 auto; user-select: none; }\n.hb-pie-total { font-size: 17px; font-weight: 650; fill: var(--hb-ink); font-variant-numeric: tabular-nums; }\n.hb-slice { cursor: pointer; stroke: var(--hb-surface); stroke-width: 2; stroke-linejoin: round; transition: opacity 0.15s var(--hb-ease-out); }\n.hb-pie-legend { flex: 1; min-width: 0; max-width: 420px; border-collapse: collapse; font-size: 13px; line-height: 18px; font-variant-numeric: tabular-nums; }\n.hb-pie-legend tr { cursor: pointer; transition: opacity 0.15s var(--hb-ease-out); }\n.hb-pie-legend td { padding: 3px 12px 3px 0; vertical-align: top; }\n.hb-pie-legend td:last-child { padding-right: 0; }\n.hb-pie-swatch { width: 10px; }\n.hb-pie-swatch i { display: block; width: 10px; height: 10px; margin-top: 4px; border-radius: 3px; }\n.hb-pie-name { width: 100%; color: var(--hb-ink-2); overflow-wrap: anywhere; }\n.hb-pie-value { text-align: right; font-weight: 600; white-space: nowrap; }\n.hb-pie-share { text-align: right; color: var(--hb-muted); white-space: nowrap; }\n\n/* Horizontal bars: label | bar | value on each row. */\n.hb-hbar-box { position: relative; margin: 10px 0 4px; }\n.hb-hbar-grid {\n  display: grid;\n  grid-template-columns: fit-content(40%) minmax(0, 1fr) max-content;\n  gap: 8px 12px;\n  align-items: center;\n  font-size: 13px;\n}\n.hb-hbar-label { min-width: 64px; line-height: 17px; color: var(--hb-ink-2); }\n.hb-hbar-tracks, .hb-hbar-values { display: flex; flex-direction: column; gap: 4px; }\n.hb-hbar-track { position: relative; height: 14px; }\n.hb-hbar-zero { position: absolute; top: -4px; bottom: -4px; width: 1px; background: var(--hb-line-strong); }\n.hb-hbar-bar { position: absolute; top: 0; bottom: 0; border-radius: 3px; }\n.hb-hbar-value { line-height: 14px; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.hb-hbar-many .hb-hbar-track { height: 12px; }\n.hb-hbar-many .hb-hbar-value { font-size: 12px; line-height: 12px; }\n.hb-hbar-up { color: var(--hb-good); }\n.hb-hbar-down { color: var(--hb-warn); }\n\n/* The drill-down detail (ChartDetail.tsx): one datum, focused, over the whole window \u2014 the same scrim, the same\n   z and appear as the photo strip's full-size view. It mounts BESIDE the chart figure, never inside the card: a\n   card that transforms or contains its own box \u2014 every entrance animation does, and Chrome measures a fixed\n   descendant then resolving to that box, not the window (probed on Chrome 157; the container-type the pie already\n   carries alone does NOT contain fixed) \u2014 would shrink an inside-mounted overlay to the card. Out of flow, the\n   sibling mount costs the board's widths nothing \u2014 Chrome measures exactly that (tests/test_chart_drilldown_overlay.py). */\n.hb-chart-detail {\n  position: fixed;\n  inset: 0;\n  z-index: 2147483000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 32px;\n  background: rgba(0, 0, 0, 0.82);\n  animation: hb-appear 0.18s ease-out;\n}\n/* Gate its own entrance AFTER the rule that declares it, so the cascade actually settles it: with reduced\n   motion the scrim rests at the window's true corner (Chrome measures the -4px the animation starts at). */\n@media (prefers-reduced-motion: reduce) {\n  .hb-chart-detail { animation: none; }\n}\n.hb-chart-detail-card {\n  box-sizing: border-box;\n  width: min(440px, 100%);\n  max-height: 100%;\n  overflow: auto;\n  padding: 20px 22px 18px;\n  border-radius: 16px;\n  background: var(--hb-surface);\n  box-shadow: var(--hb-shadow);\n  color: var(--hb-ink);\n}\n.hb-chart-detail-where { font-size: 11.5px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--hb-muted); }\n.hb-chart-detail-title { margin-top: 2px; font-size: 24px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; overflow-wrap: anywhere; }\n.hb-detail-row {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  margin-top: 10px;\n  padding-top: 10px;\n  border-top: 1px solid var(--hb-line);\n  font-size: 14px;\n  font-variant-numeric: tabular-nums;\n}\n.hb-detail-row i { flex: none; width: 10px; height: 10px; border-radius: 3px; }\n.hb-detail-name { flex: 1; min-width: 0; color: var(--hb-ink-2); overflow-wrap: anywhere; }\n.hb-detail-value { font-weight: 700; text-align: right; overflow-wrap: anywhere; }\n.hb-detail-note { margin-top: 10px; font-size: 12.5px; color: var(--hb-muted); }\n.hb-detail-source { margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--hb-line); font-size: 11.5px; text-align: right; color: var(--hb-muted); }\n\n/* The dialog's close control, riding in its corner over the scrim \u2014 the same shape the photo strip and the\n   host's own full-size layers use (the class is shared so one rule styles every corner close). */\n.hb-overlay-close {\n  position: absolute;\n  top: 14px;\n  right: 14px;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 32px;\n  height: 32px;\n  padding: 0;\n  border: 1px solid rgba(255, 255, 255, 0.35);\n  border-radius: 9px;\n  background: rgba(0, 0, 0, 0.45);\n  color: #fff;\n  cursor: pointer;\n}\n.hb-overlay-close:hover { background: rgba(0, 0, 0, 0.65); }\n\n/* The stats kinds (gauge, bullet, funnel, pareto, radar, control, bubble, box, treemap \u2014 StatFrame.tsx): every one is a\n   single svg drawn at the card's measured width, so nothing here scales text or shapes; type is 11px and up. */\n.hb-stat .hb-chart-plot { margin-top: 10px; }\n.hb-gauge-big { font-weight: 800; letter-spacing: -0.03em; fill: var(--hb-ink); font-variant-numeric: tabular-nums; }\n.hb-gauge-sub { font-size: 12px; fill: var(--hb-muted); }\n.hb-funnel-label, .hb-bullet-label { fill: var(--hb-ink-2); font-size: 12px; }\n.hb-funnel-value { font-size: 12px; font-weight: 650; font-variant-numeric: tabular-nums; }\n.hb-funnel-conv { font-variant-numeric: tabular-nums; }\n.hb-bullet-num { font-size: 12px; }\n.hb-radar-name { fill: var(--hb-ink-2); font-size: 12px; }\n.hb-bubble-name { fill: var(--hb-ink-2); font-size: 11.5px; }\n.hb-treemap-label { font-size: 12.5px; font-weight: 650; fill: var(--hb-ink); pointer-events: none; }\n.hb-treemap-value { font-size: 12px; fill: var(--hb-ink-2); font-variant-numeric: tabular-nums; pointer-events: none; }\n.hb-treemap-tile { cursor: pointer; }\n.hb-pareto-bar, .hb-box-box { transition: opacity 0.15s var(--hb-ease-out); }\n";

// src/blocks/images/images.css
var images_default = "/* Photos */\n.hb-photos { margin: 0; display: flex; flex-direction: column; gap: 8px; }\n.hb-photo-strip {\n  display: flex;\n  gap: 10px;\n  overflow-x: auto;\n  padding-bottom: 6px;\n  scroll-snap-type: x mandatory;\n  scrollbar-width: thin;\n}\n.hb-photo {\n  position: relative;\n  flex: 0 0 220px;\n  min-width: 0;\n  height: auto;\n  margin: 0;\n  overflow: hidden;\n  border: 1px solid var(--hb-line);\n  border-radius: 14px;\n  background: var(--hb-card);\n  color: inherit;\n  font: inherit;\n  scroll-snap-align: start;\n}\n.hb-photo-open {\n  display: flex;\n  flex-direction: column;\n  justify-content: flex-start;\n  align-items: stretch;\n  width: 100%;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: zoom-in;\n}\n.hb-photo-open:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: -2px; }\n.hb-photo-download {\n  position: absolute;\n  right: 8px;\n  bottom: 8px;\n  z-index: 1;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  width: 28px;\n  height: 28px;\n  border-radius: 8px;\n  background: rgba(0, 0, 0, 0.6);\n  color: #fff;\n  font: inherit;\n  font-size: 16px;\n  line-height: 1;\n  text-decoration: none;\n  opacity: 0;\n  transition: opacity 0.12s var(--hb-ease-out);\n}\n.hb-photo:hover .hb-photo-download,\n.hb-photo:focus-within .hb-photo-download { opacity: 1; }\n.hb-photo-label {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  min-width: 0;\n  flex: 1;\n  padding: 0;\n  border: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: zoom-in;\n}\n.hb-photo-label:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-photo-download:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n@media (hover: none) { .hb-photo-download { opacity: 1; } }\n@media (prefers-reduced-motion: reduce) { .hb-photo-download { transition: none; } }\n/* Four or more pictures read better as a grid: same cards and tokens, no sideways scroll. No model-written field. */\n.hb-photos-grid .hb-photo-strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); overflow: visible; }\n.hb-photos-grid .hb-photo { flex: initial; width: auto; }\n/* In the full gallery the control sits on the right of the caption row, centred with it; the strip keeps it on the image. */\n.hb-photos-grid .hb-photo-text { flex-direction: row; align-items: center; gap: 8px; }\n.hb-photos-grid .hb-photo-download { position: static; flex: 0 0 28px; opacity: 1; }\n@media (max-width: 520px) { .hb-photos-grid .hb-photo-strip { grid-template-columns: 1fr; } }\n.hb-photo img { display: block; width: 100%; height: 150px; object-fit: cover; background: var(--hb-well); }\n/* In the gallery each photo keeps the shape of a photo: the width sets the height, so a wide window adds columns. */\n.hb-photos-grid .hb-photo img { height: auto; aspect-ratio: 4 / 3; }\n.hb-photo-text { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px 10px; }\n.hb-photo-caption {\n  display: -webkit-box;\n  -webkit-line-clamp: 2;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n  font-size: 13px;\n  line-height: 17px;\n  font-weight: 600;\n}\n.hb-photo-source { font-size: 11.5px; color: var(--hb-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.hb-photo-overlay {\n  position: fixed;\n  inset: 0;\n  z-index: 2147483000;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 12px;\n  padding: 32px;\n  background: rgba(0, 0, 0, 0.82);\n  cursor: zoom-out;\n  animation: hb-appear 0.18s var(--hb-ease-out);\n}\n.hb-photo-overlay img { margin: 0; max-width: 100%; max-height: calc(100% - 48px); border-radius: 10px; object-fit: contain; }\n.hb-photo-overlay-text { max-width: 720px; text-align: center; font-size: 14px; color: rgba(255, 255, 255, 0.92); }\n.hb-photo-overlay-text span { color: rgba(255, 255, 255, 0.6); }\n";

// src/blocks/table/table.css
var table_default = "/* Tables */\n/* A table keeps its natural width (columns close together); the card hugs it. It scrolls inside the card: sideways\n   when wider than the chat, down past 520px with the header kept in view. */\n.hb-table-card { width: fit-content; max-width: 100%; padding: 4px 0 0; overflow: hidden; }\n.hb-table-caption { padding: 10px 16px 2px; }\n.hb-table-scroll { max-height: 520px; overflow: auto; }\n.hb-table {\n  border-collapse: separate;\n  border-spacing: 0;\n  font-size: 13.5px;\n  line-height: 20px;\n  font-variant-numeric: tabular-nums;\n}\n/* With 3 or more columns, a narrow chat scrolls the table rather than squeezing every column. */\n.hb-table-wide { min-width: 420px; }\n.hb-table th, .hb-table td {\n  height: 36px;\n  padding: 8px 12px;\n  border: 0;\n  border-bottom: 1px solid var(--hb-line);\n  background: none;\n  text-align: left;\n  vertical-align: middle;\n  white-space: nowrap;\n}\n/* The header stays in view as the rows scroll; it is painted like the card so rows don't show through. */\n.hb-table th {\n  position: sticky;\n  top: 0;\n  z-index: 1;\n  height: 34px;\n  padding: 0;\n  border-bottom-color: var(--hb-line-strong);\n  background: linear-gradient(var(--hb-card), var(--hb-card)), var(--hb-surface);\n}\n.hb-table th button {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  width: 100%;\n  height: 34px;\n  padding: 0 12px;\n  border: 0;\n  background: none;\n  color: var(--hb-muted);\n  font: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  letter-spacing: 0.04em;\n  text-transform: uppercase;\n  white-space: nowrap;\n  cursor: pointer;\n}\n.hb-table th.hb-num button { justify-content: flex-end; }\n.hb-table .hb-first, .hb-table th.hb-first button { padding-left: 16px; }\n.hb-table td:last-child, .hb-table th:last-child button { padding-right: 16px; }\n.hb-table tbody tr:last-child td { border-bottom: 0; }\n.hb-table td.hb-first { font-weight: 600; }\n.hb-table td.hb-num { text-align: right; }\n.hb-table td.hb-wrap { min-width: 180px; white-space: normal; }\n/* Sorting: a faint \u2195 on the header under the pointer, \u2191 or \u2193 on the sorted one. */\n.hb-sort { opacity: 0; font-weight: 400; letter-spacing: 0; transition: opacity 0.12s var(--hb-ease-out); }\n.hb-table th:hover .hb-sort, .hb-table th button:focus-visible .hb-sort { opacity: 0.6; }\n.hb-table th.hb-sorted .hb-sort { opacity: 1; color: var(--hb-ink-2); }\n/* The best row: an accent edge on its first cell and a chip; the best column: an accent line under its header. */\n.hb-table tr.hb-best td.hb-first { box-shadow: inset 3px 0 0 var(--hb-accent); }\n.hb-table th.hb-best-col { box-shadow: inset 0 -2px 0 var(--hb-accent); }\n.hb-table .hb-chip { margin-left: 8px; vertical-align: 1px; padding: 0 7px; font-size: 11px; line-height: 16px; letter-spacing: 0; text-transform: none; }\n.hb-table th .hb-chip { margin-left: 4px; }\n/* Changes: green for a rise, orange for a fall, with a small bar growing from the middle. */\n.hb-table td.hb-up { color: var(--hb-good); }\n.hb-table td.hb-down { color: var(--hb-warn); }\n.hb-mini { display: inline-block; position: relative; width: 56px; height: 8px; margin-right: 8px; vertical-align: 0; }\n.hb-mini-zero { position: absolute; top: -3px; bottom: -3px; left: 50%; width: 1px; background: var(--hb-line-strong); }\n.hb-mini-bar { position: absolute; top: 0; bottom: 0; border-radius: 2px; background: currentColor; }\n.hb-table td.hb-table-empty { color: var(--hb-muted); font-weight: 400; text-align: center; }\n@media (prefers-reduced-motion: reduce) { .hb-sort { transition: none; } }\n.hb-section .hb-table-card { background: none; border: 0; }\n/* Structured tables: typed columns, local filter, pages, aggregates and source chips. */\n.hb-table-structured .hb-table-grid { width: 100%; border-collapse: collapse; font-size: 13px; }\n.hb-table-structured th, .hb-table-structured td { padding: 7px 10px; border-bottom: 1px solid var(--hb-line); text-align: left; vertical-align: top; }\n.hb-table-structured th { color: var(--hb-ink-2); font-size: 11.5px; font-weight: 700; }\n.hb-table-structured .hb-align-right { text-align: right; font-variant-numeric: tabular-nums; }\n.hb-table-structured .hb-align-center { text-align: center; }\n.hb-table-structured tfoot td { color: var(--hb-ink-2); font-weight: 600; border-top: 1px solid var(--hb-line-strong); }\n.hb-table-aggregate-label { color: var(--hb-muted); font-size: 11px; font-weight: 400; }\n.hb-table-sources { display: flex; flex-wrap: wrap; gap: 3px 8px; }\n.hb-table-sources a { color: var(--hb-accent-ink); text-decoration: underline; text-underline-offset: 2px; }\n.hb-table-source-hint { margin-left: 4px; color: var(--hb-muted); }\n.hb-table-bar { display: flex; align-items: center; gap: 6px; min-width: 90px; }\n.hb-table-bar-fill { display: block; flex: 1 1 auto; height: 6px; border-radius: 999px; background: var(--hb-accent); }\n.hb-table-bar-value { flex: none; font-variant-numeric: tabular-nums; }\n.hb-table-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-top: 8px; }\n.hb-table-tools input { min-width: 140px; max-width: 240px; padding: 5px 9px; border: 1px solid var(--hb-line-strong); border-radius: 8px; background: var(--hb-well); color: var(--hb-ink); font: inherit; font-size: 12px; }\n.hb-table-tools input:focus-visible, .hb-table-pages button:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-table-pages { display: flex; align-items: center; gap: 8px; color: var(--hb-muted); font-size: 11.5px; }\n.hb-table-pages button { min-width: 26px; min-height: 26px; border: 1px solid var(--hb-line-strong); border-radius: 8px; background: var(--hb-well); color: var(--hb-ink); cursor: pointer; }\n.hb-table-pages button:disabled { opacity: 0.4; cursor: default; }\n/* The interactive card hugs its table. Both rows below it fill the card without contributing a width of their\n   own, so the search field, the send pill and the page buttons wrap INSIDE the hug: opting in costs the tick\n   column, never the width of a control, and a narrow card grows taller instead of wider. Scoped to the card\n   that asked for ticks, so a plain structured table keeps #41's geometry exactly. */\n.hb-table-interactive .hb-table-tools { width: 0; min-width: 100%; }\n.hb-table-interactive .hb-table-tools input { flex: 1 1 140px; min-width: 0; }\n/* The tick column: one checkbox, vertically centred, with the full row still clickable through its label-free cell. */\n.hb-table-structured .hb-pick { width: 1%; padding-right: 0; vertical-align: middle; }\n.hb-table-structured .hb-pick input { width: 15px; height: 15px; margin: 0; cursor: pointer; accent-color: var(--hb-accent); }\n.hb-table-structured .hb-pick input:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-table-send { flex: none; }\n/* The word after a tap WRAPS: a card hugging a narrow table grows taller rather than ever cutting the recovery\n   instructions off, and it costs no width because it is pinned to the card it was given. The region is always\n   there (and always announced); empty, it takes no space at all. */\n.hb-table-status { width: 0; min-width: 100%; color: var(--hb-ink-2); font-size: 12px; line-height: 17px;\n  white-space: normal; overflow-wrap: anywhere; }\n.hb-table-status:not(:empty) { padding: 4px 16px 10px; }\n";

// src/blocks/list/list.css
var list_default = "/* List */\n.hb-list { padding: 4px 0; overflow: hidden; }\n.hb-list-heading { padding: 8px 16px 2px; font-size: 13px; font-weight: 700; color: var(--hb-muted); }\n.hb-list-row {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  padding: 10px 16px;\n  border-top: 1px solid var(--hb-line);\n  color: inherit;\n  text-decoration: none;\n}\n.hb-list > .hb-list-row:first-child, .hb-list-heading + .hb-list-row { border-top: 0; }\n.hb-list-link { cursor: pointer; transition: background 0.15s; }\n.hb-list-link:hover { background: var(--hb-well); }\n.hb-list-rank {\n  flex: none;\n  display: grid;\n  place-items: center;\n  width: 28px;\n  height: 28px;\n  border-radius: 999px;\n  background: var(--hb-accent-soft);\n  color: var(--hb-accent-ink);\n  font-size: 13px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n}\n.hb-list-photo { flex: none; width: 44px; height: 44px; border-radius: 12px; object-fit: cover; background: var(--hb-well); }\n.hb-list-icon {\n  flex: none;\n  display: grid;\n  place-items: center;\n  width: 36px;\n  height: 36px;\n  border-radius: 12px;\n  background: var(--hb-accent-soft);\n  color: var(--hb-accent-ink);\n}\n.hb-list-initial {\n  flex: none;\n  display: grid;\n  place-items: center;\n  width: 36px;\n  height: 36px;\n  border-radius: 999px;\n  color: #fff;\n  font-size: 15px;\n  font-weight: 700;\n}\n.hb-list-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }\n.hb-list-title { font-size: 14.5px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere; }\n.hb-list-subtitle {\n  display: -webkit-box;\n  -webkit-line-clamp: 2;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n  margin-top: 1px;\n  font-size: 13px;\n  line-height: 18px;\n  color: var(--hb-muted);\n}\n.hb-list-value { flex: none; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }\n/* The bar and the value share one right-hand block, so every track starts at the same x. In a list with bars the value\n   column has a fixed width; a list without bars keeps the value at its natural width, as before. */\n.hb-list-tail { flex: none; display: flex; align-items: center; gap: 8px; }\n.hb-list-bars .hb-list-value { width: 6.5rem; text-align: right; overflow: hidden; text-overflow: ellipsis; }\n.hb-list-bar { flex: none; width: 64px; height: 6px; border-radius: 999px; background: var(--hb-accent-soft); overflow: hidden; }\n.hb-list-bar-fill { display: block; height: 100%; border-radius: 999px; background: var(--hb-accent); }\n.hb-list-chevron { flex: none; color: var(--hb-muted); }\n.hb-section .hb-list { padding: 0; }\n\n/* List rows that send a message when tapped */\n.hb-list-button {\n  width: 100%;\n  margin: 0;\n  border: 0;\n  border-top: 1px solid var(--hb-line);\n  background: none;\n  font: inherit;\n  text-align: left;\n}\n.hb-list-button:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: -2px; }\n";

// src/blocks/heatmap/heatmap.css
var heatmap_default = "/* Heatmap */\n.hb-heatmap { display: flex; flex-direction: column; gap: 8px; }\n.hb-heat-grid { display: grid; gap: 4px; align-items: center; }\n.hb-heat-col {\n  overflow: hidden;\n  text-align: center;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 11px;\n  font-weight: 600;\n  color: var(--hb-muted);\n}\n.hb-heat-row {\n  max-width: 96px;\n  padding-right: 6px;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 12px;\n  font-weight: 600;\n}\n.hb-heat-cell {\n  display: grid;\n  place-items: center;\n  min-width: 0;\n  height: 32px;\n  margin: 0;\n  padding: 0 2px;\n  overflow: hidden;\n  border: 0;\n  border-radius: 8px;\n  color: var(--hb-ink);\n  font: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  line-height: 1;\n  font-variant-numeric: tabular-nums;\n  cursor: pointer;\n}\n.hb-heat-cell:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 1px; }\n.hb-heat-picked { font-size: 12.5px; color: var(--hb-muted); font-variant-numeric: tabular-nums; }\n.hb-heat-picked b { font-weight: 600; color: var(--hb-ink); }\n";

// src/blocks/flip/flip.css
var flip_default = "/* Flash cards: a grid of cards, each turning over in 3D on a tap to a softly tinted answer. A card grows with its\n   text: both faces sit in one grid cell, so the longer side sets its height, and the cards in a row share the row's. */\n.hb-flip { display: flex; flex-direction: column; gap: 8px; }\n/* At most --hb-flip-cols columns (set from the card count so the last row isn't a lone card), at least 200px each. */\n.hb-flip-grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(max(200px, calc((100% - (var(--hb-flip-cols, 4) - 1) * 10px) / var(--hb-flip-cols, 4))), 1fr));\n  gap: 10px;\n}\n.hb-flip-card {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  min-width: 0;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n  perspective: 1000px;\n}\n.hb-flip-inner {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  min-height: 150px;\n  transform-style: preserve-3d;\n  transition: transform 0.5s var(--hb-ease-out);\n}\n/* A photo on any card makes every card at least as tall as a photo card needs, so the rows stay even. */\n.hb-flip-tall .hb-flip-inner { min-height: 220px; }\n.hb-flip-turned { transform: rotateY(180deg); }\n.hb-flip-face {\n  grid-area: 1 / 1;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  overflow: hidden;\n  padding: 12px 14px;\n  border-radius: 12px;\n  border: 1px solid var(--hb-line);\n  backface-visibility: hidden;\n  -webkit-backface-visibility: hidden;\n}\n.hb-flip-front { background: var(--hb-card); }\n.hb-flip-card:hover .hb-flip-front { border-color: var(--hb-line-strong); }\n/* The answer side: a soft wash of the accent over the page colour, text in the normal ink. */\n.hb-flip-back {\n  transform: rotateY(180deg);\n  background: linear-gradient(var(--hb-accent-soft), var(--hb-accent-soft)), var(--hb-surface);\n  border-color: color-mix(in srgb, var(--hb-accent) 30%, transparent);\n}\n.hb-flip-card:focus-visible .hb-flip-face { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-flip-label {\n  font-size: 11px;\n  font-weight: 600;\n  letter-spacing: 0.06em;\n  text-transform: uppercase;\n  color: var(--hb-muted);\n  font-variant-numeric: tabular-nums;\n}\n.hb-flip-back .hb-flip-label { color: var(--hb-accent-ink); }\n.hb-flip-question, .hb-flip-answer { flex: 1; display: flex; align-items: center; min-height: 0; }\n.hb-flip-question { font-size: 14.5px; line-height: 1.35; font-weight: 600; }\n.hb-flip-answer { font-size: 13.5px; line-height: 1.45; }\n.hb-flip-foot { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--hb-muted); }\n.hb-flip-back img { display: block; flex: none; width: calc(100% + 28px); height: 96px; margin: -12px -14px 4px; object-fit: cover; }\n@media (prefers-reduced-motion: reduce) {\n  .hb-flip-inner, .hb-flip-turned { transition: none; transform: none; }\n  .hb-flip-face, .hb-flip-back { transform: none; backface-visibility: visible; -webkit-backface-visibility: visible; transition: opacity 0.2s var(--hb-ease-out); }\n  .hb-flip-inner:not(.hb-flip-turned) .hb-flip-back, .hb-flip-turned .hb-flip-front { opacity: 0; }\n}\n";

// src/blocks/flow/flow.css
var flow_default = "/* Flow: boxes joined by arrows, left to right (.hb-flow-right) or top to bottom (.hb-flow-down). A group is a dashed\n   frame with its label (and count) on top; the lit box (from a steps block) gets the accent outline; boxes a walk\n   hasn't reached are dimmed; a box's chips fade in when they change; a tapped box's note opens in a panel under the\n   diagram. */\n.hb-flow { display: flex; flex-direction: column; gap: 10px; }\n.hb-flow-box { position: relative; width: 100%; min-width: 0; }\n.hb-flow-chain { display: flex; margin: 0; padding: 0; list-style: none; }\n.hb-flow-step { display: flex; align-items: center; min-width: 0; }\n.hb-flow-right { flex-direction: row; align-items: stretch; }\n.hb-flow-right .hb-flow-chain { flex-direction: row; }\n.hb-flow-right .hb-flow-step { flex: 1 1 0; align-items: stretch; }\n.hb-flow-right .hb-flow-arrow { align-self: center; }\n.hb-flow-down, .hb-flow-down .hb-flow-chain { flex-direction: column; align-items: stretch; }\n.hb-flow-down .hb-flow-step { flex-direction: column; align-items: stretch; }\n.hb-flow-arrow { display: grid; place-items: center; flex: none; width: 24px; color: var(--hb-muted); }\n.hb-flow-down .hb-flow-arrow { width: auto; height: 22px; }\n.hb-flow-down .hb-flow-arrow svg { transform: rotate(90deg); }\n.hb-flow-node {\n  position: relative;\n  display: flex;\n  flex: 1;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n  min-height: 44px;\n  margin: 0;\n  padding: 8px 10px;\n  border: 1px solid var(--hb-line-strong);\n  border-radius: 10px;\n  background: var(--hb-surface);\n  color: inherit;\n  font: inherit;\n  font-size: 13px;\n  line-height: 1.3;\n  font-weight: 600;\n  text-align: left;\n  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;\n}\n.hb-flow-right .hb-flow-node { flex-direction: column; justify-content: center; text-align: center; }\nbutton.hb-flow-node { cursor: pointer; }\nbutton.hb-flow-node:hover { border-color: var(--hb-accent); }\nbutton.hb-flow-node:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-flow-open { background: var(--hb-accent-soft); border-color: color-mix(in srgb, var(--hb-accent) 45%, transparent); }\n.hb-flow-lit { border-color: var(--hb-accent); box-shadow: 0 0 0 2px var(--hb-accent); }\n.hb-flow-icon {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 24px;\n  height: 24px;\n  border-radius: 999px;\n  background: var(--hb-accent-soft);\n  color: var(--hb-accent-ink);\n}\n.hb-flow-label { min-width: 0; }\n.hb-flow-more { margin-left: auto; color: var(--hb-muted); font-weight: 400; }\n.hb-flow-right .hb-flow-more { position: absolute; top: 2px; right: 6px; font-size: 12px; }\n.hb-flow-group {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  gap: 6px;\n  min-width: 0;\n  padding: 6px;\n  border: 1px dashed var(--hb-line-strong);\n  border-radius: 12px;\n  background: var(--hb-card);\n}\n.hb-flow-group-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px; }\n.hb-flow-down .hb-flow-group-head { justify-content: flex-start; }\n.hb-flow-group-label { font-size: 11.5px; font-weight: 600; color: var(--hb-muted); text-align: center; }\n.hb-flow-down .hb-flow-group-label { text-align: left; }\n.hb-flow-down .hb-flow-node { flex-wrap: wrap; }\n.hb-flow-holds { display: flex; flex-wrap: wrap; gap: 3px; animation: hb-flow-fade 0.2s var(--hb-ease-out); }\n.hb-flow-right .hb-flow-holds { justify-content: center; }\n.hb-flow-down .hb-flow-holds { flex-basis: 100%; }\n@keyframes hb-flow-fade { from { opacity: 0; transform: translateY(-2px); } }\n.hb-flow-chip {\n  padding: 1px 6px;\n  border: 1px solid transparent;\n  border-radius: 6px;\n  background: var(--hb-well);\n  color: var(--hb-ink-2);\n  font: 11.5px/16px ui-monospace, SFMono-Regular, Menlo, monospace;\n  font-weight: 400;\n  white-space: nowrap;\n}\n.hb-flow-chip-accent { background: var(--hb-accent-soft); color: var(--hb-accent-ink); font-weight: 700; }\n/* A box the pass hasn't reached yet: faint, its chips only outlined. */\n.hb-flow-idle { color: var(--hb-muted); }\n.hb-flow-idle .hb-flow-holds { opacity: 0.6; }\n.hb-flow-idle .hb-flow-chip { border-style: dashed; border-color: var(--hb-line-strong); background: none; color: var(--hb-muted); font-family: inherit; }\n.hb-flow-packet {\n  position: absolute;\n  top: 0;\n  left: 0;\n  z-index: 3;\n  width: 12px;\n  height: 12px;\n  margin: -6px 0 0 -6px;\n  border-radius: 999px;\n  background: var(--hb-accent);\n  box-shadow: 0 0 0 4px var(--hb-accent-soft), 0 0 14px var(--hb-accent);\n  opacity: 0;\n  pointer-events: none;\n}\n.hb-flow-right .hb-flow-group > .hb-flow-chain { flex: 1; }\n.hb-flow-panel {\n  padding: 10px 12px;\n  border-radius: 10px;\n  background: linear-gradient(var(--hb-accent-soft), var(--hb-accent-soft)), var(--hb-surface);\n  border: 1px solid color-mix(in srgb, var(--hb-accent) 30%, transparent);\n}\n.hb-flow-panel-title { font-size: 13px; font-weight: 700; color: var(--hb-accent-ink); }\n.hb-flow-note { margin: 2px 0 0; font-size: 13.5px; line-height: 1.5; }\n@media (prefers-reduced-motion: reduce) {\n  .hb-flow-node { transition: none; }\n  .hb-flow-holds { animation: none; }\n}\n";

// src/blocks/steps/steps.css
var steps_default = `/* Steps: one step at a time; its place top right, the step's title and text, an optional photo, then a row of dots
   and Back / Next. */
.hb-steps { display: flex; flex-direction: column; gap: 10px; }
.hb-steps-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.hb-steps-place {
  margin-left: auto;
  font-size: 12px;
  font-weight: 600;
  color: var(--hb-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.hb-steps-body { display: flex; flex-direction: column; gap: 4px; min-height: 64px; }
.hb-steps-title { font-size: 15px; line-height: 21px; font-weight: 650; }
.hb-steps-text { margin: 0; font-size: 14px; line-height: 1.5; color: var(--hb-ink-2); }
.hb-steps-photo { display: block; width: 100%; max-height: 220px; margin-top: 6px; border-radius: 10px; object-fit: cover; }
.hb-steps-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.hb-steps-dots { display: flex; flex-wrap: wrap; gap: 2px; }
/* Each dot is a 24px target with a small mark inside. */
.hb-steps-dot {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.hb-steps-dot::after {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--hb-line-strong);
  transition: background 0.15s;
}
.hb-steps-dot-on::after { width: 18px; background: var(--hb-accent); }
.hb-steps-dot:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: -2px; border-radius: 999px; }
.hb-steps-moves { display: flex; gap: 6px; margin-left: auto; }
@media (prefers-reduced-motion: reduce) {
  .hb-steps-dot::after { transition: none; }
}
`;

// src/blocks/layers/layers.css
var layers_default = `/* Layers: the stack on a canvas beside the slab's note, Back / Next and the slab list (side by side when there is
   room, else the list under the drawing). The note and Back / Next use the steps block's classes. */
.hb-layers { display: flex; flex-direction: column; gap: 10px; container-type: inline-size; }
.hb-layers-body { display: grid; gap: 14px; }
@container (min-width: 640px) { .hb-layers-body { grid-template-columns: minmax(0, 1fr) 230px; align-items: start; } }
.hb-layers-stage { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hb-layers-canvas {
  display: block;
  width: 100%;
  height: clamp(280px, 52cqi, 440px);
  border: 1px solid var(--hb-line);
  border-radius: 12px;
  background: var(--hb-surface);
  cursor: grab;
  touch-action: pan-y;
}
.hb-layers-canvas:active { cursor: grabbing; }
.hb-layers-canvas:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }
.hb-layers-hint, .hb-layers-caption { margin: 0; font-size: 12px; color: var(--hb-muted); }
.hb-layers-caption { font-size: 12.5px; color: var(--hb-ink-2); }
.hb-layers-side { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
/* Top slab first, as in the drawing. */
.hb-layers-list { display: flex; flex-direction: column-reverse; gap: 4px; margin: 0; padding: 0; list-style: none; }
.hb-layers-slab {
  width: 100%;
  min-height: 32px;
  padding: 5px 10px;
  border: 1px solid var(--hb-line-strong);
  border-radius: 8px;
  background: var(--hb-surface);
  color: var(--hb-ink-2);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.hb-layers-slab[aria-pressed="true"] { border-color: var(--hb-accent); background: var(--hb-accent-soft); color: var(--hb-accent-ink); font-weight: 650; }
.hb-layers-slab:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }
`;

// src/blocks/progress/progress.css
var progress_default = "/* Progress: a track toward a goal, with checkpoints, threshold bands and segments */\n.hb-progress {\n  /* The card, its icon, the fill and the ring take the tone of the value: good by default, warn or bad from a band. */\n  --hb-tone: var(--hb-good);\n  background: color-mix(in srgb, var(--hb-tone) 9%, transparent);\n  border-color: color-mix(in srgb, var(--hb-tone) 22%, transparent);\n}\n.hb-progress-tone-warn { --hb-tone: var(--hb-warn); }\n.hb-progress-tone-bad { --hb-tone: var(--hb-bad); }\n.hb-progress-head { display: flex; align-items: center; gap: 8px; }\n.hb-progress-head .hb-card-title { min-width: 0; }\n.hb-progress-icon { display: flex; color: var(--hb-tone); }\n.hb-progress-amount {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  margin-left: auto;\n  font-size: 14px;\n  font-weight: 600;\n  color: var(--hb-ink-2);\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n.hb-progress-amount svg { color: var(--hb-tone); }\n.hb-progress-pct {\n  margin-left: 10px;\n  font-size: 13px;\n  font-weight: 650;\n  color: var(--hb-tone);\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n.hb-progress-track {\n  display: block;\n  height: 8px;\n  margin: 16px 0 4px;\n  overflow: hidden;\n  border-radius: 999px;\n  background: color-mix(in srgb, var(--hb-tone) 20%, transparent);\n}\n.hb-progress-fill { transform-origin: left; animation: hb-grow 0.9s var(--hb-ease-out); }\n.hb-progress-fill { display: block; height: 100%; border-radius: 999px; background: var(--hb-tone); }\n.hb-progress-nodes { position: relative; height: 24px; margin-top: 16px; }\n.hb-progress-track-steps { position: absolute; top: 8px; margin: 0; }\n.hb-progress-fill-steps { position: absolute; top: 8px; height: 8px; }\n\n/* A marked track: the ticks and their labels are placed over and under the bar, so the wrapper holds the positions. */\n.hb-progress-line { position: relative; margin: 16px 0 4px; }\n.hb-progress-line .hb-progress-track { position: relative; margin: 0; }\n.hb-progress-track-zoned { position: relative; }\n.hb-progress-band { position: absolute; top: 0; bottom: 0; }\n.hb-progress-band-good { background: color-mix(in srgb, var(--hb-good) 34%, transparent); }\n.hb-progress-band-warn { background: color-mix(in srgb, var(--hb-warn) 34%, transparent); }\n.hb-progress-band-bad { background: color-mix(in srgb, var(--hb-bad) 34%, transparent); }\n.hb-progress-mark {\n  position: absolute;\n  top: -3px;\n  width: 2px;\n  height: 14px;\n  margin-left: -1px;\n  border-radius: 1px;\n  background: var(--hb-ink-2);\n  opacity: 0.55;\n  pointer-events: none;\n}\n.hb-progress-mark-labels { position: relative; height: 15px; margin-top: 6px; }\n.hb-progress-mark-labels span {\n  position: absolute;\n  transform: translateX(-50%);\n  max-width: 45%;\n  overflow: hidden;\n  font-size: 11px;\n  line-height: 15px;\n  font-weight: 500;\n  color: var(--hb-muted);\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n\n/* Parts of one track: each starts where the last ended, cut apart by a hairline of the panel behind them. The track\n   under them stays neutral, so the part that is still empty never reads as another green stage. */\n.hb-progress-track-parts { background: var(--hb-well); }\n.hb-progress-seg { position: absolute; top: 0; bottom: 0; }\n.hb-progress-seg + .hb-progress-seg { border-left: 2px solid var(--hb-surface); }\n.hb-progress-seg-good { background: var(--hb-good); }\n.hb-progress-seg-warn { background: var(--hb-warn); }\n.hb-progress-seg-bad { background: var(--hb-bad); }\n.hb-progress-dot-good { background: var(--hb-good); }\n.hb-progress-dot-warn { background: var(--hb-warn); }\n.hb-progress-dot-bad { background: var(--hb-bad); }\n\n/* Ring and gauge: one stroked path, the toned part drawn over the track, the figure in the middle. */\n.hb-progress-ring { position: relative; width: 132px; margin: 10px auto 2px; }\n.hb-progress-ring svg { display: block; width: 100%; height: auto; overflow: visible; }\n.hb-progress-ring-track {\n  fill: none;\n  stroke: color-mix(in srgb, var(--hb-tone) 20%, transparent);\n  stroke-width: 10;\n  stroke-linecap: round;\n}\n.hb-progress-ring-fill { fill: none; stroke: var(--hb-tone); stroke-width: 10; }\n.hb-progress-ring-good { stroke: var(--hb-good); }\n.hb-progress-ring-warn { stroke: var(--hb-warn); }\n.hb-progress-ring-bad { stroke: var(--hb-bad); }\n/* A tick across the ring, in the same ink as the bar's mark, so it reads on a pale and on a dark card. */\n.hb-progress-ring-mark { stroke: var(--hb-ink-2); stroke-width: 3; stroke-linecap: round; opacity: 0.55; }\n.hb-progress-ring-pct {\n  position: absolute;\n  inset: 0;\n  display: grid;\n  place-items: center;\n  font-size: 20px;\n  font-weight: 700;\n  letter-spacing: -0.01em;\n  color: var(--hb-ink);\n  font-variant-numeric: tabular-nums;\n}\n.hb-progress-ring-dash .hb-progress-ring-pct { padding-bottom: 12px; }\n\n@media (prefers-reduced-motion: reduce) {\n  .hb-progress-fill { animation: none; }\n}\n";

// src/blocks/streak/streak.css
var streak_default = "/* Streak */\n.hb-streak { padding: 0; overflow: hidden; }\n.hb-streak-head { display: flex; align-items: center; gap: 12px; padding: 14px 16px 12px; }\n.hb-streak-label {\n  font-size: 12px;\n  font-weight: 600;\n  letter-spacing: 0.06em;\n  text-transform: uppercase;\n  color: var(--hb-accent-ink);\n}\n.hb-streak-count {\n  font-size: 32px;\n  line-height: 38px;\n  font-weight: 800;\n  letter-spacing: -0.03em;\n  font-variant-numeric: tabular-nums;\n}\n.hb-streak-count span { text-transform: capitalize; }\n.hb-streak-medal {\n  flex: none;\n  display: grid;\n  place-items: center;\n  width: 56px;\n  height: 56px;\n  margin-left: auto;\n  border-radius: 999px;\n  color: #fff;\n  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--hb-chart-2) 45%, #fff), var(--hb-chart-2) 55%,\n    color-mix(in srgb, var(--hb-chart-2) 75%, #000));\n  box-shadow: 0 8px 20px -8px color-mix(in srgb, var(--hb-chart-2) 70%, transparent);\n}\n.hb-streak-week { display: grid; padding: 12px 8px; border-top: 1px solid var(--hb-line); }\n.hb-streak-day { display: flex; flex-direction: column; align-items: center; gap: 6px; }\n.hb-streak-day-label { font-size: 12.5px; color: var(--hb-muted); }\n.hb-streak-done {\n  display: grid;\n  place-items: center;\n  width: 32px;\n  height: 32px;\n  border-radius: 999px;\n  background: var(--hb-accent-soft);\n  color: var(--hb-accent-ink);\n}\n.hb-streak-date {\n  display: grid;\n  place-items: center;\n  width: 32px;\n  height: 32px;\n  font-size: 16px;\n  color: var(--hb-muted);\n  font-variant-numeric: tabular-nums;\n}\n.hb-streak-dot { width: 4px; height: 4px; border-radius: 999px; }\n.hb-streak-today .hb-streak-day-label, .hb-streak-today .hb-streak-date { font-weight: 700; color: var(--hb-ink); }\n.hb-streak-today .hb-streak-dot { background: var(--hb-ink-2); }\n";

// src/blocks/actions/actions.css
var actions_default = "/* A row of pill buttons (the pills themselves are in styles/shared.css). */\n.hb-actions { display: flex; flex-wrap: wrap; gap: 8px; }\n";

// src/blocks/tiles/tiles.css
var tiles_default = "/* Tiles: cover cards. Every card keeps the cover shape \u2014 its height comes from its aspect-ratio, never from the\n   text, so rows stay even however long a reason is. The reason reads in up to three lines (the reader cuts it to\n   about 120 characters between words), in full white with a shadow, and the photo stays bright: only the caption\n   block darkens behind the text, there is no overlay over the whole card. */\n.hb-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }\n.hb-tile {\n  position: relative;\n  display: block;\n  aspect-ratio: 1 / 1.05;\n  margin: 0;\n  padding: 0;\n  overflow: hidden;\n  border: 0;\n  border-radius: 20px;\n  color: #fff;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n  transition: transform 0.15s var(--hb-ease-out);\n}\n.hb-tile:hover { transform: translateY(-1px); }\n.hb-tile:active { transform: scale(0.98); }\n.hb-tile:disabled { cursor: default; transform: none; }\n.hb-tile-static { cursor: default; }\n.hb-tile-static:hover,\n.hb-tile-static:active { transform: none; }\n.hb-tile:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-tile img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }\n.hb-tile-icon {\n  position: absolute;\n  top: 12px;\n  left: 12px;\n  display: grid;\n  place-items: center;\n  width: 36px;\n  height: 36px;\n  border: 1px solid rgba(255, 255, 255, 0.35);\n  border-radius: 12px;\n  background: rgba(255, 255, 255, 0.22);\n  backdrop-filter: blur(8px);\n}\n/* The scrim is localized: it is the caption block's own background, so it fades in over the text and nowhere\n   else \u2014 the photo above the caption keeps its full brightness. It is already dark by the title (the top third of\n   the fade does most of the work), so a title over snow or sky reads as well as the lines under it. */\n.hb-tile-text {\n  position: absolute;\n  left: 0;\n  right: 0;\n  bottom: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n  padding: 30px 12px 12px 14px;\n  background: linear-gradient(180deg, rgba(12, 8, 24, 0) 0%, rgba(12, 8, 24, 0.46) 34%, rgba(12, 8, 24, 0.72) 100%);\n}\n.hb-tile-title { font-size: 15.5px; line-height: 20px; font-weight: 700; letter-spacing: -0.01em; text-shadow: 0 1px 8px rgba(0, 0, 0, 0.3); }\n.hb-tile-subtitle {\n  display: -webkit-box;\n  -webkit-line-clamp: 3;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n  font-size: 12.5px;\n  line-height: 16px;\n  color: #fff;\n  text-shadow: 0 1px 2px rgba(12, 8, 24, 0.55);\n}\n@media (prefers-reduced-motion: reduce) {\n  .hb-tile { transition: none; }\n}\n";

// src/blocks/checklist/checklist.css
var checklist_default = '/* Checklist */\n.hb-checklist { display: flex; flex-direction: column; }\n.hb-checklist-head { display: flex; align-items: baseline; gap: 8px; }\n.hb-checklist-head .hb-card-title { flex: 1; min-width: 0; }\n.hb-checklist-count {\n  margin-left: auto;\n  font-size: 12.5px;\n  font-weight: 600;\n  color: var(--hb-muted);\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n.hb-checklist-count-done { color: var(--hb-good); }\n.hb-checklist-track { display: block; height: 6px; margin: 8px 0 4px; overflow: hidden; border-radius: 999px; background: var(--hb-well); }\n.hb-checklist-fill { display: block; width: 100%; height: 100%; border-radius: 999px; background: var(--hb-good); transform-origin: left; transition: transform 0.3s var(--hb-ease-out); }\n.hb-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }\n.hb-checklist-compact { display: flex; gap: 4px; margin: 8px 0 4px; }\n.hb-check-seg {\n  flex: 1 1 0; min-width: 8px; height: 18px; padding: 0; border: 1px solid var(--hb-line-strong);\n  border-radius: 5px; background: var(--hb-well); cursor: pointer; transition: background 0.15s, border-color 0.15s;\n}\n.hb-check-seg.hb-check-active { border-color: var(--hb-accent); background: var(--hb-accent-soft); }\n.hb-check-seg.hb-check-blocked { border-color: var(--hb-warn); background: color-mix(in srgb, var(--hb-warn) 22%, transparent); }\n.hb-check-seg.hb-check-skipped { border-style: dashed; border-color: var(--hb-muted); }\n.hb-check-seg.hb-check-on { border-color: var(--hb-good); background: var(--hb-good); }\n.hb-check-seg.hb-check-pointer { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-check-seg:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-checklist-group-label { padding: 10px 0 2px; font-size: 12px; font-weight: 700; color: var(--hb-muted); }\n.hb-check {\n  display: flex;\n  align-items: flex-start;\n  gap: 12px;\n  width: 100%;\n  margin: 0;\n  padding: 7px 0;\n  border: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n}\n.hb-check:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; border-radius: 8px; }\n.hb-check-mark {\n  flex: none;\n  display: grid;\n  place-items: center;\n  width: 22px;\n  height: 22px;\n  margin-top: 0.5px;\n  border: 2px solid var(--hb-line-strong);\n  border-radius: 999px;\n  color: var(--hb-muted);\n  font-size: 11px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n  transition: background 0.15s, border-color 0.15s;\n}\n/* The state is a shape on the same 22px mark, so no icon has to carry it: a dot for the item being worked on, a bar\n   for one that cannot move, a dashed ring for one dropped on purpose. */\n.hb-check-mark::after { content: ""; display: block; border-radius: 999px; }\n.hb-check-active .hb-check-mark { border-color: var(--hb-accent); }\n.hb-check-active .hb-check-mark::after { width: 8px; height: 8px; background: var(--hb-accent); }\n.hb-check-blocked .hb-check-mark { border-color: var(--hb-warn); }\n.hb-check-blocked .hb-check-mark::after { width: 10px; height: 2px; background: var(--hb-warn); }\n.hb-check-skipped .hb-check-mark { border-style: dashed; border-color: var(--hb-muted); }\n.hb-check-pointer .hb-check-mark { border-color: var(--hb-accent); }\n.hb-check-on .hb-check-mark { border-color: var(--hb-good); background: var(--hb-good); color: var(--hb-surface); }\n.hb-check-text { flex: 1; min-width: 0; font-size: 14.5px; line-height: 21px; transition: color 0.15s; }\n.hb-check-line { display: flex; align-items: baseline; gap: 8px; }\n.hb-check-label { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.hb-check-state { flex: none; font-size: 11.5px; font-weight: 600; color: var(--hb-muted); white-space: nowrap; }\n.hb-check-blocked .hb-check-state { color: var(--hb-warn); }\n.hb-check-owner { flex: none; font-size: 11.5px; color: var(--hb-muted); white-space: nowrap; }\n.hb-check-note { display: block; margin-top: 2px; font-size: 12px; line-height: 18px; color: var(--hb-muted); overflow-wrap: anywhere; }\n.hb-check-source { display: block; margin-top: 1px; font-size: 11px; color: var(--hb-muted); }\n.hb-check-on .hb-check-text { color: var(--hb-muted); }\n.hb-check-on .hb-check-label { text-decoration: line-through; text-decoration-thickness: 1px; }\n@media (prefers-reduced-motion: reduce) {\n  .hb-checklist-fill, .hb-check-mark, .hb-check-text, .hb-check-seg { transition: none; }\n}\n';

// src/blocks/calculator/calculator.css
var calculator_default = "/* Calculator; a form's slider uses the same .hb-calc-head, .hb-calc-label, .hb-calc-value and .hb-range. */\n.hb-calc { display: flex; flex-direction: column; }\n/* At the top of a reply sliders stop at 720px rather than stretching across a wide board, placed or not; in a\n   layout block they fill their place. */\n.hb-blocks > .hb-calc, .hb-blocks > .hb-place > .hb-calc,\n.hb-blocks > .hb-slot > .hb-calc, .hb-blocks > .hb-slot > .hb-place > .hb-calc { max-width: 720px; }\n.hb-calc-slider { display: block; padding: 8px 0; }\n.hb-calc-head { display: flex; align-items: baseline; gap: 8px; }\n.hb-calc-label { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 600; color: var(--hb-ink-2); }\n.hb-calc-value { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.hb-range { display: block; width: 100%; margin: 8px 0 0; accent-color: var(--hb-accent); cursor: pointer; }\n.hb-calc-ends { display: flex; justify-content: space-between; font-size: 11px; color: var(--hb-muted); font-variant-numeric: tabular-nums; }\n.hb-calc-results { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-top: 8px; }\n/* A calculator's live chart sits in the calculator's card, so it drops its own card look. */\n.hb-calc > .hb-chart { margin-top: 10px; padding: 10px 0 0; border: 0; border-top: 1px solid var(--hb-line); border-radius: 0; background: none; }\n.hb-calc-result { min-width: 0; padding: 10px 14px; border-radius: 14px; background: var(--hb-accent-soft); }\n.hb-calc-result-label { font-size: 12px; font-weight: 600; color: var(--hb-accent-ink); }\n.hb-calc-result-value {\n  margin-top: 2px;\n  font-size: 20px;\n  line-height: 1.2;\n  font-weight: 800;\n  letter-spacing: -0.02em;\n  font-variant-numeric: tabular-nums;\n  overflow-wrap: anywhere;\n}\n";

// src/blocks/simulate/simulate.css
var simulate_default = `/* Simulation: a title with the view switch, then Play, the time scrubber and the sliders, then the piles of dots or
   the line chart. The sliders use the calculator's .hb-calc-slider and .hb-range; the legend the chart's. */
.hb-sim { display: flex; flex-direction: column; gap: 12px; container-type: inline-size; }
.hb-blocks > .hb-sim, .hb-blocks > .hb-place > .hb-sim,
.hb-blocks > .hb-slot > .hb-sim, .hb-blocks > .hb-slot > .hb-place > .hb-sim { max-width: 720px; }
.hb-sim-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.hb-sim-switch { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--hb-well); }
.hb-sim-switch button {
  min-height: 30px;
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: none;
  color: var(--hb-ink-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.hb-sim-switch button[aria-pressed="true"] { background: var(--hb-surface); color: var(--hb-ink); box-shadow: 0 1px 2px var(--hb-line-strong); }
.hb-sim-switch button:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 1px; }
.hb-sim-controls { display: grid; grid-template-columns: 1fr; gap: 0 18px; align-items: center; }
@container (min-width: 560px) { .hb-sim-controls { grid-template-columns: auto 1fr 1fr; } }
.hb-sim-play { justify-self: start; }
.hb-sim-piles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; }
.hb-sim-pile { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.hb-sim-pile-name { font-size: 12.5px; font-weight: 600; color: var(--hb-ink-2); }
.hb-sim-amount { font-size: 20px; font-weight: 700; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
.hb-sim-canvas { display: block; width: 100%; border-bottom: 1px solid var(--hb-line-strong); }
.hb-sim-chart { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hb-sim-chart svg { display: block; overflow: visible; }
.hb-sim-chart text { font-size: 11px; fill: var(--hb-muted); font-variant-numeric: tabular-nums; }
.hb-sim-grid { stroke: var(--hb-line); }
.hb-sim-line { fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
.hb-sim-point { fill: currentColor; stroke: var(--hb-surface); stroke-width: 2; }
`;

// src/blocks/form/form.css
var form_default = "/* Form: at most 720px wide at the top of a reply (like a calculator), placed or not, filling its place in a\n   layout block. */\n.hb-blocks > .hb-form, .hb-blocks > .hb-place > .hb-form,\n.hb-blocks > .hb-slot > .hb-form, .hb-blocks > .hb-slot > .hb-place > .hb-form { max-width: 720px; }\n.hb-form-field { display: block; padding: 8px 0; }\n.hb-form fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }\n.hb-form-sent fieldset { opacity: 0.6; }\n.hb-form-label { display: block; margin-bottom: 6px; font-size: 13.5px; font-weight: 600; color: var(--hb-ink-2); }\n.hb-input {\n  display: block;\n  width: 100%;\n  min-width: 0;\n  height: 38px;\n  padding: 0 12px;\n  border: 1px solid var(--hb-line-strong);\n  border-radius: 12px;\n  background: var(--hb-surface);\n  color: var(--hb-ink);\n  font: inherit;\n  font-size: 14px;\n  color-scheme: light dark;\n}\ntextarea.hb-input { height: auto; padding: 8px 12px; line-height: 20px; resize: vertical; }\n.hb-input:focus { outline: 2px solid var(--hb-accent); outline-offset: -1px; }\n.hb-input::placeholder { color: var(--hb-muted); }\n.hb-options { display: flex; flex-wrap: wrap; gap: 8px; }\n.hb-option {\n  min-height: 34px;\n  max-width: 100%;\n  margin: 0;\n  padding: 6px 14px;\n  border: 1px solid var(--hb-line-strong);\n  border-radius: 999px;\n  background: none;\n  color: var(--hb-ink);\n  font: inherit;\n  font-size: 13.5px;\n  line-height: 18px;\n  text-align: left;\n  cursor: pointer;\n  transition: background 0.15s, border-color 0.15s;\n}\n.hb-option:hover { background: var(--hb-well); }\n.hb-option-on, .hb-option-on:hover { border-color: var(--hb-accent); background: var(--hb-accent-soft); color: var(--hb-accent-ink); font-weight: 600; }\n.hb-option:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-option:disabled { cursor: default; }\n.hb-form-foot { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-top: 8px; }\n.hb-form-done { flex: 1; font-size: 12.5px; font-weight: 600; color: var(--hb-good); }\n/* Form extras: group headings, option notes, a select's note and a slider's end words */\n.hb-form-group { padding: 12px 0 0; font-size: 12px; font-weight: 700; color: var(--hb-muted); }\n.hb-option-note { display: block; font-size: 11.5px; line-height: 15px; font-weight: 400; color: var(--hb-muted); }\n.hb-option-on .hb-option-note { color: var(--hb-accent-ink); }\n.hb-form-note { display: block; margin-top: 4px; font-size: 12px; line-height: 16px; color: var(--hb-muted); }\n.hb-form-ends { display: flex; justify-content: space-between; gap: 8px; margin-top: 2px; font-size: 11px; color: var(--hb-muted); }\n@media (prefers-reduced-motion: reduce) {\n  .hb-option { transition: none; }\n}\n";

// src/blocks/briefing/briefing.css
var briefing_default = `/* briefing: Today's sky band. Fixed sky gradients with white text (every stop at least 4.5:1, a test checks); the counts
   sit on soft tinted chips, not loud badges. */
.hb-brief { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 8px; padding: 14px 18px;
  border-radius: 18px; color: #fff; background: linear-gradient(160deg, #1d4fa3, #3a6cc0); }
.hb-brief::after { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: .5; }
.hb-brief > * { position: relative; z-index: 1; }
.hb-brief-clear { background: linear-gradient(160deg, #1d4fa3 0%, #2c62bd 60%, #3a6cc0 100%); }
.hb-brief-cloud { background: linear-gradient(160deg, #3f4c63 0%, #55637c 60%, #66748c 100%); }
.hb-brief-rain { background: linear-gradient(160deg, #34435b 0%, #4d5e78 55%, #5f708a 100%); }
.hb-brief-rain::after { background: repeating-linear-gradient(105deg, transparent 0 13px, rgba(255, 255, 255, .08) 13px 14px); }
.hb-brief-snow { background: linear-gradient(160deg, #4a5d7c 0%, #5a6d8c 60%, #627592 100%); }
.hb-brief-storm { background: linear-gradient(160deg, #262f45 0%, #44506b 60%, #5a6680 100%); }
.hb-brief-fog { background: linear-gradient(160deg, #525a68 0%, #646d7b 60%, #6b7482 100%); }
.hb-brief-night { background: linear-gradient(160deg, #141b38 0%, #2a3566 60%, #45508a 100%); }
.hb-brief-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 6px 16px; }
.hb-brief-hello { display: flex; flex-direction: column; min-width: 0; }
.hb-brief-date { font-size: 12px; opacity: .85; }
.hb-brief h2 { margin: 2px 0 0; font-size: 19px; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; color: #fff; }
.hb-brief-wx { display: flex; flex-direction: column; align-items: flex-end; text-align: right; }
.hb-brief-temp { font-size: 26px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
.hb-brief-sky { margin-top: 2px; font-size: 12px; opacity: .9; }
.hb-brief-line { margin: 0; font-size: 15px; line-height: 1.4; font-weight: 600; }
.hb-brief-bad, .hb-brief-good { padding: 1px 6px; border-radius: 6px; }
.hb-brief-bad { background: rgba(255, 110, 110, .3); }
.hb-brief-good { background: rgba(110, 230, 160, .26); }
`;

// src/blocks/tracker/tracker.css
var tracker_default = '/* tracker: Needs you | Handled. Small and quiet: an 11px state pill, 18px count badges, a 3px coloured edge by\n   state, outline help buttons, one solid pay link. */\n.hb-tr { display: flex; flex-direction: column; gap: 10px; min-width: 0; }\n.hb-tr-switch { align-self: flex-start; display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--hb-well); }\n.hb-tr-switch button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px;\n  border-radius: 999px; font-size: 13px; font-weight: 600; color: var(--hb-muted); }\n.hb-tr-switch button[aria-selected="true"] { background: var(--hb-surface); color: var(--hb-ink); box-shadow: 0 1px 3px rgba(15, 20, 30, .14); }\n.hb-tr-switch button:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-tr-badge { min-width: 18px; height: 18px; padding: 0 6px; border-radius: 999px; display: inline-grid; place-items: center;\n  font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; background: var(--hb-line-strong); color: var(--hb-ink); }\n.hb-tr-badge-red { background: #d63b2f; color: #fff; }\n.hb-tr-badge-green { background: var(--hb-good); color: #fff; }\n.hb-tr-pulse { animation: hb-tr-pulse 1.2s ease 1; }\n@keyframes hb-tr-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--hb-good) 60%, transparent); }\n  100% { box-shadow: 0 0 0 8px transparent; } }\n.hb-tr-list { display: flex; flex-direction: column; gap: 8px; }\n.hb-tr-card, .hb-tr-row { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 10px 12px;\n  border: 1px solid var(--hb-line); border-left: 3px solid var(--hb-line-strong); border-radius: 12px; background: var(--hb-card); }\n.hb-tr-overdue { border-left-color: #d63b2f; }\n.hb-tr-today, .hb-tr-soon { border-left-color: #e08a1e; }\n.hb-tr-closed { border-left-color: var(--hb-good); background: color-mix(in srgb, var(--hb-good) 7%, var(--hb-card)); }\n.hb-tr-protected { border-left-color: #d63b2f; }\n.hb-tr-top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }\n.hb-tr-title { font-size: 14px; font-weight: 600; line-height: 1.3; min-width: 0; overflow-wrap: anywhere; }\n.hb-tr-amount { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.hb-tr-pill { align-self: flex-start; display: inline-flex; align-items: center; gap: 5px; padding: 3px 7px; border-radius: 999px;\n  font-size: 11px; line-height: 1.2; font-weight: 600; background: var(--hb-well); color: var(--hb-muted); }\n.hb-tr-pill::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }\n.hb-tr-pill-overdue { color: #c4321f; background: color-mix(in srgb, #d63b2f 12%, transparent); }\n.hb-tr-pill-today, .hb-tr-pill-soon { color: #9a5a00; background: color-mix(in srgb, #e08a1e 14%, transparent); }\n.dark .hb-tr-pill-overdue { color: #ff9a8a; }\n.dark .hb-tr-pill-today, .dark .hb-tr-pill-soon { color: #ffc46b; }\n.hb-tr-acts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }\n.hb-tr-go, .hb-tr-help { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; line-height: 1.3; }\n.hb-tr-go { background: var(--hb-accent); color: var(--hb-on-accent); text-decoration: none; }\n.hb-tr-help { all: unset; cursor: pointer; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px;\n  border: 1px solid var(--hb-accent); color: var(--hb-accent-ink); }\n.hb-tr-go:focus-visible, .hb-tr-help:focus-visible, .hb-tr-link:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-tr-verb { font-size: 11px; font-weight: 700; color: var(--hb-muted); white-space: nowrap; }\n.hb-tr-closed .hb-tr-verb { color: var(--hb-good); }\n.hb-tr-protected .hb-tr-verb { color: #c4321f; }\n.dark .hb-tr-protected .hb-tr-verb { color: #ff9a8a; }\n.hb-tr-why { font-size: 12.5px; color: var(--hb-muted); }\n.hb-tr-link { all: unset; cursor: pointer; align-self: flex-start; font-size: 12px; color: var(--hb-muted); text-decoration: underline;\n  text-underline-offset: 3px; }\n.hb-tr-details summary { cursor: pointer; width: max-content; font-size: 12px; color: var(--hb-muted); }\n.hb-tr-details dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 10px; margin: 6px 0 0; padding: 8px 10px;\n  border-radius: 8px; background: var(--hb-well); font-size: 12px; }\n.hb-tr-details dt { color: var(--hb-muted); }\n.hb-tr-details dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }\n.hb-tr-empty { margin: 0; font-size: 13px; color: var(--hb-muted); }\n@media (prefers-reduced-motion: reduce) { .hb-tr-pulse { animation: none; } }\n';

// src/blocks/prepared/prepared.css
var prepared_default = "/* prepared: photo ideas, two by two, captions on a dark scrim; small, quiet buttons. */\n.hb-prep { display: flex; flex-direction: column; gap: 10px; min-width: 0; }\n.hb-prep-label { font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--hb-muted); }\n.hb-prep-group { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--hb-line);\n  border-radius: 12px; background: var(--hb-card); }\n.hb-prep-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }\n.hb-prep-title { font-size: 14px; font-weight: 600; }\n.hb-prep-date { font-size: 12px; color: var(--hb-muted); white-space: nowrap; }\n.hb-prep-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }\n.hb-prep-idea { all: unset; cursor: pointer; position: relative; overflow: hidden; border-radius: 10px; aspect-ratio: 4 / 3;\n  max-width: 100%; background: linear-gradient(140deg, #6b7a99, #a3b0c7); }\n.hb-prep-idea img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }\n.hb-prep-idea:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-prep-cap { position: absolute; inset: auto 0 0 0; padding: 16px 8px 6px; color: #fff; font-size: 12px; font-weight: 600;\n  line-height: 1.25; background: linear-gradient(180deg, transparent, rgba(10, 8, 20, .72)); display: flex; flex-direction: column; }\n.hb-prep-cap small { font-size: 10.5px; font-weight: 500; opacity: .85; }\n.hb-prep-ask { all: unset; cursor: pointer; align-self: flex-start; font-size: 12px; font-weight: 600; padding: 3px 10px;\n  border-radius: 999px; border: 1px solid var(--hb-accent); color: var(--hb-accent-ink); }\n.hb-prep-ask:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n";

// src/blocks/calendar/calendar.css
var calendar_default = "/* calendar: one flat, wide strip after Odie's Today. Date | next event and the day's events | the week. It stacks on\n   a phone. */\n.hb-blocks .hb-cal { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 18px;\n  padding: 12px 16px; border-radius: 22px;\n  background: linear-gradient(110deg, color-mix(in srgb, #8a63d2 12%, var(--hb-card)),\n    color-mix(in srgb, #e86aa6 9%, var(--hb-card)) 80%); }\n@media (max-width: 760px) { .hb-blocks .hb-cal { grid-template-columns: auto minmax(0, 1fr); }\n  .hb-cal-week { grid-column: 1 / -1; } }\n\n.hb-cal-date { display: flex; flex-direction: column; align-items: center; min-width: 76px; padding-right: 16px;\n  border-right: 1px solid var(--hb-line); }\n.hb-cal-weekday { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--hb-ink-2); }\n.hb-cal-day { font-size: 44px; line-height: 1; font-weight: 800; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }\n.hb-cal-month { font-size: 11.5px; color: var(--hb-muted); white-space: nowrap; }\n\n.hb-cal-mid { display: flex; flex-direction: column; gap: 8px; min-width: 0; }\n.hb-cal-next-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }\n.hb-cal-title { font-size: 13px; font-weight: 700; color: var(--hb-ink-2); }\n.hb-cal-next { display: inline-flex; align-items: baseline; gap: 8px; min-width: 0; }\n.hb-cal-next-when { font-size: 12px; font-weight: 700; color: var(--hb-accent); }\n.hb-cal-next-time { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }\n.hb-cal-next-title { font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.hb-cal-ask { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px;\n  border-radius: 99px; background: var(--hb-ink); color: var(--hb-surface, #fff); font-size: 12.5px; font-weight: 600;\n  margin-left: auto; }\n.hb-cal-ask:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n.hb-cal-events { list-style: none; margin: 0; padding: 0 28px 2px 0; display: flex; gap: 5px; overflow-x: auto;\n  scrollbar-width: none; mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent);\n  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }\n.hb-cal-events li { flex: 0 0 auto; display: inline-flex; align-items: baseline; gap: 4px; padding: 2px 8px;\n  border-radius: 99px; background: color-mix(in srgb, var(--hb-surface, #fff) 70%, transparent);\n  border: 1px solid var(--hb-line); font-size: 11px; line-height: 1.5; white-space: nowrap; }\n.hb-cal-event-time { font-weight: 700; color: var(--hb-ink-2); font-variant-numeric: tabular-nums; }\n.hb-cal-event-title { font-weight: 500; }\n.hb-cal-empty { font-size: 13px; color: var(--hb-muted); }\n\n.hb-cal-week { list-style: none; margin: 0; padding: 3px; display: grid; grid-template-columns: repeat(7, 30px); gap: 2px;\n  border-radius: 16px; background: color-mix(in srgb, var(--hb-surface, #fff) 70%, transparent); border: 1px solid var(--hb-line); }\n@media (max-width: 760px) { .hb-cal-week { grid-template-columns: repeat(7, minmax(0, 1fr)); } }\n.hb-cal-week li { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 3px 0; border-radius: 10px;\n  font-size: 10px; color: var(--hb-muted); }\n.hb-cal-week li b { font-size: 13px; font-weight: 600; color: var(--hb-ink-2); font-variant-numeric: tabular-nums; }\n.hb-cal-week li i { width: 4px; height: 4px; border-radius: 50%; }\n.hb-cal-week li.has-events i { background: var(--hb-accent); }\n.hb-cal-week li.is-selected { background: var(--hb-ink); color: var(--hb-surface, #fff); }\n.hb-cal-week li.is-selected b { color: var(--hb-surface, #fff); }\n.hb-cal-week li.is-selected.has-events i { background: var(--hb-surface, #fff); }\n";

// src/blocks/upnext/upnext.css
var upnext_default = `/* upnext: Odie's Up Next cards. Each card takes its kind's two pastel colours (--ka, --kb from EventArt's kindVars),
   and the deep night pair in dark mode (--kda, --kdb). */
.hb-up { display: flex; flex-direction: column; gap: 10px; container-type: inline-size; }
.hb-up-row { --up-n: 2; }
/* Only whole cards: as many as fit the width (about 160px or more each), never one sliced at the edge. The rest
   scroll in, a card at a time. */
@container (min-width: 520px) { .hb-up-row { --up-n: 3; } }
@container (min-width: 700px) { .hb-up-row { --up-n: 4; } }
@container (min-width: 880px) { .hb-up-row { --up-n: 5; } }
@container (min-width: 1060px) { .hb-up-row { --up-n: 6; } }
.hb-up-heading { font-size: 13px; font-weight: 700; color: var(--hb-ink-2); }
.hb-up-row { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; padding: 2px 0 8px;
  scrollbar-width: none; }
.hb-up-card { all: unset; box-sizing: border-box; cursor: pointer; scroll-snap-align: start; flex: 0 0 calc((100% - (var(--up-n) - 1) * 12px) / var(--up-n));
  min-width: 0; min-height: 168px; padding: 12px; border-radius: 24px; display: flex; flex-direction: column;
  background: linear-gradient(150deg, var(--ka), var(--kb)); color: #1d1a2c; border: 1px solid rgba(255, 255, 255, .6);
  box-shadow: 0 14px 30px -22px rgba(40, 30, 70, .45); transition: transform .15s var(--hb-ease-out); }
.dark .hb-up-card { background: linear-gradient(150deg, var(--kda), var(--kdb)); color: #f4f2fb; border-color: rgba(255, 255, 255, .08); }
.hb-up-card:hover { transform: translateY(-2px); }
.hb-up-card:active { transform: scale(.98); }
.hb-up-card:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }
.hb-up-top { display: flex; align-items: flex-start; justify-content: space-between; }
.hb-up-top > span { display: flex; flex-direction: column; }
.hb-up-weekday { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; opacity: .75; }
.hb-up-source { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%;
  background: rgba(255, 255, 255, .85); color: #4a4560; }
.dark .hb-up-source { background: rgba(255, 255, 255, .14); color: #f4f2fb; }
.hb-up-day { font-size: 32px; line-height: 1; font-weight: 800; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }
.hb-up-title { margin-top: 10px; font-size: 14.5px; line-height: 1.25; font-weight: 600; display: -webkit-box;
  -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 36px; }
.hb-up-meta { margin-top: auto; padding-top: 6px; font-size: 12.5px; opacity: .7; font-variant-numeric: tabular-nums; }
/* A tracked item's state: a small pill (dot + words) on a translucent ground, so the card's own colours stay. Red only
   for overdue; amber for today and soon. */
.hb-up-state { align-self: flex-start; display: inline-flex; align-items: center; gap: 5px; margin-top: 6px;
  padding: 3px 7px; border-radius: 999px; font-size: 11px; line-height: 1.2; font-weight: 600;
  background: rgba(255, 255, 255, .78); }
.dark .hb-up-state { background: rgba(0, 0, 0, .32); }
.hb-up-state::before { content: ""; flex: none; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.hb-up-state-overdue { color: #c4321f; }
.hb-up-state-today, .hb-up-state-soon { color: #9a5a00; }
.dark .hb-up-state-overdue { color: #ff9a8a; }
.dark .hb-up-state-today, .dark .hb-up-state-soon { color: #ffc46b; }
/* Compact (Today): smaller cards in rows that fit the width, no sideways scroll; at most two rows. */
.hb-up-compact { display: grid; grid-template-columns: repeat(auto-fit, minmax(124px, 1fr)); gap: 8px; overflow: visible;
  padding: 0; grid-auto-rows: auto; }
.hb-up-compact .hb-up-card { min-height: 112px; padding: 10px; border-radius: 16px; }
.hb-up-compact .hb-up-day { font-size: 22px; }
.hb-up-compact .hb-up-title { margin-top: 6px; font-size: 13px; min-height: 0; }
.hb-up-compact .hb-up-meta { font-size: 11.5px; }
.hb-up-compact > :nth-child(n+9) { display: none; }
@container (max-width: 480px) { .hb-up-compact { grid-template-columns: 1fr 1fr; } .hb-up-compact > :nth-child(n+5) { display: none; } }
@media (prefers-reduced-motion: reduce) { .hb-up-card { transition: none; } .hb-up-card:hover { transform: none; } }
`;

// src/blocks/weather/weather.css
var weather_default = "/* weather: one wide strip after Odie's Today. Big temperature | sky in place, high and tonight's low. */\n.hb-blocks .hb-weather { display: flex; align-items: center; gap: 22px; padding: 16px 26px; border-radius: 22px;\n  background: linear-gradient(105deg, color-mix(in srgb, #7aa7ff 22%, var(--hb-card)),\n    color-mix(in srgb, #ffd66b 24%, var(--hb-card)) 100%); }\n.hb-weather-temp { font-size: 44px; line-height: 1; font-weight: 800; letter-spacing: -0.04em;\n  font-variant-numeric: tabular-nums; }\n.hb-weather-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }\n.hb-weather-where { font-size: 16px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.hb-weather-range { font-size: 13.5px; color: var(--hb-ink-2); }\n";

// src/blocks/widget/widget.css
var widget_default = "/* Widget: one authored tree of layout, content, controls, structure and embedded blocks. Everything is drawn with the\n   plugin's own pieces (cards, chips, pills, the chart and table blocks) and the shared tokens; a widget carries no\n   style of its own, so nothing here is written by the model. */\n.hb-widget {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  min-width: 0;\n  padding: 14px 16px;\n  border: 1px solid var(--hb-line);\n  border-radius: 16px;\n  background: var(--hb-card);\n}\n/* The gap a layout element asked for; xs through lg keep to the spacing the rest of the blocks use. */\n.hb-widget-gap-xs { gap: 4px; }\n.hb-widget-gap-sm { gap: 6px; }\n.hb-widget-gap-md { gap: 10px; }\n.hb-widget-gap-lg { gap: 14px; }\n.hb-widget-stack, .hb-widget-row, .hb-widget-grid, .hb-widget-surface { display: flex; flex-direction: column; min-width: 0; }\n.hb-widget-row { flex-direction: row; flex-wrap: wrap; align-items: flex-start; }\n/* A row shares its width between the parts, as the block rows do; a pill or a chip keeps its own. */\n.hb-widget-row > * { flex: 1 1 140px; min-width: 0; display: flex; flex-direction: column; }\n.hb-widget-row > .hb-widget-button, .hb-widget-row > .hb-widget-badge { flex: 0 0 auto; }\n.hb-widget-grid { display: grid; align-items: start; }\n.hb-widget-grid-1 { grid-template-columns: minmax(0, 1fr); }\n.hb-widget-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n.hb-widget-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }\n.hb-widget-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }\n@media (max-width: 560px) {\n  .hb-widget-grid-3, .hb-widget-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n}\n.hb-widget-surface {\n  gap: 10px;\n  padding: 14px 16px;\n  border: 1px solid var(--hb-line);\n  border-radius: 16px;\n  background: var(--hb-card);\n}\n/* Content */\n.hb-widget-text { min-width: 0; }\n.hb-widget-tone-muted { color: var(--hb-muted); }\n.hb-widget-tone-good { color: var(--hb-good); }\n.hb-widget-tone-warn { color: var(--hb-warn); }\n.hb-widget-tone-bad { color: var(--hb-bad); }\n.hb-widget-tone-info { color: var(--hb-accent-ink); }\n.hb-widget-figure { min-width: 0; padding: 2px 0; }\n.hb-widget-figure-label { font-size: 12px; line-height: 16px; color: var(--hb-muted); }\n.hb-widget-figure-value {\n  font-size: 24px;\n  line-height: 30px;\n  font-weight: 700;\n  letter-spacing: -0.01em;\n  font-variant-numeric: tabular-nums;\n}\n.hb-widget-badge { display: flex; align-items: center; gap: 6px; }\n.hb-widget-chip-bad { background: color-mix(in srgb, var(--hb-bad) 14%, transparent); color: var(--hb-bad); }\n/* Controls: the shared input and range pieces, with the label and the value now on one line above. */\n.hb-widget-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 6px 0; }\n.hb-widget-field-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }\n.hb-widget-label { font-size: 13.5px; line-height: 18px; font-weight: 600; color: var(--hb-ink-2); }\n.hb-widget-value { font-size: 13px; line-height: 18px; color: var(--hb-muted); font-variant-numeric: tabular-nums; }\n.hb-widget-check { flex-direction: row; align-items: center; gap: 8px; }\n.hb-widget-check input { width: 18px; height: 18px; margin: 0; accent-color: var(--hb-accent); }\n.hb-widget-button { display: flex; align-items: center; }\n/* A figure the expression could not produce, or a binding that could not be evaluated: one quiet line. */\n.hb-widget-note { display: block; margin: 0; font-size: 12px; line-height: 16px; color: var(--hb-warn); }\n.hb-widget-repeat { display: flex; flex-direction: column; gap: 6px; min-width: 0; }\n";

// src/live/dashboard.css
var dashboard_default = "/* The Today page: an assembled dashboard. Only its header is the page's own; everything under it is catalog blocks. */\n.hb-dash { box-sizing: border-box; height: 100%; overflow-y: auto; padding: 28px clamp(16px, 4vw, 40px) 48px;\n  background: var(--hb-surface); color: var(--hb-ink); }\n/* The page takes the whole window: no chat-column cap on it or the board inside it. */\n.hb-blocks.hb-dash, .hb-dash > .hb-blocks { max-width: none; }\n.hb-dash-head { margin-bottom: 18px; }\n.hb-dash-date { font-size: 13px; font-weight: 600; color: var(--hb-muted); }\n.hb-dash-head h1 { margin: 6px 0 0; font-size: clamp(28px, 4vw, 36px); line-height: 1.12; font-weight: 700;\n  letter-spacing: -0.025em; }\n.hb-dash-sub { color: var(--hb-muted); }\n/* On the Today page, a row of numbers spans the page's width; in chat it keeps its compact 200px cards. */\n.hb-dash .hb-kpis { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }\n/* A lone number (one stock's price) stays a card, not a banner. */\n.hb-dash .hb-kpis:has(> :only-child) { grid-template-columns: minmax(150px, 320px); }\n/* A designed page's snapshot line under the header: label \xB7 updated 09:12 \xB7 (why it failed) \xB7 \u21BB Refresh. */\n.hb-refresh { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin: -6px 0 16px; font-size: 13px;\n  color: var(--hb-muted); }\n.hb-refresh-label { font-weight: 700; color: var(--hb-ink-2); }\n.hb-refresh-error { color: var(--hb-warn, #b7791f); }\n.hb-refresh-button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px;\n  padding: 0 12px; border-radius: 99px; border: 1px solid var(--hb-line); color: var(--hb-ink); font-weight: 600; }\n.hb-refresh-button:disabled { cursor: default; opacity: .6; }\n.hb-refresh-button:focus-visible { outline: 2px solid var(--hb-accent); outline-offset: 2px; }\n";

// src/styles/index.ts
var STYLE_PARTS = [
  tokens_default,
  shared_default,
  blockTag_default,
  atoms_default,
  source_default,
  callout_default,
  kpis_default,
  cards_default,
  tasks_default,
  result_default,
  suggestions_default,
  timeline_default,
  layout_default,
  chart_default,
  images_default,
  table_default,
  list_default,
  heatmap_default,
  flip_default,
  flow_default,
  steps_default,
  layers_default,
  progress_default,
  streak_default,
  actions_default,
  tiles_default,
  checklist_default,
  calculator_default,
  simulate_default,
  form_default,
  briefing_default,
  tracker_default,
  prepared_default,
  calendar_default,
  upnext_default,
  weather_default,
  widget_default,
  dashboard_default
];
var styles_default = STYLE_PARTS.join("\n");

// src/plugin.tsx
import { jsx as jsx73 } from "react/jsx-runtime";
var ID4 = "hermes-genui";
var STYLE_ID = "hermes-genui-css";
function injectStyles() {
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = styles_default;
}
var plugin_default = {
  id: ID4,
  name: "Hermes GenUI",
  register(ctx) {
    injectStyles();
    const load = (blockId) => ctx.rest(`/blocks/${blockId}`);
    const rest = (path, init) => ctx.rest(path, init);
    const sendIn = (sessionId) => (text, opts) => composerActions(host?.composer, sessionId).send(text, opts);
    const fillIn = (sessionId) => (text) => composerActions(host?.composer, sessionId).fill(text);
    ctx.register({
      id: "hermes-genui-tag",
      area: TRANSCRIPT_DIRECTIVE_AREA,
      data: {
        name: "blocks",
        render: ({ attrs, sessionId, streaming }) => /* @__PURE__ */ jsx73(
          BlockActions.Provider,
          {
            value: { send: sendIn(sessionId), fill: fillIn(sessionId), rest, blockId: attrs?.id, sessionScope: sessionId },
            children: /* @__PURE__ */ jsx73(BlockTag, { id: attrs?.id, streaming: Boolean(streaming), load })
          }
        )
      }
    });
    const open = (text) => openAndFill(text, host ?? {});
    registerLive(ctx, open);
  }
};
export {
  plugin_default as default
};
