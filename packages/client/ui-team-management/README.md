---
description: "Embedded team-management workspace registration and iframe lifecycle integration for the DeepSeek Harness Web GUI."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-team-management

English | [中文](README.zh.md)

Embeds the knowledge platform's team-management workspace in the Harness main panel and registers **Team management** directly below **Knowledge** in the sidebar.

## Summary

This Client plugin registers the embedded team-management workspace and its locale dictionaries. It owns the iframe launch lifecycle, ready-message validation, theme synchronization, membership-aware team switching, and retry behavior while leaving authentication and team business rules to the knowledge platform.

## Table of Contents

- [Understand the implementation](#understand-the-implementation)
- [Model experience](#model-experience)
- [Known limitations and deferred work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

## Understand the implementation

The Host creates a short-lived, single-use launch URL for the current DeepSeek account. When the account has a pending invitation, the Host opens it by opaque invitation ID without sending the one-time invitation secret to the Client. The iframe redeems the launch URL into an HttpOnly knowledge-platform session, so account tokens and knowledge credentials never enter browser props or URLs after the redirect.

The team workspace occupies only the Harness main-panel content area. Loading ends after the iframe load event and a versioned ready message. Harness forwards the active light/dark mode, semantic colors, font family, font size, and line height. A team switch request is accepted only from the current frame and launch origin; Harness validates the requested active membership, reissues a single-use launch URL, and remounts the frame. Retries also request a fresh launch URL. A non-member account never joins an existing team through a generic launch.

## Model Experience

### Team management workspace

#### What the model sees

This Client package submits no prompt content, tools, or model-visible team data, and it does not modify the Session's `knowledgeBaseBinding`. It only launches and synchronizes the embedded management workspace in the browser.

#### Token effect

The package adds no model tokens.

#### KV Cache effect

No direct effect, because the workspace lifecycle does not modify Session context.

## Known Limitations and Deferred Work

- The business UI remains hosted by the knowledge platform in an iframe. Harness supplies the account identity, launch ticket, ready/timeout states, and theme bridge.

### Dev Note

None.
