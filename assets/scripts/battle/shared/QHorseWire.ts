/**
 * QHorseWire — 獨立馬條目（kind=horse）的組裝計畫：騎手（武將）＋馬（獨立套件）。純 TypeScript、不依賴 cc。
 *
 * 旗標：QWireSettings.qHorseEnabled，預設 false；關閉時一律回傳 disabled（與 qGeneralEnabled 無關）。
 * 與 QGeneralWiring 的關係：騎乘一體包（rideable）仍走 QGeneralWiring，不經過這裡；
 *   這裡只處理「武將 mounted 但沒有騎乘一體包、而 manifest 的 horse 欄位指向一個 kind=horse 條目」的情況。
 *
 * 組裝規則：
 *   1. 騎手 entry 必須是 kind=general、不是騎乘一體包、ridingTier>0；否則回傳對應理由（不硬組）。
 *   2. 馬：優先用呼叫端指定的 horseId，沒有就用騎手 manifest 的 horse 欄位；查到的條目必須 kind=horse 且通過狀態檢查。
 *   3. 馬 skin：bay／sheet／war 三選一。請求的 skin 不在馬的 skins 內 → 改用 bay；bay 也沒有 → 依 HORSE_SKIN_ORDER 取第一個；
 *      馬只有 default 時回傳 'default'（記 warning）。
 *   4. 騎手 attach：騎手骨架掛在馬的 SADDLE_BONE（'saddle'）骨上。馬的 mount_seat（馬圖座標）缺漏 → 不組（horse_mount_seat_missing）。
 *      「馬骨架內確實有 saddle 骨」無法從 manifest 驗證，計畫內附 warning，標 REVIEW。
 *   5. 馬的 clip 角色對照（HORSE_ROLE_OF_ACTION）：UnitAction → 馬的 clip 角色；
 *      mount_idle／gallop／attack／retreat／dodge／fall／death／hit，皆取自馬的 resolvedClips（已含降級），缺則 null。
 *
 * 純計畫：本檔不建立 Spine 節點、不綁骨。實際 attach 與兩套骨架同步需 Sonnet 判斷（見結果檔），
 *   目前 UnitRenderer 尚未呼叫 planHorseRider。
 */
import type { UnitSpineConfig } from './UnitPresentationConfig';
import type { ActionClip, UnitAction } from './UnitPresentationCore';
import { QGeneralEntry, QGeneralRegistry, QFallbackReason } from './QGeneralRegistry';
import type { QWireSettings } from './QGeneralWiring';
import type { QResolvedClip } from './QClipResolver';

/** 馬的 skin 名（與馬骨架內的 skin 同名）。 */
export const HORSE_SKINS = ['bay', 'sheet', 'war'] as const;
export type HorseSkin = typeof HORSE_SKINS[number];
export const DEFAULT_HORSE_SKIN: HorseSkin = 'bay';
/** 找不到請求的 skin 時的挑選順序（bay 優先）。 */
export const HORSE_SKIN_ORDER: readonly HorseSkin[] = ['bay', 'sheet', 'war'];

/** 騎手綁定的馬骨骼名（待 Sonnet 驗證骨架實際有此骨）。 */
export const SADDLE_BONE = 'saddle';

/** 馬的 clip 角色。 */
export type HorseRole = 'mount_idle' | 'gallop' | 'attack' | 'retreat' | 'dodge' | 'fall' | 'death' | 'hit';
export const HORSE_ROLES: readonly HorseRole[] = ['mount_idle', 'gallop', 'attack', 'retreat', 'dodge', 'fall', 'death', 'hit'];

/** 戰場動作 → 馬的 clip 角色。 */
export const HORSE_ROLE_OF_ACTION: Record<UnitAction, HorseRole> = {
  idle: 'mount_idle',
  move: 'gallop',
  attack: 'attack',
  hit: 'hit',
  dodge: 'dodge',
  fall: 'fall',
  retreat: 'retreat',
};

