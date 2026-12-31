// Reforge Plus: replaces the game's own reforge panel.
import { equipmentReforgeCrystals, equipmentSpecialReforgeStatus, specialRerollStatus, destructionProtectionStatus, baseMaxStatus, specialMaxStatus, perfectReforgeStatus, BASE_MAX_COST, SPECIAL_MAX_COST, PERFECT_MAX_COST, reforgedItem, REFORGE_MAIN, REFORGE_SIGNATURE, DESTRUCTION_PROTECTION_COST } from "../systems/equipment.js";
import { equipmentSpecialEffects, equipmentSpecialRange, EQUIPMENT_MAX_SPECIALS } from "../systems/equipment-definitions.js";
import { equipmentSignature, signatureAbility } from "../systems/signature-abilities.js";
import { equipmentBonusValue, equipmentNumber, equipmentRollRange, equipmentRollValue, equipmentSpecialText, equipmentSpecialViews } from "./equipment-format.js";
import { signatureAmount, signatureEyes, signatureName, signaturePlate, signatureText } from "./signature-view.js";

const node = (tag, className, text) => {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};
// A fast double-click must not also press whatever button appears under the mouse.
let lastClick = { time: -1e9, x: 0, y: 0 };
const isDoubleClick = event => {
  if (!event.detail) return false; // keyboard
  const now = performance.now(), again = now - lastClick.time < 400 && Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < 8;
  lastClick = { time: now, x: event.clientX, y: event.clientY };
  return again;
};
const button = (text, focus, action) => {
  const el = node("button", "", text);
  el.type = "button";
  el.dataset.focus = focus;
  el.dataset.uiSound = "select";
  el.addEventListener("click", event => { if (!isDoubleClick(event)) action(event); });
  return el;
};
const glyph = type => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("class", "eq-reforge-glyph");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", { safe: "M16 3 27 7v8c0 7-5 11-11 14C10 26 5 22 5 15V7Z M10 15l4 4 8-9", special: "m16 3 9 13-9 13L7 16Z M16 3v26 M7 16h18 M27 4v8 M23 8h8", crystal: "m16 2 10 11-10 17L6 13Z M6 13h20 M16 2v28" }[type]);
  svg.append(path);
  return svg;
};
const specialIcon = id => {
  const img = node("img", "");
  img.alt = "";
  img.src = new URL(`../../../data/ui/kit/special-${id}.png`, import.meta.url).href;
  return img;
};
const trend = value => value > 5e-4 ? "up" : value < -5e-4 ? "down" : "";

function cardHeading(title, cost, kind, t, number) {
  const head = node("div", "eq-reforge-card-heading"), emblem = node("span", "eq-reforge-emblem");
  emblem.append(glyph(kind));
  const price = node("span", "eq-reforge-cost");
  price.append(glyph("crystal"), node("b", "", t("reforge.cost", { count: number(cost) })));
  head.append(emblem, node("strong", "", title), price);
  return head;
}

