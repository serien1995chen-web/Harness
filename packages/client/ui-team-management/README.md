# @deepseek-ai/dsh-client-ui-team-management

English | [中文](README.zh.md)

Embeds the knowledge platform's team-management workspace in the Harness main panel and registers **Team management** directly below **Knowledge** in the sidebar.

The Host creates a short-lived, single-use launch URL for the current DeepSeek account. When the account has a pending invitation, the Host opens it by opaque invitation ID without sending the one-time invitation secret to the Client. The iframe redeems the launch URL into an HttpOnly knowledge-platform session, so account tokens and knowledge credentials never enter browser props or URLs after the redirect.

The team workspace occupies only the Harness main-panel content area. Loading ends after the iframe load event and a versioned ready message. Harness forwards the active light/dark mode, semantic colors, font family, font size, and line height. A team switch request is accepted only from the current frame and launch origin; Harness validates the requested active membership, reissues a single-use launch URL, and remounts the frame. Retries also request a fresh launch URL. A non-member account never joins an existing team through a generic launch.

## Model Experience

The package adds no prompts, model-visible context, token cost, or KV-cache entries.

## Known Limitations and Deferred Work

- The business UI remains hosted by the knowledge platform in an iframe. Harness supplies the account identity, launch ticket, ready/timeout states, and theme bridge.
