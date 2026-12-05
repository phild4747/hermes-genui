// @vitest-environment node
// Real-Chrome check of the ring's stage word: for each ring size x word x card width, the caption text is the full label,
// is one line (single words), and sits inside its card. Skipped (not failed) only when Chrome is not installed.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const CHROME = process.env.CHROME_BIN ?? [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(path => existsSync(path)) ?? "";
const here = dirname(fileURLToPath(import.meta.url));
const WORDS = ["BUILD", "VERIFY", "IMPLEMENT", "MAINTAIN", "LONG STAGE NAME HERE", "ALPHA BRAVO CHARLIE DELTA ECHO", "SUPERCALIFRAGILISTICEXPIALID", "SUPERCALIFRAGILISTICEXPIALIDOCIOUS"];
const WIDTHS = [240, 360, 760];

const entry = `
import { createRoot } from "react-dom/client";
import { Blocks } from ${JSON.stringify(join(here, "../../core/Blocks"))};
import { readBlocks } from ${JSON.stringify(join(here, "../../core/readBlocks"))};
import styles, { STYLE_PARTS } from ${JSON.stringify(join(here, "../../styles/index"))};
import cardsCss from ${JSON.stringify(join(here, "cards.css"))};
import catalog from ${JSON.stringify(join(here, "../../../../core/catalog.json"))};
const st = document.createElement("style");
st.id = "fixture-styles";
st.textContent = styles;
document.head.append(st);
window.__stylesWithoutCards = STYLE_PARTS.filter(part => part !== cardsCss).join("\\n");
const G = Number(new URLSearchParams(location.search).get("g"));
const WORDS = ${JSON.stringify(WORDS)}.slice(G * 4, G * 4 + 4);
const items = []; for (const w of WORDS) for (const size of ["sm", "md"]) items.push({ title: w + " " + size, status: "active",
  ring: { stages: ["PLAN", w, "SHIP", "RUN"], at: 1, label: w, size, tone: "good" }, metrics: [{ label: "velocity", value: "0.75/wk" }] });
const W = Number(new URLSearchParams(location.search).get("w"));
const layout = new URLSearchParams(location.search).has("layout");
const project = {
  title: "Renderer integration",
  status: "active",
  ring: { stages: ["Plan", "Build", "Test", "Done"], at: 2 },
  metrics: [{ label: "Progress", value: "75%" }],
  owner: "Development",
  action: { label: "Review implementation details", run: "Review implementation" },
  secondary: { label: "Documentation and test results", url: "https://example.org/docs" },
};
const projects = [project, { title: "Browser validation", status: "active" },
  { title: "Completed project", status: "done" }];
const examples = Object.fromEntries(catalog.blocks.map(item => [item.kind, item.example]));
const board = layout ? [
  { type: "section", title: "Shared title", children: [{ type: "text", text: "Existing block" }] },
  examples.chart,
  examples.checklist,
  examples.progress,
  { type: "cards", columns: 1, items: projects },
  { type: "cards", columns: 2, items: projects },
  { type: "cards", columns: 3, items: projects },
  { type: "cards", columns: 2, shelves: [
    { label: "Projects", items: [{ ...project, span: 2 }, ...projects.slice(1)] },
  ] },
] : [{ type: "cards", columns: 1, items }];
createRoot(document.getElementById("root")).render(
  <div style={{ width: W, padding: 0 }}><Blocks blocks={readBlocks(board)} /></div>
);
`;

const measure = `JSON.stringify([...document.querySelectorAll('.hb-card')].map((c) => {
  const card = c.getBoundingClientRect(), cap = c.querySelector('.hb-card-ring-caption'), svg = c.querySelector('.hb-card-ring');
  const r = document.createRange(); r.selectNodeContents(cap); const b = r.getBoundingClientRect();
  const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
  return { text: cap.textContent, title: cap.getAttribute('title'), aria: svg.getAttribute('aria-label'), svgTitle: svg.querySelector('title').textContent,
    insideText: svg.querySelector('text') ? svg.querySelector('text').textContent : '', lines, fontPx: parseFloat(getComputedStyle(cap).fontSize),
    fits: (() => { const m = document.createElement('span'); m.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + getComputedStyle(cap).font; m.textContent = cap.textContent; document.body.append(m); const t = m.getBoundingClientRect().width; m.remove(); const cs = getComputedStyle(c); return t <= c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); })(), left: b.left - card.left, right: card.right - b.right, w: card.width };
}))`;


