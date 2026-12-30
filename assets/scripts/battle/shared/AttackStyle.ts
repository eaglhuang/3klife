// PROG-2-9400：兵種 → 普攻風格。純函式、不依賴引擎，供單元測試。
// 動畫、特效、音效三處都看這一份分類，避免各自寫一套兵種判斷。
import { ActionClip } from './UnitPresentationCore';

/** 普攻風格：槍兵突刺、盾兵盾擊、步兵劈砍、弓弩射箭、騎兵衝撞；generic 為武將與未知兵種，維持原本的通用演出。 */
export type AttackStyle = 'thrust' | 'shield' | 'slash' | 'bow' | 'charge' | 'generic';

/**
 * 兵種（TroopType 字串值）對應風格。
 * 工兵、醫護、水軍的素材動作本來就是下劈，歸劈砍；連弩手底兵種為 archer，歸射箭；
 * 精銳（大戟士、陷陣營）以底兵種判斷。武將（'general'）與未知兵種回 generic。
 */
export function attackStyleFor(troopType: string | null | undefined): AttackStyle {
  switch (troopType) {
    case 'pikeman': return 'thrust';
    case 'shield': return 'shield';
    case 'infantry':
    case 'engineer':
    case 'medic':
    case 'navy': return 'slash';
    case 'archer': return 'bow';
    case 'cavalry': return 'charge';
    default: return 'generic';
  }
}

/**
 * 各風格優先播的 Spine 分動作名（小兵共用骨架內的動作）。
 * generic 為 null，沿用設定檔的通用攻擊動作；騎兵暫用槍兵素材，所以同槍兵的突刺（持槍衝撞）。
 */
export const ATTACK_SPINE_CLIP: Readonly<Record<AttackStyle, string | null>> = {
  thrust: 'attack_spear',
  shield: 'attack_shield',
  slash: 'attack_slash',
  bow: 'attack_bow',
  charge: 'attack_spear',
  generic: null,
};

/**
 * 指定的攻擊分動作缺失時，依序改試的同類分動作（PROG-2-11985）。
 * 例：槍兵、弓兵骨架沒有 attack_slash，劈砍改借盾擊（下砸）再借突刺，比直接退回通用 duel_attack 更貼近兵種動作。
 * 弓箭動作不借近戰動作（拿弓刺人不合理），缺時直接退回通用攻擊。只列素材真的有的動作；全都沒有才退回通用攻擊。
 */
export const ATTACK_CLIP_SUBSTITUTES: Readonly<Record<string, ReadonlyArray<string>>> = {
  attack_slash: ['attack_shield', 'attack_spear'],
  attack_shield: ['attack_slash', 'attack_spear'],
  attack_spear: ['attack_slash', 'attack_shield'],
};

/** 攻擊動作解析結果：used 為實際播的動作名；reason 非 null 表示沒用到想要的動作，內容寫明原因（供 log）。 */
export interface AttackClipPick { clip: ActionClip; wanted: string | null; reason: string | null }

/** 依想要的分動作名挑片段：本身有就用；缺時試 ATTACK_CLIP_SUBSTITUTES；仍缺才退回通用攻擊。時長一律沿用通用攻擊，回合節奏不變。 */
export function resolveAttackClip(wanted: string | null | undefined, generic: ActionClip, hasAnimation: (name: string) => boolean): AttackClipPick {
  if (!wanted) return { clip: generic, wanted: null, reason: null };
  if (hasAnimation(wanted)) return { clip: { name: wanted, loop: false, duration: generic.duration }, wanted, reason: null };
  const sub = (ATTACK_CLIP_SUBSTITUTES[wanted] ?? []).find(hasAnimation);
  if (sub) return { clip: { name: sub, loop: false, duration: generic.duration }, wanted, reason: `骨架缺 ${wanted}，改借同類動作 ${sub}` };
  return { clip: generic, wanted, reason: `骨架缺 ${wanted} 且無同類可借，退回通用攻擊 ${generic.name}` };
}

/**
 * 決定這次攻擊要播的動作片段：該風格的分動作存在就用它（時長沿用通用攻擊的長度，
 * 才不會因分動作長度不同而改變回合節奏），缺動作時先借同類分動作，再退回通用攻擊動作。
 */
export function pickAttackClip(style: AttackStyle, generic: ActionClip, hasAnimation: (name: string) => boolean): ActionClip {
  return resolveAttackClip(ATTACK_SPINE_CLIP[style], generic, hasAnimation).clip;
}

/**
 * 指定分動作名版（PROG-2-11072）：兵種攻擊檔案（TroopAttackProfile）直接指定要播哪個既有分動作，
 * 例如工兵重砸借盾擊、醫護點刺借突刺；骨架沒有該動作時同樣先借同類，沒指定時退回通用攻擊動作。
 */
export function pickAttackClipByName(name: string | null | undefined, generic: ActionClip, hasAnimation: (name: string) => boolean): ActionClip {
  return resolveAttackClip(name, generic, hasAnimation).clip;
}
