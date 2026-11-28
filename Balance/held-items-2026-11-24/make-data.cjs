const fs = require('node:fs');
const root = 'C:/Users/Daniel/Documents/PokeRogue 2P/pokerogue-beta';
const ts = require(root+'/node_modules/typescript');
const locale = JSON.parse(fs.readFileSync(root+'/locales/en/modifier-type.json','utf8'));
const berries = JSON.parse(fs.readFileSync(root+'/locales/en/berry.json','utf8'));
const classes = require('./classes.json');
const forms = require('./forms.json');
const title = s => s.toLowerCase().replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const rows=[];
const coverage=new Set();
function add(id, cls, category, effect, notes='', name, cap) {
 const c=classes.find(c=>c.name===cls); if(!c) throw Error(cls);
 let base=c;while(!base.methods.getMaxHeldItemCount)base=classes.find(c=>c.name===base.base);
 const constant=/return (\d+);/.exec(base.methods.getMaxHeldItemCount);
 if(cap===undefined) {if(!constant)throw Error('Dynamic cap '+id);cap=Number(constant[1]);}
 rows.push({item:name||locale.ModifierType[id]?.name||title(id),cap,effect:effect||locale.ModifierType[id]?.description||'',category,notes,id,source:`modifier.ts:${c.line}`,class:cls});
 coverage.add(cls);
}
const normal=[
 ['FOCUS_BAND','SurviveDamageModifier','10% chance per stack to survive otherwise lethal damage with 1 HP.','50% at 5 stacks.'],
 ['QUICK_CLAW','BypassSpeedChanceModifier','10% chance per stack to act first within the current move-priority bracket.','30% at 3 stacks. Does not override higher-priority moves.'],
 ['KINGS_ROCK','FlinchChanceModifier','Adds a 10% flinch chance per stack to eligible attack hits.','30% at 3 stacks.'],
 ['LEFTOVERS','TurnHealModifier','Restores 1/16 of maximum HP per stack at the end of the turn.','4 stacks restore about 25% maximum HP per turn; integer rounding applies.'],
 ['SHELL_BELL','HitHealModifier','Restores 1/8 of damage dealt per stack.','4 stacks restore 50% of damage dealt.'],
 ['TOXIC_ORB','TurnStatusEffectModifier','Attempts to badly poison the holder at the end of the turn.','Respects status immunity and existing status.'],
 ['FLAME_ORB','TurnStatusEffectModifier','Attempts to burn the holder at the end of the turn.','Respects status immunity and existing status.'],
 ['STICKY_BARBS','StickyBarbModifier','Deals 1/8 maximum HP damage to its holder each turn. A contact attacker also takes 1/8 of its own maximum HP and receives the barb if transfer succeeds.','Non-direct-damage immunity can prevent damage.'],
 ['BUDDY_BALL','BuddyBallModifier','Grants Telepathy protection from allies\' damaging attacks.','Does not occupy the holder\'s normal ability slot.'],
 ['LAGGING_TAIL','LaggingTailModifier','Reduces the holder\'s move priority by 1.','This fork changes priority, not just ordering within the same priority bracket.'],
 ['IRON_BALL','IronBallModifier','Grounds the holder, removing Flying/Levitate immunity to Ground attacks.','No Speed-halving effect is implemented by this item.'],
 ['SCOPE_LENS','CritBoosterModifier','Raises critical-hit stage by 1.',''],
 ['LEEK','SpeciesCritBoosterModifier','Raises critical-hit stage by 2 for Farfetch\'d, Galarian Farfetch\'d or Sirfetch\'d.','Also recognizes an eligible fusion component.'],
 ['EVIOLITE','EvolutionStatBoosterModifier','Multiplies Defense and Sp. Def by 1.5 when the holder can still evolve.','No boost while Dynamaxed/Gigantamaxed. A fusion with only one unevolved component receives 1.25x.'],
 ['SOUL_DEW','PokemonNatureWeightModifier','Adds 0.10 per stack to the nature-boosted stat multiplier and subtracts 0.10 per stack from the nature-hindered stat multiplier.','Also amplifies the drawback. Neutral natures receive no effect.'],
 ['WIDE_LENS','PokemonMoveAccuracyBoosterModifier','Adds 5 percentage points of move accuracy per stack.','+15 accuracy points at 3 stacks; additive, not a 15% multiplier.'],
 ['MULTI_LENS','PokemonMultiHitModifier','Adds one strike per stack to eligible attacks, moving 25% of the first strike\'s damage into each added strike.','1 stack: 75% + 25%. 2 stacks: 50% + 25% + 25% on ordinary single-hit attacks. Extra hits can repeat on-hit effects.'],
 ['LOADED_DICE','LoadedDiceModifier','Moves that normally hit 2-5 times hit at least 4 times.','A roll of 5 remains 5.'],
 ['BOOSTER_ENERGY','BoosterEnergyModifier','Activates Protosynthesis or Quark Drive without requiring their weather or terrain: 1.3x to the highest stat, or 1.5x if Speed is highest.','Requires an applicable ability. Highest-stat selection excludes HP.'],
 ['MYSTICAL_ROCK','FieldEffectModifier','Extends weather and terrain created by the holder\'s moves or abilities by 2 turns per stack.','+4 turns at 2 stacks.'],
 ['LIGHT_CLAY','ScreenEffectModifier','Extends Reflect, Light Screen and Aurora Veil created by the holder by 2 turns per stack.','+4 turns at 2 stacks.'],
 ['REVIVER_SEED','PokemonInstantReviveModifier','Immediately revives the holder at 50% maximum HP when it faints and clears status.','Consumed on activation.'],
 ['LUCKY_EGG','PokemonExpBoosterModifier','Increases the holder\'s EXP gain by 40% per stack.','99 stacks: 40.6x EXP from this item. Golden Egg is a separate modifier.'],
 ['GOLDEN_EGG','PokemonExpBoosterModifier','Increases the holder\'s EXP gain by 100% per stack.','99 stacks: 100x EXP from this item. Lucky Egg is a separate modifier.'],
 ['SOOTHE_BELL','PokemonFriendshipBoosterModifier','Increases friendship gained by 50% per stack, rounded down.','3 stacks: 2.5x friendship gain.'],
 ['GOLDEN_PUNCH','DamageMoneyRewardModifier','Awards money equal to 50% of damage dealt per stack.','5 stacks: money equal to 250% of damage; money-boosting modifiers also apply.'],
 ['GRIP_CLAW','ContactHeldItemTransferChanceModifier','Adds a 10% chance per attack hit per stack to steal one eligible held item from the target.','50% at 5 stacks. Does not require physical contact.'],
 ['MINI_BLACK_HOLE','TurnHeldItemTransferModifier','Steals one eligible held item from a randomly selected opponent at the end of each turn.','Normally transferable; scripted instances can disable transfer.'],
 ['BATON','SwitchEffectTransferModifier','Enables switching while passing applicable stat stages and volatile effects to the replacement. Also bypasses trapping.','Uses the Baton switch option.'],
 ['SILPH_SCOPE','SilphScopeModifier','The holder\'s Normal- and Fighting-type attacks can hit Ghost types.','Does not remove other type immunities.'],
 ['BERSERK_GENE','BerserkGeneModifier','When Fight is chosen, the holder selects its own moves and targets and gets a second move that acts last.','Cannot be transferred.'],
 ['UNOWN_BOX','UnownBoxModifier','Adds Unown-tile choices to eligible reward screens and enables the Alph word-building menu.','Unown required. Tile options are limited by inventory capacity and the number of reward choices.'],
 ['GAMMA_RAY_BURST','GammaRayBurstModifier','At turn end, destroys one eligible held-item stack, then rolls to add a permanent vitamin stack. Each of six stats has a 1/8 chance; 2/8 gives no vitamin.','Cannot be transferred. Excludes vitamins and Mini Black Hole from sacrifice. Player gets 1 roll; enemy Ultra Necrozma gets one roll per living player-side Pokemon. Vitamin caps still apply.'],
 ['MYSTERY_ENCOUNTER_OLD_GATEAU','PokemonBaseStatFlatModifier','Adds 20 base-stat points to the lower of HP/Speed, Attack/Sp. Atk, and Defense/Sp. Def.','Ties select Speed, Sp. Atk and Sp. Def. Cannot be transferred.'],
 ['MYSTERY_ENCOUNTER_MACHO_BRACE','PokemonIncrementingStatModifier','Each stack adds 2 HP and 1 point to each other stat. At 50 stacks, additionally multiplies HP by 1.10 and other stats by 1.05.','Stacks are earned by defeating Pokemon. Cannot be transferred.'],
 ['MYSTERY_ENCOUNTER_SHUCKLE_JUICE_GOOD','PokemonBaseStatTotalModifier','Adds 5 base HP and 10 points to every other base stat.','Cannot be transferred. Code permits 2 stacks, but apply() does not multiply the bonus by stack count.'],
 ['MYSTERY_ENCOUNTER_SHUCKLE_JUICE_BAD','PokemonBaseStatTotalModifier','Subtracts 8 base HP (floor rounding) and 15 points from every other base stat, minimum 1.','Cannot be transferred. Code permits 2 stacks, but apply() does not multiply the penalty by stack count.'],
];
for(const [id,cls,effect,notes] of normal)add(id,cls,id.startsWith('MYSTERY_')||['GAMMA_RAY_BURST','SILPH_SCOPE','BERSERK_GENE'].includes(id)?'Event equipment':'Equipment',effect,notes);
add('SHINY_BADGE','ShinyBadgeModifier','Event equipment','Makes the holder shiny without a Dex unlock and enables friendship-based affection: survive, status cure, dodge, critical-hit bonus and revival.','Tier = floor(friendship/51), capped at 5. Per tier: 5% endure, 4% status cure, 2% dodge, 1% immediate revive. Tier 5 adds +1 crit stage. Revives need 245+ friendship; bench revive is 5% per eligible check and restores 50% HP. Immediate revive also costs 5 friendship. Non-transferable.');
add('BERRY_POT','BerryPotModifier','Equipment','Generates a random eligible berry after 6 minus stack count wave checks.','Symbiosis required (otherwise cap 0). At 1 stack: every 5 checks; at 5 stacks: every check. Respects held-berry capacity.',undefined,'5 with Symbiosis; otherwise 0');
const cooldown=['WHITE_HERB','POWER_HERB','BLUNDER_POLICY','WEAKNESS_POLICY','AIR_BALLOON','MIRROR_HERB'];
for(const id of cooldown)add(id,id==='WHITE_HERB'?'ResetNegativeStatStageModifier':id==='MIRROR_HERB'?'MirrorHerbModifier':'CooldownHeldItemModifier','Recharge equipment',locale.ModifierType[id].description.replace(' Recharges in 5 waves. One per player.',''),'One per player for each item ID. Reusable after 5 waves; transferring it does not bypass the owner cooldown. Enemy-side copies are consumed instead.');
const stats=['HP','Attack','Defense','Sp. Atk','Sp. Def','Speed'];
Object.entries(locale.BaseStatBoosterItem).forEach(([id,name],i)=>add(id.toUpperCase(),'BaseStatModifier','Vitamins',`Increases base ${stats[i]} by 10% per stack.`,`Cap equals the holder's ${stats[i]} IV. Normally 0-31 (31 stacks = +310%). Cannot be transferred. Scripted final-boss bonuses can exceed the usual cap.`,name,'Matching IV (normally 0-31)'));
const speciesEffects={LIGHT_BALL:'Doubles Pikachu\'s Attack and Sp. Atk.',THICK_CLUB:'Doubles Attack for Cubone, Marowak and Alolan Marowak.',METAL_POWDER:'Doubles Ditto\'s Defense.',QUICK_POWDER:'Doubles Ditto\'s Speed.',DEEP_SEA_SCALE:'Doubles Clamperl\'s Sp. Def.',DEEP_SEA_TOOTH:'Doubles Clamperl\'s Sp. Atk.'};
for(const [id,effect] of Object.entries(speciesEffects))add(id,'SpeciesStatBoosterModifier','Species equipment',effect,'Also recognizes an eligible fusion component.',locale.SpeciesBoosterItem[id].name);
const types=['Normal','Fighting','Flying','Poison','Ground','Rock','Bug','Ghost','Steel','Fire','Water','Grass','Electric','Psychic','Ice','Dragon','Dark','Fairy'];
Object.entries(locale.AttackTypeBoosterItem).forEach(([id,name],i)=>add(id.toUpperCase(),'AttackTypeBoosterModifier','Type boosters',`Boosts ${types[i]}-type move power by 20% per stack.`,'99 stacks: +1980%, or 20.8x move power. Other multipliers apply separately.',name));
Object.entries(locale.TypeGemItem).forEach(([id,name],i)=>add(id.toUpperCase(),'TypeGemModifier','Type gems',`Boosts one eligible ${types[i]}-type attack by 30%, including every hit and target of that attack.`,'One per player per type. Recharges after 5 waves. Enemy-side copies are consumed.',name));
for(const [id,b] of Object.entries(berries)){
 let effect=b.effect;
 if(['liechi','ganlon','petaya','apicot','salac','kee','maranga'].includes(id))effect=effect.replace('Raises ','Raises ').replace(' if ',' by 1 stage if ').replace(' when ',' by 1 stage when ');
 if(id==='lansat')effect='Raises critical-hit stage by 2 when HP is below 25%.';
 if(id==='starf')effect='Raises a random eligible battle stat by 2 stages when HP is below 25%.';
 if(id==='rowap'||id==='jaboca')effect=`Damages the attacker for 1/8 of its maximum HP after the holder takes ${id==='rowap'?'special':'physical'} move damage.`;
 add('BERRY_'+id.toUpperCase(),'BerryModifier','Berries',effect,'Consumed on activation unless preserved. Extra copies are charges, not multiplied effect strength. Ability effects may change thresholds or healing.',b.name,['lum','leppa','sitrus','enigma'].includes(id)?2:3);
}
for(const color of ['red','pink','gold','lime','sky','blue','violet','silver','green'])add('THREAD_'+color.toUpperCase(),'DestinyKnotModifier','Threads','Matching-color holders gain 15% of each other\'s unbonded stats and redistribute their combined HP at turn end. If one faints, the linked partner also faints.','One thread total per Pokemon. At most 2 of each color across the co-op group (separate in Vs). Soul Link challenge threads cannot be transferred.',title(color)+' Thread');
const weights={Oliver:[50,20,20,10],Leo:[20,50,20,10],Sophie:[20,20,50,10],Mia:[10,40,40,10],Elliot:[40,10,40,10],Nora:[40,40,10,10],Emma:[30,30,30,10],Danny:[30,30,30,10],Aaron:[30,30,30,10]};
for(const [student,w] of Object.entries(weights))add('PEN_PAL_'+student.toUpperCase(),'PenPalLetterModifier','Pen Pal letters',`Schedules gifts: berry ${w[0]}%, vitamin/type booster ${w[1]}%, equipment ${w[2]}%, premium equipment ${w[3]}%. Delivery takes 4/12/20/28 victories respectively.`,'One letter per Pokemon. Letter and its gifts are bound to the recipient. Gift copies share the ordinary item cap.','Pen Pal: '+student);
add('EVOLUTION_TRACKER_GIMMIGHOUL','EvoTrackerModifier','Evolution tracker','Tracks collected treasure toward Gimmighoul\'s evolution requirement (10 treasure).','Non-transferable progress counter, not normal battle equipment. Display can include saved treasure progress.');
for(const [id,v] of Object.entries(locale.ModifierType).filter(([id])=>id.endsWith('_Z')))add(id,'ZCrystalModifier','Z-Crystals',id==='ALORAICHIUM_Z'?'Allows Alolan Raichu to upgrade Thunderbolt into Stoked Sparksurfer.':v.description,'Requires Z-Ring and a compatible move/holder. One active crystal per holder; different crystals can be owned. Player Z-Moves share a 15-wave recharge, regardless of crystal. Cannot be transferred.');
const sf=ts.createSourceFile('enum.ts',fs.readFileSync(root+'/src/enums/form-change-item.ts','utf8'),ts.ScriptTarget.Latest,true);
const enumKeys=sf.statements.find(ts.isEnumDeclaration).members.map(m=>m.name.getText(sf)).filter(k=>k!=='NONE');
const special={
 FASHION_CASE:['Lets Furfrou choose its trim between battles.',''],
 BIG_METEOR:['Lets Deoxys switch between Normal, Attack, Defense and Speed Formes between battles.','Replaces the three older meteorite items.'],
 PROP_CASE:['Lets Cosplay Pikachu switch between its base cosplay form and the five costumes between battles.','Replaces the five individual scarf items.'],
 ROTOM_CATALOGUE:['Lets Rotom switch between its base form and its five appliance forms between battles.','Replaces the individual appliance items.'],
 NECTAR_CASE:['Lets Oricorio choose Baile, Pom-Pom, Pa\'u or Sensu Style between battles.',''],
 BLANK_PLATE:['No active form-change rule found.','Defined placeholder; no ordinary generated use found.'],
 NORMAL_MEMORY:['No active form-change rule found.','Defined placeholder; no ordinary generated use found.'],
 MAX_MUSHROOMS:['Enables Gigantamax for a compatible holder (Eternamax for the scripted Eternatus form).','Player acquisition requires Dynamax access and a compatible species.'],
 PARTNER_CAP:['Changes Pikachu into Partner Cap Pikachu. Deactivating the cap restores its previous form.','Ash-event reward. Partner Cap has its own ability/passive/form and innate affection mechanics.'],
 STRANGE_HELMET:['Changes Mewtwo into Armored Mewtwo.','Event reward.'],
 LEGEND_PLATE:['Changes Arceus into Legend form. Judgment chooses a type for the target matchup and changes the user\'s type accordingly.','Generation requires Arceus to hold all 17 type plates. Requires Multitype for the ordinary form trigger.'],
};
const cosplay={RED:'rock-star',BLUE:'belle',PINK:'pop-star',GREEN:'phd',YELLOW:'libre'};
for(const [color,form] of Object.entries(cosplay))special['COSPLAY_'+color+'_SCARF']=[`Changes Cosplay Pikachu to ${form} costume.`,'Legacy item; Prop Case is the current replacement.'];
for(const [k,form] of Object.entries({OVEN:'Heat',WASHER:'Wash',FRIDGE:'Frost',FAN:'Fan',MOWER:'Mow'}))special['ROTOM_'+k]=[`Changes Rotom to ${form} Rotom.`,'Legacy item; Rotom Catalogue is the current replacement.'];
for(const id of enumKeys){
 const defs=(forms[id]||[]).filter(x=>x.form&&x.species);
 let effect,notes='',category='Form items';
 if(special[id]) [effect,notes]=special[id];
 else if(defs.length){
  const options=[...new Set(defs.map(d=>`${title(d.species)}: ${title(d.form.replace('SpeciesFormKey.','').replaceAll('"','').replaceAll('-','_'))}`))];
  effect='Enables form change to '+options.join('; ')+'.';
  if(defs.some(d=>d.form.includes('MEGA'))){category='Mega Stones';notes='Requires a compatible holder and Mega Evolution access.';}
  if(defs.some(d=>d.conditions?.includes('MULTITYPE')))notes='Arceus requires Multitype.';
  if(defs.some(d=>d.conditions?.includes('RKS_SYSTEM')))notes='Silvally requires RKS System.';
  const required=[...new Set(defs.flatMap(d=>[...(d.conditions||'').matchAll(/getSpeciesDependentFormChangeCondition\(SpeciesId\.(\w+)\)/g)].map(m=>title(m[1]))))];
  if(required.length)notes='Requires the relevant caught-species record: '+required.join(', ')+'.';
  if(id.includes('METEORITE'))notes='Legacy item; Big Meteor is the current replacement.';
 }else throw Error('Unmapped form '+id);
 const isUltra=id==='ULTRANECROZIUM_Z';
 if(isUltra){const row=rows.find(r=>r.id===id);row.effect+=' Also enables Ultra Necrozma from Dawn Wings/Dusk Mane through the form-item system.';row.notes+=' Separate form-item and Z-Crystal representations exist; cap 1 in each.';continue;}
 add('FORM_'+id,id==='PARTNER_CAP'?'PartnerCapModifier':'PokemonFormChangeItemModifier',category,effect,(notes+' Cannot be transferred to another Pokemon.').trim(),locale.FormChangeItem[id]||title(id));
}
const nonConcrete=['PokemonHeldItemModifier','LapsingPokemonHeldItemModifier','StatBoosterModifier','HeldItemTransferModifier'];
const missing=classes.filter(c=>!coverage.has(c.name)&&!nonConcrete.includes(c.name));
if(missing.length)throw Error('Missing classes '+missing.map(c=>c.name));
if(rows.some(r=>!r.effect||r.effect.includes('{{')))throw Error('Unfilled effect');
if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Duplicate IDs');
rows.sort((a,b)=>a.category.localeCompare(b.category)||a.item.localeCompare(b.item));
fs.writeFileSync(__dirname+'/data.json',JSON.stringify(rows,null,2));
const header=['Item','Maximum stack per Pokemon','Effect','Category','Restrictions and balance notes'];
const values=rows.map(r=>[r.item,r.cap,r.effect,r.category,r.notes]);
fs.writeFileSync(__dirname+'/held-items.tsv',[header,...values].map(row=>row.map(v=>String(v).replace(/[\t\r\n]+/g,' ')).join('\t')).join('\r\n'));
fs.writeFileSync(__dirname+'/held-items.csv','\ufeff'+[header,...values].map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'));
console.log(JSON.stringify({rows:rows.length,categories:Object.fromEntries([...new Set(rows.map(r=>r.category))].map(c=>[c,rows.filter(r=>r.category===c).length])),classesCovered:coverage.size},null,2));