const measureLayout = `JSON.stringify((() => {
  const root = document.querySelector(".hb-blocks");
  const sheet = document.getElementById("fixture-styles");

  if (new URLSearchParams(location.search).has("compact")) {
    root.dataset.density = "compact";
  }

  const properties = [
    "display", "gap", "padding", "margin", "borderRadius",
    "fontSize", "lineHeight", "fontWeight"
  ];

  const sharedStyles = () => [
    ...root.querySelectorAll(".hb-card, .hb-card-title")
  ].filter(el => !el.closest(".hb-cards")).map(el => {
    const style = getComputedStyle(el);
    return {
      className: el.className,
      values: properties.map(key => style[key]),
    };
  });

  const before = sharedStyles();
  const complete = sheet.textContent;
  sheet.textContent = window.__stylesWithoutCards;
  const withoutCards = sharedStyles();
  sheet.textContent = complete;

  const walls = [...root.querySelectorAll(".hb-cards")];
  const cards = [...root.querySelectorAll(".hb-cards > .hb-card")];
  const problems = [];

  for (const wall of walls) {
    if (wall.scrollWidth > wall.clientWidth + 1) {
      problems.push("Cards wall overflow: " + wall.className);
    }
  }

  for (const card of cards) {
    const bounds = card.getBoundingClientRect();
    if (card.scrollWidth > card.clientWidth + 1) {
      problems.push("Card overflow: " + card.textContent);
    }

    for (const el of card.querySelectorAll("*")) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 &&
          (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) {
        problems.push("Escaped card: " + el.tagName + " " + el.textContent);
      }
    }

    for (const el of card.querySelectorAll(".hb-card-action, .hb-card-secondary")) {
      const range = document.createRange();
      range.selectNodeContents(el);
      for (const rect of range.getClientRects()) {
        if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) {
          problems.push("Escaped action text: " + el.textContent);
        }
      }
    }
  }

  return {
    width: root.getBoundingClientRect().width,
    density: root.dataset.density || "normal",
    sharedBefore: before,
    sharedWithoutCards: withoutCards,
    failures: root.querySelectorAll(".hb-block-failed").length,
    cards: cards.length,
    problems,
    walls: walls.map(wall => ({
      width: wall.getBoundingClientRect().width,
      tracks: getComputedStyle(wall).gridTemplateColumns
        .split(" ").map(parseFloat).filter(value => value > 0).length,
    })),
    hero: (() => {
      const card = root.querySelector(".hb-card-wide");
      return {
        width: card.getBoundingClientRect().width,
        wallWidth: card.parentElement.getBoundingClientRect().width,
        titleSize: getComputedStyle(card.querySelector(".hb-card-title")).fontSize,
      };
    })(),
    regularTitleSize: getComputedStyle(
      cards[0].querySelector(".hb-card-title")
    ).fontSize,
    cardGap: getComputedStyle(cards[0]).gap,
    nativeAction: cards[0].querySelector("button.hb-card-action")?.disabled === false,
    nativeLink: cards[0].querySelector("a.hb-card-secondary")?.getAttribute("href"),
  };
})())`;

