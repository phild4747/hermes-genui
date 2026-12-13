# Real-browser regression: a board's type follows the chat's text size in Hermes Desktop, as one piece.
#
# Desktop sets the reply's text size in `--conversation-text-font-size` (14px at 100%, times the reader's text-size
# setting), draws the reply at that size, and its own rules reach into anything drawn inside a reply (copied below
# from apps/desktop/src/styles.css and components/assistant-ui/thread/redesign.css):
#   [data-slot='aui_assistant-message-content'] .aui-md :where(p, li, blockquote, table, pre) { font-size: inherit }
#   [data-slot='aui_assistant-message-content'] .aui-md :where(p, ...) { margin-block: var(--paragraph-gap) 0 }
#   :root[data-shell='portal'] :is(...) .aui-md table { font-size: var(--conversation-tool-font-size) }
# Before this check, a board drew every size in fixed px, so at 150% the chat grew and the board did not, except
# its table cells, which the second rule moved to the chat's smaller "tool" size (12px at 100%, 18px at 150%): a
# table bigger than the heading above it, in a 20px line. The first rule also flattened sizes the blocks set on
# their own <p> and <li> (a 10px tag drew at 14px).
#
# This probe feeds headless Chrome the plugin's OWN stylesheets, in the order web/src/styles/index.ts joins them,
# and one board drawn three times:
# - bare: no host at all (hermes dashboard, a page): the board must draw exactly the px it always shipped;
# - desktop: inside a reply at 100%, with both Desktop rules: every size must equal bare;
# - desktop at 150%: every size must be 1.5x bare, the table and the paragraphs included;
# - compact density (Desktop sets calc(.875rem * 0.909), about 12.7px) and a 90% text size (12.6px): a board never
#   draws smaller than bare, so every size must still equal bare.
# Skips only when no Chrome/Chromium binary exists on this machine.
from __future__ import annotations

import html as html_mod
import json
import re
import subprocess
import tempfile
from pathlib import Path

import pytest

from test_table_pick_width import find_chrome

SRC = Path(__file__).resolve().parents[1] / "web" / "src"

DESKTOP_RULES = """
[data-slot='aui_assistant-message-content'] { font-size: var(--conversation-text-font-size); line-height: 1.5; }
[data-slot='aui_assistant-message-content'] .aui-md,
[data-slot='aui_assistant-message-content'] .aui-md :where(p, li, blockquote, table, pre) { font-size: inherit; }
[data-slot='aui_assistant-message-content'] .aui-md :where(p, [data-tool-media-paragraph]) {
  margin-block: var(--paragraph-gap) 0;
}
:root[data-shell='portal'] :is([data-slot='aui_assistant-message-content'], [data-room-transcript]) .aui-md table {
  font-size: var(--conversation-tool-font-size);
}
"""

# (probe name, CSS selector inside the board) -> each is a piece the reader sees.
PROBES = {
    "heading": ".hb-heading",
    "text": ".hb-text",
    "table caption": ".hb-table-caption",
    "table header": ".hb-table th button",
    "table cell": ".hb-table td.hb-wrap",
    "structured caption": ".hb-table-grid > caption.hb-table-caption",
    "structured cell": ".hb-table-grid td",
    "plain cell in a row's details": ".hb-info-peek-row .hb-table td",
    "briefing line (p)": "p.hb-brief-line",
    "result body (p)": "p.hb-result-body",
    "steps text (p)": "p.hb-steps-text",
    "card tag (li)": "li.hb-card-tag",
}

# The pieces the host draws AROUND a board, outside .hb-blocks: the drawing note (BlockTag Note) in place of a
# board still loading, and after a drawn board (a .hb-tag) the living row with its linked boards. They sit in the
# reply as siblings of the .hb-tag, the way host/BlockTag.tsx and core/LivingBoards.tsx draw them. Last, the note a
# tap that did not reach the chat leaves (host/spoken.tsx), drawn with the element spoken.tsx really uses.
SPOKEN = (SRC / "host" / "spoken.tsx").read_text(encoding="utf-8")
SEND_NOTE_TAG = re.search(r'<(\w+) className="hb-send-note"', SPOKEN)[1]

