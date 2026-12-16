// @spec-source → 見 docs/cross-reference-index.md
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { TroopType } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { sfxCueVolume } from '../../core/config/SfxVolumeTable';
import { BATTLE_HIT_FEEL } from './BattleHitFeel';
import { attackSfxFor } from './AttackSfxMapping';
import { SfxThrottle, parseSfxThrottleConfig } from './SfxThrottle';
import { cancelBattleSfxTimers, scheduleBattleSfx } from './BattleSfxTimers';
import {
  BattleAudioLayersConfig, DEFAULT_BATTLE_AUDIO_LAYERS, DieBoomStagger, FootstepCapState, HitSfxState,
  createFootstepCapState, createHitSfxState, footstepClipFor, footstepDelayMs, jitterFootstepVolume, parseBattleAudioLayersConfig, pickTacticLayers, pickTacticSfx, pickUnitAttackSfx, tryAcquireFootstep,
} from './BattleAudioLayers';
import { SfxVoicePool, SFX_CATEGORIES, type SfxCategory } from './SfxVoicePool';
import { BattleBgmController, type BgmPort, type BgmTimerPort } from './BattleBgm';


/**
 * 戰鬥音效邏輯鍵。
 *
 * 這一層只表達「戰鬥語意」，不直接綁實體檔名；實體 clip 名稱統一在下方映射。
 * 之後只要換掉對應 clip，就能整批替換同類戰鬥音效。
 */
export const BATTLE_AUDIO_CUE = {
  unitHitPrimary: 'unit-hit-primary',
  unitHitSecondary: 'unit-hit-secondary',
  unitHitCommon: 'unit-hit-common',
  unitAttackPrimary: 'unit-attack-primary',
  unitAttackSecondary: 'unit-attack-secondary',
  unitAttackCommon: 'unit-attack-common',
  unitAttackBow: 'unit-attack-bow',
  unitAttackThrust: 'unit-attack-thrust',
  unitAttackShield: 'unit-attack-shield',
  /** 兵種攻擊檔案（PROG-2-11072）：工兵重砸、醫護杖點、水軍槳掃、大戟橫掃、連弩連發各用自己的出手音 */
  unitAttackHammer: 'unit-attack-hammer',
  unitAttackStaff: 'unit-attack-staff',
  unitAttackOar: 'unit-attack-oar',
  unitAttackHalberd: 'unit-attack-halberd',
  unitAttackCrossbow: 'unit-attack-crossbow',
  generalHitCommon: 'general-hit-common',
  generalAttackCommon: 'general-attack-common',
  /** 主將普攻依武器分開：刀、槍、劍、弓、法術 */
  generalAttackBlade: 'general-attack-blade',
  generalAttackSpear: 'general-attack-spear',
  generalAttackSword: 'general-attack-sword',
  generalAttackBow: 'general-attack-bow',
  generalAttackCast: 'general-attack-cast',
  unitMove: 'unit-move',
  unitDeploy: 'unit-deploy',
  unitDie: 'unit-die',
  unitHeal: 'unit-heal',
  buffGained: 'buff-gained',
  /** 吃到減益格（PROG-2-9411）；暫用 biteskill，待專用音效 */
  debuffGained: 'debuff-gained',
  /** 路上 buff 格生成（PROG-2-10770）；同回合多格合併成一聲，暫用 light（與回合開始同音，待專用音效） */
  tileBuffSpawned: 'tile-buff-spawned',
  unitDodge: 'unit-dodge',
  critHit: 'crit-hit',
  fortressDamaged: 'fortress-damaged',
  shieldBlock: 'shield-block',
  /** 放招蓄力（PROG-2-9438）：0.4 秒蓄力開始時播 */
  skillCharge: 'skill-charge',
  /** 放招出手（PROG-2-9438）：蓄力結束、特效打出去那一刻播 */
  skillRelease: 'skill-release',
  turnPlayerStart: 'turn-player-start',
  turnEnemyStart: 'turn-enemy-start',
  battleVictory: 'battle-victory',
  battleDefeat: 'battle-defeat',
  /** 燃燒回合扣血 tick（PROG-2-9862）：火格與燃燒共用 */
  dotBurnTick: 'dot-burn-tick',
  /** 中毒回合扣血 tick（PROG-2-9862） */
  dotPoisonTick: 'dot-poison-tick',
  /** 戰中事件音效（PROG-2-11090，資料表 data/battle-event-sfx）：原本沒有任何聲音的既有事件 */
  kinRescue: 'kin-rescue',
  kinCombo: 'kin-combo',
  lastSpurt: 'last-spurt',
  generalCaptured: 'general-captured',
  generalAscended: 'general-ascended',
  generalDuelStart: 'general-duel-start',
  stageSalvage: 'stage-salvage',
  /** 兵種戰術剋制生效（PROG-2-11159） */
  troopCounter: 'troop-counter',
  /** 戰場按鈕按下（PROG-2-11206，BattleButtonFeedback 唯一呼叫端） */
  uiClick: 'ui-click',
} as const;