describe.skipIf(!CHROME)("cards: the stage word in real Chrome", () => {
  it.each(["rings", "layout"] as const)("real Chrome regression: %s", async (mode) => {
    const tmp = mkdtempSync(join(tmpdir(), "ringchk-"));
    const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${join(tmp, "prof")}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
    try {
      const out = await build({ stdin: { contents: entry, resolveDir: here, loader: "tsx" }, bundle: true, write: false, jsx: "automatic", format: "iife",
        loader: { ".css": "text" }, target: "es2022", logLevel: "silent" });
      mkdirSync(tmp, { recursive: true });
      writeFileSync(join(tmp, "page.html"), `<!doctype html><meta charset=utf-8><body style="margin:0"><div id=root></div><script>${out.outputFiles[0].text.replace(/<\/script/g, "<\\/script")}</script>`);
      const port = await new Promise<number>((res, rej) => {
        let buf = ""; const t = setTimeout(() => rej(new Error("chrome did not start")), 20000);
        chrome.stderr!.on("data", (d: unknown) => { buf += d; const m = /ws:\/\/127\.0\.0\.1:(\d+)\//.exec(buf); if (m) { clearTimeout(t); res(Number(m[1])); } });
      });
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const ws = new WebSocket(list.find((t: { type: string }) => t.type === "page").webSocketDebuggerUrl);
      await new Promise((r) => { ws.onopen = r; });
      let id = 0; const pend: Record<number, (v: any) => void> = {};
      ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id && pend[m.id]) pend[m.id](m.result); };
      const cdp = (method: string, params = {}) => new Promise<any>((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
      await cdp("Page.enable");
      if (mode === "rings") {
      let checked = 0; const matrix: unknown[] = [];
      for (const g of [0, 1]) for (const w of WIDTHS) {
        await cdp("Emulation.setDeviceMetricsOverride", { width: w + 40, height: 1600, deviceScaleFactor: 1, mobile: false });
        await cdp("Page.navigate", { url: `file://${join(tmp, "page.html")}?w=${w}&g=${g}` });
        await new Promise((r) => setTimeout(r, 1000));
        const res = await cdp("Runtime.evaluate", { expression: measure, returnByValue: true });
        const rows = JSON.parse(res.result.value) as any[];
        const GW = WORDS.slice(g * 4, g * 4 + 4);
        expect(rows).toHaveLength(GW.length * 2);
        rows.forEach((row, i) => {
          const word = GW[Math.floor(i / 2)], where = `${word} ${i % 2 ? "md" : "sm"} @${w}`;
          expect(Math.abs(row.w - w), where + " card width").toBeLessThanOrEqual(1);   // the card really is this wide
          expect(row.text, where).toBe(word);                    // the full label, exactly
          expect(row.title, where).toBe(word);
          expect(row.svgTitle, where).toContain(word);
          expect(row.aria, where).toContain(word);
          expect(row.insideText, where).toBe("");               // nothing inside the ring
          expect(row.fontPx, where).toBeGreaterThanOrEqual(11);
          if (!word.includes(" ") && row.fits) expect(row.lines, where).toBe(1);   // a single word that MEASURES as fitting the card content is one line
          expect(row.left, where).toBeGreaterThanOrEqual(-0.5);   // inside the card, both sides
          expect(row.right, where).toBeGreaterThanOrEqual(-0.5);
          matrix.push({ width: w, size: i % 2 ? "md" : "sm", label: word, measuredCardWidth: row.w, caption: row.text, lines: row.lines, leftInside: row.left, rightInside: row.right });
          checked++;
        });
      }
      if (process.env.MATRIX_OUT) writeFileSync(process.env.MATRIX_OUT, JSON.stringify(matrix, null, 1));
      expect(checked).toBe(WORDS.length * 2 * WIDTHS.length);
      } else {
        for (const w of [150, 183, 260, 375, 760, 1100]) {
          for (const compact of [false, true]) {
            const where = `${w}px / ${compact ? "compact" : "normal"}`;

            await cdp("Emulation.setDeviceMetricsOverride", {
              width: w + 40, height: 1600, deviceScaleFactor: 1, mobile: false,
            });
            await cdp("Page.navigate", {
              url: `file://${join(tmp, "page.html")}?w=${w}&layout=1${compact ? "&compact=1" : ""}`,
            });
            await new Promise(r => setTimeout(r, 1000));

            const res = await cdp("Runtime.evaluate", {
              expression: measureLayout, returnByValue: true,
            });
            const row = JSON.parse(res.result.value);

            expect(Math.abs(row.width - w), where).toBeLessThanOrEqual(1);
            expect(row.density, where).toBe(compact ? "compact" : "normal");
            expect(row.cards, where).toBe(12);
            expect(row.walls, where).toHaveLength(4);
            expect(row.failures, where).toBe(0);

            expect(row.sharedBefore.length, where).toBeGreaterThan(2);
            expect(row.sharedBefore, where).toEqual(row.sharedWithoutCards);

            expect(row.problems, where).toEqual([]);
            expect(row.cardGap, where).toBe(compact ? "6px" : "8px");
            expect(row.regularTitleSize, where).toBe("15.5px");

            expect(row.walls[0].tracks, where).toBe(1);
            expect(row.walls[1].tracks, where).toBe(w >= 920 ? 3 : w >= 610 ? 2 : 1);
            expect(row.walls[2].tracks, where).toBe(w >= 1100 ? 3 : w > 720 ? 2 : 1);
            expect(row.walls[3].tracks, where).toBe(w > 620 ? 2 : 1);
            expect(Math.abs(row.hero.width - row.hero.wallWidth), where).toBeLessThanOrEqual(1);
            expect(row.hero.titleSize, where).toBe("17px");

            expect(row.nativeAction, where).toBe(true);
            expect(row.nativeLink, where).toBe("https://example.org/docs");

            console.log("PASS: Cards layout " + where);
          }
        }
      }
      ws.close();
    } finally {
      chrome.kill();
      await new Promise((r) => setTimeout(r, 1500));
      try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* temp dir only */ }
    }
  }, 60000);
});
