// The action bar's default order, per class and role. In a fight the bar shows two rows: `hit` fills the first (what you
// press to do your job), `keep` the second (interrupt, Step Back, defences, taunt or spare heals), with the Potion last.
// The order follows what the group sims press most (sim/difficulty.js, dungeons and raids at 60, the first 14 cover 9 in 10
// presses). Only names you know count, so the lists run longer than a row for lower levels; an ability in neither list
// still gets a button, after these. A player's own order (Arrange) always wins.
(function () {
  'use strict';
  const D = (typeof window !== 'undefined' ? window : globalThis).D;
  const w = (s) => s.trim().split(/\s+/);
  const B = (hit, keep) => ({ hit: w(hit), keep: w(keep) });
  D.BARS = {
    warrior: {
      tank: B('heroic_strike shield_slam mortal_strike overpower slam thunder_clap whirlwind cleave rend charge hamstring', 'taunt hilt_bash step_back shield_block shield_wall berserker_rage last_stand'),
      dps: B('heroic_strike mortal_strike slam overpower shield_slam whirlwind bladestorm cleave rend charge hamstring thunder_clap', 'hilt_bash step_back shield_wall berserker_rage intercept recklessness battle_shout'),
    },
    mage: { dps: B('arcane_blast arcane_missiles scorch pyroblast dragons_breath cone_of_cold blast_wave fireball fire_blast frostbolt arcane_explosion flamestrike blizzard', 'spellbreak step_back fire_blast fireball combustion ice_barrier frost_nova mana_shield ice_block') },
    priest: {
      healer: B('lesser_heal flash_heal renew pw_shield greater_heal smite sw_pain heal', 'hush step_back pain_suppression vow_of_atonement heal divine_hymn desperate_prayer fade psychic_scream'),
      dps: B('smite sw_pain mind_blast mind_flay penance holy_fire holy_nova', 'hush step_back pw_shield flash_heal vow_of_atonement power_infusion lesser_heal renew fade psychic_scream'),
    },
    rogue: { dps: B('sinister_strike hemorrhage eviscerate slice_and_dice rupture backstab killing_spree ghostly_strike fan_of_knives ambush garrote', 'throat_jab step_back fan_of_knives ghostly_strike evasion blade_flurry kidney_shot gouge sprint') },
    paladin: {
      tank: B('hammer_righteous crusader_strike divine_storm consecration exorcism hammer_of_wrath judgement seal_righteousness holy_wrath', 'hand_of_challenge stern_word step_back holy_shield divine_protection holy_shock holy_light hammer_justice'),
      healer: B('holy_light holy_shock lantern_of_faith lay_on_hands seal_righteousness judgement exorcism hammer_justice', 'stern_word step_back divine_protection hammer_justice holy_shield devotion_aura crusader_strike'),
    },
    warlock: { dps: B('haunt incinerate conflagrate shadow_bolt shadowfury corruption siphon_life immolate curse_of_agony searing_pain shadowburn', 'choke_hex step_back life_tap immolate shadow_bolt_volley shadowburn curse_of_agony shadow_ward death_coil howl_of_terror') },
    hunter: { dps: B('arcane_shot aimed_shot chimera_shot kill_command counterattack raptor_strike immolation_trap serpent_sting multi_shot explosive_trap', 'pinning_shot step_back explosive_trap serpent_sting multi_shot deterrence lure bestial_wrath feign_death concussive_shot') },
    druid: {
      healer: B('healing_touch regrowth rejuvenation lifebloom wild_growth swiftmend moonfire wrath', 'thornlash step_back barkskin seed_of_renewal innervate wrath bear_form entangling_roots'),
      tank: B('maul swipe bear_form typhoon wrath moonfire hurricane starfire rejuvenation starfall', 'growl bash step_back barkskin frenzied_regeneration thornlash seed_of_renewal feral_charge healing_touch regrowth'),
      dps: B('maul swipe wrath starfire moonfire insect_swarm typhoon starfall seed_of_renewal hurricane', 'growl bash thornlash step_back seed_of_renewal entangling_roots barkskin healing_touch hurricane rejuvenation bear_form frenzied_regeneration'),
    },
    shaman: {
      healer: B('healing_wave lesser_healing_wave chain_heal lightning_bolt flame_shock earth_shock chain_lightning', 'storm_snap step_back earth_shield stoneskin_totem mana_tide_totem kinship_totem frost_shock'),
      dps: B('stormstrike lightning_bolt flame_shock thunderstorm earthquake chain_lightning searing_totem earth_shock magma_totem frost_shock', 'storm_snap step_back magma_totem fire_nova_totem fire_elemental_totem earth_shield earth_shock lesser_healing_wave healing_wave'),
    },
    bard: {
      healer: B('soothing_chord verse_of_mending counterpoint crescendo marching_song dirge dissonant_note song_of_rest', 'sour_note step_back song_of_rest lullaby chorus_grove intermission duet cleansing_verse'),
      dps: B('dissonant_note sharp_refrain shatterchord dirge marching_song ballad_of_blades mocking_verse requiem', 'sour_note step_back requiem intermission lullaby duet soothing_chord song_of_rest'),
    },
  };
  // ids (what the bar can hold now, in the game's order) → the default order for this class and role
  D.barOrder = function (ids, cls, role) {
    const C = D.BARS[cls]; if (!C) return ids.slice();
    const L = C[role] || Object.values(C)[0], left = new Set(ids), out = [];
    const take = (list, upTo) => { for (const id of list) { if (out.length >= upTo) break; if (left.delete(id)) out.push(id); } };
    const potion = left.delete('potion');
    take(L.hit, 7);
    take(L.keep, 13);
    take(L.hit, 13); // a row still short at a lower level
    take(ids, 13);
    if (potion) out.push('potion');
    take(ids, Infinity);
    return out;
  };
})();