export type BattleAudioCue = typeof BATTLE_AUDIO_CUE[keyof typeof BATTLE_AUDIO_CUE];

// 邏輯鍵 → 具體 AudioClip 名稱。
// 目前先以既有 audio bundle 的 clip 為主，未來若新增 hit/attack 變體，只要改這裡。
export const BATTLE_AUDIO_CLIP_MAP: Record<BattleAudioCue, string> = {
  [BATTLE_AUDIO_CUE.unitHitPrimary]: 'hurt',
  [BATTLE_AUDIO_CUE.unitHitSecondary]: 'thunder',
  [BATTLE_AUDIO_CUE.unitHitCommon]: 'hurt',
  // PROG-2-9357：騎兵／弓兵改用不同 clip；以下 clip 皆依檔名推測，未實機聽過，不合適只改這張表
  // PROG-2-9400：騎兵改用腳步類（馬蹄的最近似，待補專屬馬蹄衝撞聲）、槍兵突刺用 bite、盾兵盾擊用 shield（原本沒被使用）
  // PROG-2-9580：騎兵攻擊原本借 footstep，和移動腳步同檔，被統一音效閘門（按檔名節流）當重複吃掉，幾乎聽不到。
  // 現改用專屬馬蹄聲 hoof_gallop（CC-BY 3.0 Alan McKinney，署名見 audio/_MANIFEST.md）；要換只改下一行。
  [BATTLE_AUDIO_CUE.unitAttackPrimary]: 'hoof_gallop',
  [BATTLE_AUDIO_CUE.unitAttackThrust]: 'bite',
  [BATTLE_AUDIO_CUE.unitAttackShield]: 'shield',
  // PROG-2-11072：以下五個正式音檔由 battle-audio-layers.json 的 attack 區塊決定；這裡只是讀不到設定時的後備（借既有 clip）
  [BATTLE_AUDIO_CUE.unitAttackHammer]: 'shield',
  [BATTLE_AUDIO_CUE.unitAttackStaff]: 'bite',
  [BATTLE_AUDIO_CUE.unitAttackOar]: 'weapon',
  [BATTLE_AUDIO_CUE.unitAttackHalberd]: 'weapon',
  [BATTLE_AUDIO_CUE.unitAttackCrossbow]: 'feijian',
  [BATTLE_AUDIO_CUE.unitAttackSecondary]: 'weapon',
  [BATTLE_AUDIO_CUE.unitAttackCommon]: 'weapon',
  [BATTLE_AUDIO_CUE.unitAttackBow]: 'feijian',
  [BATTLE_AUDIO_CUE.generalHitCommon]: 'hurt',
  [BATTLE_AUDIO_CUE.generalAttackCommon]: 'weapon',
  // 主將普攻分風格（現有音檔對應，未實機聽過）：刀=weapon、槍=bite、弓=feijian；劍暫借 weapon、法術暫借 skill2，待補專屬音檔
  [BATTLE_AUDIO_CUE.generalAttackBlade]: 'weapon',
  [BATTLE_AUDIO_CUE.generalAttackSpear]: 'bite',
  [BATTLE_AUDIO_CUE.generalAttackSword]: 'sfx_atk_blade',
  [BATTLE_AUDIO_CUE.generalAttackBow]: 'feijian',
  [BATTLE_AUDIO_CUE.generalAttackCast]: 'skill2',
  [BATTLE_AUDIO_CUE.unitMove]: 'footstep',
  [BATTLE_AUDIO_CUE.unitDeploy]: 'start',
  [BATTLE_AUDIO_CUE.unitDie]: 'die',
  [BATTLE_AUDIO_CUE.unitHeal]: 'heal',
  [BATTLE_AUDIO_CUE.buffGained]: 'buff',
  [BATTLE_AUDIO_CUE.debuffGained]: 'biteskill',
  [BATTLE_AUDIO_CUE.tileBuffSpawned]: 'tactic_heal_sparkle',
  [BATTLE_AUDIO_CUE.unitDodge]: 'wave',
  [BATTLE_AUDIO_CUE.critHit]: 'boom',
  [BATTLE_AUDIO_CUE.fortressDamaged]: 'boom',
  [BATTLE_AUDIO_CUE.shieldBlock]: 'shield',
  // PROG-2-9438：依音量包絡挑選（未實機聽過）。skill1 由弱漸強、約 0.4 秒到頂，配 0.4 秒蓄力；
  // skill7 一開頭就最響，當出手重音。兩個檔原本都沒被戰場用到，不合適只改這兩行。
  [BATTLE_AUDIO_CUE.skillCharge]: 'skill1',
  [BATTLE_AUDIO_CUE.skillRelease]: 'skill7',
  [BATTLE_AUDIO_CUE.turnPlayerStart]: 'light',
  [BATTLE_AUDIO_CUE.turnEnemyStart]: 'thunder',
  [BATTLE_AUDIO_CUE.battleVictory]: 'skill0',
  // PROG-2-11206：戰敗改用低沉號角收尾音，不再和單位倒下 die 同檔（未實機聽過）
  [BATTLE_AUDIO_CUE.battleDefeat]: 'ult_c_tail',
  // PROG-2-9862：回合扣血 tick 借既有 clip（火類用 fireball、毒用 hurt 輕量版），未實機聽過，不合適只改這兩行
  [BATTLE_AUDIO_CUE.dotBurnTick]: 'fireball',
  [BATTLE_AUDIO_CUE.dotPoisonTick]: 'hurt',
  // PROG-2-11090：戰中事件音效借既有 clip（未實機聽過；專屬音檔待 Antigravity，見 battle-sfx-gap-1207.md）
  [BATTLE_AUDIO_CUE.kinRescue]: 'buff',
  [BATTLE_AUDIO_CUE.kinCombo]: 'sfx_atk_charge',
  [BATTLE_AUDIO_CUE.lastSpurt]: 'skill3',
  [BATTLE_AUDIO_CUE.generalCaptured]: 'die',
  [BATTLE_AUDIO_CUE.generalAscended]: 'tactic_morale',
  [BATTLE_AUDIO_CUE.generalDuelStart]: 'skill2',
  [BATTLE_AUDIO_CUE.stageSalvage]: 'light',
  [BATTLE_AUDIO_CUE.troopCounter]: 'shield',
  // PROG-2-11206：沒有專屬 UI 點擊音檔，借短促木擊聲壓低音量（未實機聽過）
  [BATTLE_AUDIO_CUE.uiClick]: 'sfx_hit_wood',
};

