import{equipmentSpecialRange,EQUIPMENT_VERSION,EQUIPMENT_CAPACITY,EQUIPMENT_INBOX_CAPACITY,EQUIPMENT_SET_COUNT,EQUIPMENT_QUALITY_FACTORS,EQUIPMENT_Q6_BOOST,EQUIPMENT_SALVAGE_MANA,EQUIPMENT_SPECIAL_CHANCE,EQUIPMENT_DOUBLE_SPECIAL_CHANCE,EQUIPMENT_SLOTS,EQUIPMENT_STATS,EQUIPMENT_BASES,EQUIPMENT_SPECIALS,EQUIPMENT_PRESETS,EQUIPMENT_AFFIX_COUNTS,EQUIPMENT_MAX_SPECIALS,applicableEquipmentStats,applicableEquipmentSpecials,expandedEquipmentTargets,equipmentExtensionDirections,isEquipmentShareTrait,equipmentQualityProgress,equipmentQualityWeights,equipmentRollFactor,equipmentSpecialEffects,equipmentEffectCount,EQUIPMENT_V4_RESCALE,EQUIPMENT_V5_RESCALE,rescaleSpecialV6,rescaleSpecialV7,convertSpecialValue,legacyCritMult}from"./equipment-definitions.js";import{equipmentAptitude,equipmentAptitudeFactor}from"./equipment-aptitude.js";import{Q7,equipmentRollScale,isQ7,isQ7Open,q7Fails}from"./q7.js";import{SIGNATURE_CHANCE,equipmentSignature,hasSignature,isSignatureItem,signatureRefuses}from"./signature-abilities.js";const clone=value=>JSON.parse(JSON.stringify(value));const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;const round=value=>Math.round(value*1e6)/1e6;const pick=(values,random)=>values[Math.min(values.length-1,Math.floor(random()*values.length))];const EMPTY_SLOTS=()=>({weapon:null,jewel:null});const safeCount=value=>Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Math.floor(finite(value))));export const equipmentReforgeCrystals=state=>safeCount(state?.reforgeCrystals);export const EQUIPMENT_SPECIAL_REFORGE_COST=10;export const equipmentReforgeReward=item=>item?.quality===6&&!item.legacy?1:0;const emptyLedger=()=>({found:0,salvaged:0,mana:0,suspended:0,notable:[],since:Date.now()});const emptyLifetime=()=>({version:1,weapons:0,jewels:0,q6Acquired:0,q6Battle:0});const recordAcquisition=(lifetime,item)=>{if(item.legacy||item.source==="migration")return;const add=key=>{lifetime[key]=Math.min(Number.MAX_SAFE_INTEGER,lifetime[key]+1)};add(item.slot==="weapon"?"weapons":"jewels");if(item.quality===6){add("q6Acquired");if(item.source==="battle")add("q6Battle")}};export const EQUIPMENT_UI_VERSION=3;const sanitizeAutoSalvage=raw=>({enabled:raw?.enabled===true,maxQuality:Math.max(1,Math.min(6,Math.floor(finite(raw?.maxQuality,2))))});export const createEquipmentState=()=>({version:EQUIPMENT_VERSION,uiVersion:EQUIPMENT_UI_VERSION,nextId:1,byUnit:{},reforgeCrystals:0,targetUnitId:null,extraTargetUnitIds:[],policy:{preset:"safe",maxQuality:4,keepPerFamily:3},autoSalvage:sanitizeAutoSalvage(null),q7Told:false,q7RoomSeen:false,ledger:emptyLedger(),lifetime:emptyLifetime()});export const ensureEquipmentUnit=(state,ownerId)=>{const id=String(ownerId);state.byUnit[id]||={migrated:false,items:[],inbox:[],equipped:EMPTY_SLOTS(),pending:null,sets:Array.from({length:EQUIPMENT_SET_COUNT},()=>null),seenSpecials:[],policy:null,found:0,suspended:0,bestOverkill:1,inheritedJewelAttack:0};return state.byUnit[id]};export const getEquipmentItems=(state,ownerId)=>{const unit=state.byUnit[String(ownerId)];return unit?[...unit.items,...unit.inbox]:[]};export const findEquipmentItem=(state,ownerId,itemId)=>getEquipmentItems(state,ownerId).find(i=>i.instanceId===itemId)||null;const sanitizePolicy=raw=>({preset:Object.hasOwn(EQUIPMENT_PRESETS,raw?.preset)?raw.preset:"safe",maxQuality:Math.max(1,Math.min(4,Math.floor(finite(raw?.maxQuality,4)))),keepPerFamily:Math.max(1,Math.min(8,Math.floor(finite(raw?.keepPerFamily,3))))});const sanitizeRoll=roll=>roll&&Object.hasOwn(EQUIPMENT_STATS,roll.stat)&&finite(roll.value)>=0?{stat:roll.stat,value:finite(roll.value)}:null;const rescaleRolls=(raw,factors)=>{const scaled=roll=>roll&&Object.hasOwn(factors,roll.stat)?{...roll,value:round(finite(roll.value)*factors[roll.stat])}:roll;return{...raw,baseRoll:scaled(raw.baseRoll),affixes:Array.isArray(raw.affixes)?raw.affixes.map(scaled):raw.affixes,...raw.reforge?.pending?{reforge:{...raw.reforge,pending:scaled(raw.reforge.pending)}}:{}}};const specialParameters=item=>[[item.specialEffect,item.effectParameters],[item.secondSpecialEffect,item.secondEffectParameters],...(item.extraSpecialEffects||[]).map(effect=>[effect.id,effect])].filter(([id])=>id);
/* Reforge Plus: index -1 is the main affix. Only results a natural drop could have are allowed. */
export const REFORGE_MAIN=-1;
export const REFORGE_SIGNATURE="signature";
export const DESTRUCTION_PROTECTION_COST=10;
const reforgeRollAt=(item,index)=>index===REFORGE_MAIN?item.baseRoll:item.affixes[index];
const MAIN_BASES={weapon:{attack:"force",speed:"haste",critMult:"precision"},jewel:{proc:"awakening",attack:"awakening",duration:"continuity",speed:"continuity",potency:"resonance",share:"resonance",critMult:"resonance"}};
const mainBaseOf=(item,stat)=>Object.hasOwn(MAIN_BASES[item.slot],stat)?MAIN_BASES[item.slot][stat]:null;
export const reforgeRollCeiling=(item,index,stat)=>EQUIPMENT_STATS[stat].amount*EQUIPMENT_QUALITY_FACTORS[6]*(index===REFORGE_MAIN?EQUIPMENT_BASES[mainBaseOf(item,stat)]?.scale||1:1);
/* Types a slot can hold: a main affix must have a matching base, the others never repeat a type. */
export const reforgeStats=(item,trait,index)=>applicableEquipmentStats(item.slot,trait).filter(stat=>index===REFORGE_MAIN?mainBaseOf(item,stat):!item.affixes.some((other,n)=>n!==index&&other.stat===stat));
const validReforgeRoll=(item,index,roll)=>{
  if(!Number.isInteger(index)||index<REFORGE_MAIN||index>=item.affixes.length||!reforgeRollAt(item,index)||!roll||!EQUIPMENT_STATS[roll.stat]||!Number.isFinite(roll.value))return false;
  if(index===REFORGE_MAIN?!mainBaseOf(item,roll.stat):item.affixes.some((other,n)=>n!==index&&other.stat===roll.stat))return false;
  const maximum=reforgeRollCeiling(item,index,roll.stat);
  return roll.value>=round(maximum*.6)&&roll.value<=round(maximum);
};
const validReforgeSpecial=(item,key,pending)=>{
  if(!pending)return false;
  if(key===REFORGE_SIGNATURE)return isSignatureItem(item)&&Number.isFinite(pending.place)&&pending.place>=0&&pending.place<=1;
  const known=equipmentSpecialEffects(item).map(effect=>effect.id);
  if(!known.includes(key)||!Object.hasOwn(EQUIPMENT_SPECIALS,pending.id)||EQUIPMENT_SPECIALS[pending.id].slot!==item.slot||pending.id!==key&&known.includes(pending.id)||!Number.isFinite(pending.value))return false;
  const range=equipmentSpecialRange(pending.id,6);
  return pending.value>=range.min-1e-5&&pending.value<=range.max+1e-5;
};
const applyReforge=(item,{index,special,pending})=>{
  if(special===undefined){if(index===REFORGE_MAIN){item.baseRoll=clone(pending);item.baseType=mainBaseOf(item,pending.stat)}else item.affixes[index]=clone(pending);return}
  if(special===REFORGE_SIGNATURE){item.signature=pending.place;return}
  const parameters={value:pending.value,target:pending.target??null};
  if(item.specialEffect===special){item.specialEffect=pending.id;item.effectParameters=parameters}
  else if(item.secondSpecialEffect===special){item.secondSpecialEffect=pending.id;item.secondEffectParameters=parameters}
  else item.extraSpecialEffects=item.extraSpecialEffects.map(effect=>effect.id===special?{id:pending.id,...parameters}:effect);
};
/* The item as it would be if the waiting result were accepted. */
export const reforgedItem=item=>{const next=clone(item);if(next.reforge?.pending)applyReforge(next,next.reforge);delete next.reforge;return next};
const sanitizeItem=(raw,ownerId)=>{if(!raw||!EQUIPMENT_SLOTS.includes(raw.slot)||typeof raw.instanceId!=="string")return null;if(!raw.legacy&&finite(raw.generationVersion,1)<4)raw=rescaleRolls(raw,EQUIPMENT_V4_RESCALE);if(!raw.legacy&&finite(raw.generationVersion,1)<5)raw=rescaleRolls(raw,EQUIPMENT_V5_RESCALE);const item={instanceId:raw.instanceId,ownerUnitId:ownerId,slot:raw.slot,baseType:String(raw.baseType||"legacy"),quality:Math.max(1,Math.min(6,Math.floor(finite(raw.quality,1)))),baseRoll:sanitizeRoll(raw.baseRoll),affixes:(Array.isArray(raw.affixes)?raw.affixes:[]).map(sanitizeRoll).filter(Boolean),specialEffect:Object.hasOwn(EQUIPMENT_SPECIALS,raw.specialEffect)?raw.specialEffect:null,effectParameters:{value:Math.max(0,finite(raw.effectParameters?.value)),target:typeof raw.effectParameters?.target==="string"?raw.effectParameters.target:null},createdAt:finite(raw.createdAt),source:String(raw.source||"drop"),generationVersion:finite(raw.generationVersion,1),locked:Boolean(raw.locked),legacy:Boolean(raw.legacy),unread:Boolean(raw.unread),firstSpecial:false,reasons:Array.isArray(raw.reasons)?raw.reasons.filter(v=>typeof v==="string"):[],legacyBonuses:raw.legacy?{jewelAttackBonus:Math.max(0,finite(raw.legacyBonuses?.jewelAttackBonus)),jewelTraitBonus:Math.max(0,finite(raw.legacyBonuses?.jewelTraitBonus)),weaponCritRateBonus:Math.max(0,finite(raw.legacyBonuses?.weaponCritRateBonus)),weaponCritMultBonus:Math.max(0,finite(raw.legacyBonuses?.weaponCritMultBonus))}:null};item.secondSpecialEffect=item.quality===6&&!item.legacy&&item.specialEffect&&raw.secondSpecialEffect!==item.specialEffect&&EQUIPMENT_SPECIALS[raw.secondSpecialEffect]?.slot===item.slot?raw.secondSpecialEffect:null;item.secondEffectParameters=item.secondSpecialEffect?{value:Math.max(0,finite(raw.secondEffectParameters?.value)),target:typeof raw.secondEffectParameters?.target==="string"?raw.secondEffectParameters.target:null}:{};if(typeof raw.originUnitId==="string"&&raw.originUnitId!==ownerId&&hasSignature(raw.originUnitId,raw.slot))item.originUnitId=raw.originUnitId;if(item.quality===6&&!item.legacy&&typeof raw.signature==="number"&&Number.isFinite(raw.signature))item.signature=Math.max(0,Math.min(1,raw.signature));if(raw.q7===true&&item.quality===6&&!item.legacy)item.q7=true;else if(q7Fails(raw)&&item.quality===6&&!item.legacy)item.q7Fails=q7Fails(raw);const specialIds=new Set(equipmentSpecialEffects(item).map(effect=>effect.id));item.extraSpecialEffects=[];if(item.quality===6&&!item.legacy)for(const effect of Array.isArray(raw.extraSpecialEffects)?raw.extraSpecialEffects:[]){if(item.extraSpecialEffects.length>=EQUIPMENT_MAX_SPECIALS-(isSignatureItem(item)?3:2))break;if(!effect||specialIds.has(effect.id)||EQUIPMENT_SPECIALS[effect.id]?.slot!==item.slot)continue;specialIds.add(effect.id);item.extraSpecialEffects.push({id:effect.id,value:Math.max(0,finite(effect.value)),target:typeof effect.target==="string"?effect.target:null})}if(equipmentReforgeReward(item)){
  const waiting=raw.reforge;
  if(waiting?.pending&&typeof waiting.special==="string"){
    if(validReforgeSpecial(item,waiting.special,waiting.pending)){const{place,id,value,target}=waiting.pending;item.reforge={special:waiting.special,pending:waiting.special===REFORGE_SIGNATURE?{place:place}:{id:id,value:value,target:typeof target==="string"?target:null}}}
  }else if(waiting?.pending){const pending=sanitizeRoll(waiting.pending);if(validReforgeRoll(item,waiting.index,pending))item.reforge={index:waiting.index,pending:pending}}
  if(raw.destructionProtection===true&&!isQ7(item))item.destructionProtection=true;
}return item};export const normalizeEquipmentState=raw=>{const state=createEquipmentState();if(!raw||typeof raw!=="object")return state;state.nextId=Math.max(1,Math.floor(finite(raw.nextId,1)));state.targetUnitId=typeof raw.targetUnitId==="string"?raw.targetUnitId:null;state.extraTargetUnitIds=(Array.isArray(raw.extraTargetUnitIds)?raw.extraTargetUnitIds:[]).filter((id,index,list)=>typeof id==="string"&&id&&id!==state.targetUnitId&&list.indexOf(id)===index).slice(0,2);state.policy=sanitizePolicy(raw.policy);state.autoSalvage=sanitizeAutoSalvage(raw.autoSalvage);state.reforgeCrystals=equipmentReforgeCrystals(raw);state.q7Told=raw.q7Told===true;state.q7RoomSeen=raw.q7RoomSeen===true;const version=finite(raw.uiVersion);const ids=new Set;for(const[id,source]of Object.entries(raw.byUnit||{})){if(!source||typeof source!=="object")continue;const unit=ensureEquipmentUnit(state,id);unit.migrated=source.migrated===true;for(const location of["items","inbox"]){for(const value of Array.isArray(source[location])?source[location]:[]){const item=sanitizeItem(value,id);if(!item||ids.has(item.instanceId))continue;if(!item.legacy&&item.quality===6&&item.generationVersion<2){for(const roll of[item.baseRoll,...item.affixes])if(roll)roll.value=round(roll.value*EQUIPMENT_Q6_BOOST.stats);if(item.specialEffect)item.effectParameters.value=round(item.effectParameters.value*EQUIPMENT_Q6_BOOST.special);item.generationVersion=2}if(!item.legacy&&item.generationVersion<3){if(item.specialEffect==="concentrate")item.effectParameters.value=round(item.effectParameters.value*.5);if(item.secondSpecialEffect==="concentrate")item.secondEffectParameters.value=round(item.secondEffectParameters.value*.5);for(const effect of item.extraSpecialEffects)if(effect.id==="concentrate")effect.value=round(effect.value*.5);item.generationVersion=3}if(!item.legacy&&item.generationVersion<6){for(const[id,parameters]of specialParameters(item))parameters.value=round(rescaleSpecialV6(id,parameters.value,item.quality));item.generationVersion=6}if(!item.legacy&&item.generationVersion<7){for(const[id,parameters]of specialParameters(item))parameters.value=round(rescaleSpecialV7(id,parameters.value,item.quality));item.generationVersion=7}ids.add(item.instanceId);const serial=/^eq-(\d+)$/.exec(item.instanceId);if(serial)state.nextId=Math.max(state.nextId,Number(serial[1])+1);unit[location].push(item)}}const validSlots=slots=>Object.fromEntries(EQUIPMENT_SLOTS.map(slot=>[slot,unit.items.some(i=>i.instanceId===slots?.[slot]&&i.slot===slot)?slots[slot]:null]));unit.equipped=validSlots(source.pending||source.equipped);unit.pending=null;unit.sets=Array.from({length:EQUIPMENT_SET_COUNT},(_,n)=>source.sets?.[n]?{name:String(source.sets[n].name||"").slice(0,40),...validSlots(source.sets[n])}:null);if(version<2){for(const item of[...unit.items,...unit.inbox])item.firstSpecial=false;unit.sets=Array.from({length:EQUIPMENT_SET_COUNT},()=>null)}if(version===2){for(const item of[...unit.items,...unit.inbox])if(item.locked&&!item.legacy&&item.reasons.includes("first"))item.locked=false}unit.seenSpecials=[...new Set((Array.isArray(source.seenSpecials)?source.seenSpecials:[]).filter(v=>Object.hasOwn(EQUIPMENT_SPECIALS,v)))];unit.policy=source.policy?sanitizePolicy(source.policy):null;unit.found=Math.max(0,finite(source.found));unit.suspended=Math.max(0,finite(source.suspended));unit.bestOverkill=Math.max(1,finite(source.bestOverkill,1));unit.inheritedJewelAttack=Math.max(0,Math.min(3,finite(source.inheritedJewelAttack,Math.max(0,...unit.items.filter(i=>i.legacy&&i.slot==="jewel").map(i=>finite(i.legacyBonuses?.jewelAttackBonus)*.1)))))}if(raw.ledger&&typeof raw.ledger==="object"){for(const key of["found","salvaged","mana","suspended","since"])state.ledger[key]=Math.max(0,finite(raw.ledger[key]));state.ledger.notable=(Array.isArray(raw.ledger.notable)?raw.ledger.notable:[]).slice(-200).filter(r=>r&&typeof r.itemId==="string"&&typeof r.ownerUnitId==="string").map(r=>({itemId:r.itemId,ownerUnitId:r.ownerUnitId,reasons:(r.reasons||[]).filter(v=>typeof v==="string"),createdAt:finite(r.createdAt)}))}if(raw.lifetime?.version===1){for(const key of Object.keys(state.lifetime).filter(key=>key!=="version")){state.lifetime[key]=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Math.floor(finite(raw.lifetime[key]))))}}else{for(const owner of Object.values(state.byUnit)){for(const item of[...owner.items,...owner.inbox])recordAcquisition(state.lifetime,item)}}return state};const replaceClashingQuickcast=(owner,unitId)=>{if(!signatureRefuses(unitId,"quickcast"))return;for(const item of[...owner.items,...owner.inbox]){const worn=new Set(equipmentSpecialEffects(item).map(effect=>effect.id));if(!worn.has("quickcast")||!isSignatureItem(item))continue;const id=["sustain","amplify","chorus"].find(candidate=>!worn.has(candidate));if(!id)continue;const change=parameters=>{parameters.value=round(convertSpecialValue("quickcast",id,parameters.value,item.quality))};if(item.specialEffect==="quickcast"){item.specialEffect=id;change(item.effectParameters)}else if(item.secondSpecialEffect==="quickcast"){item.secondSpecialEffect=id;change(item.secondEffectParameters)}else for(const effect of item.extraSpecialEffects)if(effect.id==="quickcast"){change(effect);effect.id=id}}};export const migrateUnitEquipment=(state,unitRecord)=>{const owner=ensureEquipmentUnit(state,unitRecord.id);replaceClashingQuickcast(owner,unitRecord.id);if(owner.migrated)return false;const legacy={jewelAttackBonus:Math.max(0,Math.min(30,finite(unitRecord.jewelAttackBonus))),jewelTraitBonus:Math.max(0,Math.min(10,finite(unitRecord.jewelTraitBonus))),weaponCritRateBonus:Math.max(0,Math.min(10,finite(unitRecord.weaponCritRateBonus))),weaponCritMultBonus:Math.max(0,Math.min(3,finite(unitRecord.weaponCritMultBonus)))};owner.inheritedJewelAttack=legacy.jewelAttackBonus*.1;for(const slot of EQUIPMENT_SLOTS){const exists=slot==="jewel"?legacy.jewelAttackBonus>0||legacy.jewelTraitBonus>0:legacy.weaponCritRateBonus>0||legacy.weaponCritMultBonus>0;if(!exists)continue;const instanceId=`legacy:${unitRecord.id}:${slot}`;if(!owner.items.some(i=>i.instanceId===instanceId))owner.items.push({instanceId:instanceId,ownerUnitId:unitRecord.id,slot:slot,baseType:"legacy",quality:1,baseRoll:null,affixes:[],specialEffect:null,effectParameters:{},createdAt:0,source:"migration",generationVersion:1,locked:false,legacy:true,legacyBonuses:{...legacy},unread:false,firstSpecial:false,reasons:[]});owner.equipped[slot]||=instanceId}owner.migrated=true;return true};const rollSpecialParameters=(specialEffect,unit,level,progress,random)=>{const effectParameters={};if(!specialEffect)return effectParameters;const definition=EQUIPMENT_SPECIALS[specialEffect];const gradePosition=(level-1+(equipmentRollFactor(progress,random)-.6)/.4)/6;effectParameters.value=round((definition.min+(definition.max-definition.min)*gradePosition)*(level===6?EQUIPMENT_Q6_BOOST.special:1));if(specialEffect==="extend")effectParameters.target=pick(equipmentExtensionDirections(unit.trait),random);if(specialEffect==="concentrate"){const candidates=expandedEquipmentTargets(unit.trait.target);const col=(unit.position||0)%5;const valid=candidates.filter(target=>{const left=target==="left"||target.endsWith("_left")?1:Number(/^row_left_([234])$/.exec(target)?.[1]||0);const right=target==="right"||target.endsWith("_right")?1:Number(/^row_right_([234])$/.exec(target)?.[1]||0);return col-left>=0&&col+right<5&&(!target.startsWith("up")||unit.position>=5)});effectParameters.target=pick(valid.length?valid:candidates,random)}return effectParameters};export const generateEquipment=(state,unit,slot,{overkill:overkill=1,qualityBonus:qualityBonus=0,quality:quality=null,minQuality:minQuality=1,source:source="battle",signature:signature=null,random:random=Math.random,now:now=Date.now()}={})=>{if(!unit?.id||!EQUIPMENT_SLOTS.includes(slot))throw new Error("Equipment requires an owner and a valid slot");const q=equipmentQualityProgress(overkill);let level=quality;if(!Number.isInteger(level)||level<1||level>6){const weights=equipmentQualityWeights(q*(1+Math.max(0,Number(qualityBonus)||0)));let cursor=random()*100;level=6;for(let n=0;n<weights.length;n++){cursor-=weights[n];if(cursor<0){level=n+1;break}}}level=Math.max(level,Math.min(6,Math.max(1,Math.floor(minQuality))));const stats=applicableEquipmentStats(slot,unit.trait);const baseType=pick(Object.keys(EQUIPMENT_BASES).filter(key=>EQUIPMENT_BASES[key].slot===slot),random);const base=EQUIPMENT_BASES[baseType];const baseStat=slot==="jewel"&&!unit.trait?.type?{awakening:"attack",continuity:"speed",resonance:"critMult"}[baseType]:base.stat==="potency"&&isEquipmentShareTrait(unit.trait?.type)?"share":base.stat;const makeRoll=(stat,scale=1)=>({stat:stat,value:round(EQUIPMENT_STATS[stat].amount*scale*EQUIPMENT_QUALITY_FACTORS[level]*equipmentRollFactor(q,random))});const remaining=[...stats];const affixes=[];const own=level===6&&hasSignature(unit.id,slot)&&(signature??random()<SIGNATURE_CHANCE);const place=own?round((equipmentRollFactor(q,random)-.6)/.4):null;const affixCount=own?Math.max(...EQUIPMENT_AFFIX_COUNTS):pick(EQUIPMENT_AFFIX_COUNTS,random);const strong=own&&!(equipmentAptitude(unit.id,baseStat)>0)?remaining.find(stat=>equipmentAptitude(unit.id,stat)>0):null;if(strong){remaining.splice(remaining.indexOf(strong),1);affixes.push(makeRoll(strong))}while(affixes.length<affixCount&&remaining.length){const stat=pick(remaining,random);remaining.splice(remaining.indexOf(stat),1);affixes.push(makeRoll(stat))}const candidates=applicableEquipmentSpecials(slot,unit.trait).filter(id=>!(own&&slot==="jewel"&&signatureRefuses(unit.id,id)));const specialRoll=candidates.length?random():1;const specialEffect=specialRoll<EQUIPMENT_SPECIAL_CHANCE?pick(candidates,random):null;const makeSpecialParameters=specialEffect=>rollSpecialParameters(specialEffect,unit,level,q,random);const effectParameters=makeSpecialParameters(specialEffect);const secondCandidates=candidates.filter(id=>id!==specialEffect);const secondSpecialEffect=level===6&&specialRoll<EQUIPMENT_DOUBLE_SPECIAL_CHANCE&&secondCandidates.length?pick(secondCandidates,random):null;const secondEffectParameters=makeSpecialParameters(secondSpecialEffect);return{instanceId:`eq-${state.nextId++}`,ownerUnitId:unit.id,slot:slot,baseType:baseType,quality:level,baseRoll:makeRoll(baseStat,base.scale),affixes:affixes,specialEffect:specialEffect,effectParameters:effectParameters,secondSpecialEffect:secondSpecialEffect,secondEffectParameters:secondEffectParameters,createdAt:now,extraSpecialEffects:[],...own?{signature:place}:{},source:source,generationVersion:EQUIPMENT_VERSION,locked:false,legacy:false,legacyBonuses:null,unread:true,firstSpecial:false,reasons:[]}};export const equippedItems=(state,ownerId,selection=null)=>{const owner=state.byUnit[String(ownerId)];if(!owner)return[];const slots=selection||owner.equipped;return EQUIPMENT_SLOTS.map(slot=>owner.items.find(i=>i.instanceId===slots[slot]&&i.slot===slot)).filter(Boolean)};export const getEquipmentModifiers=(state,ownerId,selection=null)=>{const result={attack:0,speed:0,critRate:0,critMult:0,proc:0,duration:0,potency:0,share:0,procFlat:0,weaponSpecial:null,jewelSpecial:null,weaponSpecials:[],jewelSpecials:[],weaponSignature:null,jewelSignature:null,hasWeapon:false,hasJewel:false,qualityWeapon:0,qualityJewel:0};for(const item of equippedItems(state,ownerId,selection)){result[item.slot==="weapon"?"hasWeapon":"hasJewel"]=true;result[item.slot==="weapon"?"qualityWeapon":"qualityJewel"]=item.quality;const attackBeforeItem=result.attack;if(item.legacy){const old=item.legacyBonuses||{};if(item.slot==="jewel"){result.attack+=finite(old.jewelAttackBonus)*.1;result.procFlat+=finite(old.jewelTraitBonus)/100}else{result.critRate+=finite(old.weaponCritRateBonus);result.critMult+=legacyCritMult(old)}}const scale=equipmentRollScale(item);for(const roll of[item.baseRoll,...item.affixes])if(roll&&Object.hasOwn(EQUIPMENT_STATS,roll.stat))result[roll.stat]+=roll.value*scale*equipmentAptitudeFactor(ownerId,roll.stat);if(item.slot==="jewel")result.attack=attackBeforeItem+Math.max(result.attack-attackBeforeItem,finite(state.byUnit[String(ownerId)]?.inheritedJewelAttack));const specials=equipmentSpecialEffects(item).map(effect=>({...effect,itemId:item.instanceId}));result[item.slot+"Specials"]=specials;result[item.slot+"Special"]=specials[0]||null;const own=equipmentSignature(item);result[item.slot+"Signature"]=own&&{...own,itemId:item.instanceId}}return result};export const equipmentIsProtected=(state,ownerId,item)=>{const owner=state.byUnit[String(ownerId)];if(!owner||!item)return true;return Boolean(item.locked||item.reforge?.pending||Object.values(owner.equipped).includes(item.instanceId)||Object.values(owner.pending||{}).includes(item.instanceId))};const specialFamily=item=>[...equipmentSpecialEffects(item).map(effect=>[effect.id,effect.target||""].join(":")).sort(),...isSignatureItem(item)?["own"]:[]].join(",");const familyKey=item=>[item.slot,item.baseType,specialFamily(item),item.baseRoll?.stat||"",item.affixes.map(r=>r.stat).sort().join(",")].join("|");const itemVector=item=>{const result=Object.fromEntries(Object.keys(EQUIPMENT_STATS).map(k=>[k,0]));for(const roll of[item.baseRoll,...item.affixes])if(roll)result[roll.stat]+=roll.value*equipmentRollScale(item);for(const effect of equipmentSpecialEffects(item))result["special:"+effect.id]=effect.value||0;if(isSignatureItem(item))result.signature=item.signature;return result};export const equipmentDominates=(better,worse)=>{if(better.legacy||worse.legacy||familyKey(better)!==familyKey(worse))return false;const a=itemVector(better),b=itemVector(worse);return Object.keys(a).every(key=>a[key]>=b[key])};const presetFamily=item=>[item.slot,item.baseType,specialFamily(item)].join("|");const presetScore=(item,preset)=>{const vector=itemVector(item);return preset.stats.reduce((sum,stat)=>sum+vector[stat]/EQUIPMENT_STATS[stat].amount,0)+equipmentSpecialEffects(item).reduce((sum,effect)=>sum+(preset.specials.includes(effect.id)?2+(effect.value||0):0),0)};export const planEquipmentCleanup=(state,ownerId,overridePolicy=null)=>{const owner=state.byUnit[String(ownerId)];if(!owner)return[];const items=getEquipmentItems(state,ownerId);const policy=sanitizePolicy(overridePolicy||owner.policy||state.policy);const candidates=new Map;for(let n=0;n<items.length;n++){const item=items[n];if(item.quality>policy.maxQuality||equipmentIsProtected(state,ownerId,item,{automatic:true}))continue;if(items.some((other,index)=>index!==n&&equipmentDominates(other,item)&&(!equipmentDominates(item,other)||index<n)))candidates.set(item.instanceId,"dominated")}if(policy.preset!=="safe"){const preset=EQUIPMENT_PRESETS[policy.preset];const relevantSlot=["damage","critical"].includes(policy.preset)?"weapon":"jewel";const groups=new Map;for(const item of items){if(item.slot!==relevantSlot||item.legacy)continue;const key=presetFamily(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item)}for(const group of groups.values()){group.sort((a,b)=>presetScore(b,preset)-presetScore(a,preset)||a.createdAt-b.createdAt);for(const item of group.slice(policy.keepPerFamily))if(item.quality<=policy.maxQuality&&!equipmentIsProtected(state,ownerId,item,{automatic:true}))candidates.set(item.instanceId,"preset")}}return[...candidates].map(([itemId,reason])=>({itemId:itemId,reason:reason}))};let crushHeir=()=>null;export const crushedGoTo=heir=>{crushHeir=heir||(()=>null)};const handDown=(state,removed)=>{const heir=crushHeir();if(!heir)return 0;const to=ensureEquipmentUnit(state,heir);let count=0;for(const item of removed.filter(item=>isSignatureItem(item)&&item.ownerUnitId!==heir).sort((a,b)=>b.signature-a.signature)){if(!equipmentFreeSpace(state,heir))break;const{reforge:reforge,autoSalvage:autoSalvage,...kept}=item;Object.assign(kept,{originUnitId:item.originUnitId||item.ownerUnitId,ownerUnitId:heir,locked:false,unread:true,reasons:[]});(to.items.length<EQUIPMENT_CAPACITY?to.items:to.inbox).push(kept);count++}return count};export const salvageEquipment=(state,ownerId,itemIds,{automatic:automatic=false,gather:gather=null}={})=>{const owner=state.byUnit[String(ownerId)];if(!owner)return{count:0,mana:0,crystals:0,ids:[]};const requested=new Set(itemIds);const removed=getEquipmentItems(state,ownerId).filter(item=>requested.has(item.instanceId)&&!equipmentIsProtected(state,ownerId,item,{automatic:automatic}));const ids=new Set(removed.map(i=>i.instanceId));const mana=removed.reduce((sum,item)=>sum+EQUIPMENT_SALVAGE_MANA[item.quality],0);const crystals=removed.reduce((sum,item)=>sum+equipmentReforgeReward(item),0);state.reforgeCrystals=safeCount(equipmentReforgeCrystals(state)+crystals);owner.items=owner.items.filter(item=>!ids.has(item.instanceId));owner.inbox=owner.inbox.filter(item=>!ids.has(item.instanceId));state.ledger.salvaged+=removed.length;state.ledger.mana+=mana;drainEquipmentInbox(state,ownerId);gather?.push(...removed);return{count:removed.length,mana:mana,crystals:crystals,ids:[...ids],passed:gather?0:handDown(state,removed)}};export const cleanupEquipment=(state,ownerId)=>{const flagged=getEquipmentItems(state,ownerId).filter(item=>item.autoSalvage);if(!flagged.length)return{count:0,mana:0,crystals:0,ids:[]};const result=salvageEquipment(state,ownerId,flagged.map(item=>item.instanceId),{automatic:true});for(const item of flagged)delete item.autoSalvage;return result};export const drainEquipmentInbox=(state,ownerId)=>{const owner=state.byUnit[String(ownerId)];if(!owner)return;while(owner.items.length<EQUIPMENT_CAPACITY&&owner.inbox.length)owner.items.push(owner.inbox.shift())};export const equipmentFreeSpace=(state,ownerId)=>{const owner=state.byUnit[String(ownerId)];return Math.max(0,EQUIPMENT_CAPACITY+EQUIPMENT_INBOX_CAPACITY-(owner?.items.length||0)-(owner?.inbox.length||0))};export const suspendEquipmentDrop=(state,ownerId)=>{const owner=ensureEquipmentUnit(state,ownerId);owner.suspended++;state.ledger.suspended++};export const receiveEquipment=(state,unit,item)=>{if(item.ownerUnitId!==unit.id)return{accepted:false,reason:"owner"};const owner=ensureEquipmentUnit(state,unit.id);if(findEquipmentItem(state,unit.id,item.instanceId))return{accepted:false,reason:"duplicate"};if(!equipmentFreeSpace(state,unit.id)&&!isSignatureItem(item))return{accepted:false,reason:"full"};item.reasons=[];if(item.quality>=5)item.reasons.push("quality");for(const effect of equipmentSpecialEffects(item))if(!owner.seenSpecials.includes(effect.id)){owner.seenSpecials.push(effect.id);if(!item.reasons.includes("first"))item.reasons.push("first")}if(owner.items.some(other=>equipmentDominates(item,other)&&!equipmentDominates(other,item)))item.reasons.push("upgrade");if(owner.items.length<EQUIPMENT_CAPACITY)owner.items.push(item);else owner.inbox.push(item);recordAcquisition(state.lifetime||=emptyLifetime(),item);owner.found++;state.ledger.found++;if(item.reasons.length){state.ledger.notable.push({itemId:item.instanceId,ownerUnitId:unit.id,reasons:[...item.reasons],createdAt:item.createdAt});state.ledger.notable=state.ledger.notable.slice(-200)}let equipped=false;if(!owner.equipped[item.slot]&&owner.items.includes(item)){owner.equipped={...owner.equipped,[item.slot]:item.instanceId};equipped=true}else{const auto=state.autoSalvage;if(auto?.enabled&&item.quality<=auto.maxQuality&&!item.locked&&!isSignatureItem(item))item.autoSalvage=true}return{accepted:true,item:item,equipped:equipped,location:owner.items.includes(item)?"items":"inbox"}};export const ownsQ6=(state,ownerId,slot)=>getEquipmentItems(state,ownerId).some(item=>item.slot===slot&&item.quality===6&&!item.legacy);export const rollSignature=(unitId,slot,random=Math.random)=>hasSignature(unitId,slot)&&random()<SIGNATURE_CHANCE;export const grantOwnQ6=(state,unit,slot,{overkill:overkill=1,signature:signature=null,random:random=Math.random,now:now=Date.now()}={})=>{const cleaned=cleanupEquipment(state,unit.id);const item=generateEquipment(state,unit,slot,{quality:6,overkill:overkill,source:"reel",signature:signature,random:random,now:now});const worth=EQUIPMENT_SALVAGE_MANA[item.quality];if(equipmentFreeSpace(state,unit.id)<1&&!isSignatureItem(item)){const crystals=equipmentReforgeReward(item);state.reforgeCrystals=safeCount(equipmentReforgeCrystals(state)+crystals);return{item:item,kept:false,equipped:false,worth:worth,mana:cleaned.mana+worth,salvaged:cleaned.count,crystals:cleaned.crystals+crystals}}const received=receiveEquipment(state,unit,item);const after=cleanupEquipment(state,unit.id);return{item:item,kept:!after.ids.includes(item.instanceId),equipped:received.equipped,worth:worth,mana:cleaned.mana+after.mana,salvaged:cleaned.count+after.count,crystals:cleaned.crystals+after.crystals}};export const queueEquipment=(state,unit,slot,itemId)=>{if(!(unit?.constellation>0)||!EQUIPMENT_SLOTS.includes(slot))return false;const owner=ensureEquipmentUnit(state,unit.id);if(itemId!==null&&!owner.items.some(item=>item.instanceId===itemId&&item.slot===slot&&item.ownerUnitId===unit.id))return false;owner.pending={...owner.pending||owner.equipped,[slot]:itemId};return true};export const applyPendingEquipment=(state,units)=>{const changed=[];for(const unit of units){const owner=state.byUnit[unit.id];if(!owner?.pending||!(unit.constellation>0))continue;owner.equipped={...owner.pending};owner.pending=null;changed.push(unit.id)}return changed};export const saveEquipmentSet=(state,ownerId,index,name="")=>{if(!Number.isInteger(index)||index<0||index>=EQUIPMENT_SET_COUNT)return false;const owner=ensureEquipmentUnit(state,ownerId);owner.sets[index]={name:String(name).slice(0,40),...owner.pending||owner.equipped};return true};export const queueEquipmentSet=(state,unit,index)=>{const owner=state.byUnit[unit.id],set=owner?.sets[index];if(!set||!(unit.constellation>0))return false;if(EQUIPMENT_SLOTS.some(slot=>set[slot]&&!owner.items.some(i=>i.instanceId===set[slot]&&i.slot===slot)))return false;owner.pending=Object.fromEntries(EQUIPMENT_SLOTS.map(slot=>[slot,set[slot]||null]));return true};export const setEquipmentFocus=(state,unit,itemId,target)=>{const item=findEquipmentItem(state,unit.id,itemId);if(!item||!equipmentSpecialEffects(item).some(effect=>effect.id==="concentrate")||!expandedEquipmentTargets(unit.trait?.target).includes(target))return false;const parameters=item.specialEffect==="concentrate"?item.effectParameters:item.secondSpecialEffect==="concentrate"?item.secondEffectParameters:item.extraSpecialEffects?.find(effect=>effect.id==="concentrate");if(!parameters)return false;parameters.target=target;return true};export const setEquipmentPolicy=(state,ownerId,policy)=>{if(ownerId)ensureEquipmentUnit(state,ownerId).policy=policy?sanitizePolicy(policy):null;else state.policy=sanitizePolicy(policy)};export const acknowledgeEquipmentItem=(state,ownerId,itemId,{releaseFirst:releaseFirst=false}={})=>{const item=findEquipmentItem(state,ownerId,itemId);if(!item)return;item.unread=false;if(releaseFirst)item.firstSpecial=false};export const clearEquipmentLedger=state=>{state.ledger=emptyLedger()};export const equipEquipment=(state,unit,slot,itemId)=>{if(!unit?.id||!EQUIPMENT_SLOTS.includes(slot))return false;const owner=ensureEquipmentUnit(state,unit.id);if(owner.pending){owner.equipped={...owner.pending};owner.pending=null}if(itemId!==null){const waiting=owner.inbox.findIndex(i=>i.instanceId===itemId&&i.slot===slot);if(waiting>=0)owner.items.push(...owner.inbox.splice(waiting,1));const item=owner.items.find(i=>i.instanceId===itemId&&i.slot===slot);if(!item)return false;item.unread=false}if((owner.equipped[slot]||null)===itemId)return false;owner.equipped={...owner.equipped,[slot]:itemId};return true};export const setEquipmentAutoSalvage=(state,settings)=>{state.autoSalvage=sanitizeAutoSalvage({...state.autoSalvage,...settings});return state.autoSalvage};export const bulkSalvageCandidates=(state,ownerIds,qualities,{includeUnread:includeUnread=true}={})=>{const wanted=new Set(qualities.filter(q=>q>=1&&q<=6));const result=[];for(const ownerId of ownerIds){for(const item of getEquipmentItems(state,ownerId)){if(!wanted.has(item.quality)||item.legacy||!includeUnread&&item.unread)continue;if(equipmentIsProtected(state,ownerId,item)||isSignatureItem(item)||isQ7(item)||q7Fails(item)>0)continue;result.push({ownerId:String(ownerId),item:item})}}return result};export const bulkSalvageEquipment=(state,candidates)=>{const byOwner=new Map;for(const{ownerId:ownerId,item:item}of candidates){if(!byOwner.has(ownerId))byOwner.set(ownerId,[]);byOwner.get(ownerId).push(item.instanceId)}const result={count:0,mana:0,crystals:0,byOwner:{},passed:0},gathered=[];for(const[ownerId,ids]of byOwner){const done=salvageEquipment(state,ownerId,ids,{gather:gathered});result.count+=done.count;result.mana+=done.mana;result.crystals+=done.crystals;if(done.mana)result.byOwner[ownerId]=done.mana}result.passed=handDown(state,gathered);return result};export const SIGNATURE_KEEP=Object.freeze(["worn","locked","reforge","q7","tried","stronger","best"]);export const signatureCrushPlan=(state,ownerIds)=>{const plan={open:isQ7Open(state),crush:[],kept:[]};if(!plan.open)return plan;for(const id of ownerIds){const ownerId=String(id),owner=state.equipment.byUnit[ownerId];if(!owner)continue;const mine=getEquipmentItems(state.equipment,ownerId).filter(isSignatureItem);const strong=new Map;for(const slot of EQUIPMENT_SLOTS){const items=mine.filter(item=>item.slot===slot),worn=items.find(item=>item.instanceId===owner.equipped[slot]);if(worn){for(const item of items)if(item.signature>worn.signature)strong.set(item,"stronger")}else if(items.length)strong.set(items.reduce((best,item)=>item.signature>best.signature?item:best),"best")}for(const item of mine){const inUse=[...Object.values(owner.equipped),...Object.values(owner.pending||{})].includes(item.instanceId);const reason=inUse?"worn":item.locked?"locked":equipmentIsProtected(state.equipment,ownerId,item)?"reforge":isQ7(item)?"q7":q7Fails(item)>0?"tried":strong.get(item)||null;if(reason)plan.kept.push({ownerId:ownerId,item:item,reason:reason});else plan.crush.push({ownerId:ownerId,item:item})}}return plan};export const crushSignatureEquipment=(state,ownerIds,shownIds)=>{const shown=new Set(shownIds);return bulkSalvageEquipment(state.equipment,signatureCrushPlan(state,ownerIds).crush.filter(({item:item})=>shown.has(item.instanceId)))};export const serializeEquipmentState=state=>clone(state);export const stringifyEquipmentState=state=>JSON.stringify(state);
export const startEquipmentReforge=(state,unit,itemId,index,{range:range=false,random:random=Math.random}={})=>{
  const item=unit&&findEquipmentItem(state,unit.id,itemId);
  if(!(unit?.constellation>0)||!equipmentReforgeReward(item))return{ok:false,reason:"ineligible"};
  const current=Number.isInteger(index)&&index>=REFORGE_MAIN?reforgeRollAt(item,index):null;
  if(!current)return{ok:false,reason:"slot"};
  if(item.reforge?.pending)return{ok:false,reason:"pending"};
  if(!equipmentReforgeCrystals(state))return{ok:false,reason:"empty"};
  const legit=reforgeStats(item,unit.trait,index),others=legit.filter(stat=>stat!==current.stat);
  const candidates=range?[current.stat]:others.length?others:legit;
  if(!candidates.length)return{ok:false,reason:"ineligible"};
  const stat=pick(candidates,random);
  const pending={stat:stat,value:round(reforgeRollCeiling(item,index,stat)*equipmentRollFactor(1,random))};
  if(!validReforgeRoll(item,index,pending))return{ok:false,reason:"ineligible"};
  state.reforgeCrystals=equipmentReforgeCrystals(state)-1;
  item.reforge={index:index,pending:pending};item.unread=false;
  return{ok:true,pending:clone(pending)};
};
/* key: a special effect id on the item, or REFORGE_SIGNATURE (value only). */
export const specialRerollStatus=(state,unit,item,key,range=false)=>{
  const{reason:reason,candidates:candidates}=equipmentSpecialReforgeStatus(state,unit,item);
  if(reason==="ineligible")return{reason:"ineligible",candidates:[]};
  const own=key===REFORGE_SIGNATURE;
  if(own?!isSignatureItem(item):!equipmentSpecialEffects(item).some(effect=>effect.id===key))return{reason:"none",candidates:[]};
  const pool=range?[key]:own?[]:candidates;
  return{candidates:pool,reason:item.reforge?.pending?"pending":!pool.length?own?"signature":"exhausted":equipmentReforgeCrystals(state)<1?"empty":null};
};
export const startSpecialReroll=(state,unit,itemId,key,{range:range=false,random:random=Math.random}={})=>{
  const item=unit&&findEquipmentItem(state,unit.id,itemId);
  const{reason:reason,candidates:candidates}=specialRerollStatus(state,unit,item,key,range);
  if(reason)return{ok:false,reason:reason};
  let pending;
  if(key===REFORGE_SIGNATURE)pending={place:Math.max(0,Math.min(1,round((equipmentRollFactor(1,random)-.6)/.4)))};
  else{
    const id=pick(candidates,random),rolled=rollSpecialParameters(id,unit,6,1,random);
    const now=equipmentSpecialEffects(item).find(effect=>effect.id===key);
    pending={id:id,value:rolled.value,target:(range?now.target:rolled.target)??null};
  }
  if(!validReforgeSpecial(item,key,pending))return{ok:false,reason:"ineligible"};
  state.reforgeCrystals=equipmentReforgeCrystals(state)-1;
  item.reforge={special:key,pending:pending};item.unread=false;
  return{ok:true,pending:clone(pending)};
};
export const resolveEquipmentReforge=(state,unit,itemId,accept)=>{
  const item=unit&&findEquipmentItem(state,unit.id,itemId);
  if(!(unit?.constellation>0)||!equipmentReforgeReward(item)||!item.reforge?.pending||typeof accept!=="boolean")return{ok:false,reason:"pending"};
  const{index:index,special:special,pending:pending}=item.reforge,isSpecial=special!==undefined;
  if(accept){
    if(!(isSpecial?validReforgeSpecial(item,special,pending)&&(special===REFORGE_SIGNATURE||applicableEquipmentSpecials(item.slot,unit.trait).includes(pending.id)):validReforgeRoll(item,index,pending)&&applicableEquipmentStats(item.slot,unit.trait).includes(pending.stat)))return{ok:false,reason:"ineligible"};
    applyReforge(item,item.reforge);
    if(isSpecial&&special!==REFORGE_SIGNATURE){const owner=state.byUnit[unit.id];if(!owner.seenSpecials.includes(pending.id))owner.seenSpecials.push(pending.id)}
  }
  delete item.reforge;
  return{ok:true,changed:accept,special:isSpecial};
};
export const destructionProtectionStatus=(state,unit,item)=>{
  const status=equipmentSpecialReforgeStatus(state,unit,item);
  if(status.reason==="ineligible"||isQ7(item))return{reason:"ineligible",active:false};
  if(item.destructionProtection===true)return{reason:"active",active:true};
  return{active:false,reason:item.reforge?.pending?"pending":!status.candidates.length||!status.chance?"exhausted":equipmentReforgeCrystals(state)<DESTRUCTION_PROTECTION_COST?"empty":null};
};
export const buyDestructionProtection=(state,unit,itemId)=>{
  const item=unit&&findEquipmentItem(state,unit.id,itemId),{reason:reason}=destructionProtectionStatus(state,unit,item);
  if(reason)return{ok:false,reason:reason};
  state.reforgeCrystals=equipmentReforgeCrystals(state)-DESTRUCTION_PROTECTION_COST;
  item.destructionProtection=true;
  return{ok:true};
};
/* ---- One-click reforge: pay a flat crystal cost instead of rolling ---- */
export const BASE_MAX_COST = 50;
export const SPECIAL_MAX_COST = 50;
export const PERFECT_MAX_COST = 100;
/* Every multiset of `size` stats from `list` (repeats allowed), in a deterministic order. */
const baseMaxAffixSets = (list, size) => {
  const out = [];
  const walk = (start, picked) => {
    if (picked.length === size) { out.push(picked.slice()); return; }
    for (let i = start; i < list.length; i++) { picked.push(list[i]); walk(i, picked); picked.pop(); }
  };
  walk(0, []);
  return out;
};
const baseMaxMake = (item, baseStat, affixStats) => ({
  base: {stat: baseStat, value: round(reforgeRollCeiling(item, REFORGE_MAIN, baseStat))},
  baseType: mainBaseOf(item, baseStat),
  affixes: affixStats.map(stat => ({stat: stat, value: round(reforgeRollCeiling(item, 0, stat))}))
});
/* The base stats maxed in place. Base stats stack, so repeats are legal and sometimes best (e.g. four attack rolls): with a score callback every main stat + affix multiset is tried and the highest damage wins; keeping the current stats wins ties. Without a score the current composition is maxed in place. */
const baseMaxPlan = (item, unit, score) => {
  const stats = applicableEquipmentStats(item.slot, unit.trait);
  const bases = stats.filter(stat => mainBaseOf(item, stat));
  if (!stats.length || !bases.length) return null;
  const current = item.baseRoll?.stat;
  const baseStat = bases.includes(current) ? current : bases.includes("attack") ? "attack" : bases[0];
  const cap = Math.max(...EQUIPMENT_AFFIX_COUNTS);
  const count = Math.min(cap, Math.max(stats.length - 1, item.affixes?.length || 0));
  const keepAffixes = [];
  for (const roll of item.affixes || []) {
    if (keepAffixes.length >= count) break;
    if (stats.includes(roll?.stat)) keepAffixes.push(roll.stat);
  }
  for (const stat of stats) {
    if (keepAffixes.length >= count) break;
    if (!keepAffixes.includes(stat)) keepAffixes.push(stat);
  }
  const keep = baseMaxMake(item, baseStat, keepAffixes);
  if (typeof score !== "function") return keep;
  const evaluate = plan => {
    const trial = clone(item);
    applyBaseMax(trial, plan);
    const value = Number(score(trial));
    return Number.isFinite(value) ? value : null;
  };
  let best = keep, bestScore = evaluate(keep);
  const orderedBases = [baseStat, ...bases.filter(stat => stat !== baseStat)];
  for (const base of orderedBases) {
    for (const affixStats of baseMaxAffixSets(stats, count)) {
      if (base === baseStat && affixStats.join(",") === keepAffixes.join(",")) continue;
      const plan = baseMaxMake(item, base, affixStats);
      const value = evaluate(plan);
      if (value === null) continue;
      if (bestScore === null || value > bestScore + 1e-12) { bestScore = value; best = plan; }
    }
  }
  return best;
};
const basePlanMatches = (item, plan) => {
  if (!plan || item.baseRoll?.stat !== plan.base.stat || Math.abs(Number(item.baseRoll?.value) - plan.base.value) > 1e-5) return false;
  if (item.baseType !== plan.baseType || !Array.isArray(item.affixes) || item.affixes.length !== plan.affixes.length) return false;
  return plan.affixes.every((roll, index) => item.affixes[index]?.stat === roll.stat && Math.abs(Number(item.affixes[index]?.value) - roll.value) <= 1e-5);
};
const applyBaseMax = (item, plan) => {
  item.baseRoll = clone(plan.base);
  item.baseType = plan.baseType;
  item.affixes = clone(plan.affixes);
  item.unread = false;
};
const specialMaxValue = id => round(equipmentSpecialRange(id, 6).max);
/* Picks the free special slots: with a score callback (team damage estimate from the advisor) every combination of new effects is tried and the best one wins; without it the pool order is used. */
const specialMaxCombos = (list, size) => {
  if (size <= 0) return [[]];
  if (list.length < size) return [];
  const out = [];
  for (let i = 0; i <= list.length - size; i++) for (const rest of specialMaxCombos(list.slice(i + 1), size - 1)) out.push([list[i], ...rest]);
  return out;
};
const specialMaxEffects = (item, unit, ids, placement) => {
  const existing = new Map(equipmentSpecialEffects(item).map(effect => [effect.id, effect]));
  return ids.map(id => {
    const had = existing.get(id);
    if (had) return {id: id, parameters: {value: specialMaxValue(id), target: had.target ?? null}};
    const parameters = rollSpecialParameters(id, unit, 6, 1, () => 1);
    if (id === "extend" && placement?.extend) parameters.target = placement.extend;
    if (id === "concentrate" && placement?.concentrate) parameters.target = placement.concentrate;
    return {id: id, parameters: parameters};
  });
};
/* Special effects never repeat (the game de-duplicates them by id), so with a score callback every distinct combination of the free slots is tried and the best team-damage set wins; the current set wins ties. Without a score the existing effects are kept and maxed, filling free slots in pool order. */
const specialMaxPlan = (item, unit, score, placement) => {
  const existing = equipmentSpecialEffects(item), have = existing.map(effect => effect.id);
  const signature = isSignatureItem(item);
  /* Team-wide effects (extend / concentrate) go first so they win ties and lead the fallback order. */
  const order = id => id === "extend" ? 0 : id === "concentrate" ? 1 : 2;
  const pool = applicableEquipmentSpecials(item.slot, unit.trait)
    .filter(id => !(item.slot === "jewel" && signature && signatureRefuses(unit.id, id)));
  const need = Math.max(0, EQUIPMENT_MAX_SPECIALS - (signature ? 1 : 0));
  const valuesMax = existing.every(effect => Math.abs(Number(effect.value) - specialMaxValue(effect.id)) <= 1e-5) && (!signature || Number(item.signature) >= 1 - 1e-6);
  const currentIds = have.slice(0, need);
  const fillers = pool.filter(id => !currentIds.includes(id)).sort((a, b) => order(a) - order(b));
  while (currentIds.length < need && fillers.length) currentIds.push(fillers.shift());
  const canFill = pool.length >= need;
  let bestIds = currentIds, bestEffects = specialMaxEffects(item, unit, bestIds, placement);
  if (typeof score === "function" && canFill && pool.length > need) {
    const trial = clone(item);
    applySpecialMax(trial, {effects: bestEffects}, null);
    const initial = Number(score(trial));
    let bestScore = Number.isFinite(initial) ? initial : null;
    const sortedPool = pool.slice().sort((a, b) => order(a) - order(b));
    for (const combo of specialMaxCombos(sortedPool, need)) {
      if (combo.length === bestIds.length && combo.every(id => bestIds.includes(id))) continue;
      const effects = specialMaxEffects(item, unit, combo, placement);
      const candidate = clone(item);
      applySpecialMax(candidate, {effects: effects}, null);
      const value = Number(score(candidate));
      if (!Number.isFinite(value)) continue;
      if (bestScore === null || value > bestScore + 1e-12) { bestScore = value; bestIds = combo.slice(); bestEffects = effects; }
    }
  }
  const kept = new Set(bestIds);
  return {
    effects: bestEffects,
    picks: bestIds.filter(id => !have.includes(id)).map(id => ({id: id, parameters: bestEffects.find(effect => effect.id === id).parameters})),
    replaced: have.filter(id => !kept.has(id)),
    canFill: canFill,
    maxed: have.length === bestIds.length && bestIds.every(id => have.includes(id)) && valuesMax
  };
};
const applySpecialMax = (item, plan, owner) => {
  if (Array.isArray(plan.effects)) {
    const [first, second, ...rest] = plan.effects;
    if (first) { item.specialEffect = first.id; item.effectParameters = {value: first.parameters.value, target: first.parameters.target ?? null}; }
    else { item.specialEffect = null; item.effectParameters = null; }
    if (second) { item.secondSpecialEffect = second.id; item.secondEffectParameters = {value: second.parameters.value, target: second.parameters.target ?? null}; }
    else { item.secondSpecialEffect = null; item.secondEffectParameters = {}; }
    item.extraSpecialEffects = rest.map(effect => ({id: effect.id, value: effect.parameters.value, target: effect.parameters.target ?? null}));
  }
  if (isSignatureItem(item)) item.signature = 1;
  if (owner && Array.isArray(owner.seenSpecials)) for (const effect of plan.effects || []) if (!owner.seenSpecials.includes(effect.id)) owner.seenSpecials.push(effect.id);
  item.unread = false;
};
/* Stable fingerprint of everything one-click reforge can change; used to tell whether a plan would alter the item. */
const reforgeKey = item => JSON.stringify([
  item.baseRoll?.stat, item.baseRoll?.value, item.baseType,
  (item.affixes || []).map(roll => [roll?.stat, roll?.value]),
  item.specialEffect, item.effectParameters?.value ?? null, item.effectParameters?.target ?? null,
  item.secondSpecialEffect, item.secondEffectParameters?.value ?? null, item.secondEffectParameters?.target ?? null,
  (item.extraSpecialEffects || []).map(effect => [effect?.id, effect?.value ?? null, effect?.target ?? null]),
  isSignatureItem(item) ? Number(item.signature) : null
]);
const applyReforgePlan = (item, plan, owner) => { applyBaseMax(item, plan.base); applySpecialMax(item, plan.specials, owner); };
/* Base stats and special effects influence each other's score, so the full reforge alternates both optimisations until the item stops changing. The alternation can bounce between two states (each is locally best for the other's current choice); tracking the visited states and keeping the best-scoring state of such a loop makes repeated calls land on the same result instead of re-charging forever. */
const perfectReforgePlan = (item, unit, score, placement) => {
  const base = baseMaxPlan(item, unit, score), specials = specialMaxPlan(item, unit, score, placement);
  if (!base || typeof score !== "function") return {base: base, specials: specials};
  const build = (basePlan, specialPlan) => { const trial = clone(item); applyReforgePlan(trial, {base: basePlan, specials: specialPlan}, null); return trial; };
  const stateOf = (basePlan, specialPlan) => {
    const trial = build(basePlan, specialPlan);
    const value = Number(score(trial));
    return {base: basePlan, specials: specialPlan, key: reforgeKey(trial), score: Number.isFinite(value) ? value : -Infinity};
  };
  const bestOf = list => {
    let best = list[0];
    for (const entry of list) {
      if (entry.score > best.score + 1e-12 || (Math.abs(entry.score - best.score) <= 1e-12 && entry.key < best.key)) best = entry;
    }
    return best;
  };
  const seen = new Map(), states = [];
  let curBase = base, curSpecials = specials;
  for (let round = 0; round < 12; round++) {
    const current = stateOf(curBase, curSpecials);
    if (seen.has(current.key)) {
      const best = bestOf(states.slice(seen.get(current.key)));
      return {base: best.base, specials: best.specials};
    }
    seen.set(current.key, states.length);
    states.push(current);
    const trial = build(curBase, curSpecials);
    const nextBase = baseMaxPlan(trial, unit, score), nextSpecials = specialMaxPlan(trial, unit, score, placement);
    if (reforgeKey(build(nextBase, nextSpecials)) === current.key) return {base: curBase, specials: curSpecials};
    curBase = nextBase; curSpecials = nextSpecials;
  }
  const best = bestOf(states);
  return {base: best.base, specials: best.specials};
};
export const baseMaxStatus = (state, unit, item, {score: score} = {}) => {
  const cost = BASE_MAX_COST;
  if (!(unit?.constellation > 0) || item?.ownerUnitId !== unit.id || !equipmentReforgeReward(item)) return {reason: "ineligible", cost: cost};
  if (item.reforge?.pending) return {reason: "pending", cost: cost};
  const plan = baseMaxPlan(item, unit, score);
  if (!plan) return {reason: "ineligible", cost: cost};
  if (basePlanMatches(item, plan)) return {reason: "maxed", cost: cost};
  return {reason: equipmentReforgeCrystals(state) < cost ? "empty" : null, cost: cost};
};
export const specialMaxStatus = (state, unit, item, {score: score} = {}) => {
  const cost = SPECIAL_MAX_COST;
  if (!(unit?.constellation > 0) || item?.ownerUnitId !== unit.id || !equipmentReforgeReward(item)) return {reason: "ineligible", cost: cost};
  if (item.reforge?.pending) return {reason: "pending", cost: cost};
  const plan = specialMaxPlan(item, unit, score);
  if (!plan.canFill) return {reason: "exhausted", cost: cost};
  if (plan.maxed) return {reason: "maxed", cost: cost};
  return {reason: equipmentReforgeCrystals(state) < cost ? "empty" : null, cost: cost};
};
export const perfectReforgeStatus = (state, unit, item, {score: score, placement: placement} = {}) => {
  const cost = PERFECT_MAX_COST;
  if (!(unit?.constellation > 0) || item?.ownerUnitId !== unit.id || !equipmentReforgeReward(item)) return {reason: "ineligible", cost: cost};
  if (item.reforge?.pending) return {reason: "pending", cost: cost};
  const plan = perfectReforgePlan(item, unit, score, placement);
  if (!plan.base) return {reason: "ineligible", cost: cost};
  if (!plan.specials.canFill) return {reason: "exhausted", cost: cost};
  const trial = clone(item);
  applyReforgePlan(trial, plan, null);
  if (reforgeKey(trial) === reforgeKey(item)) return {reason: "maxed", cost: cost};
  return {reason: equipmentReforgeCrystals(state) < cost ? "empty" : null, cost: cost};
};
export const maximizeBaseReforge = (state, unit, itemId, {score: score} = {}) => {
  const item = unit && findEquipmentItem(state, unit.id, itemId);
  const {reason: reason} = baseMaxStatus(state, unit, item, {score: score});
  if (reason) return {ok: false, reason: reason};
  const plan = baseMaxPlan(item, unit, score);
  state.reforgeCrystals = equipmentReforgeCrystals(state) - BASE_MAX_COST;
  applyBaseMax(item, plan);
  return {ok: true, base: [plan.base.stat, ...plan.affixes.map(roll => roll.stat)]};
};
export const maximizeSpecialReforge = (state, unit, itemId, {score: score, placement: placement} = {}) => {
  const item = unit && findEquipmentItem(state, unit.id, itemId);
  const {reason: reason} = specialMaxStatus(state, unit, item);
  if (reason) return {ok: false, reason: reason};
  state.reforgeCrystals = equipmentReforgeCrystals(state) - SPECIAL_MAX_COST;
  const plan = specialMaxPlan(item, unit, score, placement);
  applySpecialMax(item, plan, state.byUnit[unit.id]);
  return {ok: true, picks: plan.picks.map(pick => pick.id), replaced: plan.replaced};
};
export const perfectEquipmentReforge = (state, unit, itemId, {score: score, placement: placement} = {}) => {
  const item = unit && findEquipmentItem(state, unit.id, itemId);
  const {reason: reason} = perfectReforgeStatus(state, unit, item, {score: score, placement: placement});
  if (reason) return {ok: false, reason: reason};
  const plan = perfectReforgePlan(item, unit, score, placement);
  const before = new Set(equipmentSpecialEffects(item).map(effect => effect.id));
  const afterIds = plan.specials.effects.map(effect => effect.id);
  const trial = clone(item);
  applyReforgePlan(trial, plan, null);
  if (reforgeKey(trial) === reforgeKey(item)) return {ok: false, reason: "maxed"};
  state.reforgeCrystals = equipmentReforgeCrystals(state) - PERFECT_MAX_COST;
  applyReforgePlan(item, plan, state.byUnit[unit.id]);
  return {
    ok: true,
    picks: afterIds.filter(id => !before.has(id)),
    replaced: [...before].filter(id => !afterIds.includes(id)),
    base: [plan.base.base.stat, ...plan.base.affixes.map(roll => roll.stat)]
  };
};
export const equipmentSpecialReforgeStatus=(state,unit,item)=>{if(!(unit?.constellation>0)||item?.ownerUnitId!==unit.id||!equipmentReforgeReward(item))return{reason:"ineligible",candidates:[]};const known=new Set(equipmentSpecialEffects(item).map(effect=>effect.id));const candidates=applicableEquipmentSpecials(item.slot,unit.trait).filter(id=>!known.has(id)&&!(item.slot==="jewel"&&isSignatureItem(item)&&signatureRefuses(unit.id,id)));const taken=equipmentEffectCount(item),chance=[.5,.5,.3,.1][taken]??0;const q7=isQ7(item),shielded=!q7&&item.destructionProtection===true,safe=q7||shielded,cost=q7?Q7.specialCost:EQUIPMENT_SPECIAL_REFORGE_COST;const reason=item.locked&&!safe?"locked":item.reforge?.pending?"pending":!candidates.length?"exhausted":!chance?"exhausted":equipmentReforgeCrystals(state)<cost?"empty":null;return{reason:reason,candidates:candidates,chance:chance,nextCount:taken+1,cost:cost,safe:safe,shielded:shielded}};export const reforgeEquipmentSpecial=(state,unit,itemId,{random:random=Math.random}={})=>{const item=unit&&findEquipmentItem(state,unit.id,itemId);const{reason:reason,candidates:candidates,chance:chance,cost:cost,safe:safe}=equipmentSpecialReforgeStatus(state,unit,item);if(reason)return{ok:false,reason:reason};const owner=state.byUnit[unit.id],equipped=owner.equipped[item.slot]===itemId;state.reforgeCrystals=equipmentReforgeCrystals(state)-cost;delete item.destructionProtection;if(random()>=chance+.1){if(safe)return{ok:true,destroyed:false,failed:true,equipped:equipped};owner.items=owner.items.filter(entry=>entry.instanceId!==itemId);owner.inbox=owner.inbox.filter(entry=>entry.instanceId!==itemId);for(const selection of[owner.equipped,owner.pending,...owner.sets||[]]){if(selection)for(const slot of EQUIPMENT_SLOTS)if(selection[slot]===itemId)selection[slot]=null}drainEquipmentInbox(state,unit.id);return{ok:true,destroyed:true,equipped:equipped}}const id=pick(candidates,random),parameters=rollSpecialParameters(id,unit,6,1,random);if(!item.specialEffect){item.specialEffect=id;item.effectParameters=parameters}else if(!item.secondSpecialEffect){item.secondSpecialEffect=id;item.secondEffectParameters=parameters}else(item.extraSpecialEffects||=[]).push({id:id,...parameters});if(!owner.seenSpecials.includes(id))owner.seenSpecials.push(id);item.unread=false;return{ok:true,destroyed:false,equipped:equipped,effect:{id:id,...parameters}}};export const q7Status=(state,unit,itemId)=>{const item=unit&&findEquipmentItem(state.equipment,unit.id,itemId),stock=equipmentReforgeCrystals(state.equipment);const left=Q7.sure-q7Fails(item);const reason=!isQ7Open(state)?"closed":isQ7(item)?"done":!(unit?.constellation>0)||!equipmentReforgeReward(item)?"ineligible":stock<Q7.cost?"empty":null;return{item:item,stock:stock,fails:q7Fails(item),left:left,reason:reason}};export function firstQ7Candidate(state,rankOf=()=>0){let best=null,score=[];for(const[id,owner]of Object.entries(state.equipment?.byUnit||{})){if(!(state.units?.[id]?.constellation>0))continue;const worn=Object.values(owner.equipped||{}),rank=Number(rankOf(id))||0;for(const item of owner.items){if(isQ7(item)||!equipmentReforgeReward(item))continue;const next=[(worn.includes(item.instanceId)?2:0)+(isSignatureItem(item)?1:0),-rank,item.slot==="weapon"?1:0];const at=next.findIndex((value,i)=>value!==score[i]);if(!best||at>=0&&next[at]>score[at]){best={unitId:id,itemId:item.instanceId};score=next}}}return best}export const challengeQ7=(state,unit,itemId,{random:random=Math.random}={})=>{const{item:item,reason:reason,left:left}=q7Status(state,unit,itemId);if(reason)return{ok:false,reason:reason};state.equipment.reforgeCrystals=equipmentReforgeCrystals(state.equipment)-Q7.cost;item.unread=false;const equipped=state.equipment.byUnit[String(unit.id)]?.equipped?.[item.slot]===itemId;if(left>1&&random()>=Q7.chance){item.q7Fails=q7Fails(item)+1;return{ok:true,success:false,fails:item.q7Fails,equipped:equipped}}delete item.q7Fails;item.q7=true;return{ok:true,success:true,fails:0,equipped:equipped}};
