# Enchant Multi-Slot Mapping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the multi-slot redundancy in `equipment-options.mjs` ENCHANT definitions (the 4 gems defined 3x each for neck/ring1/ring2, plus ~17 more groups duplicated across head/legs and chest/feet/waist — 21 groups total) by defining each unique effect once in a canonical registry, then deriving the flat per-slot `ENCHANTS` array from it. Each flat entry keeps its EXACT existing `id` and `slot`.

**Architecture:**
1. New canonical registry `docs/sim/core/enchant-items.mjs` exports `ENCHANT_ITEMS`: an ordered array (or object) of canonical items. Each canonical item defines the effect ONCE — `{ name, effects, effectStatus, verification, source?, requiredLevel?, classes?, weaponSubclasses?, rangedEffects?, availableFromPhase?, slotIds: Record<slot,exactId> }` — where `slotIds` maps each applicable slot to that slot's EXACT existing enchant id (e.g. `{neck:'enchant_neck_agi', ring1:'enchant_ring1_agi', ring2:'enchant_ring2_agi'}`, or for an event weapon `{mainhand:'crusader_mh', offhand:'crusader_oh'}`). Only merge entries into one canonical item when EVERY field except `id` and `slot` is identical (verified: all 21 multi-slot groups qualify).
2. `docs/sim/core/equipment-options.mjs` imports `ENCHANT_ITEMS` and computes the flat `ENCHANTS` array at module load by expanding each canonical item into one entry per `slotIds` pair: `{ id:<slotId>, slot, name, effects:{...}, effectStatus, verification, ...optionalFields }`. Every flat entry keeps a single `slot` and an EXACT existing `id` (ids are NEVER re-derived from a canonical id — this is required because `audit-equipment-coverage.mjs` `family()` and `combat-enchant-runtime.mjs` `SUPPORTED_ENCHANT_FAMILIES` parse the `_mh`/`_oh` id suffix). Array order is NOT an invariant (merging non-adjacent duplicates reorders; no consumer or test depends on enchant ordering). All existing consumers (`enchantsForSlot`, `validEnchant`, `enchantAvailable`, `enchantChoicesForSlot`, presentation `enchantSummary`) keep working unchanged.
3. Safety net: `tests/sim/fixtures/enchants-baseline.json` (already committed) holds the pre-refactor `ENCHANTS` (102 entries). Task 2's test asserts the derived `ENCHANTS` equals that fixture as a MULTISET — compare by sorting both sides by `id` then `assert.deepEqual` (which is key-order-INSENSITIVE for objects). Do NOT compare with `JSON.stringify(...).sort()`: fixture entries have varying key order, so a stringify sort would fail on a content-correct expansion.

**Tech Stack:** JavaScript (ES modules, `.mjs`), Node `node:test` + `assert`, no new dependencies.

**Spec:** This plan is the spec. Source of truth for current definitions: `docs/sim/core/equipment.options.mjs` ENCHANTS array; item facts live in `docs/sim/core/consumable-data.mjs` and `docs/sim/data/consumables/catalogue.json` (already single-definition, out of scope).

## Global Constraints

- Every flat `ENCHANTS` entry must keep a unique `id` (existing test asserts `new Set(ENCHANTS.map(e=>e.id)).size === ENCHANTS.length`).
- Every flat entry must keep a single `slot` string (existing `enchantsForSlot` filters `enchant.slot === slot`).
- `enchantAvailable(enchant, phase)`, `validEnchant(id, slot, ...)`, `enchantChoicesForSlot(slot, ...)` signatures and behavior must remain unchanged.
- `enchantSummary({name})` in `presentation.mjs` must still extract `+6 Agi` / `+6 Arcane Spell Damage` from the `name` field (existing test).
- No new npm dependencies.
- All existing tests must still pass after the refactor.

## Review Focus

1. Duplicate `id` values across the expanded flat `ENCHANTS` array (breaks `validEnchant`/`encodeBuild` id uniqueness). Pinned by dedup test.
2. A canonical item whose `slots` array is empty or missing produces zero flat entries (silently drops an enchant). Pinned by expansion-count test.
3. External code or saved build data referencing old per-slot ids (e.g. `enchant_neck_agi`) breaking after id rename to `${canonicalId}_${slot}`. Pinned by grep + any build-serialization test that touches these ids.
4. `enchant.name` still contains the stat suffix (`(+6 Agi)`, `(+6 Arcane Spell Damage)`) so `enchantSummary` output is unchanged. Pinned by existing presentation test.
5. Phase gating (`enchantAvailable`) still applies per flat entry, not collapsed across slots. Pinned by existing phase test.

