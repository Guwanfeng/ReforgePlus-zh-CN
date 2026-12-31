import{equipmentReforgeCrystals,equipmentReforgeReward,perfectEquipmentReforge,perfectReforgeStatus,PERFECT_MAX_COST}from"../systems/equipment.js";
import{createEquipmentAdvisor}from"../systems/equipment-advisor.js";
import{hasSignature,isSignatureItem}from"../systems/signature-abilities.js";
import{isQ7}from"../systems/q7.js";
import{canReachZenith,normalizeZenithState,openZenithTiers,reachZenith}from"../systems/zenith.js";

const SLOTS=["weapon","jewel"];

export const ENDGAME_REFORGE_COST=PERFECT_MAX_COST;
/* One-click Q7 forging: 9000 crystals per item when it is done on its own, 1000 crystals per item when it is
   bundled with the one-click full reforge (the 1000 already includes the full reforge). */
export const ENDGAME_Q7_COST=9000;
export const ENDGAME_Q7_COMBO_COST=1000;

export function ownedUnits(units){
  return Object.values(units||{}).filter(unit=>unit&&unit.constellation>0);
}

// For every owned unit and each equipment slot, pick the one Q6/Q7 item that could be the final piece:
// - if the unit has a signature variant for that slot, only signature items (and Q7 items) count as
//   endgame candidates; when only non-signature Q6 is owned the slot is skipped, so crystals are never
//   spent on a stopgap piece that best-gear would replace once the signature drop arrives;
// - otherwise the best-ranked Q6/Q7 item of that slot is picked.
export function endgameReforgeTargets(equipment,units,{placeOf=null}={}){
  const targets=[];
  let skippedNoSignature=0;
  if(!equipment?.byUnit)return{targets,skippedNoSignature};
  for(const unit of ownedUnits(units)){
    const id=String(unit.id);
    const owner=equipment.byUnit[id];
    if(!owner)continue;
    for(const slot of SLOTS){
      const items=[...(owner.items||[]),...(owner.inbox||[])].filter(item=>item&&item.slot===slot&&equipmentReforgeReward(item));
      if(!items.length)continue;
      const needsSignature=hasSignature(unit.id,slot);
      const pool=needsSignature?items.filter(item=>isQ7(item)||isSignatureItem(item)):items;
      if(!pool.length){skippedNoSignature++;continue}
      let best=null;
      try{
        const advisor=createEquipmentAdvisor(equipment,unit,placeOf?placeOf(unit):{});
        best=advisor.rank(slot,pool)[0]||null;
      }catch(error){best=null}
      if(!best)best=pool.slice().sort((a,b)=>(b.quality-a.quality)||((b.createdAt||0)-(a.createdAt||0)))[0];
      if(best)targets.push({unit:unit,unitId:id,slot:slot,item:best,needsSignature:needsSignature});
    }
  }
  return{targets:targets,skippedNoSignature:skippedNoSignature};
}

// Raises a Q6 item to Q7 the same way the game's own Q7 challenge does on success:
// all base/affix values count x3 (equipmentRollScale), signature and special effects stay as they are.
export function forgeQ7(item){
  if(!item||isQ7(item)||item.quality!==6||item.legacy)return false;
  delete item.q7Fails;
  item.q7=true;
  item.unread=false;
  return true;
}

// One-click Q7 only: forges every endgame target that is still Q6 to Q7 (9000 crystals each, no reforge).
// Requires Q7 to be unlocked in the game (challenge stage 40 cleared); otherwise nothing is charged.
export async function forgeEndgameQ7(equipment,units,{placeOf=null,q7Open=false,onProgress=null,yieldNow=null}={}){
  const{targets,skippedNoSignature}=endgameReforgeTargets(equipment,units,{placeOf});
  const result={total:targets.length,locked:!q7Open,forged:0,alreadyQ7:0,pending:0,ineligible:0,spent:0,unprocessed:0,skippedNoSignature:skippedNoSignature,changedUnits:new Set(),items:[]};
  if(!q7Open)return result;
  const remainingNeeding=from=>targets.slice(from).filter(target=>!isQ7(target.item)&&!target.item.reforge?.pending).length;
  for(let index=0;index<targets.length;index++){
    const{unit,unitId,slot,item}=targets[index];
    if(yieldNow)await yieldNow();
    if(onProgress)onProgress(index,targets.length);
    if(isQ7(item)){result.alreadyQ7++;continue}
    if(item.reforge?.pending){result.pending++;continue}
    if(!equipmentReforgeReward(item)||!(unit?.constellation>0)){result.ineligible++;continue}
    if(equipmentReforgeCrystals(equipment)<ENDGAME_Q7_COST){result.unprocessed=remainingNeeding(index);break}
    if(!forgeQ7(item)){result.ineligible++;continue}
    equipment.reforgeCrystals=equipmentReforgeCrystals(equipment)-ENDGAME_Q7_COST;
    result.forged++;
    result.spent+=ENDGAME_Q7_COST;
    result.items.push({unitId:unitId,slot:slot,itemId:item.instanceId,forgedQ7:true});
    if(equipment.byUnit[unitId]?.equipped?.[slot]===item.instanceId)result.changedUnits.add(unitId);
  }
  return result;
}