AROUND = f"""
<div class="hb-state hb-pulse">drawing</div>
<div class="hb-tag"><div class="hb-board-host"><div class="hb-blocks"><div class="hb-text">Board</div></div></div></div>
<div class="hb-live" data-board="abcd1234">
  <div class="hb-live-line"><span class="hb-live-mark">r</span><span class="hb-live-version">v2</span>
    <code class="hb-live-addr">#abcd1234</code></div>
  <div class="hb-links"><span class="hb-links-label">linked</span>
    <div class="hb-link"><div class="hb-linked" data-linked="1234abcd">
      <div class="hb-linked-head"><span>linked board</span><code>#1234abcd</code></div>
    </div></div></div>
</div>
<{SEND_NOTE_TAG} class="hb-send-note" role="status">In the composer, press Send.</{SEND_NOTE_TAG}>
"""

AROUND_PROBES = {
    "drawing note": ".hb-state",
    "living row": ".hb-live-version",
    "living address": ".hb-live-addr",
    "linked board head": ".hb-linked-head",
    "send note": ".hb-send-note",
}

# Replies the board is drawn in: host id -> (--conversation-text-font-size, --conversation-tool-font-size).
HOSTS = {
    "desktop": ("14px", "12px"),
    "scaled": ("21px", "18px"),
    # Desktop's compact density: the 100% sizes times 0.909, about 12.7px for text.
    "compact": ("calc(.875rem * 0.909)", "calc(.75rem * 0.909)"),
    # A text size of 90%.
    "smaller": ("12.6px", "10.8px"),
}

BOARD = """
<div class="hb-blocks">
  <div class="hb-heading">Facts</div>
  <div class="hb-text">A line of board text.</div>
  <div class="hb-card hb-table-card">
    <div class="hb-chart-title hb-table-caption">Caption</div>
    <div class="hb-table-scroll"><table class="hb-table"><thead><tr><th><button type="button">Topic</button></th>
      </tr></thead><tbody><tr><td class="hb-first">Today</td><td class="hb-wrap">A cell that may wrap.</td></tr>
    </tbody></table></div>
  </div>
  <div class="hb-card hb-table-card hb-table hb-table-structured"><table class="hb-table-grid">
    <caption class="hb-table-caption">Structured caption</caption><tbody>
    <tr><td>Typed cell</td></tr>
    <tr class="hb-info-peek-row"><td colspan="1"><section class="hb-info-peek">
      <div class="hb-info-body hb-info-compact">
      <div class="hb-card hb-table-card"><div class="hb-table-scroll"><table class="hb-table"><tbody><tr>
        <td class="hb-wrap">A plain table in the row details</td></tr></tbody></table></div></div>
    </div></section></td></tr>
  </tbody></table></div>
  <p class="hb-brief-line">Briefing line</p>
  <p class="hb-result-body">Result body</p>
  <p class="hb-steps-text">Step text</p>
  <ul class="hb-card-tags"><li class="hb-card-tag">tag</li></ul>
  <figure class="hb-card hb-chart"><div class="hb-hbar-box"><div class="hb-hbar-grid hb-hbar-many">
    <div class="hb-hbar-label">North</div>
    <div class="hb-hbar-tracks">
      <div class="hb-hbar-track"><div class="hb-hbar-bar" style="left:0;width:80%"></div></div>
      <div class="hb-hbar-track"><div class="hb-hbar-bar" style="left:0;width:50%"></div></div>
      <div class="hb-hbar-track"><div class="hb-hbar-bar" style="left:0;width:30%"></div></div>
    </div>
    <div class="hb-hbar-values"><span class="hb-hbar-value">80</span><span class="hb-hbar-value">50</span>
      <span class="hb-hbar-value">30</span></div>
    <div class="hb-hbar-label">South</div>
    <div class="hb-hbar-tracks">
      <div class="hb-hbar-track"><div class="hb-hbar-bar" style="left:0;width:20%"></div></div>
      <div class="hb-hbar-track"><div class="hb-hbar-bar" style="left:0;width:60%"></div></div>
      <div class="hb-hbar-track"><div class="hb-hbar-bar" style="left:0;width:90%"></div></div>
    </div>
    <div class="hb-hbar-values"><span class="hb-hbar-value">20</span><span class="hb-hbar-value">60</span>
      <span class="hb-hbar-value">90</span></div>
  </div></div></figure>
</div>
"""