/** 回合扣血 tick 音量（PROG-2-9862）：比命中音輕，免得每回合疊成噪音。 */
export const DOT_TICK_SFX = {
  burn: { cue: BATTLE_AUDIO_CUE.dotBurnTick, volume: 0.4 },
  poison: { cue: BATTLE_AUDIO_CUE.dotPoisonTick, volume: 0.3 },
} as const;

export interface DotTickSfx { cue: BattleAudioCue; volume: number }

/**
 * 回合扣血 tick 的專屬音（PROG-2-9862）：燃燒、火格、中毒、群體減益的持續傷害。
 * 不是 DOT 來源回傳 null，照舊走一般受擊音。
 */
export function resolveBattleDotTickSfx(damageSource?: string): DotTickSfx | null {
  if (damageSource === 'burn' || damageSource === 'hazard-fire') return DOT_TICK_SFX.burn;
  if (damageSource === 'poison' || damageSource === 'mass-debuff-dot') return DOT_TICK_SFX.poison;
  return null;
}

/**
 * 同一單位在視窗內只響一次 DOT tick（PROG-2-9862）：同一回合火格＋中毒同時扣血時不疊兩聲。
 * 呼叫端在事件到達的當下傳入時間（毫秒）。
 */
export class DotTickSfxThrottle {
  private readonly lastPlayedMs = new Map<string, number>();
  constructor(private readonly windowMs = 1000) {}

