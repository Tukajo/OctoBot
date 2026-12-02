// Guards for the canonical enchant registry: one canonical item per unique effect,
// every flat enchant id preserved byte-exactly in slotIds (family()/SUPPORTED_ENCHANT_FAMILIES parse _mh/_oh ids).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ENCHANT_ITEMS} from '../../docs/sim/core/enchant-items.mjs';

const baseline=JSON.parse(readFileSync(new URL('./fixtures/enchants-baseline.json',import.meta.url),'utf8'));

test('registry defines each unique effect once and its slotIds reproduce the baseline id set',()=>{
  const ids=ENCHANT_ITEMS.flatMap(i=>Object.values(i.slotIds));
  assert.equal(new Set(ids).size,ids.length);              // every id used once
  assert.deepEqual([...ids].sort(),baseline.map(e=>e.id).sort()); // same id set, nothing invented/dropped
  for(const i of ENCHANT_ITEMS) assert.ok(Object.keys(i.slotIds).length>=1);
  // an event weapon keeps exact _mh/_oh ids (family() + SUPPORTED_ENCHANT_FAMILIES depend on them)
  const crusader=ENCHANT_ITEMS.find(i=>i.slotIds.mainhand==='crusader_mh'||i.slotIds.offhand==='crusader_oh');
  assert.deepEqual({mainhand:crusader.slotIds.mainhand,offhand:crusader.slotIds.offhand},{mainhand:'crusader_mh',offhand:'crusader_oh'});
});

test('registry is frozen and merges exactly the 21 verified multi-slot groups',()=>{
  assert.ok(Object.isFrozen(ENCHANT_ITEMS));
  for(const i of ENCHANT_ITEMS) assert.ok(Object.isFrozen(i)&&Object.isFrozen(i.slotIds));
  assert.equal(ENCHANT_ITEMS.length,81);                   // 102 baseline entries -> 81 canonical items
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length===2).length,21);
  assert.equal(ENCHANT_ITEMS.filter(i=>Object.keys(i.slotIds).length===1).length,60);
  for(const i of ENCHANT_ITEMS){
    assert.ok(Object.isFrozen(i.effects)&&(!i.classes||Object.isFrozen(i.classes))&&(!i.weaponSubclasses||Object.isFrozen(i.weaponSubclasses))&&(!i.rangedEffects||Object.isFrozen(i.rangedEffects)));
    assert.ok(['passive','event'].includes(i.effectStatus));
    assert.ok(['reference','octowow-tooltip'].includes(i.verification));
    for(const[slot,id]of Object.entries(i.slotIds)){
      const flat=baseline.find(e=>e.id===id);
      assert.ok(flat,`slotIds slot ${slot} references unknown id ${id}`);
      assert.equal(flat.slot,slot,`id ${id} is not a ${slot} enchant in the baseline`);
    }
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
      if(item.name!==base.name){
        // merged event weapons are the only name divergence: canonical name drops the (MH)/(OH) marker
        assert.ok(['mainhand','offhand'].includes(slot),`canonical name differs from baseline for non-weapon id ${id}`);
        assert.equal(base.name,`${item.name} (${slot==='mainhand'?'MH':'OH'})`);
        assert.deepEqual({...flat,name:base.name},base);
      }else assert.deepEqual(flat,base);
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
