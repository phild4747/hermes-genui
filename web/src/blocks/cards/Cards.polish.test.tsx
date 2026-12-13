/// <reference types="vite/client" />
// Sagar's review of the cards (#88): the id is noise, the ring words were tiny, the status must out-rank the tags, a
// green "clear" on every card says nothing, and a short card must not stretch to its row's tallest neighbour.
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { forgetBoards } from "../checklist/savedState";
import { drawWithActions as draw, withStyles } from "../../core/testing";
import cardsCss from "./cards.css?raw";
import cardsSrc from "./Cards.tsx?raw";
import readSrc from "./read.ts?raw";

afterEach(cleanup);
beforeEach(() => forgetBoards());

const ring = (extra: object = {}) => ({ stages: ["PLAN", "BUILD", "SHIP", "RUN"], at: 1, label: "BUILD", ...extra });
const wall = (items: object[], extra: object = {}) => [{ type: "cards", ...extra, items }];
const rule = (selector: string): string => {
  const hit = [...cardsCss.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((m) => m[1].split(",").map((s) => s.trim()).includes(selector));
  if (!hit) throw new Error(`no rule for ${selector}`);
  return hit[2];
};
// Sizes are written in the board's scaled pixel (`calc(11 * var(--hb-px, 1px))`, tokens.css): N is the px at 100%.
const px = (body: string, prop: string) =>
  Number(new RegExp(`${prop}:\\s*(?:([\\d.]+)px|calc\\(([\\d.]+) \\* var\\(--hb-px, 1px\\)\\))`).exec(body)?.slice(1).find(Boolean));

describe("cards: the id stays out of sight", () => {
  it("does not draw the id under the title", () => {
    const { container } = draw(wall([{ title: "Mission Control", id: "PJ-20261023-001", status: "active" }]));
    expect(container.querySelector(".hb-card-id")).toBeNull();
    expect(container.textContent).not.toContain("PJ-20261023-001");
  });
});

const WORDS = ["BUILD", "VERIFY", "IMPLEMENT", "MAINTAIN", "LONG STAGE NAME HERE", "INTERNATIONALIZATION", "SUPERCALIFRAGILISTICEXPIALIDOCIOUS-AND-MORE"];

describe("cards: the stage word is one caption line under the ring, always whole", () => {
  for (const size of ["sm", "md"] as const) {
    for (const label of WORDS) {
      it(`${size} ring, "${label.slice(0, 20)}": caption is the full word; none inside the ring; title and aria carry it`, () => {
        const { container } = draw(wall([{ title: "A", ring: ring({ size, label, stages: ["PLAN", label, "SHIP", "RUN"], at: 1 }) }]));
        const svg = container.querySelector(".hb-card-ring")!;
        expect(svg.querySelector("text")).toBeNull();
        const cap = container.querySelector(".hb-card-ring-caption")!;
        expect(cap.textContent).toBe(label);
        expect(cap.getAttribute("title")).toBe(label);
        expect(svg.querySelector("title")?.textContent).toContain(label);
        expect(svg.getAttribute("aria-label")).toContain(`PLAN to ${label} to SHIP`);
      });
    }
  }

  it("sets the caption at 11px or more, wrapping only at spaces: no break inside a word, hyphen, ellipsis or width cap", () => {
    const caption = rule(".hb-card-ring-caption");
    expect(caption).toMatch(/overflow-wrap:\s*break-word/);
    expect(caption).toMatch(/word-break:\s*keep-all/);
    expect(caption).toMatch(/hyphens:\s*none/);
    expect(caption).not.toMatch(/text-overflow|ellipsis|anywhere/);
    expect(px(caption, "font-size")).toBeGreaterThanOrEqual(11);
    expect(rule(".hb-card-ring-wrap")).not.toMatch(/max-width:\s*\d+px/);
  });

  it("has no slice, substring, abbreviation or in-ring fitting on stage words (source check)", () => {
    for (const [f, src] of [["Cards.tsx", cardsSrc], ["read.ts", readSrc]] as const) {
      // read.ts slices lists (stages, trend points), never a word: only a slice on a label/stage/word is forbidden there.
      expect(src, f).not.toMatch(f === "Cards.tsx" ? /\.(slice|substring|substr)\(/ : /(label|stage|word|centre)\w*\.(slice|substring|substr)\(/i);
      expect(src, f).not.toMatch(/abbrev|ABBREV|captionFor|ringWord|wordEms|fontSize|<text\b/i);
    }
  });
});

describe("cards: the status chip leads the tags", () => {
  it("draws the status chip larger and heavier than a tag, and ahead of the tags", () => {
    const chip = rule(".hb-card-chip");
    const tag = rule(".hb-card-tag");
    expect(px(chip, "font-size")).toBeGreaterThanOrEqual(12);
    expect(px(tag, "font-size")).toBeLessThanOrEqual(10);
    expect(px(chip, "font-size")).toBeGreaterThan(px(tag, "font-size"));
    expect(Number(/font-weight:\s*(\d+)/.exec(chip)?.[1])).toBeGreaterThanOrEqual(Number(/font-weight:\s*(\d+)/.exec(tag)?.[1]));
    expect(px(chip, "line-height")).toBeGreaterThanOrEqual(px(tag, "line-height"));
    const { container } = draw(wall([{ title: "A", status: "active", tags: ["alpha", "beta"] }]));
    const head = container.querySelector(".hb-card-head")!;
    const order = [...head.querySelectorAll(".hb-card-chip, .hb-card-tags")].map((e) => e.className);
    expect(order[0]).toContain("hb-card-chip");
  });
});

describe("cards: needs only when something needs attention", () => {
  it("draws no needs line, and no green clear, on a card with nothing pending", () => {
    const { container } = draw(wall([{ title: "Quiet", status: "active", metrics: [{ label: "velocity", value: "0.75/wk" }] }]));
    expect(container.querySelector(".hb-card-needs")).toBeNull();
    expect(container.textContent).not.toMatch(/clear/i);
  });

  it("still draws what needs the owner, and an unknown", () => {
    const asked = draw(wall([{ title: "A", needs: { text: "2 plans await your yes", tone: "warn" } }])).container;
    expect(asked.querySelector(".hb-card-needs")?.textContent).toContain("2 plans await your yes");
    const unknown = draw(wall([{ title: "B", metrics: [{ label: "velocity", value: "unknown" }] }])).container;
    expect(unknown.querySelector(".hb-card-needs.hb-tone-neutral")?.textContent).toContain("unknown");
  });
});

describe("cards: a short card keeps its natural height", () => {
  it("lets each card be as tall as its own content, not as its row's tallest", () => {
    const { container } = draw(wall([{ title: "Short" }, { title: "Tall", needs: { text: "x" } }]));
    const unstyle = withStyles(cardsCss);
    try {
      expect(getComputedStyle(container.querySelector(".hb-cards")!).alignItems).toBe("start");
      expect(getComputedStyle(container.querySelector(".hb-card")!).height).not.toBe("100%");
    } finally {
      unstyle();
    }
  });
});
