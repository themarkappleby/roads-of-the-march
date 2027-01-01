# Roads of the March — The Frontier Barony (1412)
### A Print-and-Play Medieval Map-Drawing Roll & Write

A simultaneous 20–25 minute historical frontier adventure inspired by classic Postmark Print-and-Play games (*Waypoints*, *Voyages*, and *A Wayfarer's Tale*). Chart your route across the River Tarn Valley over up to **5 Days** (15 turns) in a zero-math **race to complete any 3 of 5 Deeds**—using a two-phase **`3d6` Direction, Distance & Grow → `1d6` Fate** straight-line movement system, a numbered 3×6 Grow grid, `±1` herbal Tonics, town haggling, bandit parley, and a single double-sided d66 reference sheet containing 36 Road Events and 36 Town Quests.

- **Players:** 1–99 (Simultaneous)
- **Playtime:** 20–25 minutes
- **Components:** 1 Printed Map Sheet + 1 Pen/Pencil per Player, 1 Shared Double-Sided **d66 Events & Quests Reference Sheet**, and **3 Standard Six-Sided Dice (`3d6`)**
- **Play Online (GitHub Pages):** https://themarkappleby.github.io/roads-of-the-march/ (auto-deployed from `main` via `.github/workflows/pages.yml`)

## Print-Ready Files (US Letter · 100% Actual Size)

| File | Description |
| :--- | :--- |
| [Roads-of-the-March-Player-Sheet.pdf](Roads-of-the-March-Player-Sheet.pdf) | **1-Page US Letter Landscape (11 × 8.5 in)** full-color parchment map of the River Tarn Valley, 4 Starting Origins, numbered 3×6 Grow grid, Supplies & Trade Goods, and 3-of-5 Deeds tracker. |
| [Roads-of-the-March-Player-Sheet-LowInk.pdf](Roads-of-the-March-Player-Sheet-LowInk.pdf) | **Low-Ink / Black-and-White** print-friendly edition of the 1-page Player Sheet (pure white background for home laser printers). |
| [Roads-of-the-March-Reference-d66.pdf](Roads-of-the-March-Reference-d66.pdf) | **2-Page (Single Double-Sided) US Letter Landscape (11 × 8.5 in)** full-color shared table reference: **Side A** = 36 illustrated Frontier Road Events (`11–66`), **Side B** = 36 illustrated Frontier Town Quests (`11–66`). |
| [Roads-of-the-March-Reference-d66-LowInk.pdf](Roads-of-the-March-Reference-d66-LowInk.pdf) | **Low-Ink / Black-and-White** print-friendly edition of the double-sided d66 Reference Sheet. |
| [Roads-of-the-March-Rulebook.pdf](Roads-of-the-March-Rulebook.pdf) | **4-Page US Letter Portrait (8.5 × 11 in)** official rulebook with full rules and a worked example turn (pure white background). |
| [RULEBOOK.md](RULEBOOK.md) | Complete Markdown rules text. |
| [src/player-sheet.html](src/player-sheet.html), [src/reference-sheet.html](src/reference-sheet.html) & [src/rulebook.html](src/rulebook.html) | Editable HTML/CSS/SVG sources and artwork in `src/assets/`. |

## Regenerating the PDFs (macOS)

```bash
swift scripts/render-pdf.swift src/player-sheet.html Roads-of-the-March-Player-Sheet.pdf landscape single
swift scripts/render-pdf.swift src/player-sheet.html Roads-of-the-March-Player-Sheet-LowInk.pdf landscape single lowink
swift scripts/render-pdf.swift src/reference-sheet.html Roads-of-the-March-Reference-d66.pdf landscape paged
swift scripts/render-pdf.swift src/reference-sheet.html Roads-of-the-March-Reference-d66-LowInk.pdf landscape paged lowink
swift scripts/render-pdf.swift src/rulebook.html Roads-of-the-March-Rulebook.pdf portrait paged
```
