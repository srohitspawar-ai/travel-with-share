# Cursor Error Recovery Guide

## What it is
A polished, user-facing guide for understanding and resolving Cursor update and AI rate-limit errors.
It turns a confusing error trace into a clear diagnosis, prioritized actions, and a quick path back to working software.

## Who it's for
Cursor users who encounter messages such as “Your version of Cursor is no longer supported,” vision preview rate limits, or resource-exhausted connection errors and need an immediate, non-technical recovery path.

## Core features and experience
- A focused landing view that recognizes the common Cursor error patterns and explains what they mean in plain language.
- A guided troubleshooting flow with selectable symptoms, clear next steps, and a visible progress path.
- Practical actions covering updating Cursor, restarting the app, checking account or usage limits, retrying safely, and escalating when the issue persists.
- Error-specific result cards that distinguish “update required,” “rate limit,” and “connection/resource exhausted” situations.
- Copyable diagnostic details and a concise support-ready summary users can share without exposing unnecessary local information.
- A polished, calm, highly legible interface with strong hierarchy, responsive layouts, accessible controls, and deliberate visual feedback; no sign-in, AI assistant, or external integration is required for the first release.

## Phase 1: what gets built now
- Build the complete guide experience around the supplied Cursor error, including diagnosis, recommended recovery steps, progress states, and support-summary output.
- Include direct links or clearly labeled actions for obtaining the latest Cursor version and retrying after the update.
- Add graceful fallback content so the guide remains useful even if dynamic services are unavailable.
- Make the experience responsive and usable on desktop and mobile, with the primary troubleshooting journey available from the initial screen.