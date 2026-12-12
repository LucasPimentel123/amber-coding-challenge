# Amber Coding Challenge Roadmap

The first complete demo takes a buyer from a supplier spreadsheet to an issued purchase order.
Follow the issues below in delivery order. GitHub tracks their status and acceptance criteria.

## V1 · [Brands & Product Catalog](https://github.com/LucasPimentel123/amber-coding-challenge/milestone/1) · Complete

Switch brands and browse the active brand’s catalog. Keep brand data isolated through every step below.

## V2 · [Quotation Import & Matching](https://github.com/LucasPimentel123/amber-coding-challenge/milestone/2) · P0

1. [Evaluate extraction](https://github.com/LucasPimentel123/amber-coding-challenge/issues/27) with a real model on all four samples and one unfamiliar layout. Use the observed latency to guide upload handling.
2. [Store and retrieve quotations](https://github.com/LucasPimentel123/amber-coding-challenge/issues/24), then [upload and list them](https://github.com/LucasPimentel123/amber-coding-challenge/issues/25) and [inspect scenarios and discrepancies](https://github.com/LucasPimentel123/amber-coding-challenge/issues/26).
3. [Match SKUs](https://github.com/LucasPimentel123/amber-coding-challenge/issues/35) and [resolve problems and confirm the basket](https://github.com/LucasPimentel123/amber-coding-challenge/issues/36).

**Show the buyer** uploading a quotation, choosing a scenario, correcting a typo and confirming the basket.

## V3 · [AI Negotiation & Recommendation](https://github.com/LucasPimentel123/amber-coding-challenge/milestone/4) · P0

1. [Persist the negotiation and supplier profiles](https://github.com/LucasPimentel123/amber-coding-challenge/issues/37) and [run the agents](https://github.com/LucasPimentel123/amber-coding-challenge/issues/38) with the buyer’s free-text instructions.
2. [Apply Supplier 2’s 60% capacity limit](https://github.com/LucasPimentel123/amber-coding-challenge/issues/39) once after round one. Preserve the first offers and adapt the second round.
3. [Compare offers and explain the recommendation](https://github.com/LucasPimentel123/amber-coding-challenge/issues/40) and [show the negotiation](https://github.com/LucasPimentel123/amber-coding-challenge/issues/41).

**Show how the agents adapt** in English and explain the trade-offs in cost, quality, lead time and payment
terms. Assume one supplier must fulfill the whole order. Explain when none qualify.

## V4 · [Purchase Orders](https://github.com/LucasPimentel123/amber-coding-challenge/milestone/6) · P0

1. [Issue a PO transactionally](https://github.com/LucasPimentel123/amber-coding-challenge/issues/42) from the current eligible winner.
2. [Preview and confirm the purchase](https://github.com/LucasPimentel123/amber-coding-challenge/issues/43), then [list and inspect orders](https://github.com/LucasPimentel123/amber-coding-challenge/issues/44).

**Demonstrate that a double click issues exactly one PO** with its agreed terms, status and originating negotiation.
A stale or invalidated offer cannot be issued.

## V5 · [Refinement & Delivery](https://github.com/LucasPimentel123/amber-coding-challenge/milestone/8)

**Before delivery (P0)** run the full journey on the four samples and a new layout. Fix blockers, verify
the Docker and model setup instructions from a clean checkout, and record a roughly 10-minute UI and code walkthrough.

**If time permits (P1)** refine the review experience, visual feedback, secondary tests and documentation.

## [Production Improvements](https://github.com/LucasPimentel123/amber-coding-challenge/milestone/9) · P2

Leave production infrastructure and integrations in the backlog until a concrete use case warrants them.