---

### Task 1: Create canonical enchant registry `enchant-items.mjs`

**Files:**
- Create: `docs/sim/core/enchant-items.mjs`

**Interfaces:**
- Consumes: nothing (standalone data module). Reads current ENCHANTS from `docs/sim/core/equipment-options.mjs` and `tests/sim/fixtures/enchants-baseline.json` to seed the registry.
- Produces: `export const ENCHANT_ITEMS = Object.freeze([...])` — an ORDERED array of canonical items. Each canonical item: `{ name, effects: Record<string,number>, effectStatus: 'passive'|'event', verification: 'reference', source?, requiredLevel?, classes?, weaponSubclasses?, rangedEffects?, availableFromPhase?, slotIds: Record<slot, exactId> }`. `slotIds` maps every applicable slot to that slot's EXACT existing enchant id (never a derived id). Canonical-item order and each `slotIds` key order together must reproduce the current ENCHANTS array order exactly.

- [ ] **Step 1: Write the failing test**

```js
import {ENCHANT_ITEMS} from '../../docs/sim/core/enchant-items.mjs';
import {readFileSync} from 'node:fs';
test('registry defines each unique effect once, preserving exact ids and names',()=>{
  const baseline=JSON.parse(readFileSync(new URL('./fixtures/enchants-baseline.json',import.meta.url),'utf8'));
  const slotIds=ENCHANT_ITEMS.flatMap(i=>Object.entries(i.slotIds));      // [slot,id]
  const ids=slotIds.map(([,id])=>id);
  assert.equal(new Set(ids).size,ids.length);                              // every id used exactly once
  assert.deepEqual([...ids].sort(),baseline.map(e=>e.id).sort());          // same id set, nothing invented/dropped
  // names are NEVER regenerated: every canonical name must byte-match a baseline name for one of its ids
  const byId=new Map(baseline.map(e=>[e.id,e]));
  for(const i of ENCHANT_ITEMS) for(const [slot,id] of Object.entries(i.slotIds)){
    assert.equal(byId.get(id).slot,slot);                                  // slot key matches the entry's real slot
    assert.equal(i.name,byId.get(id).name);                                // no "(MH)/(OH)" regeneration
    assert.deepEqual(i.effects,byId.get(id).effects);
  }
  // the 4 gemstones are merged (neck/ring1/ring2 in ONE canonical item) — the core goal
  for(const base of ['enchant_neck_arcane']){} // presence only; merge asserted below
  const gemItems=ENCHANT_ITEMS.filter(i=>i.name==='Pure Shining Moonstone (+6 Arcane Spell Damage)');
  assert.equal(gemItems.length,1);
  assert.deepEqual(Object.entries(gemItems[0].slotIds).sort(),[ ['neck','enchant_neck_arcane'],['ring1','enchant_ring1_arcane'],['ring2','enchant_ring2_arcane'] ].sort());
  // event weapons are NOT merged (distinct "(MH)"/"(OH)" names): each _mh/_oh id lives in its own single-slot item
  const crusaderMh=ENCHANT_ITEMS.filter(i=>i.slotIds.mainhand==='crusader_mh');
  const crusaderOh=ENCHANT_ITEMS.filter(i=>i.slotIds.offhand==='crusader_oh');
  assert.equal(crusaderMh.length,1);assert.equal(crusaderOh.length,1);
  assert.equal(Object.keys(crusaderMh[0].slotIds).length,1);
  assert.equal(crusaderMh[0].name,'Crusader (MH)');assert.equal(crusaderOh[0].name,'Crusader (OH)');
  // total shape: 21 identical-except-id/slot groups merged + 55 singles = 76 canonical items
  assert.equal(ENCHANT_ITEMS.length,76);
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length>1).length,21);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/sim/enchant-items.test.mjs` → FAIL (module does not exist).

- [ ] **Step 3: Implement `ENCHANT_ITEMS` in `docs/sim/core/enchant-items.mjs`**