  shouldPlay(unitId: string, nowMs: number): boolean {
    const last = this.lastPlayedMs.get(unitId);
    if (last !== undefined && nowMs - last < this.windowMs) return false;
    this.lastPlayedMs.set(unitId, nowMs);
    return true;
  }

  reset(): void {
    this.lastPlayedMs.clear();
  }
}

/** 放招音效音量（PROG-2-9438）：蓄力壓低一點，出手重音略大，都不蓋過命中聲。 */
export const SKILL_CAST_SFX = {
  charge: { cue: BATTLE_AUDIO_CUE.skillCharge, volume: 0.7 },
  release: { cue: BATTLE_AUDIO_CUE.skillRelease, volume: 0.85 },
} as const;

export function resolveBattleUnitAttackSfxKey(unitType: TroopType): BattleAudioCue {
  return attackSfxFor(unitType);
}

export function resolveBattleUnitHitSfxKey(damageSource?: string): BattleAudioCue {
  return damageSource === 'night-raid-opening-strike'
    ? BATTLE_AUDIO_CUE.unitHitSecondary
    : BATTLE_AUDIO_CUE.unitHitCommon;
}

/** 主將普攻音效：依武器（刀／槍／劍／弓／法術）；未知或無武器回通用聲 */
export function resolveBattleGeneralAttackSfxKey(weapon?: string | null): BattleAudioCue {
  switch (weapon) {
    case 'blade': return BATTLE_AUDIO_CUE.generalAttackBlade;
    case 'spear': return BATTLE_AUDIO_CUE.generalAttackSpear;
    case 'sword': return BATTLE_AUDIO_CUE.generalAttackSword;
    case 'bow': return BATTLE_AUDIO_CUE.generalAttackBow;
    case 'cast': return BATTLE_AUDIO_CUE.generalAttackCast;
    default: return BATTLE_AUDIO_CUE.generalAttackCommon;
  }
}

export function resolveBattleGeneralHitSfxKey(): BattleAudioCue {
  return BATTLE_AUDIO_CUE.generalHitCommon;
}

/**
 * 音效 cue → 發聲池類別（PROG-2-10134）。沒列的 cue 走 'other'（不受發聲槽限制，只計數）。
 * 受擊／擋下／暴擊／倒地優先級最高，其次一般受擊與放招，再來小兵與主將出手，腳步最低。
 */
export const BATTLE_AUDIO_CUE_CATEGORY: Partial<Record<BattleAudioCue, SfxCategory>> = {
  [BATTLE_AUDIO_CUE.tileBuffSpawned]: 'other',
  [BATTLE_AUDIO_CUE.unitHitPrimary]: 'hit', [BATTLE_AUDIO_CUE.unitHitSecondary]: 'hit', [BATTLE_AUDIO_CUE.unitHitCommon]: 'hit', [BATTLE_AUDIO_CUE.generalHitCommon]: 'hit',
  [BATTLE_AUDIO_CUE.critHit]: 'hit-heavy', [BATTLE_AUDIO_CUE.shieldBlock]: 'hit-heavy', [BATTLE_AUDIO_CUE.unitDie]: 'hit-heavy', [BATTLE_AUDIO_CUE.fortressDamaged]: 'hit-heavy',
  [BATTLE_AUDIO_CUE.unitAttackPrimary]: 'attack', [BATTLE_AUDIO_CUE.unitAttackSecondary]: 'attack', [BATTLE_AUDIO_CUE.unitAttackCommon]: 'attack',
  [BATTLE_AUDIO_CUE.unitAttackBow]: 'attack', [BATTLE_AUDIO_CUE.unitAttackThrust]: 'attack', [BATTLE_AUDIO_CUE.unitAttackShield]: 'attack',
  [BATTLE_AUDIO_CUE.unitAttackHammer]: 'attack', [BATTLE_AUDIO_CUE.unitAttackStaff]: 'attack', [BATTLE_AUDIO_CUE.unitAttackOar]: 'attack',
  [BATTLE_AUDIO_CUE.unitAttackHalberd]: 'attack', [BATTLE_AUDIO_CUE.unitAttackCrossbow]: 'attack',
  [BATTLE_AUDIO_CUE.generalAttackCommon]: 'cast', [BATTLE_AUDIO_CUE.generalAttackBlade]: 'cast', [BATTLE_AUDIO_CUE.generalAttackSpear]: 'cast',
  [BATTLE_AUDIO_CUE.generalAttackSword]: 'cast', [BATTLE_AUDIO_CUE.generalAttackBow]: 'cast', [BATTLE_AUDIO_CUE.generalAttackCast]: 'cast',
  [BATTLE_AUDIO_CUE.skillCharge]: 'cast', [BATTLE_AUDIO_CUE.skillRelease]: 'cast',
  [BATTLE_AUDIO_CUE.unitMove]: 'footstep',
};