def stylesheet() -> str:
    index = (SRC / "styles" / "index.ts").read_text(encoding="utf-8")
    files = re.findall(r'^import \w+ from "(\.[^"]+\.css)";', index, re.M)
    assert len(files) > 30, "styles/index.ts changed shape; this probe reads its import list"
    return "\n".join((SRC / "styles" / f).resolve().read_text(encoding="utf-8") for f in files)


def fixture_html() -> str:
    def reply(host_id: str, text: str, tool: str) -> str:
        return (f'<div id="{host_id}" data-slot="aui_assistant-message-content" '
                f'style="--conversation-text-font-size:{text};--conversation-tool-font-size:{tool};'
                f'--paragraph-gap:.75rem">'
                f'<div class="aui-md prose">{BOARD}{AROUND}</div></div>')

    probes = json.dumps({**PROBES, **AROUND_PROBES})
    replies = "\n".join(reply(host, text, tool) for host, (text, tool) in HOSTS.items())
    return f"""<!doctype html><html data-shell="portal"><head><meta charset="utf-8">
<style>{stylesheet()}</style><style>{DESKTOP_RULES}</style></head><body style="width:1100px">
<div id="bare">{BOARD}{AROUND}</div>
{replies}
<pre id="out"></pre>
<script>
const probes = {probes};
const out = {{}};
for (const host of {json.dumps(["bare", *HOSTS])}) {{
  out[host] = {{}};
  for (const [name, sel] of Object.entries(probes)) {{
    const el = document.querySelector("#" + host + " " + sel);
    const cs = el && getComputedStyle(el);
    out[host][name] = el ? [parseFloat(cs.fontSize), parseFloat(cs.lineHeight) || null] : null;
  }}
  const note = document.querySelector("#" + host + " .hb-send-note");
  out[host]["send note margin"] = note ? parseFloat(getComputedStyle(note).marginTop) : null;
  // Multi-series bars: how far each value sits from the middle of its own bar, in px.
  const mid = (el) => {{ const r = el.getBoundingClientRect(); return r.top + r.height / 2; }};
  const bars = [...document.querySelectorAll("#" + host + " .hb-hbar-many .hb-hbar-bar")];
  const values = [...document.querySelectorAll("#" + host + " .hb-hbar-many .hb-hbar-value")];
  out[host]["hbar drift"] = bars.length === 6 && values.length === 6
    ? bars.map((bar, i) => Math.abs(mid(values[i]) - mid(bar))) : null;
}}
document.getElementById("out").textContent = JSON.stringify(out);
</script></body></html>"""


