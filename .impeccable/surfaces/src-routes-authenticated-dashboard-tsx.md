---
version: 1
slug: "src-routes-authenticated-dashboard-tsx"
primary_target: "src/routes/_authenticated/dashboard.tsx"
related_targets: ["src/routes/_authenticated/journal.tsx","src/routes/_authenticated/calendar.tsx","src/routes/_authenticated/strategies.tsx","src/routes/_authenticated/settings.tsx","src/routes/_unauthenticated/sign-in.tsx","src/routes/_unauthenticated/sign-up.tsx","src/routes/profile.tsx","src/components/app-sidebar.tsx","src/components/bottom-nav.tsx"]
---

> Replaced by [DESIGN.md](../../DESIGN.md). Kept as a record. Do not follow it.

Scope: every JotTrade product route and shared interface element. Mode: Operate. Preserve authentication, trade data, calculations, imports, mutations, routing, and both themes.

## Direction contract

THESIS: JotTrade is a section drawing of a trader's decisions. Setup, execution, result, and lesson align on one shared datum. It refuses the category-default dashboard made from interchangeable metric cards.

OWN-WORLD: Vellum and blueprint canvases carry graphite structure, cobalt construction marks, survey orange actions, and narrow profit or loss annotations. Hairlines, measurement ticks, open grids, ledger rows, compact squared controls, and drafting numerals replace soft panels and decorative chrome.

STORY: The trader enters through today's work, records or imports a trade, selects evidence in the ledger, and sees the same selection traced through equity, calendar, strategy, and notes. Empty and error states point to a recovery action.

FIRST VIEWPORT: A slim project index occupies the left edge. A compact command line spans the top. The central daily section owns most of the frame, with the equity profile and pinned trade events at working scale. A persistent inspector occupies the right; the linked ledger anchors the lower field. “New trade” remains visible in the command line. On mobile, the section leads, the ledger follows, and the inspector becomes a bottom sheet. The signature interaction is a synchronized datum line that connects one selected trade across chart, ledger, calendar, and strategy evidence.

FORM: Architectural section drawings and field notebooks, seventh in the grounded list. Seed key 6cf8ba89. Code-first build.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