/** 沒傳音量時先查 data/sfx-volume.json 的 cue 表（PROG-2-11106），沒列才用 1.0。 */
export function playBattleAudio(cue: BattleAudioCue, volumeArg?: number): void {
  // 總 PM 12/15 手感：UI 提示音整體降 20%（倍率在 data/battle-hit-feel.json）
  const baseVolume = volumeArg ?? sfxCueVolume(cue) ?? 1.0;
  const volume = cue === BATTLE_AUDIO_CUE.uiClick ? baseVolume * BATTLE_HIT_FEEL.volume.uiCue : baseVolume;
  const clipName = BATTLE_AUDIO_CLIP_MAP[cue];
  if (!clipName) {
    UCUFLogger.warn(LogCategory.LIFECYCLE, `[BattleAudio] 音效 cue 缺少 clip 對應 cue=${cue}`);
    return;
  }
  const category = BATTLE_AUDIO_CUE_CATEGORY[cue] ?? 'other';
  const gateKey = BATTLE_AUDIO_GATE_KEY[cue];

  // PROG-2-10134：小兵出手音依兵種分檔（劈砍／槍刺／箭／盾擊／騎兵衝鋒），音量比受擊小；設定沒列才退回 clip 對照表
  if (category === 'attack') {
    ensureAudioLayersConfig();
    const picked = pickUnitAttackSfx(cue, battleAudioLayers, Math.random, sfxPickState); // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
    if (picked) { playBattleClip(picked.clip, picked.volume * volume, 'attack'); return; }
  }

  // PROG-2-9729：倒地聲與暴擊聲不同幀疊播，後到的延後 staggerMs
  if (cue === BATTLE_AUDIO_CUE.unitDie || cue === BATTLE_AUDIO_CUE.critHit) {
    ensureAudioLayersConfig();
    const wait = dieBoomStagger.delayFor(cue === BATTLE_AUDIO_CUE.unitDie ? 'die' : 'boom', nowMs());
    if (wait > 0) { scheduleBattleSfx(() => playBattleClip(clipName, volume, category, gateKey), wait); return; }
  }
  playBattleClip(clipName, volume, category, gateKey);
}

/**
 * 音效 cue → 節流鍵（獨立於音檔名）。同一音檔若被不同來源共用（例如劍普攻與步兵刀音都用 sfx_atk_blade），
 * 沒有獨立鍵時會在 60ms 窗內互相吃掉；有列的 cue 用自己的鍵節流，沒列的沿用音檔名。
 */
export const BATTLE_AUDIO_GATE_KEY: Partial<Record<BattleAudioCue, string>> = {
  [BATTLE_AUDIO_CUE.generalAttackSword]: 'general-attack-sword',
  // 爆擊與武將受擊各自節流鍵：不與 fortressDamaged／小兵受擊共用 clip 的合併窗
  [BATTLE_AUDIO_CUE.critHit]: 'crit-hit',
  [BATTLE_AUDIO_CUE.generalHitCommon]: 'general-hit-common',
};

/**
 * 戰法分組音效（PROG-2-10190）：戰法特效命中那一刻播一聲（一次施放一聲，不是每格一聲）。
 * 依特效分組（fire／water／wind／heal／haste／morale／stun）從 battle-audio-layers.json 的 tactic 區塊挑 clip，
 * 走發聲池 'tactic' 類別（占槽、每秒上限、人多降音量）。回傳實際送去發聲池的 clip 名；沒設定回 null。
 */
