import{equipmentReforgeReward,perfectEquipmentReforge,PERFECT_MAX_COST}from"../systems/equipment.js";
import{createEquipmentAdvisor}from"../systems/equipment-advisor.js";
import{hasSignature,isSignatureItem}from"../systems/signature-abilities.js";
import{isQ7}from"../systems/q7.js";
import{canReachZenith,normalizeZenithState,openZenithTiers,reachZenith}from"../systems/zenith.js";

const SLOTS=["weapon","jewel"];

export const ENDGAME_REFORGE_COST=PERFECT_MAX_COST;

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

// Runs the mod's own one-click "perfect reforge" (100 crystals each) on every endgame target.
export async function reforgeEndgameTargets(equipment,units,{placeOf=null,scoreFor=null,placementFor=null,onProgress=null,yieldNow=null}={}){
  const{targets,skippedNoSignature}=endgameReforgeTargets(equipment,units,{placeOf});
  const result={total:targets.length,reforged:0,maxed:0,pending:0,exhausted:0,ineligible:0,spent:0,unprocessed:0,skippedNoSignature:skippedNoSignature,changedUnits:new Set(),items:[]};
  for(let index=0;index<targets.length;index++){
    const{unit,unitId,slot,item}=targets[index];
    if(yieldNow)await yieldNow();
    if(onProgress)onProgress(index,targets.length);
    let res;
    try{
      const score=typeof scoreFor==="function"?scoreFor(item):undefined;
      const placement=typeof placementFor==="function"?placementFor(unit,item,slot):undefined;
      res=perfectEquipmentReforge(equipment,unit,item.instanceId,{score:score,placement:placement});
    }catch(error){res={ok:false,reason:"ineligible"}}
    if(res&&res.ok){
      result.reforged++;
      result.spent+=PERFECT_MAX_COST;
      result.items.push({unitId:unitId,slot:slot,itemId:item.instanceId,picks:res.picks||[],replaced:res.replaced||[]});
      if(equipment.byUnit[unitId]?.equipped?.[slot]===item.instanceId)result.changedUnits.add(unitId);
    }else{
      const reason=res?.reason||"ineligible";
      if(reason==="maxed")result.maxed++;
      else if(reason==="pending")result.pending++;
      else if(reason==="exhausted")result.exhausted++;
      else if(reason==="empty"){result.unprocessed=targets.length-index;break}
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
