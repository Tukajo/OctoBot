// Guards for the canonical enchant registry: one canonical item per unique effect,
// every flat enchant id AND name preserved byte-exactly (no "(MH)/(OH)" regeneration).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ENCHANT_ITEMS} from '../../docs/sim/core/enchant-items.mjs';

const baseline=JSON.parse(readFileSync(new URL('./fixtures/enchants-baseline.json',import.meta.url),'utf8'));

test('registry defines each unique effect once, preserving exact ids and names',()=>{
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
  const gemItems=ENCHANT_ITEMS.filter(i=>i.name==='Pure Shining Moonstone (+6 Arcane Spell Damage)');
  assert.equal(gemItems.length,1);
  assert.deepEqual(Object.entries(gemItems[0].slotIds).sort(),[ ['neck','enchant_neck_arcane'],['ring1','enchant_ring1_arcane'],['ring2','enchant_ring2_arcane'] ].sort());
  // event weapons are NOT merged (distinct "(MH)"/"(OH)" names): each _mh/_oh id lives in its own single-slot item
  const crusaderMh=ENCHANT_ITEMS.filter(i=>i.slotIds.mainhand==='crusader_mh');
  const crusaderOh=ENCHANT_ITEMS.filter(i=>i.slotIds.offhand==='crusader_oh');
  assert.equal(crusaderMh.length,1);assert.equal(crusaderOh.length,1);
  assert.equal(Object.keys(crusaderMh[0].slotIds).length,1);
  assert.equal(crusaderMh[0].name,'Crusader (MH)');assert.equal(crusaderOh[0].name,'Crusader (OH)');
  // total shape: 22 identical-except-id/slot groups merged + 55 singles = 77 canonical items
  // (2 added 2026-12-02: enchant_hands_arcane_power single; Armor Kit pair chest+feet)
  assert.equal(ENCHANT_ITEMS.length,77);
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length>1).length,22);
});

test('registry is frozen and merges exactly the 22 identical-except-id/slot groups',()=>{
  assert.ok(Object.isFrozen(ENCHANT_ITEMS));
  for(const i of ENCHANT_ITEMS) assert.ok(Object.isFrozen(i)&&Object.isFrozen(i.slotIds));
  assert.equal(ENCHANT_ITEMS.length,77);                   // 104 baseline entries -> 77 canonical items
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length===1).length,55);
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length===2).length,17); // 16 head/legs pairs + Armor Kit (chest+feet)
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length===3).length,5);  // Defense + 4 gem triples
  assert.ok(ENCHANT_ITEMS.every(i=>Object.keys(i.slotIds).length<=3));                // nothing larger merged
  for(const i of ENCHANT_ITEMS){
    assert.ok(Object.isFrozen(i.effects)&&(!i.classes||Object.isFrozen(i.classes))&&(!i.weaponSubclasses||Object.isFrozen(i.weaponSubclasses))&&(!i.rangedEffects||Object.isFrozen(i.rangedEffects)));
    assert.ok(['passive','event'].includes(i.effectStatus));
    assert.ok(['reference','octowow-tooltip'].includes(i.verification));
  }
});

test('expanding canonical items reproduces every baseline entry field-for-field',()=>{
  const byId=new Map(baseline.map(e=>[e.id,e]));
  const seen=new Set();
  for(const item of ENCHANT_ITEMS){
    const{name,effects,effectStatus,verification,slotIds,...optional}=item;
    for(const[slot,id]of Object.entries(slotIds)){
      const flat={id,slot,name,effects,effectStatus,verification,...optional};
      const base=byId.get(id);
      assert.ok(base,`unknown id ${id}`);
      seen.add(id);
      assert.deepEqual(flat,base);                         // exact, byte-for-byte, names included
    }
  }
  assert.equal(seen.size,baseline.length);                 // every baseline entry reconstructed
});

test('canonical order is baseline first-appearance and slotIds follow baseline appearance order',()=>{
  const index=new Map(baseline.map((e,i)=>[e.id,i]));
  let previousFirst=-1;
  for(const item of ENCHANT_ITEMS){
    const members=Object.values(item.slotIds).map(id=>index.get(id));
    assert.ok(members.every((n,i)=>i===0||n>members[i-1]),`slotIds for ${item.name} are not in baseline order`);
    assert.ok(members[0]>previousFirst,`canonical item ${item.name} breaks baseline first-appearance order`);
    previousFirst=members[0];
  }
});