export function playTacticSfx(group: string, volume = 1.0): string | null {
  ensureAudioLayersConfig();
  const picked = pickTacticSfx(group, battleAudioLayers, Math.random, sfxPickState); // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
  if (!picked) return null;
  const slot = playBattleClip(picked.clip, picked.volume * volume, 'tactic');
  // PROG-2-10215：額外疊層（水淹水花、回復閃光）算同一施放群組：主音過了發聲池才疊，疊層不另占名額、沿用主音的人多降音量
  if (slot) {
    for (const l of pickTacticLayers(group, battleAudioLayers, Math.random)) { // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
      scheduleBattleSfx(() => playTacticLayerClip(l.clip, l.volume * volume * slot.volumeScale), l.delayMs);
      tacticLayerCount.scheduled++;
    }
  }
  return picked.clip;
}

/** 戰法額外疊層播放計數（證據用） */
export const tacticLayerCount = { scheduled: 0, played: 0 };

function playTacticLayerClip(clipName: string, volume: number): void {
  try {
    installBattleSfxGate();
    services().audio.playSfx(clipName, volume);
    tacticLayerCount.played++;
  } catch { /* 靜音 */ }
}

/** 直接用 clip 名稱播（受擊分層、腳步變調版本用）；閘門與靜音規則同 playBattleAudio。 */
export function playBattleClip(clipName: string, volume = 1.0, category: SfxCategory = 'other', gateKey?: string): { volumeScale: number } | null {
  // PROG-2-10134：先過發聲池（同時發聲上限、優先級、類別每秒上限、人多降音量），過了才交給統一閘門
  const t = nowMs();
  const slot = sfxPool.acquire(category, clipName, t);
  if (!slot.ok) return null;
  // PROG-2-9439／9481：節流改在 AudioSystem 的統一閘門做，這裡只確保閘門已裝上，不再自己判斷（避免算兩次）
  // 音效系統未就緒或缺檔都靜音略過，不可丟例外（PROG-2-9357）
  try {
    installBattleSfxGate();
    services().audio.playSfx(clipName, volume * slot.volumeScale, gateKey);
    recordPlayCost(clipName, nowMs() - t);
  } catch { /* 靜音 */ }
  return { volumeScale: slot.volumeScale };
}

/** 發聲池與出手音輪播狀態（PROG-2-10134）：預先配置一次，戰場內重用，不每次新建 */
export const sfxPool = new SfxVoicePool();
const sfxPickState: HitSfxState = createHitSfxState();

/** 首次播放與之後播放的同步呼叫耗時（毫秒），量測預載效果（PROG-2-10134） */
const playCost = { first: {} as Record<string, number>, laterSumMs: 0, laterCount: 0, laterMaxMs: 0 };
function recordPlayCost(clip: string, ms: number): void {
  if (playCost.first[clip] === undefined) { playCost.first[clip] = ms; return; }
  playCost.laterSumMs += ms; playCost.laterCount++; if (ms > playCost.laterMaxMs) playCost.laterMaxMs = ms;
}

/** 統一閘門的放行／擋下次數（PROG-2-10134），與發聲池計數合併成證據 */
const gateCount = { allowed: 0, denied: 0 };

/** 戰鬥音效分層設定（PROG-2-9729）；data/battle-audio-layers.json，讀到之前用預設。 */
export let battleAudioLayers: BattleAudioLayersConfig = DEFAULT_BATTLE_AUDIO_LAYERS;
const dieBoomStagger = new DieBoomStagger();
const footstepCap: FootstepCapState = createFootstepCapState();
let layersConfigRequested = false;

let layersConfigPromise: Promise<void> = Promise.resolve();

/** 讀 data/battle-audio-layers.json（只讀一次）；回傳的 Promise 在設定套用後完成，失敗也 resolve（用預設）。 */
export function ensureAudioLayersConfig(): Promise<void> {
  if (layersConfigRequested) return layersConfigPromise;
  layersConfigRequested = true;
  try {
    layersConfigPromise = services().resource.loadJson<unknown>('data/battle-audio-layers', { tags: ['battle'] })
      .then(raw => {
        battleAudioLayers = parseBattleAudioLayersConfig(raw);
        dieBoomStagger.setStaggerMs(battleAudioLayers.dieBoom.staggerMs);
        sfxPool.setConfig(battleAudioLayers.pool);
      })
      .catch(() => { /* 讀不到用預設 */ });
  } catch { /* 資源系統未就緒：用預設 */ }
  return layersConfigPromise;
}

