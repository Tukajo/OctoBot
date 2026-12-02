# Enchant Multi-Slot Mapping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the 3x redundancy (neck / ring1 / ring2) in `equipment-options.mjs` ENCHANT definitions by defining each unique item effect once in a canonical registry with a `slots` array, then deriving the flat per-slot `ENCHANTS` array from it. Pure Shining Moonstone and Brilliant Opal Gemstone (and their siblings) go from three separate entries to one definition that applies to multiple slots.

**Architecture:**
1. New canonical registry `docs/sim/core/enchant-items.mjs` exports `ENCHANT_ITEMS`, keyed by canonical id. Each entry defines the effect once: `{ id, name, slots: string[], effects, effectStatus, verification, source? }`. Slots like `['neck','ring1','ring2']` replace three separate entries.
2. `docs/sim/core/equipment-options.mjs` imports `ENCHANT_ITEMS` and computes the flat `ENCHANTS` array at module load by expanding each canonical item into one entry per slot (`id: `${canonicalId}_${slot}``, single `slot`). All existing consumers (`enchantsForSlot`, `validEnchant`, `enchantAvailable`, `enchantChoicesForSlot`, presentation `enchantSummary`) keep working because every flat entry still has one `slot` and one unique `id`.
3. Existing tests continue to pass; new tests pin dedup (unique ids) and multi-slot expansion.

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
- Consumes: nothing (standalone data module).
- Produces: `export const ENCHANT_ITEMS = Object.freeze({...})` — object keyed by canonical id. Each value: `{ id, name, slots: string[], effects: Record<string,number>, effectStatus: 'passive'|'event', verification: 'reference', source?: string }`.

- [ ] **Step 1: Write the failing test**

```js
import {ENCHANT_ITEMS} from '../../docs/sim/core/enchant-items.mjs';
test('each unique enchant effect is defined exactly once',()=>{
  const effects=Object.values(ENCHANT_ITEMS).map(i=>JSON.stringify({name:i.name,effects:i.effects}));
  assert.equal(new Set(effects).size,effects.length);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/sim/enchant-items.test.mjs` → FAIL (module does not exist).

- [ ] **Step 3: Implement `ENCHANT_ITEMS` in `docs/sim/core/enchant-items.mjs`**

Define each unique gem/enchant effect once with a `slots` array. Seed it with the multi-slot gems currently triple-defined in `equipment-options.mjs`:
- Brilliant Opal Gemstone (+6 Agi): `{agi:6}`, slots `['neck','ring1','ring2']`
- Pure Shining Moonstone (+6 Arcane Spell Damage): `{arcaneSp:6}`, slots `['neck','ring1','ring2']`
- Azerothian Ruby Gemstone (+6 Str): `{str:6}`, slots `['neck','ring1','ring2']`
- Stunning Imperial Gemstone (+3 All Stats): `{str:3,agi:3,sta:3,int:3,spi:3}`, slots `['neck','ring1','ring2']`
Keep all other existing single-slot ENCHANTs (weapon, head, chest, etc.) as single-entry `slots: ['<slot>']` so nothing is lost.

Canonical id convention: reuse the existing base id without the slot suffix, e.g. `enchant_agi` for Brilliant Opal, `enchant_arcane` for Pure Shining Moonstone.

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
- Consumes: `ENCHANT_ITEMS` from `./enchant-items.mjs` (Task 1).
- Produces: `ENCHANTS` flat array where each entry = `{...base, id: `${base.id}_${slot}`, slot, name, effects, effectStatus, verification}` for each `slot` in `base.slots`. Every entry keeps a single `slot` and unique `id`.

- [ ] **Step 1: Write the failing test**

Add to `tests/sim/equipment-options.test.mjs`:

```js
test('multi-slot enchant expands to one flat entry per slot with unique ids',()=>{
  const arcane=ENCHANTS.filter(e=>e.name==='Pure Shining Moonstone (+6 Arcane Spell Damage)');
  assert.equal(arcane.length,3);
  assert.equal(new Set(arcane.map(e=>e.slot)).size,3);
  assert.ok(arcane.some(e=>e.slot==='neck'&&e.effects.arcaneSp===6));
  assert.ok(arcane.some(e=>e.slot==='ring1'&&e.effects.arcaneSp===6));
  assert.ok(arcane.some(e=>e.slot==='ring2'&&e.effects.arcaneSp===6));
  assert.equal(new Set(ENCHANTS.map(e=>e.id)).size,ENCHANTS.length);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/sim/equipment-options.test.mjs` → FAIL (flat array not yet derived; `arcane.length` !== 3 or ids not unique under new scheme).

- [ ] **Step 3: Implement derivation in `equipment-options.mjs`**

```js
import {ENCHANT_ITEMS} from './enchant-items.mjs';
export const ENCHANTS = Object.freeze(
  Object.values(ENCHANT_ITEMS).flatMap(base=>
    base.slots.map(slot=>({
      ...base,
      id:`${base.id}_${slot}`,
      slot,
      effects:{...base.effects}
    }))
  )
);
```
Keep all other exports (`CURRENT_ENCHANT_PHASE`, `EQUIPMENT_REFERENCE`, `NEW_ITEM_IDS`, `enchantAvailable`, `enchantsForSlot`, `enchantChoicesForSlot`, `validEnchant`, ...) unchanged. `enchantsForSlot` already filters `enchant.slot === slot`, so it works on the expanded entries.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/sim/equipment-options.test.mjs` → PASS (all existing tests + new dedup/expansion test).

- [ ] **Step 5: Commit**

```bash
git add docs/sim/core/equipment-options.mjs tests/sim/equipment-options.test.mjs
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