@pytest.fixture(scope="module")
def m() -> dict:
    chrome = find_chrome()
    if chrome is None:
        pytest.skip("no Chrome/Chromium binary on this machine")
    with tempfile.TemporaryDirectory() as work:
        page = Path(work) / "probe.html"
        page.write_text(fixture_html(), encoding="utf-8")
        profile = Path(work) / "profile"
        profile.mkdir()
        cmd = [
            str(chrome), "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
            "--force-device-scale-factor=1", "--window-size=1400,1000", f"--user-data-dir={profile}",
            "--virtual-time-budget=2000", "--dump-dom", page.as_uri(),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        found = re.search(r'<pre id="out"[^>]*>(.*?)</pre>', proc.stdout, re.S)
        assert found, f"probe never reported; chrome said: {proc.stderr[-500:]}"
        data = json.loads(html_mod.unescape(found.group(1)))
    missing = [f"{h}/{n}" for h, row in data.items() for n, v in row.items() if v is None]
    assert not missing, f"probe markup no longer matches the blocks: {missing}"
    return data


def test_a_board_outside_desktop_draws_the_sizes_it_always_shipped(m):
    # The px the blocks have always drawn; a host without Desktop's variables must see no change at all.
    assert m["bare"]["heading"][0] == 16
    assert m["bare"]["text"][0] == 14
    assert m["bare"]["table cell"][0] == 13.5
    assert m["bare"]["structured caption"][0] == 13
    assert m["bare"]["card tag (li)"][0] == 10


@pytest.mark.parametrize("name", list(PROBES))
def test_inside_a_reply_at_100_percent_every_piece_keeps_its_size(m, name):
    assert m["desktop"][name] == pytest.approx(m["bare"][name], abs=0.05), name


@pytest.mark.parametrize("name", list(PROBES))
def test_at_150_percent_every_piece_grows_with_the_chat(m, name):
    size, line = m["scaled"][name]
    base_size, base_line = m["bare"][name]
    assert size == pytest.approx(base_size * 1.5, abs=0.05), name
    if base_line:
        assert line == pytest.approx(base_line * 1.5, abs=0.1), f"{name}: the line must grow with its text"


@pytest.mark.parametrize("host", ["compact", "smaller"])
@pytest.mark.parametrize("name", list(PROBES))
def test_below_100_percent_a_board_never_draws_smaller_than_it_always_did(m, host, name):
    # --hb-px has a floor of 1px: smaller chat text (compact density, a text size under 100%) leaves the board at
    # the px it always shipped, while bigger text still grows it.
    assert m[host][name] == pytest.approx(m["bare"][name], abs=0.05), f"{host}/{name}"


@pytest.mark.parametrize("host", ["bare", "desktop", "scaled"])
def test_each_value_of_a_multi_series_bar_chart_sits_on_its_own_bar(m, host):
    # Several series draw a thin bar each, with its value in a column beside it. The value line grows with the
    # chat, so the bar has to grow too, or at 150% each value drifts further down from its bar.
    drift = m[host]["hbar drift"]
    assert max(drift) <= 1, f"{host}: value centres sit {drift} px from their bars"


# What each reply does to a size: 150% grows it 1.5x, 100% and anything below keep the size outside Desktop.
SCALE = {"desktop": 1, "scaled": 1.5, "compact": 1, "smaller": 1}


@pytest.mark.parametrize("host", list(SCALE))
@pytest.mark.parametrize("name", list(AROUND_PROBES))
def test_the_pieces_around_a_board_follow_the_chat_like_the_board(m, host, name):
    # The drawing note and the living row sit outside .hb-blocks and .hb-tag, so they need --hb-px of their own,
    # or at 150% the board grows and the note above it and the row under it stay small.
    size, line = m[host][name]
    base_size, base_line = m["bare"][name]
    assert size == pytest.approx(base_size * SCALE[host], abs=0.05), f"{host}/{name}"
    if base_line:
        assert line == pytest.approx(base_line * SCALE[host], abs=0.1), f"{host}/{name}: line height"


@pytest.mark.parametrize("host", ["bare", "desktop", "compact"])
def test_the_send_note_keeps_its_own_size_and_spacing_inside_a_reply(m, host):
    # The note sits in the reply beside the board, outside .hb-blocks and .hb-tag. Drawn as a paragraph, Desktop
    # rules for a reply paragraph took it over: the reply font size (14px, not 12.5px) and the paragraph gap.
    assert m[host]["send note"][0] == pytest.approx(12.5, abs=0.05), host
    assert m[host]["send note margin"] == 6, host


@pytest.mark.parametrize("host", ["bare", "desktop"])
def test_a_plain_table_in_a_structured_rows_details_keeps_its_plain_size(m, host):
    # A structured table draws its cells at 13px; a plain table opened in one of its rows details is still a plain
    # table, 13.5px like anywhere else. The structured size belongs to the structured table's own cells only.
    assert m[host]["structured cell"][0] == pytest.approx(13, abs=0.05), host
    assert m[host]["plain cell in a row's details"][0] == pytest.approx(13.5, abs=0.05), host