/**
 * 播一拍腳步（PROG-2-9729）：依兵種挑變調 clip、音量隨機、整體總量上限（所有兵種合計）。
 * 沒有兵種對應（水軍）就退回原本的 cue。回傳 true 表示有播（或已排程）。
 */
export function playBattleFootstep(troopType: string, fallbackCue: BattleAudioCue, baseVolume: number, nowMsValue: number = nowMs()): boolean {
  ensureAudioLayersConfig();
  if (!tryAcquireFootstep(footstepCap, nowMsValue, battleAudioLayers)) return false;
  const clip = footstepClipFor(troopType, battleAudioLayers);
  const volume = jitterFootstepVolume(baseVolume, battleAudioLayers);
  const delay = footstepDelayMs(battleAudioLayers);
  const play = (): void => { if (clip) playBattleClip(clip, volume, 'footstep'); else playBattleAudio(fallbackCue, volume); };
  if (delay <= 1) play(); else scheduleBattleSfx(play, delay);
  return true;
}

/**
 * 戰場統一音效閘門（PROG-2-9481）：特效、奧義演出、動作序列、戰鬥 cue 全部從 AudioSystem.playSfx 出去，
 * 都經過這個閘門，沒有旁路。
 */
export function battleSfxGate(clip: string, gateKey?: string): boolean {
  ensureSfxThrottleConfig();
  const ok = battleSfxThrottle.allow(gateKey ?? clip, nowMs());
  if (ok) gateCount.allowed++; else gateCount.denied++;
  return ok;
}

/** 戰場開始時裝上閘門；重複呼叫不會重裝。音效系統未就緒就略過。 */
export function installBattleSfxGate(): void {
  try {
    const audio = services().audio;
    if (typeof audio?.setSfxGate !== 'function') return;
    if (audio.getSfxGate() !== battleSfxGate) audio.setSfxGate(battleSfxGate);
  } catch { /* 音效系統未就緒 */ }
}

/** 離開戰場時拆掉閘門並清空計數，其他場景回到內建 50ms 防重複。 */
export function uninstallBattleSfxGate(): void {
  try {
    const audio = services().audio;
    if (typeof audio?.getSfxGate === 'function' && audio.getSfxGate() === battleSfxGate) audio.setSfxGate(null);
  } catch { /* 音效系統未就緒 */ }
  battleSfxThrottle.reset();
  dieBoomStagger.reset();
  cancelBattleSfxTimers();
  sfxPool.clear();
  stopBattleBgm(true);
}

/** 戰鬥音效節流（PROG-2-9439）；數值在 data/battle-audio.json，讀到之前用預設值。 */
export const battleSfxThrottle = new SfxThrottle();
let sfxThrottleConfigRequested = false;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

function ensureSfxThrottleConfig(): void {
  if (sfxThrottleConfigRequested) return;
  sfxThrottleConfigRequested = true;
  try {
    services().resource.loadJson<unknown>('data/battle-audio', { tags: ['battle'] })
      .then(raw => battleSfxThrottle.setConfig(parseSfxThrottleConfig(raw)))
      .catch(() => { /* 讀不到用預設 */ });
  } catch { /* 資源系統未就緒：用預設 */ }
}

// ─────────────────────────────────────────────────────────────
//  PROG-2-10134：戰場 BGM、音效預載、debug 計數
// ─────────────────────────────────────────────────────────────

const bgmPort: BgmPort = {
  hasClip: (name) => { try { return services().audio.hasClip(name); } catch { return false; } },
  crossfadeTo: (clip, o) => { try { services().audio.crossfadeTo(clip, o.fadeSec, { volume: o.volume, loop: o.loop }); } catch { /* 靜音 */ } },
  fadeOut: (sec) => { try { services().audio.fadeOutBgm(sec); } catch { /* 靜音 */ } },
  stop: () => { try { services().audio.fadeOutBgm(0); } catch { /* 靜音 */ } },
  // AudioSystem.setBgmVolume 即時生效（無淡變），fadeSec 暫不使用
  setVolume: (v) => { try { services().audio.setBgmVolume(v); } catch { /* 靜音 */ } },
};
const bgmTimers: BgmTimerPort = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};
export const battleBgm = new BattleBgmController(bgmPort, bgmTimers, () => battleAudioLayers.bgm);

