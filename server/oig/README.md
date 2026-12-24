# Island grid solver

The Python package and tests came from [MSM OIG](https://github.com/MysticFuego/MSM-OIG/tree/048d337cf43a7a1d1cc65269de5f3c37f3b0efd0). The website builds and runs from this checkout alone. Run server/start-solver.cmd on Windows or use docker compose up -d --build at the repository root.

Run python -B server/check_grids.py with Node and the server requirements installed. For the optimizer tests run python -B -m unittest from server/oig.

## Island data

islands.json maps the tracker labels to fixed CSV grids. A dot is available and a hash is blocked. The offline copy in msm/grid-data.js must match the server. The check script compares every tile. Keep the script version in msm/index.html current after edits.

Compared tile coordinates from [MSM Grid Planner](https://msm.kole.work/) with the [Island Grid Planning diagrams](https://mysingingmonsters.fandom.com/wiki/Island_Grid_Planning) and [Wublin Island Grid Planning](https://mysingingmonsters.fandom.com/wiki/Wublin_Island_Grid_Planning). The comparison allowed rotation, reflection and translation. Original, Dotless and Haven keep the legacy rotated frame. Other grids use the diagram frame. The solver and preview restrict the symmetry search to the vertical axis in that frame.

Standard, Fire, Psychic and Mirror Magical grids reserve the castle and include both 4x4 side platforms as placeable tiles. The solver places every selected building, including the first nursery and breeding structure. Gold reserves only its castle. The two small standard platforms were shifted to match both sources. The Haven and Psychic footprints agree after accounting for reserved pads. Plasma, Mech, Shadow and Nexus agreed tile for tile.

### Additional overlay checks

- [Composer Island grid overlay](https://mysingingmonsters.fandom.com/wiki/File:Composer_Island_grid.jpg) matches the diagram section by section after excluding the castle platform. Its main board contains 387 tiles and its nine detached sections contain 148. These 535 placeable tiles match the annotated map despite the guide listing 553.
- [Paironormal Carnival annotated grid](https://mysingingmonsters.fandom.com/wiki/File:Paironormal_Carnival_Grid_(Annotated).png) agrees with the planner on all 606 positions after excluding the fixed 7x7 square. This checks the board before movable structures on both sides. The guide lists 602.

### In-game screenshot checks

- Mirror Light, Mirror Psychic, Mirror Faerie, Mirror Bone and Oasis match the game's Show Grid view. Both 4x4 side platforms are included. The detached 2x2 platforms sit where the CSVs put them.
- Wublin has the planner's two extra tiles, one at the outer tip of each side podium. That gives 499 tiles. The wiki's 462 counts the main board and both side podiums but not the middle podium. Its two unusable squares are those tips, which fit only 1x1 items.
- Screenshot 7 is [Celestial Island](https://mysingingmonsters.fandom.com/wiki/File:Celestial_Island_Empty.png). The arch has rows of 9, 9, 9, 4, 4 and 2 cells. This matches the planner including all nine previously disputed positions. With the 527-tile main board the total is 564.
- On 2026-12-22, after the 4x4 platforms were restored, the same ten screenshots were rechecked at full resolution. A lattice was fitted to each Show Grid view and every CSV outline was overlaid on it. Mirror Light, Mirror Psychic, Mirror Faerie, Mirror Bone, Oasis, Colossingum, Tribal and the floors of Wublin and Celestial follow the drawn grid edge to edge. No drawn tile lies outside a mask. Raised sections appear shifted upward on screen. Once that shift is fitted, the Celestial arch has all 37 tiles, and the Tribal ponds and mushroom tops are 3x3, 2x2, 1 and 1. The four Mirror screenshots fit in the same orientation as the other diagram-frame grids. They therefore show Mirror islands, not their regular counterparts.
- Both [Titans Eco layouts](https://titans-eco.com/guide/crystal-islet) show the same 422 Crystal positions. Removing the 4x4 Dish-Harmonizer and two egg cups gives 404, including the tile at zero-based (17, 3). These agree with MSM Grid Planner. The screenshot alone obscures this tile.

### Front rim and arena checks

- The [Tribal Island overlay](https://mysingingmonsters.fandom.com/wiki/File:Tribal_Island_grid.jpg) and the player's Show Grid screenshot both end in three front-row diamonds. The extra square at zero-based (23, 19) in the blank diagram is absent. The 382-tile board excludes the occupied tree top, which the player confirmed is unavailable.
- Screenshot 9 matches [The Colossingum](https://mysingingmonsters.fandom.com/wiki/File:The_Colossingum_Empty.png). Its visible outline agrees with the [planner](https://msm.kole.work/) board. The [published 776 tiles](https://mysingingmonsters.fandom.com/wiki/Island_Grid_Planning) reconcile with the 728-tile board plus three occupied 4x4 building pads. The planner supplies positions obscured by monsters. This is a cross-check of the outline and total, not an independent observation of every tile.

## Production

The [Monster Resource Generation Tables](https://mysingingmonsters.fandom.com/wiki/Monster_Resource_Generation_Tables) supply level 20 rates and storage. For equal rates, beds and footprints, prefer the larger capacity. Coins and shards support scheduled collections. Divide capacity by the interval in minutes or hours respectively and use the lower of that result and the production rate. The alternatives in grid-data.js include slower monsters that can outperform faster ones between collections. Mirror islands use their base island's alternatives. The [Mythical Island roster](https://mysingingmonsters.fandom.com/wiki/Mythical_Island) and generation table both list two beds for Epic Cataliszt.

The snapshot uses the tracker island roster and individual monster Statistics tables on the [My Singing Monsters Wiki](https://mysingingmonsters.fandom.com/wiki/Monsters). Community text and diagrams are credited to wiki contributors under [CC BY-SA](https://www.fandom.com/licensing). Derived grids and statistics are adapted for this planner.

For standard rates take the level 20 maximum happiness column for the relevant currency. Keep one representative per footprint and bed cost, discarding options matched or exceeded in rate by a smaller or cheaper option with no other disadvantage. Add limited [Dipsters](https://mysingingmonsters.fandom.com/wiki/Dipsters) separately. The tracker subtracts required copies from each maximum. This shortlist excludes incomplete tables and does not simulate irregular collections, cost or availability events. Max income reserves structures alone. My collection uses owned slots on that island. Full collection uses every applicable slot. Required monsters are grouped by footprint for packing. Their fixed production is excluded from the reported extra income. Castle tiers default to the highest upgrade and are shared with Overview. The planner subtracts required beds from the selected tier and limits extras to the remainder. See the [castle tables](https://mysingingmonsters.fandom.com/wiki/Castle). The tracker runs without a deadline until completion or manual cancellation.

For Wublin Island, multiply the observed [diamond probability](https://mysingingmonsters.fandom.com/wiki/Wublins#Currency_Type_Distribution) by the [reward for the size and rarity](https://mysingingmonsters.fandom.com/wiki/Wublins#Currency_Rates). The result estimates diamonds per collection, independent of how often the player collects. The December 2026 shortlist uses rows with at least 100 observations, excludes Epic rows with insufficient data, and caps each Rare at three. For example, Rare Tympa yields an estimated 0.0761 × 3 = 0.2283 diamonds per collection. These are sample estimates and the planner does not model polarity-dependent collection times.

Paironormal Minor has nonlinear group odds, so it uses space planning. Non-production islands use fill mode. An optimizer proof applies only to the submitted pieces, mask and constraints.