// Runs the mod's one-click "perfect reforge" on every endgame target, and (when Q7 is unlocked) forges
// the Q6 targets to Q7 first:
// - Q6 target forged to Q7 + full reforge: 1000 crystals in total (combo price, the full reforge is included);
// - Q6 target forged to Q7 that was already maxed: 1000 crystals (combo price);
// - target that already is Q7: only the full reforge, 100 crystals (0 when already maxed);
// - without Q7 unlocked this is exactly the old full-reforge-only run (100 crystals each).
export async function reforgeEndgameTargets(equipment,units,{placeOf=null,scoreFor=null,placementFor=null,q7Open=false,onProgress=null,yieldNow=null}={}){
  const{targets,skippedNoSignature}=endgameReforgeTargets(equipment,units,{placeOf});
  const result={total:targets.length,forgedQ7:0,reforged:0,maxed:0,pending:0,exhausted:0,ineligible:0,spent:0,unprocessed:0,skippedNoSignature:skippedNoSignature,changedUnits:new Set(),items:[]};
  const remainingNeeding=from=>targets.slice(from).filter(target=>!(q7Open&&!isQ7(target.item))&&!target.item.reforge?.pending).length;
  for(let index=0;index<targets.length;index++){
    const{unit,unitId,slot,item}=targets[index];
    if(yieldNow)await yieldNow();
    if(onProgress)onProgress(index,targets.length);
    if(item.reforge?.pending){result.pending++;continue}
    const equipped=()=>equipment.byUnit[unitId]?.equipped?.[slot]===item.instanceId;
    let res=null;
    let forged=false;
    try{
      const score=()=>typeof scoreFor==="function"?scoreFor(item):undefined;
      const placement=typeof placementFor==="function"?placementFor(unit,item,slot):undefined;
      if(q7Open&&!isQ7(item)){
        // Check the item can be perfected before paying the combo price.
        const pre=perfectReforgeStatus(equipment,unit,item,{score:score(),placement:placement});
        if(pre.reason==="exhausted"){result.exhausted++;continue}
        if(pre.reason==="ineligible"){result.ineligible++;continue}
        if(equipmentReforgeCrystals(equipment)<ENDGAME_Q7_COMBO_COST){result.unprocessed=remainingNeeding(index);break}
        if(!forgeQ7(item)){result.ineligible++;continue}
        equipment.reforgeCrystals=equipmentReforgeCrystals(equipment)-ENDGAME_Q7_COMBO_COST;
        forged=true;
        result.forgedQ7++;
        result.spent+=ENDGAME_Q7_COMBO_COST;
        result.items.push({unitId:unitId,slot:slot,itemId:item.instanceId,forgedQ7:true});
        if(equipped())result.changedUnits.add(unitId);
        if(pre.reason==="maxed")continue;
        // The combo price already includes the full reforge: lend the 100 that perfectEquipmentReforge charges,
        // so the net price stays 1000 even when only 1000 crystals are left.
        equipment.reforgeCrystals=equipmentReforgeCrystals(equipment)+PERFECT_MAX_COST;
        res=perfectEquipmentReforge(equipment,unit,item.instanceId,{score:score(),placement:placement});
        if(!(res&&res.ok))equipment.reforgeCrystals=equipmentReforgeCrystals(equipment)-PERFECT_MAX_COST;
      }else{
        res=perfectEquipmentReforge(equipment,unit,item.instanceId,{score:score(),placement:placement});
      }
    }catch(error){res={ok:false,reason:"ineligible"}}
    if(res&&res.ok){
      result.reforged++;
      if(!forged)result.spent+=PERFECT_MAX_COST;
      result.items.push({unitId:unitId,slot:slot,itemId:item.instanceId,picks:res.picks||[],replaced:res.replaced||[]});
      if(equipped())result.changedUnits.add(unitId);
    }else if(res){
      const reason=res.reason||"ineligible";
      if(reason==="maxed")result.maxed++;
      else if(reason==="pending")result.pending++;
      else if(reason==="exhausted")result.exhausted++;
      else if(reason==="empty"){result.unprocessed=remainingNeeding(index+1);break}
      else result.ineligible++;
    }
  }
  return result;
}

// Spends the current zenith dew stock: every unit that can reach zenith does so, tier after tier,
// as long as its tier is open and its dew stock lasts. No power-based ordering is applied.
export function ascendAllZenith(state,{now=Date.now(),refreshUnit=null}={}){
  const report={unlocked:false,opened:[],risen:[],byTier:{},remaining:{}};
  if(!state)return report;
  if(!state.zenith)state.zenith=normalizeZenithState(null);
  const opened=openZenithTiers(state);
  report.unlocked=opened.length>0;
  report.opened=opened.slice();
  if(report.unlocked){
    const units=ownedUnits(state.units);
    for(let pass=0;pass<64;pass++){
      let changed=false;
      for(const unit of units){
        if(!canReachZenith(state,unit))continue;
        const res=reachZenith(state,unit.id,now);
        if(!res)continue;
        changed=true;
        report.risen.push({unitId:String(unit.id),tier:res.tier});
        report.byTier[res.tier]=(report.byTier[res.tier]||0)+1;
      }
      if(!changed)break;
    }
    if(report.risen.length&&typeof refreshUnit==="function"){
      for(const unit of units){try{refreshUnit(unit)}catch(error){}}
    }
  }
  for(const tier of Object.keys(state.zenith.stock||{}))report.remaining[tier]=state.zenith.stock[tier];
  return report;
}
