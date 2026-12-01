# Standalone board pages: proposed host contract

**Status:** Revised v1 proposal following maintainer feedback;
not implemented.

Related discussions:

- [GenUI #89](https://github.com/sagarmainkar/hermes-genui/discussions/89)
- [Conduit #585](https://github.com/kaishi00/hermes-conduit-desktop/issues/585)
- [GenUI #83](https://github.com/sagarmainkar/hermes-genui/discussions/83)

## 1. Architecture

Drawing comes first. GenUI owns the renderer and serves a
self-contained page for each board. Conduit presents that page
on desktop, iPhone and iPad.

- One renderer source, two build targets.
- Native Hermes retains its existing SDK adapter.
- The standalone build bundles React, ReactDOM, the existing
  renderer and styles.
- Conduit does not bundle or maintain a separate renderer.
- BlockActions remains the renderer's adapter boundary.

Preserve native Hermes compatibility and text-only fallback.
No changes to model-facing schemas are proposed.

## 2. Page retrieval

Retain the existing directive:

    ::blocks{id="7f3a09bc"}

Authenticated endpoint:

    GET /api/plugins/hermes-genui/blocks/{id}/page

Use /blocks/ to match the existing GenUI API namespace.

The host retrieves the page through the authenticated
dashboard connection belonging to the conversation.

The page contains the board specification, board version,
saved state, renderer and styles. The specification,
version and saved state must represent one consistent
snapshot.

- HTTP 200: self-contained UTF-8 HTML.
- HTTP 404: unknown or malformed board ID.
- Existing dashboard authentication and profile resolution.
- No injected credentials or authentication tokens.
- HTTP responses use `Cache-Control: no-store`.

Conduit owns application-managed caching. Isolate cached
pages by authenticated connection, profile, conversation
and board. Invalidate affected entries and discard late
responses when their bindings are no longer valid.

Distinguish supported GenUI pages from login pages, proxy
errors and unrelated HTML. Agree on a response identifier
during implementation.

Retain the fallback card and retry behavior when a supported
page is unavailable.

## 3. Presentation and theme

GenUI draws at any available width and reports its natural
height. It does not require a particular viewport size.

Conduit controls inline height, scrolling, full-screen
presentation and lazy loading. The existing 900 px/point
inline limit is a host choice, not a GenUI requirement.

Desktop supports inline interaction. Mobile follows
Conduit's existing inline and full-screen interaction model.

Incomplete directives and directives inside code or examples
must not become interactive boards.

Support light and dark themes using the host's color scheme
and theme variables:

- --foreground
- --muted-foreground
- --accent
- --border
- --card

Map these to GenUI's existing theme tokens, retaining
GenUI's current values as fallbacks. Reuse Conduit's
existing page refresh and viewport revalidation behavior.

## 4. Interaction bridge

Use Conduit's window.hermes interface through the standalone
BlockActions adapter.

Native Hermes continues to use host.composer through
BlockActions.

Apply GenUI's existing interaction rules inside the page:

- Ordinary messages up to 120 characters may send directly.
- Longer ordinary messages are drafted.
- Explicit follow-ups and selected rows may bypass the
  ordinary length threshold.
- Command and file-reference guards still apply.

Conduit independently applies its host-side checks,
including its 500-character direct-send ceiling.
An explicit follow-up cannot override host safety rules.

Actions must target the originating conversation. The page
cannot select another backend or conversation.

Report actual outcomes: sent, drafted, blocked, failed or
unknown. An unavailable destination must not be reported
as sent. Unknown means remote delivery cannot be confirmed.
Do not automatically resend or draft an action that may
already have arrived.

Draft insertion also requires truthful acknowledgement.

Agree on the exact window.hermes method signatures and
return values during implementation. Transport details are
host responsibilities rather than a separate GenUI protocol.

## 5. State persistence

Reuse the existing routes:

    GET /api/plugins/hermes-genui/blocks/{id}/state
    PUT /api/plugins/hermes-genui/blocks/{id}/state

Save only state that records something the user did:

- Checklist ticks.
- Successfully submitted forms.
- Successfully submitted selected rows.

Sliders, calculators, tabs, filters and unsent form drafts
remain interactive without requiring persistent storage.
Transient values may reset when a board is reopened.

Reuse the existing state representation and limits:

- Stored board: 256 KiB.
- Stored state: 20 KiB.
- State request: 32 KiB.

The renderer owns state semantics. Conduit forwards the
validated whole-state save to the owning Hermes connection
and returns the actual result. Do not report a failed save
as successful.

PUT replaces the complete saved state. The newest accepted
save wins. Concurrent writes can overwrite earlier edits.

Do not introduce PATCH, state revisions, per-item merging
or conflict reconciliation in v1. Revisit these if actual
cross-device editing demonstrates a need.

Coordinate with GenUI's planned narrowing of saved state.
This contract does not independently change native renderer
persistence behavior.

## 6. Security boundary

GenUI pages use a dedicated sandbox, stricter than Conduit's
generic HTML previews.

- Opaque origin without same-origin privileges.
- Bundled scripts, styles and permitted inline assets only.
- No external resource loading or network access.
- No cookies, browser storage or dashboard credentials.
- No unrestricted REST, RPC or Electron IPC.
- No nested frames, workers or external form submission.
- No direct navigation or popups.

Safely serialize board specifications and saved state.
Model-authored content remains data, not executable markup.

Conduit validates bridge calls against their authorized
document, payload limits and originating connection and
conversation. Revoke access when the document is replaced,
navigated or destroyed.

Apply host-side safeguards against unsolicited, repeated
or unsafe actions.

Generic HTML previews must not gain access to privileged
GenUI actions. Interactive pages must not carry those
privileges into an unrestricted browser view.

Desktop and mobile enforce equivalent boundaries.
Conduit's feature map records host-side checks for sandbox
isolation, validated actions, truthful acknowledgements,
inline and full-screen presentation, and payload limits.

## 7. Backend and session ownership

Bind each page and its operations to the owning
authenticated connection, profile, conversation and board.

Never route a delayed operation through whichever
connection or conversation happens to be active.

Invalidate stale bindings on sign-out, connection
replacement, conversation replacement or page destruction.

Do not broaden general secondary-backend write permissions.
If necessary, permit only the exact validated GenUI state
route through its owning connection.

Persistent state lives on Hermes, not in the page.

Conduit's feature map also records authentication, cache
and conversation isolation, and correct save routing and
failure reporting across connections.

Keep native stateScope and stable backend identity work
separate from this integration.

## 8. Rendering capability

GenUI recognizes local and desktop as drawing surfaces.

Conduit desktop and mobile already originate sessions using
the desktop platform classification. Use that existing
mechanism; do not introduce new platform signaling.

Opening a session originating on another platform does not
change its original classification.

Verify rendering behavior on both Conduit applications and
retain text-only fallback for unsupported surfaces.

## 9. Initial feature coverage

Prioritize drawing and existing interactive controls.

| Support in v1 | Persistence |
| --- | --- |
| Visual and layout blocks | None required |
| Charts, tables and diagrams | None required |
| Checklists | Save ticks |
| Calculators and simulations | Transient |
| Sliders, tabs and filters | Transient |
| Forms | Save submitted state |
| Buttons and follow-ups | Host acknowledgement |
| Selected-row messages | Save submitted rows |

Confirm coverage against the existing renderer registry.

Remote images, history, linked and living boards,
kept-dashboard management, clipboard and export actions
can be considered separately.

Omit or clearly identify unavailable actions rather than
showing controls that appear to work but do nothing.

## 10. Size and performance

Conduit's existing reported limits:

- Mobile: 4 MB per page, eight cached pages, 16 MB total.
- Desktop: 8 MB per page.

These are host ceilings, not GenUI bundle targets.

Measure actual UTF-8 page size and mobile memory use.
Reuse existing lazy loading and bounded page caches.

## 11. Acceptance criteria

GenUI:

- Native rendering and text-only fallback remain compatible.
- Both builds draw the same board specification.
- Boards draw at narrow and wide widths with natural height.
- Light and dark themes work.
- Interactive controls behave as intended.
- Checklist ticks and submitted form and row state persist.
- Transient controls work without requiring persistence.
- Missing or invalid boards fail cleanly.
- Page snapshots remain internally consistent.
- Existing state formats and clients remain compatible.

Conduit-specific acceptance checks belong in its feature
map, as described in sections 6 and 7.

## 12. Implementation sequence

1. Agree on this documentation contract.
2. Add the standalone renderer and authenticated page endpoint
   in GenUI.
3. Integrate Conduit desktop with the upstream renderer.
4. Coordinate mobile integration with Conduit's maintainer.

Keep implementation PRs focused and independently testable.

State revisions, lifecycle changes and optional stateScope
are not prerequisites for standalone board pages.

## 13. Open implementation details

- Page response identification and theme mapping.
- Exact window.hermes action signatures and acknowledgements.
- Coordination with GenUI's narrowed persistence behavior.
- Renderer registry coverage and unsupported actions.

These are implementation details for the focused PRs that
follow this contract.
