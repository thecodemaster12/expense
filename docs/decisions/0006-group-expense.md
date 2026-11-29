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

## Discounts (2026-11-29)

A shop discount is typed once on the group form and split over the items by price on save (whole taka, leftovers to the biggest items, each item keeps at least ৳1). Items are stored at what was paid, so category totals and balances match the money that left the account. The discount itself is not stored; editing the group shows the paid prices. No income entry is used, since that would inflate income and savings.