export type QHorseSkinPick = { skin: string | null; reason: string };

/**
 * 挑馬 skin。requested 為 null／空 → 視為未指定（取 bay）。
 * 回傳的 skin 一定是 horseSkins 內的名字，或在馬只有 default 時為 'default'；沒有任何 skin 時為 null。
 */
export function selectHorseSkin(requested: string | null | undefined, horseSkins: readonly string[]): QHorseSkinPick {
  const want = requested && requested.trim() ? requested.trim() : DEFAULT_HORSE_SKIN;
  if (horseSkins.includes(want) && (HORSE_SKINS as readonly string[]).includes(want)) return { skin: want, reason: 'requested' };
  const why = (HORSE_SKINS as readonly string[]).includes(want) ? 'requested_skin_missing' : 'unknown_horse_skin';
  for (const s of HORSE_SKIN_ORDER) if (horseSkins.includes(s)) return { skin: s, reason: why };
  if (horseSkins.includes('default')) return { skin: 'default', reason: 'horse_skin_fallback_default' };
  return { skin: null, reason: 'no_horse_skin' };
}

/** 由馬的 resolvedClips 算出每個角色的 clip 名（已降級過的結果）。缺則 null。 */
export function horseRoleClips(r: Record<string, QResolvedClip>): Record<HorseRole, string | null> {
  const c = (k: string): string | null => r[k]?.clip ?? null;
  return {
    mount_idle: c('mount') ?? c('idle'),
    gallop: c('run') ?? c('walk'),
    attack: c('attack'),
    retreat: c('walk') ?? c('run'),
    dodge: c('hit'),
    hit: c('hit'),
    fall: c('death') ?? c('hit'),
    death: c('death'),
  };
}

export type QHorseMiss =
  | 'horse_disabled'
  | 'rider_not_found'
  | 'rider_kind_mismatch'
  | 'rider_is_rideable_pack'
  | 'rider_not_mounted'
  | 'horse_id_missing'
  | 'horse_not_found'
  | 'horse_kind_mismatch'
  | 'horse_mount_seat_missing'
  | 'no_horse_skin'
  | 'no_template'
  | QFallbackReason;

export interface QHorseRiderPlan {
  riderId: string;
  horseId: string;
  /** 馬的骨架路徑（不含副檔名）；騎手骨架路徑另列，兩者需同步，見 riderSkeletonPath。 */
  horseSkeletonPath: string;
  riderSkeletonPath: string;
  skin: string;
  skinReason: string;
  attachBone: typeof SADDLE_BONE;
  /** 馬圖座標的騎手座位（不換算，供日後 attach 計算）。 */
  mountSeat: { x: number; y: number };
  roleClips: Record<HorseRole, string | null>;
  warnings: string[];
}

export type QHorseWireResult =
  | { ok: true; plan: QHorseRiderPlan; config: UnitSpineConfig; warnings: string[] }
  | { ok: false; reason: QHorseMiss; detail: string };

/** 馬條目 → 戰場 UnitSpineConfig（以馬骨架為 root；clip 依 HORSE_ROLE_OF_ACTION 對照）。template 為騎手舊設定，提供調諧值。 */
export function buildHorseSpineConfig(
  horse: QGeneralEntry,
  rider: QGeneralEntry,
  template: UnitSpineConfig,
  roleClips: Record<HorseRole, string | null>,
): UnitSpineConfig {
  const clipOf = (role: HorseRole, duration: number, loop: boolean): ActionClip | undefined => {
    const name = roleClips[role];
    return name ? { name, duration, loop } : undefined;
  };
  const clipFor = (action: UnitAction, duration: number, loop: boolean): ActionClip => {
    const role = HORSE_ROLE_OF_ACTION[action];
    const fallback = roleClips.mount_idle ?? 'idle';
    return clipOf(role, duration, loop) ?? { name: fallback, duration, loop };
  };
  return {
    ...template,
    path: horse.skeletonPath ?? template.path,
    displayScale: rider.displayScale ?? template.displayScale,
    footOffset: { x: 0, y: 0 },
    mirrorSkin: undefined,
    bobPx: 0,
    castClip: undefined,
    clips: {
      idle: clipFor('idle', 2, true),
      move: clipFor('move', 0.8, true),
      retreat: clipFor('retreat', 1.2, true),
      attack: clipFor('attack', 1.2, false),
      hit: clipFor('hit', 0.8, false),
      dodge: clipFor('dodge', 0.9, false),
      fall: clipFor('fall', 1.8, false),
    },
  } as UnitSpineConfig;
}