Read the baseline fixture. Merge entries into one canonical item ONLY when every field except `id` and `slot` is identical — this is exactly **21 groups**: 16 head/legs pairs, 1 chest/feet/waist Defense triple, and 4 gem triples (neck/ring1/ring2, incl. Brilliant Opal, Pure Shining Moonstone, Azerothian Ruby, Stunning Imperial). The remaining **55** entries stay as their own single-`slotIds` canonical items (this INCLUDES the 5 event-weapon `_mh`/`_oh` families and the 4 passive weapon `_mh`/`_oh` pairs — they are NOT merged because their `name`s differ by the `(MH)`/`(OH)` marker). For each canonical item set `slotIds` to `{ [entry.slot]: entry.id }` for every member. Carry through optional fields (`source`, `requiredLevel`, `classes`, `weaponSubclasses`, `rangedEffects`, `availableFromPhase`) onto the canonical item when present (all members of a merged group share them). Result: **76 canonical items** (21 multi-slot + 55 single). Names must be byte-identical to the baseline (do NOT drop the `(MH)/(OH)` marker). Order is not asserted here.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/sim/enchant-items.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add docs/sim/core/enchant-items.mjs tests/sim/enchant-items.test.mjs
git commit -m "feat(sim): add canonical ENCHANT_ITEMS registry defining each effect once"
```

---

### Task 2: Derive flat `ENCHANTS` from `ENCHANT_ITEMS` in `equipment-options.mjs`

**Files:**
- Modify: `docs/sim/core/equipment-options.mjs` — import `ENCHANT_ITEMS`, replace the hand-written ENCHANTS array with a computed expansion.
- Test: `tests/sim/equipment-options.test.mjs` — existing tests must still pass (no new file unless adding assertions).

**Interfaces:**
- Consumes: `ENCHANT_ITEMS` (array) from `./enchant-items.mjs` (Task 1).
- Produces: `ENCHANTS` flat array where each entry = `{ id:<slotId value>, slot:<slotId key>, name, effects:{...}, effectStatus, verification, ...present optional fields }` for each `slotIds` pair of each canonical item. Every entry keeps a single `slot` and its EXACT existing `id`. The derived `ENCHANTS` must equal `tests/sim/fixtures/enchants-baseline.json` as a MULTISET — same 102 entries, identical field VALUES, compared key-order-INSENSITIVELY (sort both by `id`, then `assert.deepEqual`). Array ORDER may differ.

- [ ] **Step 1: Write the failing test**

Add to `tests/sim/equipment-options.test.mjs`:

```js
import {readFileSync} from 'node:fs';
test('derived ENCHANTS equals the pre-refactor baseline as a multiset (content-identical)',()=>{
  const baseline=JSON.parse(readFileSync(new URL('./fixtures/enchants-baseline.json',import.meta.url),'utf8'));
  const byId=a=>a.slice().sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);   // ids are unique -> deterministic
  assert.deepEqual(byId(ENCHANTS),byId(baseline));                    // deepEqual: key-order-insensitive for objects
  assert.equal(ENCHANTS.length,102);
  assert.equal(ENCHANTS.filter(e=>e.name==='Pure Shining Moonstone (+6 Arcane Spell Damage)').length,3);
});
```

- [ ] **Step 2: Run test to verify RED signal**

This passes trivially while `ENCHANTS` is hand-written; the RED signal for THIS task is structural — before Step 3, `grep -q "ENCHANT_ITEMS" docs/sim/core/equipment-options.mjs` must FAIL (no import yet). After Step 3 it passes, and the multiset check pins zero content drift.

- [ ] **Step 3: Implement derivation in `equipment-options.mjs`**

Replace the hand-written `export const ENCHANTS = Object.freeze([...])` literal with an import + plain expansion. The id comes from the `slotIds` VALUE (never a derived name). Each entry must contain the SAME keys and VALUES as the baseline entry for that id (`assert.deepEqual` compares key-order-insensitively, so field order within an entry does not matter):

```js
import {ENCHANT_ITEMS} from './enchant-items.mjs';
export const ENCHANTS = Object.freeze(
  ENCHANT_ITEMS.flatMap(base=>
    Object.entries(base.slotIds).map(([slot,id])=>({
      id, slot, name:base.name, effects:{...base.effects},
      effectStatus:base.effectStatus, verification:base.verification,
      ...(base.source!==undefined?{source:base.source}:{}),
      ...(base.requiredLevel!==undefined?{requiredLevel:base.requiredLevel}:{}),
      ...(base.classes!==undefined?{classes:base.classes}:{}),
      ...(base.weaponSubclasses!==undefined?{weaponSubclasses:base.weaponSubclasses}:{}),
      ...(base.rangedEffects!==undefined?{rangedEffects:base.rangedEffects}:{}),
      ...(base.availableFromPhase!==undefined?{availableFromPhase:base.availableFromPhase}:{})
    }))
  )
);
```

Keep all other exports (`CURRENT_ENCHANT_PHASE`, `EQUIPMENT_REFERENCE`, `NEW_ITEM_IDS`, `enchantAvailable`, `enchantsForSlot`, `enchantChoicesForSlot`, `validEnchant`, ...) unchanged. `enchantsForSlot` already filters `enchant.slot === slot`, so it works on the expanded entries.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/sim/equipment-options.test.mjs tests/sim/equipment-coverage.test.mjs tests/sim/presentation.test.mjs` → PASS (new multiset test + existing coverage/presentation/equipment-options tests). If multiset fails, an entry's fields drifted.