/** 奧義放招：壓低戰場 BGM，holdSec 秒後自動恢復（未傳則用設定預設）。 */
export function duckBattleBgmForUlt(holdSec?: number): void {
  battleBgm.duck(holdSec);
}

/** 戰場開始：播開戰段 BGM（淡入），之後自動交叉淡入緊張段。設定載入完成後才開始。 */
export function startBattleBgm(): void {
  void ensureAudioLayersConfig().then(() => battleBgm.startBattle());
}

/** 戰場分出勝負：勝利／敗北換結果曲，平手淡出。 */
export function setBattleBgmResult(result: string): void {
  battleBgm.setResult(result);
}

/** 離開戰場：停止 BGM（immediate 立刻停；預設淡出）。 */
export function stopBattleBgm(immediate = false): void {
  battleBgm.stop(immediate);
}

export interface BattleAudioWarmReport { enabled: boolean; warmed: number; missing: string[]; ms: number }
export let lastWarmReport: BattleAudioWarmReport | null = null;

/** URL 帶 sfxWarm=0 可關閉暖機（量測預載前後延遲用） */
function warmDisabled(): boolean {
  try { return new URLSearchParams((globalThis as any)?.window?.location?.search ?? '').get('sfxWarm') === '0'; } catch { return false; }
}

/**
 * 戰前預載（PROG-2-10134）：clip 已由 BattleSceneLoader 載入 AudioSystem 快取；這裡再依設定的 preload 清單
 * （馬蹄、放招、攻擊、受擊）各以音量 0 播一次暖機，讓引擎先建好解碼／播放資源，戰鬥中第一次播放不再延遲。
 */
export async function warmBattleAudio(): Promise<BattleAudioWarmReport> {
  await ensureAudioLayersConfig();
  const t0 = nowMs();
  if (warmDisabled()) return (lastWarmReport = { enabled: false, warmed: 0, missing: [], ms: 0 });
  try {
    const r = services().audio.warmClips(battleAudioLayers.preload);
    return (lastWarmReport = { enabled: true, warmed: r.warmed.length, missing: r.missing, ms: nowMs() - t0 });
  } catch {
    return (lastWarmReport = { enabled: true, warmed: 0, missing: [...battleAudioLayers.preload], ms: nowMs() - t0 });
  }
}

/** 戰場音訊計數快照（debug／驗證用）：各類別 requested／played／dropped／stolen、各 clip 播放次數、閘門、BGM、暖機、首播耗時。 */
export function getBattleAudioStats(): Record<string, unknown> {
  const categories: Record<string, unknown> = {};
  for (const c of SFX_CATEGORIES) categories[c] = { ...sfxPool.stats[c] };
  const first = playCost.first;
  return {
    categories,
    clipPlayed: { ...sfxPool.clipPlayed },
    peakVoices: sfxPool.peakVoices,
    maxVoices: sfxPool.getConfig().maxVoices,
    perSecondCaps: { ...sfxPool.getConfig().perSecond },
    gate: { ...gateCount },
    bgm: { phase: battleBgm.phase, transitions: battleBgm.transitions.map(t => ({ ...t })) },
    warm: lastWarmReport,
    playCost: { firstCallMs: first, laterAvgMs: playCost.laterCount > 0 ? playCost.laterSumMs / playCost.laterCount : 0, laterMaxMs: playCost.laterMaxMs, laterCount: playCost.laterCount },
  };
}

/** 清零計數（驗證腳本在量測區間開頭呼叫）。 */
export function resetBattleAudioStats(): void {
  sfxPool.resetStats();
  gateCount.allowed = 0; gateCount.denied = 0;
  playCost.first = {}; playCost.laterSumMs = 0; playCost.laterCount = 0; playCost.laterMaxMs = 0;
}

// 掛在 globalThis 給無頭瀏覽器驗證讀取（只讀；沒有副作用）
try { (globalThis as any).__battleAudio = { stats: getBattleAudioStats, reset: resetBattleAudioStats }; } catch { /* 無 globalThis */ }