function specialReward(item, status, t) {
  const own = equipmentSignature(item), effects = [...own ? [{ own }] : [], ...equipmentSpecialEffects(item)], reward = node("div", "eq-reforge-prize");
  const canAdd = status.chance > 0 && status.candidates.length > 0;
  const copy = node("div", "eq-reforge-prize-copy");
  copy.append(node("strong", "", t("reforge.special.reward")), node("small", "", t("reforge.special.rewardHint")));
  reward.append(node("b", "eq-reforge-prize-plus", canAdd ? "+1" : "MAX"), copy);
  const slots = node("div", "eq-reforge-sockets");
  slots.setAttribute("aria-hidden", "true");
  for (let i = 0; i < EQUIPMENT_MAX_SPECIALS; i++) {
    const effect = effects[i], next = canAdd && i === effects.length;
    const socket = node("span", `eq-reforge-socket${effect ? " is-filled" : next ? " is-next" : ""}`);
    if (effect?.own) { socket.classList.add("is-signature"); socket.append(signatureEyes(own.unitId, { zoom: 1.4 })); }
    else if (effect) socket.append(specialIcon(effect.id));
    else socket.append(node("b", "", next ? "+" : "—"));
    socket.append(node("small", "", ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"][i]));
    slots.append(socket);
  }
  reward.append(slots);
  return reward;
}

// Every special effect on an item, with its text, value and possible range.
function effectViews(item, t, locale) {
  const share = value => `${equipmentNumber(value * 100, locale, value < .1 ? 1 : 0)}%`;
  const place = (value, min, max) => max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 1;
  const views = [], own = equipmentSignature(item);
  if (own) {
    const at = spot => signatureAbility(own.unitId, own.slot, spot).value, amount = value => signatureAmount(own, value, t, locale);
    views.push({ key: REFORGE_SIGNATURE, name: `${t("signature.label")} · ${signatureName(own, t)}`, text: signatureText(own, t, locale), value: amount(own.value), min: amount(at(0)), max: amount(at(1)), position: place(own.value, at(0), at(1)), art: () => signatureEyes(own.unitId, { zoom: 1.4 }) });
  }
  for (const view of equipmentSpecialViews(item)) {
    const id = view.specialEffect, value = view.effectParameters?.value || 0, range = equipmentSpecialRange(id, item.quality);
    views.push({ key: id, name: t(`armory.special.${id}.name`), text: equipmentSpecialText(view, t, locale), value: share(value), min: share(range.min), max: share(range.max), position: place(value, range.min, range.max), art: () => specialIcon(id) });
  }
  return views;
}
const isMax = view => view.position >= .995 || view.value === view.max;

function effectRow(view, { selected, onSelect }) {
  const row = button("", selected ? "reforge-effect" : `reforge-effect-${view.key}`, () => onSelect(view.key));
  row.className = `rp-effect${selected ? " is-on" : ""}`;
  row.setAttribute("aria-pressed", String(selected));
  const art = node("span", "rp-effect-art"), words = node("span", "rp-effect-words"), range = node("span", "rp-range");
  art.append(view.art());
  words.append(node("strong", "", view.name), node("small", "", view.text));
  const value = node("b", "", view.value), bar = node("span", "rp-bar"), fill = node("i", "");
  if (isMax(view)) value.append(node("em", "", "MAX"));
  fill.style.width = `${Math.round(view.position * 100)}%`;
  bar.append(fill);
  range.append(value, bar, node("small", "", `${view.min}–${view.max}`));
  row.append(art, words, range);
  return row;
}

function roomTable(entry, kind, t, { percent, label, tag }) {
  const table = node("div", "eq-reforge-room");
  table.append(node("span", "eq-reforge-room-title", t(`reforge.room.${kind}`)), node("small", "", t("reforge.room.average")), node("small", "", t("reforge.room.max")));
  for (const option of entry.options) {
    const name = node("span", "eq-reforge-room-name");
    name.append(node("span", "", label(option.stat)));
    if (option.side) name.append(tag(option.side));
    if (option.same) name.append(node("i", "eq-reforge-same", t("reforge.room.same")));
    table.append(name, node("b", trend(option.average), percent(option.average)), node("b", trend(option.max), percent(option.max)));
  }
  return table;
}

// The Keep original / Replace pair, shared by affixes and special effects.
function choicePair(sides, { room, t, tools, onResolve }) {
  const choices = node("div", "eq-reforge-choices");
  for (const [accept, side] of [[false, sides[0]], [true, sides[1]]]) {
    const choice = button("", accept ? "reforge-accept" : "reforge-keep", () => onResolve(accept));
    choice.className = `eq-reforge-choice${accept ? " is-new" : ""}`;
    choice.append(node("small", "", t(accept ? "reforge.replace" : "reforge.keep")), node("strong", "", side.name), node("b", "", side.value));
    if (side.text) choice.append(node("span", "rp-choice-text", side.text));
    if (accept) choice.append(node("span", `eq-reforge-change ${trend(room.pending)}`, `${t(room.kind === "ability" ? "armory.v2.trial.work" : "armory.v2.dps")} ${tools.percent(room.pending)}`));
    if (side.max) choice.append(node("em", "", "MAX"));
    choices.append(choice);
  }
  return choices;
}

const quickReasonText = reason => ({
  ineligible: "仅 Q6 装备可用",
  pending: "请先处理待选择的重铸结果",
  empty: "重铸结晶不足",
  maxed: "此装备已经是全满状态",
  exhausted: "该装备可用的特殊效果不足 4 条"
}[reason] || "当前无法使用");

function quickReforgeCard({ equipment, unit, item, number, score, placement = null, onMaxBase, onMaxSpecials, onMaxAll }) {
  const box = node("div", "rp-quick");
  const head = node("div", "eq-reforge-card-heading rp-quick-head"), emblem = node("span", "eq-reforge-emblem");
  emblem.append(glyph("crystal"));
  head.append(emblem, node("strong", "", "一键重铸"), node("small", "rp-quick-hint", "消耗结晶，无需随机"));
  box.append(head);
  const grid = node("div", "rp-quick-grid");
  const entries = [
    { label: "基础属性全满", cost: BASE_MAX_COST, focus: "reforge-quick-base", status: baseMaxStatus(equipment, unit, item, { score: score }), action: onMaxBase,
      hint: "4 条基础词条全部刷满，并按全队伤害最优挑选词条组合——基础词条可以重复（例如 4 条攻击力），哪个组合伤害高就选哪个；武器与无特性宝石可选攻击力、攻速、暴击率、暴击伤害，能力宝石为其能力词条。" },
    { label: "特殊属性全开", cost: SPECIAL_MAX_COST, focus: "reforge-quick-special", status: specialMaxStatus(equipment, unit, item, { score: score }), action: onMaxSpecials,
      hint: "特殊效果开满 4 条（专属能力占 1 条）并全部取满值，按全队伤害提升最大挑选组合（特殊效果不可重复，同一件装备每种最多 1 条）；如果现有组合不是最优会被替换成更优的组合。" },
    { label: "一键全满", cost: PERFECT_MAX_COST, focus: "reforge-quick-all", status: perfectReforgeStatus(equipment, unit, item, { score: score, placement: placement }), action: onMaxAll,
      hint: "基础属性按伤害最优刷满（允许重复，例如 4 条攻击力）+ 特殊属性按全队伤害最优开满 4 条，一起执行。" }
  ];
  for (const entry of entries) {
    const btn = button("", entry.focus, entry.action);
    btn.className = "rp-quick-btn";
    btn.disabled = Boolean(entry.status.reason);
    btn.title = entry.status.reason ? quickReasonText(entry.status.reason) : entry.hint;
    const top = node("span", "rp-quick-label");
    top.append(node("strong", "", entry.label), node("b", "rp-quick-cost", `${number(entry.status.cost)} 结晶`));
    btn.append(top, node("small", "rp-quick-desc", entry.hint));
    grid.append(btn);
  }
  box.append(grid);
  box.append(node("p", "eq-reforge-note", "一键重铸不会破坏装备，也不会消耗破坏保护；有结果待选择时需先处理。"));
  return box;
}

export function createEquipmentReforgePanel({ equipment, unit, item, t, locale, room, format: tools, selectedIndex = null, specialKey = null, score = null, placement = null, onClose, onSelect, onRoll, onResolve, onSpecial, onSpecialSelect, onProtect, onMaxBase, onMaxSpecials, onMaxAll }) {
  const panel = node("section", "eq-reforge");
  const stock = equipmentReforgeCrystals(equipment), number = n => equipmentNumber(n, locale);
  const waiting = item.reforge?.pending ? item.reforge : null, waitingSpecial = waiting?.special !== undefined && waiting !== null;

  const safe = node("div", "eq-reforge-safe"), body = node("div", "eq-reforge-body"), heading = node("div", "eq-reforge-heading");
  const title = node("strong", "", t("reforge.title"));
  title.id = "eq-reforge-title";
  const close = button("×", "reforge-close", onClose);
  close.className = "eq-reforge-close";
  close.setAttribute("aria-label", t("armory.close"));
  heading.append(title, node("span", "", t("reforge.stock", { count: number(stock) })), close);
  if (waiting) heading.title = t("reforge.pending");
  safe.append(cardHeading(t("reforge.safe.title"), 1, "safe", t, number), node("strong", "eq-reforge-assurance", t("reforge.safe.assurance")), node("p", "eq-reforge-safe-hint", t("reforge.safe.keep")), body);
  panel.append(heading, quickReforgeCard({ equipment, unit, item, number, score: score, placement: placement, onMaxBase, onMaxSpecials, onMaxAll }), safe);

  const affixView = (index, roll) => {
    const base = index === REFORGE_MAIN, format = value => equipmentBonusValue(roll.stat, value, locale);
    const value = equipmentRollValue(item, roll), range = equipmentRollRange(item, roll, base);
    return { name: `${base ? `${t("armory.baseStat")} · ` : ""}${t(`armory.stat.${roll.stat}`)}`, value: format(value), range: range ? `${format(range.min)} – ${format(range.max)}` : "", max: Boolean(range) && ((value - range.min) / (range.max - range.min) >= .995 || format(value) === format(range.max)) };
  };
  if (waiting && !waitingSpecial) {
    panel.classList.add("is-pending");
    const now = waiting.index === REFORGE_MAIN ? item.baseRoll : item.affixes[waiting.index];
    const sides = [affixView(waiting.index, now), affixView(waiting.index, waiting.pending)], nextBase = reforgedItem(item).baseType;
    if (nextBase !== item.baseType) [item.baseType, nextBase].forEach((base, n) => { sides[n].text = `${t(`armory.base.${base}`)} ${t(`armory.slot.${item.slot}`)}`; });
    body.append(choicePair(sides, { room, t, tools, onResolve }), node("p", "eq-reforge-note", t("reforge.spent")));
  } else {
    const entry = room.slots.find(slot => slot.index === selectedIndex) || room.slots.find(slot => slot.index === room.best) || room.slots[0];
    const field = node("div", "eq-reforge-field");
    field.append(node("span", "", t("reforge.select")));
    for (const { index, roll, room: most } of room.slots) {
      const on = index === entry.index, view = affixView(index, roll);
      const row = button("", on ? "reforge-slot" : `reforge-slot-${index}`, () => onSelect(index));
      row.className = `eq-reforge-slot${on ? " is-on" : ""}${index === room.best ? " is-best" : ""}`;
      row.setAttribute("aria-pressed", String(on));
      if (view.range) row.title = view.range;
      const mark = node("span", "eq-reforge-slot-room");
      mark.append(node("small", "", t("armory.v2.growth.title")), node("b", "", t("reforge.room.upTo", { value: tools.percent(most) })));
      row.append(node("strong", "", view.name), node("b", "", view.value), mark);
      field.append(row);
    }
    field.append(roomTable(entry, room.kind, t, tools));
    const roll = button(t("reforge.roll"), "reforge-roll", () => onRoll(entry.index));
    roll.title = "随机更换此词条的种类并重抽数值。";
    const range = button("重抽数值 · 1 结晶", "reforge-range", () => onRoll(entry.index, { range: true }));
    range.title = "保留词条种类，只重抽数值。";
    for (const go of [roll, range]) { go.className = "eq-reforge-go"; go.disabled = stock < 1 || Boolean(waiting); }
    body.append(field, roll, range);
    if (entry.options.every(option => option.same)) body.append(node("p", "eq-reforge-note", "此装备已包含其他所有词条种类，重抽只能重抽数值。"));
    if (!stock) body.append(node("p", "eq-reforge-note", t("reforge.source")));
  }

  const status = equipmentSpecialReforgeStatus(equipment, unit, item);
  const danger = node("div", `eq-reforge-danger eq-reforge-special-card${status.safe ? " is-safe" : ""}`);
  danger.append(cardHeading(t("reforge.special.title"), status.cost, "special", t, number), specialReward(item, status, t));
  const views = effectViews(item, t, locale), chosen = views.find(view => view.key === (waitingSpecial ? waiting.special : specialKey)) || views.find(view => view.key !== REFORGE_SIGNATURE) || views[0];
  if (views.length) {
    const list = node("div", "rp-effects");
    list.append(node("span", "rp-effects-title", "选择要重铸的特殊效果"));
    for (const view of views) list.append(effectRow(view, { selected: view === chosen, onSelect: onSpecialSelect }));
    danger.append(list);
  }
  danger.append(node("p", "eq-reforge-note", t("reforge.special.limit")));

  if (waitingSpecial) {
    const before = views.find(view => view.key === waiting.special), key = waiting.special === REFORGE_SIGNATURE ? REFORGE_SIGNATURE : waiting.pending.id;
    const after = effectViews(reforgedItem(item), t, locale).find(view => view.key === key);
    danger.append(choicePair([before, after].map(view => ({ ...view, max: isMax(view) })), { room, t, tools, onResolve }), node("p", "eq-reforge-note", t("reforge.spent")));
    panel.append(danger);
    return panel;
  }

  if (status.chance && status.candidates.length) danger.append(specialOdds(status, t, number));
  danger.append(node("p", `eq-reforge-warning${status.shielded ? " is-shielded" : ""}`, riskText(status, t)));
  const goldButton = (text, focus, action, disabled, hint = "") => {
    const go = button(text, focus, action);
    go.className = "eq-reforge-danger-go";
    go.disabled = Boolean(disabled);
    if (hint) go.title = hint;
    danger.append(go);
    return go;
  };
  const protection = destructionProtectionStatus(equipment, unit, item);
  if (protection.reason !== "ineligible") {
    const protect = goldButton(protection.active ? "✓ 破坏保护已生效" : `破坏保护 · ${number(DESTRUCTION_PROTECTION_COST)} 结晶`, "reforge-protect", onProtect, protection.reason, "下一次尝试不会破坏此装备，仅生效一次。");
    protect.classList.add("rp-protect");
    protect.classList.toggle("is-active", protection.active);
    if (protection.active) protect.replaceChildren(node("span", "rp-protect-text", protect.textContent));
  }
  goldButton(t("reforge.special.try"), "reforge-special", onSpecial, status.reason);
  if (status.reason) danger.append(node("p", "eq-reforge-note", specialReforgeReason(status, t, number)));
  const reroll = range => chosen ? specialRerollStatus(equipment, unit, item, chosen.key, range) : { reason: "none" };
  const type = reroll(false);
  goldButton("重抽特殊效果 · 1 结晶", "reforge-special-type", () => onRoll(chosen.key, { special: true }), type.reason, "随机更换所选的特殊效果。");
  goldButton("重抽数值 · 1 结晶", "reforge-special-range", () => onRoll(chosen.key, { special: true, range: true }), reroll(true).reason, "保留所选效果，只重抽数值。");
  const note = { none: "此装备还没有可重铸的特殊效果。", signature: "专属能力为该角色独有，只能重抽其数值范围。", exhausted: "此装备没有其他可用的特殊效果。", empty: t("reforge.source") }[type.reason];
  if (note) danger.append(node("p", "eq-reforge-note", note));
  panel.append(danger);
  return panel;
}

export const specialReforgeReason = ({ reason, cost }, t, number) => t(reason === "pending" ? "reforge.pending" : ["locked", "empty", "exhausted"].includes(reason) ? `reforge.special.${reason}` : "reforge.unavailable", { count: number(cost) });

const riskText = (status, t) => status.shielded ? "已保护：失败不会失去装备。无论成败都会消耗结晶与保护。" : t(status.safe ? "reforge.special.safeNote" : "reforge.special.riskNote");

function specialOdds(status, t, number) {
  const odds = node("div", "eq-reforge-odds");
  const kept = status.safe && !status.shielded;
  for (const [kind, chance, label] of [["success", status.chance, "successLabel"], ["failure", status.shielded ? 0 : 1 - status.chance, kept ? "keepLabel" : "failureLabel"]]) {
    const outcome = node("div", `eq-reforge-outcome is-${kind}${status.shielded && kind === "failure" ? " is-shielded" : ""}`);
    outcome.setAttribute("aria-label", kept && kind === "failure" ? `${t("reforge.special.keepLabel")} ${number(chance * 100)}%` : t(`reforge.special.${kind}`, { count: number(status.nextCount), chance: number(chance * 100) }));
    outcome.append(node("small", "", t(`reforge.special.${label}`)), node("b", "", `${number(chance * 100)}%`));
    odds.append(outcome);
  }
  return odds;
}

export function createEquipmentSpecialReforgeConfirmation({ equipment, unit, item, name, t, locale, onCancel, onConfirm }) {
  const number = n => equipmentNumber(n, locale), status = equipmentSpecialReforgeStatus(equipment, unit, item);
  const panel = node("section", `eq-reforge-danger eq-reforge-confirm${status.safe ? " is-safe" : ""}`);
  const title = node("h2", "", status.safe ? t("reforge.special.safeTitle", { count: number(status.cost) }) : t("reforge.special.confirmTitle"));
  title.id = "eq-reforge-title";
  const target = node("p", "eq-reforge-target", t("reforge.special.target", { owner: unit.name || unit.id, name }));
  const warning = node("p", `eq-reforge-warning${status.shielded ? " is-shielded" : ""}`, status.safe ? riskText(status, t) : t("reforge.special.irreversible", { count: number(status.cost) }));
  warning.id = "eq-reforge-risk-warning";
  const actions = node("div", "eq-reforge-risk-actions");
  const cancel = button(t("reforge.special.cancel"), "reforge-close", onCancel);
  const confirm = button(t(status.safe ? "reforge.special.safeConfirm" : "reforge.special.confirm"), "reforge-special-confirm", () => {
    if (!confirm.isConnected || confirm.disabled) return;
    confirm.disabled = true;
    onConfirm();
  });
  confirm.className = "eq-reforge-danger-go";
  confirm.disabled = Boolean(status.reason);
  actions.append(cancel, confirm);
  panel.append(title, target);
  const own = equipmentSignature(item);
  if (own) panel.append(signaturePlate(own, { t, locale }));
  panel.append(specialOdds(status, t, number), warning);
  if (status.reason) panel.append(node("p", "eq-reforge-note", specialReforgeReason(status, t, number)));
  panel.append(actions);
  return panel;
}