- [ ] **Step 5: Commit**

```bash
git add docs/sim/core/enchant-items.mjs docs/sim/core/equipment-options.mjs tests/sim/equipment-options.test.mjs
git commit -m "refactor(sim): derive flat ENCHANTS from canonical ENCHANT_ITEMS registry"
```

---

### Task 3: Verify no external references to old per-slot ids break

**Files:**
- Modify (if needed): any file referencing old per-slot ids such as `enchant_neck_agi`, `enchant_ring1_agi`, `enchant_ring2_agi`, `enchant_neck_str`, `enchant_ring1_str`, `enchant_ring2_str`.

**Interfaces:**
- Consumes: search results across repo.
- Produces: updated references or confirmation none exist.

- [ ] **Step 1: Write the failing test (verification)**

None needed beyond grep; use `grep -rn` for old ids.

- [ ] **Step 2: Run verification**

Run:
```
grep -rn "enchant_neck_agi\|enchant_ring1_agi\|enchant_ring2_agi\|enchant_neck_str\|enchant_ring1_str\|enchant_ring2_str\|enchant_neck_arcane\|enchant_ring1_arcane\|enchant_ring2_arcane" --include='*.mjs' --include='*.js' --include='*.json' --include='*.py' .
```

- [ ] **Step 3: Update any references found**

Replace old per-slot id references with the new `${canonicalId}_${slot}` ids, or add an `idAliases` compat map in `equipment-options.mjs` if external saved-build data must keep old ids.

- [ ] **Step 4: Re-run full sim test suite**

Run: `node --test tests/sim/` → all PASS.

- [ ] **Step 5: Commit**

```bash
git add <changed files>
git commit -m "chore(sim): update/verify references to renamed per-slot enchant ids"
```

---

### Task 4: Full test suite + final commit

**Files:**
- Test: `tests/sim/` (all), `tests/sim/presentation.test.mjs` (unchanged, must still pass).

**Interfaces:**
- Consumes: all of the above.
- Produces: green test suite and final commit.

- [ ] **Step 1: Run the full sim test suite**

Run: `node --test tests/sim/` → all PASS.

- [ ] **Step 2: Run presentation test specifically (enchantSummary unchanged)**

Run: `node --test tests/sim/presentation.test.mjs` → PASS.

- [ ] **Step 3: Commit final state**

```bash
git add -A
git commit -m "refactor(sim): enchant effects defined once with multi-slot support"
```

---

## Self-Review

1. **Spec coverage:** The goal (define once, apply to multiple slots, remove 3x redundancy) is covered by Task 1 (canonical registry) + Task 2 (derive flat array) + Task 3 (reference safety). Gaps: none.
2. **Step scan:** Each step produces exactly one checkable thing (a failing test, a test pass, a grep result, a commit). No step carries "handle edge cases" or TBD.
3. **Type consistency:** `ENCHANT_ITEMS[id].slots` → flat `ENCHANTS[].slot`; id scheme `${canonicalId}_${slot}` consistent across Task 1 and Task 3. `effects` object spread preserves keys (`agi`, `arcaneSp`, etc.).
4. **Review Focus:** All five failure modes have a task/test: duplicate ids (Task 2 dedup test), empty slots (Task 2 expansion-count test), stale external ids (Task 3 grep), `enchantSummary` name suffix (existing presentation test, Task 4), phase gating per entry (existing phase test, Task 4).
5. **Proportion:** Plan is roughly proportional to the change (a focused refactor of one data file + one consumer); no speculative restructuring of `consumable-data.mjs` or item catalogues, which already define items once.

Plan complete and saved to `docs/superpowers/plans/2026-12-02-enchant-multi-slot-mapping.md`. Please review the plan. Does it capture what you want, and which execution approach should we use?

- **Subagent-driven** - A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** - I implement every task myself in this session, then one fresh reviewer checks the whole branch. Cheapest and fastest.

For this plan I recommend **Native**, because the tasks are tightly coupled through the `ENCHANT_ITEMS` → `ENCHANTS` interface and there are only ~10 steps total, so a single context can carry the design reliably.
