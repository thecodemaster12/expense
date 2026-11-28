# 0006 — Group expense: items are normal expenses linked to a group

**Status:** accepted, 2026-11-28

## Context

One shop visit ("Shopno") often has many items in different categories. We want one collapsible row in the list, with the items inside, without breaking balances, summaries or category totals.

## Options

- **Parent entry with child line items** (amount on the parent, items in a side table): summaries by category would have to read the side table, and the balance formula would need special cases.
- **Items are normal expenses linked by `group_id`** to a small `transaction_groups` table (title only).

## Decision

The second option. Each item is an ordinary `expense` row with `group_id`; the group's total is a SQL `SUM`, never stored. All items share one date and one account; expenses only.

## Consequences

- Balance formula, summary math, category totals and filters stay unchanged.
- The list API adds group info so the client can collapse items under their group.
- Creating, editing and deleting a group run as one D1 batch, so a group is never half-saved.
