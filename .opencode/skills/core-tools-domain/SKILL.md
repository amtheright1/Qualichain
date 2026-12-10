---
name: core-tools-domain
description: Implement or review QualiChain quality-domain behavior across APQP, FMEA, control plans, MSA, SPC, PPAP/FAI, and their traceability links.
---

# QualiChain Core Tools domain

## Required sources and scope

- Before a domain change, read the corresponding requirement IDs and the source precedence recorded in the repository's `AGENTS.md`, `README.md`, and `sources/` documentation. Consult the original cahier des charges when present.
- Cover the project's approved target scope, including M, S, and V2 requirements, in the final product. Deliver in increments without silently dropping requirements.
- Standards names in the cahier des charges identify reference material; they are not permission to reproduce protected content or evidence that an implementation is compliant.
- If a rule, table, threshold, formula, or form is not provided or approved by the quality-domain owner, ask for it or keep it configurable and label example values `DEMO — non normatives`.

## Canonical data and traceability

- A product/process characteristic has one stable identity and is referenced by APQP, FMEA, control plan, measurement/SPC, and PPAP. Do not create divergent copies per module.
- Preserve source links and revisions for process steps, FMEA controls, control-plan lines, instruments/MSA studies, measurements, alarms/reactions, and PPAP evidence.
- A change must show affected downstream records and propose updates. It must not silently rewrite an approved document or historical measurement.
- Every approved document revision is immutable. A correction creates a new draft revision and repeats the configured review/approval workflow.
- Store measurement facts as immutable raw events with value, unit, characteristic, plan revision, instrument, user/device, capture time, and sync provenance as applicable.

## Module relationships

- **APQP:** project, five phases, milestones, deliverables, gate decisions, and special characteristics CC/SC/KC with customer-specific symbols.
- **FMEA/AMDEC:** DFMEA/PFMEA, process structure and 4M work elements, functions/failure chains, prevention/detection controls, configured S/O/D profile, Action Priority, optional RPN, and tracked actions. Do not calculate a normative priority without the approved table/profile.
- **Control plan:** derive candidate lines from PFMEA prevention/detection controls; preserve source FMEA links. Each published line must satisfy required method, sample, frequency, reaction, phase, and instrument/MSA/calibration policy.
- **MSA:** instrument identity, resolution, calibration, study type/result and approved acceptability profile. An invalid/expired instrument cannot produce an official valid SPC record unless an explicitly configured, permitted, audited exception applies.
- **SPC:** preserve raw measurements and the exact versioned rules/parameters used for each server evaluation. Keep provisional offline evaluation distinct from the official server result. A signal creates an alert and traceable reaction; never auto-close without the configured authorized decision.
- **PPAP/FAI:** assemble the configured submission level and customer checklist from versioned evidence; show status, provenance, missing items, PSW/signature events, FAI records, sharing scope, and customer decision when those features are in scope.
- **V2 AI and training:** AI suggestions for modes/causes or summaries are proposals, require human review, and must be traceable. Quiz/training content is not a substitute for approved process instructions.

## Domain safety and precision

- Keep calculations deterministic, unit-aware, versioned, and independently reviewable. Record input range, precision, rounding convention, and profile/version where applicable.
- Distinguish control-chart signals from specification compliance and capability indices. Do not treat a Cpk/Ppk value alone as proof that a product is acceptable.
- Treat source data, operator-entered text, customer files, and AI suggestions as untrusted input; validate and authorize before persistence or publication.
- When ambiguity affects quality decisions, stop that rule implementation and ask the domain owner. Continue unrelated work using explicit reversible assumptions.
- Provide French and English labels as localized strings; preserve customer's official terminology and symbols from supplied references.