/**
 * 組裝騎手＋馬計畫。全部通過才 ok；任一步不成立回傳理由，呼叫端退回舊騎乘包（mounted_not_wired）。
 * ridingTier 必須 > 0；horseId 省略時用騎手 manifest 的 horse 欄位。
 */
export function planHorseRider(
  registry: QGeneralRegistry,
  settings: QWireSettings,
  riderId: string | null | undefined,
  template: UnitSpineConfig | null,
  opts: { horseId?: string | null; skin?: string | null; ridingTier: number },
): QHorseWireResult {
  if (!settings.qHorseEnabled) return { ok: false, reason: 'horse_disabled', detail: 'qHorseEnabled=false' };
  const rl = registry.lookup(riderId);
  if (!rl.ok) return { ok: false, reason: rl.reason === 'general_not_found' ? 'rider_not_found' : rl.reason, detail: rl.detail };
  const rider = rl.entry;
  if (rider.kind !== 'general') return { ok: false, reason: 'rider_kind_mismatch', detail: `${rider.generalId} 是 ${rider.kind}` };
  if (rider.rideable) return { ok: false, reason: 'rider_is_rideable_pack', detail: `${rider.generalId} 已是騎乘一體包，不需要獨立馬` };
  if (!(opts.ridingTier > 0)) return { ok: false, reason: 'rider_not_mounted', detail: `ridingTier=${opts.ridingTier}` };
  const horseId = opts.horseId ?? rider.horseId;
  if (!horseId) return { ok: false, reason: 'horse_id_missing', detail: `${rider.generalId} 沒有 horse 欄位` };
  const hl = registry.lookup(horseId);
  if (!hl.ok) return { ok: false, reason: hl.reason === 'general_not_found' ? 'horse_not_found' : hl.reason, detail: hl.detail };
  const horse = hl.entry;
  if (horse.kind !== 'horse') return { ok: false, reason: 'horse_kind_mismatch', detail: `${horse.generalId} 是 ${horse.kind}，需要 horse` };
  const seat = horse.anchors.mount_seat;
  if (!seat) return { ok: false, reason: 'horse_mount_seat_missing', detail: horse.generalId };
  const pick = selectHorseSkin(opts.skin, horse.skins);
  if (!pick.skin) return { ok: false, reason: 'no_horse_skin', detail: horse.generalId };
  if (!template) return { ok: false, reason: 'no_template', detail: rider.generalId };

  const warnings: string[] = [
    'saddle_bone_unverified_in_manifest',
    ...(pick.reason === 'requested' ? [] : [`horse_skin_${pick.reason}`]),
    ...horse.warnings,
  ];
  const roleClips = horseRoleClips(horse.resolvedClips as unknown as Record<string, QResolvedClip>);
  const plan: QHorseRiderPlan = {
    riderId: rider.generalId,
    horseId: horse.generalId,
    horseSkeletonPath: horse.skeletonPath!,
    riderSkeletonPath: rider.skeletonPath!,
    skin: pick.skin,
    skinReason: pick.reason,
    attachBone: SADDLE_BONE,
    mountSeat: { x: seat[0], y: seat[1] },
    roleClips,
    warnings,
  };
  return { ok: true, plan, config: buildHorseSpineConfig(horse, rider, template, roleClips), warnings };
}
