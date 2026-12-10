---
name: test-driven-development
description: Change QualiChain behavior safely by defining observable acceptance examples, implementing the smallest increment, and verifying relevant automated checks.
---

# Test-driven development for QualiChain

## When to use

Use for behavior changes in domain rules, API services, permissions, persistence, workflows, synchronization, calculations, and user flows. Do not add tests for a documentation-only edit unless requested.

## Workflow

1. Identify the requirement IDs, acceptance criteria, current behavior, and relevant existing tests.
2. Write the smallest failing test for the observable behavior before changing implementation. Include success, rejection, and boundary cases that matter to the requirement.
3. Run that focused test and confirm it fails for the expected reason. Do not treat an unrelated environment failure as the expected red result.
4. Implement the smallest production change that satisfies the behavior. Keep domain rules testable without UI or network dependencies where practical.
5. Run the focused test until it passes, then run the relevant package checks and broader suite available in the repository.
6. Refactor only while behavior remains covered; keep tests readable and tied to product requirements rather than private implementation details.
7. Summarize exact commands and outcomes. Never claim checks ran unless they did.

## QualiChain invariants to cover when relevant

- Tenant, site, project, and role permissions are enforced server-side; test that one tenant cannot read or mutate another tenant's records.
- Approved document revisions and raw measurement events are immutable; corrections create a new revision/event.
- Offline mutations have stable idempotency keys; retries do not duplicate data, and conflicts preserve the local payload with an explicit outcome.
- Characteristic identity remains stable as it is referenced from APQP, FMEA, control plan, SPC, and PPAP.
- A measurement using an invalid instrument or inapplicable plan is rejected or handled only through an explicitly authorized, audited exception.
- Workflow transitions, audit events, and notifications remain consistent if part of a transaction fails.
- For rules derived from AIAG, IATF, AS, RM, or EN references, use only validated reference datasets supplied by the project. Do not invent normative values to make a test pass. Mark unvalidated fixtures `DEMO — non normatives`.
- AI-generated suggestions remain proposals until an authorized human accepts them.

## Scope and reporting

Do not weaken, delete, or broadly snapshot tests just to obtain a green suite. Keep checks focused on the requirement and avoid unrelated refactors. If dependencies, test data, or a validated domain reference are missing, report the blocker and do not fabricate expected results.
