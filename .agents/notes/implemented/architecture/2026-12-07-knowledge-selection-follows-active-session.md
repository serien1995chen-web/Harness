# Agent Note: Knowledge selection follows the active Session

Status: implemented

English | [中文](2026-12-07-knowledge-selection-follows-active-session.zh.md)

## Problem

The knowledge picker is opened from the composer command layer, whose invocation context can briefly retain the previously viewed Session while the main view already shows a newly created or selected Session. A command that trusts only that context can append a binding to the wrong Session. Generic transport errors also obscure whether a missing embedding binding, an authorization failure, or a malformed request caused retrieval to fail.

## Decision

The command resolves the rendered Session through `uiSession.adapter.current` and uses the invocation Session only as a fallback. Each Session owns its picker controller, durable selection event, and projection. Retrieval reads the complete selection from that Session and sends one bounded multi-Space request. Partial retrieval keeps successful evidence, records a durable notice containing failed Space ids and safe upstream details, and continues the model turn; all-Space failure terminates the turn.

The Host preserves upstream HTTP status, stable error code, safe details, request id, and trace id. `KnowledgeSpaceSummary.embeddingModel` is derived only from the map entry whose type is `embedding`, including the keyed object form returned by the knowledge API.

## Alternatives considered

**Keep the command invocation Session.** The context is normally current, but it can lag a main-view transition and append a selection to the previous Session.

**Store selection in browser storage or a process-global map.** This loses server-side Session ownership and breaks replay, branching, and multi-client consistency.

**Fail the entire turn for one failed Space.** This discards usable evidence from independent Spaces; the API and UI can expose the omitted Space while the model answers from successful Spaces.

## Consequences

Knowledge selection follows conversation navigation, remains durable across reload and restart, and cannot leak between Sessions. Partial answers are visibly qualified instead of pretending every selected Space contributed. The Host must keep structured failure details safe and the client must resolve the current adapter binding before opening the picker.
