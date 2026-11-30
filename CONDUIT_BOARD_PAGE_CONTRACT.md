# Standalone board pages: proposed host contract

**Status:** Proposal for maintainer review; not implemented.

Related discussions:

- [GenUI #89](https://github.com/sagarmainkar/hermes-genui/discussions/89)
- [Conduit #585](https://github.com/kaishi00/hermes-conduit-desktop/issues/585)
- [GenUI #83](https://github.com/sagarmainkar/hermes-genui/discussions/83)

## 1. Architecture

Following the discussions between both maintainers, GenUI
owns the renderer and serves a self-contained page for each
board. Conduit presents that page on desktop, iPhone and iPad.

- One renderer source, two build targets.
- The native Hermes plugin retains its existing SDK adapter.
- The standalone build bundles React, ReactDOM, the existing
  renderer and styles.
- Conduit does not bundle or maintain a separate renderer.
- The existing BlockActions interface provides the adapter
  boundary for interaction and state access.

Preserve native Hermes compatibility and text fallback.
No changes to model-facing schemas are proposed.

## 2. Page retrieval

Retain the existing directive:

    ::blocks{id="7f3a09bc"}

Proposed authenticated endpoint:

    GET /api/plugins/hermes-genui/blocks/{id}/page

The discussions used /boards/{id}/page as an example.
Using /blocks/ matches the existing GenUI API namespace.

The host retrieves the page through the authenticated
dashboard connection belonging to the conversation.

The response contains the current board specification,
board version, saved state, state revision, renderer,
styles and bridge protocol version.

The board specification, board version, saved state and
state revision must come from one consistent snapshot.
The board version must identify the specification returned,
and the state revision must identify the saved state returned.

- HTTP 200: self-contained UTF-8 HTML.
- HTTP 404: unknown or malformed board ID.
- Authentication follows existing dashboard policy.
- Reuse existing board and profile resolution rules.
- No injected credentials or authentication tokens.
- HTTP responses use `Cache-Control: no-store`.
- Application-managed page caches are isolated by authenticated
  connection, profile, conversation and board. Invalidate affected
  entries on authentication or identity changes, and discard
  in-flight responses belonging to invalidated bindings.

The host must distinguish a supported GenUI page from
a login page, proxy error or unrelated HTML response.

Agree on an explicit response identifier and preserve
the transport information needed to validate it.

Retain the existing fallback card, with retry, when the
plugin, board or supported page is unavailable.

## 3. Presentation and theme

Follow the behavior described by Conduit's maintainer:

| Behavior | Desktop | iPhone and iPad |
| --- | --- | --- |
| Display | Automatic inline | Automatic inline |
| Inline height | Up to 900 px | Up to 900 points |
| Inline interaction | Enabled | Disabled for scrolling |
| Full screen | Interactive | Interactive |
| Loading | Loaded transcript | Near viewport |

Reuse existing height reporting with host-controlled limits.

Incomplete directives and directives inside code or examples
must not become interactive boards.

Use the host's color-scheme and theme variables:

- --foreground
- --muted-foreground
- --accent
- --border
- --card

Map these to GenUI's existing theme tokens. Desktop should
align with the phone's theme behavior.

Re-fetch when reopening a conversation and follow the
phone's existing 30-second viewport revalidation behavior.

Theme changes, full-screen transitions and remounts must
preserve or explicitly report unresolved edits.

## 4. Interaction bridge

The following message shapes are proposed for review.

Page to host:

    {
      "genui": "ask",
      "protocol": 1,
      "board": "7f3a09bc",
      "requestId": "request-1",
      "text": "Plan day 2",
      "force": false
    }

Host to page:

    {
      "genui": "asked",
      "protocol": 1,
      "board": "7f3a09bc",
      "requestId": "request-1",
      "result": "sent"
    }

A corresponding fill action requests a composer draft.
Draft insertion requires its own truthful acknowledgement.

A readiness handshake establishes supported actions before
interactive controls are enabled.

Bind requests and acknowledgements to the originating page,
board, backend and conversation. The page cannot choose
another destination.

### Send and draft behavior

In response to Conduit's question: native GenUI uses
host.composer through BlockActions, not window.hermes.send().

Native behavior:

- Ordinary messages up to 120 characters may send directly.
- Longer ordinary messages are drafted.
- Explicit follow-ups and selected rows may bypass the
  ordinary length threshold.
- Command and file-reference guards still apply.

Preserve these semantics where possible. Conduit's proposed
500-character direct-send limit can be an additional ceiling.
Agree separately on the maximum draft payload.

A page-provided force flag cannot override host safety rules.

Apply command, shell, file-reference and invisible-character
protections at the host boundary.

Report actual outcomes: sent, drafted, blocked, failed or
nowhere, consistent with native GenUI.

Use an explicit unknown outcome for uncertain remote delivery.
Do not automatically resend or draft a message that may
already have been accepted. Deduplicate repeated request IDs
within their bound page lifetime and use existing submission
receipts where available.

Reuse window.hermes.send() through an adapter if it can
express the agreed semantics and acknowledgements.

## 5. State persistence

Existing routes:

    GET /api/plugins/hermes-genui/blocks/{id}/state
    PUT /api/plugins/hermes-genui/blocks/{id}/state

PUT replaces the entire saved state object. Concurrent
whole-state writes can overwrite unrelated edits.

Proposed additional route:

    PATCH /api/plugins/hermes-genui/blocks/{id}/state

Retain the existing state representation and limits:

- Stored board: 256 KiB.
- Stored state: 20 KiB.
- State request: 32 KiB.

### Revision-checked deltas

Recommended initial approach: merge changed state keys
atomically, checking the expected board version and state
revision to detect stale writes.

Example page request:

    {
      "genui": "save",
      "protocol": 1,
      "board": "7f3a09bc",
      "requestId": "request-2",
      "boardVersion": 1,
      "stateRevision": "revision-a",
      "changes": {
        "0": [0, 2]
      }
    }

The host validates the bridge envelope and forwards the board
version, state revision and changes to the owning backend.
It does not interpret or merge GenUI state.

A state key can hold an entire checklist, form or calculator.
Merging top-level keys alone cannot preserve concurrent edits
within the same component.

The renderer must retain the specific edit intent, such as
setting an individual checklist item to checked.

On a stale state revision, compare the edited item's original
effective value, intended value and authoritative value.
Include board defaults when saved values are absent.
If the intended value is already present, no write is needed.
Otherwise retry only when reconciliation is unambiguous and
does not overwrite a conflicting edit. Report other conflicts.

Never blindly replay a toggle or replace a compound value
using an obsolete snapshot.

If the board version changed, refuse the stale write and
retrieve the current page. Do not automatically apply old
positional keys to a changed board.

Typed item operations are an alternative if they simplify
implementation while preserving these guarantees.

### Atomicity and compatibility

Validation, version checking, revision checking, merging and
persistence must be atomic for the resolved board store,
including relevant process boundaries.

Atomic file replacement alone is insufficient.

Keep the existing PUT contract compatible. All state mutations,
including legacy PUT, must participate in revision tracking.
Legacy whole-state writers can still overwrite newer deltas.

The native renderer should adopt the new mechanism before
claiming concurrency protection across supported clients.

### Acknowledgements

Example successful response:

    {
      "genui": "saved",
      "protocol": 1,
      "board": "7f3a09bc",
      "requestId": "request-2",
      "ok": true,
      "boardVersion": 1,
      "stateRevision": "revision-b",
      "state": {
        "0": [0, 2]
      }
    }

Distinguish successful saves, validation failures, stale
revisions, changed boards and transport failures.

Preserve structured conflict information, including for
non-success HTTP responses.

Preserve pending edits until reconciled. Older responses
must not overwrite newer local edits.

Agree on exact revision, deletion and conflict formats in
the state persistence PR.

## 6. Security boundary

Conduit's generic web card permits external HTTPS resources
and popups. GenUI pages require a stricter policy.

- Opaque origin without same-origin privileges.
- Only bundled scripts, styles and permitted inline assets.
- No external network access or resource loading.
- No cookies, browser storage or dashboard credentials.
- No unrestricted REST, RPC or Electron IPC.
- No nested frames, workers or external form submission.
- No direct frame navigation, top-level navigation or popups.

External links, if supported, use a separately validated
host action.

Safely serialize board data and saved state into HTML.
Model-authored content remains data, not executable markup.

The host validates message source, protocol, schema,
board ID, request ID, page lifetime, connection generation
and payload limits.

Accept messages only from the authorized document in its frame
or equivalent mobile web view. Revoke bridge access on navigation
or document replacement, even if the window reference survives.
An opaque origin alone is not authentication.

Do not treat arbitrary postMessage requests as proof of
user intent. Apply host-side safeguards against unsolicited,
repeated and unsafe actions.

Generic HTML previews and artifacts must never gain access
to the GenUI bridge.

Interactive pages must not carry bridge privileges into
an unrestricted browser view.

Desktop and mobile enforce equivalent security boundaries.

## 7. Backend and session ownership

Bind every page to its owning authenticated connection,
profile, conversation and board.

Never route delayed operations through whichever connection
or conversation happens to be active.

Invalidate stale bindings on connection replacement,
sign-out, conversation replacement or page destruction.

Do not expand general secondary-backend write permissions.
If necessary, permit only the exact validated GenUI state
route through its owning connection.

Persistent state lives on Hermes rather than in the page.

Hermes exposes instance_id, profile_id and authority_epoch
through runtime.describe. Their persistence and scope
require confirmation.

A URL or IP address is not a stable backend identity:
LAN and Tailscale may reach the same installation.

Keep optional native stateScope work separate (#83) unless
the standalone integration demonstrates a need.

## 8. Rendering capability

GenUI currently recognizes local and desktop as drawing
surfaces.

Conduit supplies desktop for several session operations,
but actual turn-level behavior requires verification
on desktop and mobile.

Prefer existing supported capability mechanisms.
Do not introduce unrecognized client.capabilities fields.

If additional negotiation is necessary, coordinate it
explicitly and preserve text-only fallback behavior.

## 9. Initial feature coverage

| Support in v1 | Defer initially |
| --- | --- |
| Visual and layout blocks | Remote images |
| Charts, tables, static diagrams | Board history |
| Checklists and saved ticks | Linked-board navigation |
| Calculators and simulations | Live refresh |
| Sliders and tabs | Kept-dashboard management |
| Forms and drafts | Browser-local tracker persistence |
| Buttons and follow-ups | Clipboard and downloads |
| Selected-row messages | Export actions |

Confirm coverage against the renderer registry.

Omit or clearly identify unavailable controls rather than
presenting controls that appear to work but do nothing.

## 10. Size and performance

Conduit's reported limits:

- Mobile: 4 MB per page, eight cached pages, 16 MB total.
- Desktop: 8 MB per page.

These are ceilings, not bundle targets.

The estimated standalone page size is around 650 KB.
Measure actual UTF-8 bytes and mobile memory use.

Preserve lazy loading and bounded caches. Test multiple
boards in one conversation on real mobile hardware.

## 11. Acceptance criteria

- Native renderer and text-only fallback compatibility.
- Same board specification in both renderer builds.
- Inline and full-screen rendering, light and dark themes.
- Missing boards, invalid directives and retry behavior.
- Two Hermes installations with identical board IDs.
- LAN and Tailscale access to the same installation.
- Multiple profiles, chat windows and Open Beside.
- Delayed operations during backend or conversation changes.
- Rejection of forged and oversized bridge messages.
- No bridge access from ordinary HTML previews.
- No external resource loading or exposed credentials.
- Command, shell, file-reference and invisible-character guards.
- Lost, delayed, duplicate and uncertain acknowledgements.
- Duplicate action requests and frame navigation isolation.
- Concurrent edits within and across interactive components.
- Stale board versions and same-item conflicts.
- Consistent page snapshots during concurrent board updates.
- Cache isolation across authenticated identities and profiles.
- Compatibility with existing persisted state and clients.
- Reopen, theme changes and full-screen state recovery.
- Mobile cache eviction and multiple-board performance.

## 12. Implementation sequence

As agreed in the maintainer discussions:

1. Review and agree on the documentation contract.
2. Implement per-item state persistence in GenUI.
3. Add the standalone renderer and page endpoint.
4. Integrate Conduit desktop.
5. Coordinate mobile integration with Conduit's maintainer.

Keep each PR focused and independently testable.
Record Conduit behavior in its feature map.

## 13. Open decisions

- Endpoint naming: /blocks/ versus /boards/.
- Response identification, bridge versioning and handshake.
- Message bridge versus a compatible window.hermes adapter.
- Direct-send and draft limits and acknowledgement semantics.
- Revision-checked deltas versus typed item operations.
- Exact security policy and external-link behavior.
- Rendering capability detection.
- Persistent backend identity semantics.
- Final v1 feature coverage.

These are proposals for review, not decisions already
accepted by both maintainers.
