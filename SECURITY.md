# Security Policy

## Supported versions

Pre-1.0 (`0.0.x`) — best-effort fixes on `main` / mirror tree only. No LTS yet.

## Reporting a vulnerability

**Report path: TBD** (maintainer mailbox / private advisory URL not published yet).

Until a public channel exists:

1. Prefer a **private** maintainer contact (do not open a public GitHub issue for exploits).
2. Include: affected package (`@heatiris/*`), version/commit, repro steps, impact (esp. any L3/L4 or secret leakage).
3. Allow reasonable time before disclosure.

## Scope notes

- Local Cozo/store path traversal, unsafe ingest deserialization, sync filter bypass (L3/L4 egress) are in scope.
- Commercial host product private surfaces are **out of scope** for this HeatIris tree.
- Do not upload real PII/financial dumps as PoC fixtures — synthesize redacted toys (see `examples/toy-events.ndjson`).
