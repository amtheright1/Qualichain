---
name: frontend-ui-design
description: Design, implement, or review QualiChain web and mobile interfaces, especially quality dashboards, forms, production-floor workflows, and responsive or accessible UI.
---

# Frontend UI design for QualiChain

## Purpose

Build clear, dependable interfaces for quality engineers, project leads, auditors, and shop-floor operators. Apply this skill when creating or materially changing a screen, component system, interaction, or UI review.

## Required context

- Read the relevant requirements and acceptance criteria in `docs/PRD.md`, `docs/CRITERES-ACCEPTATION.md`, and the requirement inventory before designing a flow.
- Follow the existing design tokens, routing, component library, and localization conventions in the repository. Extend established patterns unless they prevent the requirement from being met.
- Keep the web and mobile interaction patterns appropriate to their devices. Share domain behavior and validation where practical; do not force a single UI across platforms.

## Quality rules

- Design for the user's task and role. Hide actions they cannot perform, but always enforce authorization on the server as well.
- For shop-floor screens, prioritize large touch targets, legible type, strong contrast, low interaction count, clear units, and unambiguous status. Avoid controls that require fine pointer precision.
- Support French and English using localization keys; do not hard-code user-facing strings. Keep layout ready for right-to-left Arabic when that scope is implemented.
- Provide intentional loading, empty, success, validation-error, permission-denied, offline, pending-sync, conflict, and retry states wherever they apply.
- Preserve unsaved work and clearly distinguish a locally saved offline measurement from a server-accepted result. Label provisional calculations and stale plans.
- Use semantic HTML/native controls, keyboard navigation on web, visible focus, accessible labels, and non-color-only status indicators.
- Validate responsive behavior at narrow phone, tablet/shop-floor, and desktop widths. Do not let dense tables become unusable on phones; provide a suitable mobile presentation.
- Keep forms consistent: field labels, required markers, units, examples where useful, inline errors, and confirmation for irreversible workflow actions.
- Prefer restrained, consistent visual hierarchy over decorative effects. Do not invent customer branding, quality symbols, or standards-derived colors.

## Before completion

- Compare the screen against its requirement IDs and acceptance criteria.
- Inspect the actual rendered interface at relevant viewport sizes when a browser/device preview is available. Report what was and was not inspected.
- Confirm FR/EN text fits, long names do not break layouts, and keyboard/touch operation remains usable.
- Mention any remaining design or accessibility gaps explicitly.
