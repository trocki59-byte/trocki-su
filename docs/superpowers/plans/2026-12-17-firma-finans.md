# Firma Finansı Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.
**Goal:** Add supplier, internal invoices and payment management to the tenant manager.
**Architecture:** Additive D1 migration; stock triggers enforce atomic posting. Reuse existing order collections as settlement source. Tenant admin routes only.
**Tech Stack:** Node 24, SQLite / D1, native JavaScript.
**Spec:** docs/superpowers/specs/2026-12-17-firma-finans.md

## Global Constraints
No mutation of existing records during migration. Charges in integer kuruş; sequential line discounts. No automatic bank feed or statutory invoicing.

## Review Focus
Cross-tenant ids, replay, insufficient stock, concurrent posting, existing order receipt deduplication.

- [ ] Add failing tenant HTTP tests for stock and accounting records in platform/scripts/platform.test.mjs.
- [ ] Add migration and finance routes; make tests pass.
- [ ] Add manager views; compile browser JS and run full tests.
- [ ] Verify checkout and production deployment path; never publish before tests pass.
