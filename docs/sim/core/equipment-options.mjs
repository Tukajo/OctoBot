// Public display/reference data, independently represented for the OctoBot UI.
// These enchant choices and patch tags are not validated combat modifiers.
export const EQUIPMENT_REFERENCE = Object.freeze({url: 'https://www.combatgum.app/rogue', retrievedAt: '2026-11-11'});
export const NEW_ITEM_IDS = new Set([33053, 33056, 33059, 33062, 33067, 33074, 33078, 33081, 33138, 33139, 33149, 33153, 33154, 33156, 33157, 33188, 33209, 33225, 33241, 33242, 33247, 33248, 33249, 33253, 33269, 33271, 33273, 33275, 33276, 33277, 33279, 33284, 33288, 33293, 33301, 33304, 33306, 33308, 33312, 33314, 33315, 33326, 33330, 33331, 33345, 33386, 33387, 33388, 33389, 33390, 33391, 33662, 33668, 33670, 33671, 33673, 33849, 33850, 33851, 33852, 33853, 33855, 33858, 33886, 33887, 33888, 33889, 33890, 33892, 33893, 33907, 33908, 33909, 33910, 33911, 33913, 33914, 42183, 42184, 42193, 42195, 61533]);
// Existing production roadmap phase policy: BWL (2026-11-01), https://octowow.st/index.php/roadmap
export const CURRENT_ENCHANT_PHASE = 2;
import {ENCHANT_ITEMS} from './enchant-items.mjs';
export const ENCHANTS = Object.freeze(
  ENCHANT_ITEMS.flatMap(base=>
    Object.entries(base.slotIds).map(([slot,id])=>Object.freeze({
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

export function enchantAvailable(enchant, phase = CURRENT_ENCHANT_PHASE) {
    return Boolean(enchant) && (enchant.availableFromPhase ?? 0) <= phase;
}

export function enchantsForSlot(slot, classId = 'warrior', item = null, level = 60, {includeFuture = false} = {}) {
    return ENCHANTS.filter(enchant => (includeFuture || enchantAvailable(enchant)) && enchant.slot === slot && (!enchant.classes || enchant.classes.includes(classId)) && (!enchant.requiredLevel || level >= enchant.requiredLevel) && (!['mainhand', 'offhand'].includes(slot) || !item || item.classs === 2) && (!enchant.weaponSubclasses || !item || item.classs === 2 && enchant.weaponSubclasses.includes(item.subclass)));
}

// Keep known future enchants in saved builds while disallowing new selection and effects.
export function enchantChoicesForSlot(slot, classId = 'warrior', item = null, level = 60, phase = CURRENT_ENCHANT_PHASE) {
    return enchantsForSlot(slot, classId, item, level, {includeFuture: true}).map(enchant => ({
        ...enchant,
        disabled: !enchantAvailable(enchant, phase),
        displayName: enchantAvailable(enchant, phase) ? enchant.name : `${enchant.name} — Phase ${enchant.availableFromPhase}`
    }));
}

export function validEnchant(id, slot, classId = 'warrior', item = null, level = 60) {
    return enchantsForSlot(slot, classId, item, level, {includeFuture: true}).some(enchant => enchant.id === id);
}

export const SORT_OPTIONS = Object.freeze([['new', 'New Items'], ['level', 'Item Level'], ['name', 'Name'], ['dps', 'Weapon DPS'], ['speed', 'Weapon Speed'], ['armor', 'Armor'], ['Strength', 'Strength'], ['Agility', 'Agility'], ['Stamina', 'Stamina'], ['Intellect', 'Intellect'], ['Spirit', 'Spirit'], ['attackPower', 'Attack Power'], ['hitRating', 'Hit %'], ['critRating', 'Crit %'], ['hastePercent', 'Haste %'], ['armorPenetration', 'Armor Pen'], ['spellDamage', 'Spell Damage'], ['spellCritRating', 'Spell Crit %'], ['hasProc', 'Has Proc'], ['weaponSkill', 'Weapon Skill'], ['spellstrike', 'Spellstrike']]);

export function sortEquipment(items, sort = 'new', direction = 'desc', details = {}, references = {}) {
    const sign = direction === 'asc' ? 1 : -1;
    const value = item => sort === 'new' ? Number(NEW_ITEM_IDS.has(item.id)) : sort === 'level' ? item.level : sort === 'name' ? item.name : sort === 'armor' ? item.armor : sort === 'speed' ? item.speed : sort === 'dps' ? item.dps : details[item.id]?.attributes?.[sort] ?? references[item.id]?.attributes?.[sort] ?? details[item.id]?.metrics?.[sort] ?? references[item.id]?.metrics?.[sort];
    return [...items].sort((a, b) => {
        const av = value(a), bv = value(b);
        if (av === undefined || bv === undefined) {
            if (av === undefined && bv !== undefined) return 1;
            if (bv === undefined && av !== undefined) return -1;
        }
        const comparison = typeof av === 'string' ? av.localeCompare(bv) : (av ?? 0) - (bv ?? 0);
        return sign * comparison || (sort === 'new' ? sign * ((a.level || 0) - (b.level || 0)) : 0) || a.name.localeCompare(b.name) || a.id - b.id;
    });
}
