
// @spec-source → 見 docs/cross-reference-index.md
import { mergeHeldPush, type HeldPush } from '../shared/HeldPush';
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import {
  BATTLE_DUEL_ARENA_PATH, DEFAULT_BATTLE_DUEL_ARENA, parseBattleDuelArenaConfig, resolveDuelArenaGridPoint,
  type BattleDuelArenaConfig,
} from "../../core/systems/BattleDuelArena";
import { perfBegin, perfEnd, perfFrame } from "./BattlePerfProbe";
import { BadgeBatchLayers } from "./BadgeBatchLayers";
import { OwnerComponentCache } from "./OwnerComponentCache";
import { setCacheModeDeferred } from "../../ui/core/LabelLayoutDeferral";
import { TroopTypeBadge } from "../../ui/shared/TroopTypeBadge";
import { BATTLE_DISC_FRAME, BATTLE_PLATE_FRAME, BATTLE_PLATE_RING_FRAME, BATTLE_RING_FRAME, paintBoxSprite, peekBattleBoxFrame } from "../../ui/components/BattleBoxSprite";
import { UnitHpBarSprites } from "./UnitHpBarSprites";
import { UNIT_HP_BAR_H, UNIT_HUD_FONT, UNIT_HUD_ICON_D, UNIT_HUD_ICON_X, UNIT_HUD_NUM_W, UNIT_HUD_NUM_X, UNIT_HUD_ROW_H, UNIT_HUD_W, UNIT_TERRAIN_TAG_FONT, UNIT_TERRAIN_TAG_H, UNIT_TERRAIN_TAG_W, hudScaleFor, terrainTagBoostFor, terrainTagCenterX } from "../shared/UnitHudLayout";
import { troopTypeGlyph } from "../../shared/TallyCardContract";
import { battleTr } from "../../core/managers/BattleTr";
import { troopLabelKey, troopFallbackName } from "../shared/TroopLabel";
import { battleGeneralDisplayName } from "../shared/BattleLogLabel";
import {
  _decorator,
  Camera,
  Canvas,
  Color,
  Component,
  gfx,
  Graphics,
  HorizontalTextAlignment,
  Label,
  Layers,
  DirectionalLight,
  Material,
  Mesh,
  MeshRenderer,
  Node,
  Sprite,
  SpriteFrame,
  primitives,
  isValid,
  tween,
  Tween,
  UIOpacity,
  UITransform,
  Size,
  utils,
  view,
  Vec3,
  VerticalTextAlignment,
  resources,
  JsonAsset,
} from "cc";

/** 設計單位→畫面倍率（模組層取 cc view；refreshStatusIcons 的參數名是 view，不能在那裡直接用） */
function designToScreenScale(): number {
  // 3 倍螢幕的手機，畫布只開到 2 倍；用 devicePixelRatio 去除會讓狀態字大 1.5 倍，改用版面量到的倍率
  const phone = activeBattlePhoneFrame();
  if (phone && phone.unitsPerPx > 0) return 1 / phone.unitsPerPx;
  // view.getScaleX() 含 devicePixelRatio（實測 1.25 時＝CSS倍率×1.25），要換回 CSS px
  const dpr = (globalThis as { devicePixelRatio?: number }).devicePixelRatio || 1;
  return view.getScaleX() / dpr;
}
import { BattleTactic, EVENT_NAMES, Faction, GAME_CONFIG, TroopType } from "../../core/config/Constants";
import { activeBattlePhoneFrame } from "../../ui/core/BattlePhoneFrame";
import { landscapeFoeBarDropDy } from "../shared/LandscapeFloatAvoid";
import { GeneralUnit } from "../../core/models/GeneralUnit";
import { TroopUnit } from "../../core/models/TroopUnit";
import { BattleState } from "../models/BattleState";
import { isUnitVisibleToPlayer } from "../shared/BattleVision";
import { BoardRenderer } from "./BoardRenderer";
import { ArrowShotView } from "./ArrowShotView";
import { SlashShotView } from "./SlashShotView";
import { AttackVfxPlayer, generalWeaponOf, GeneralVfxInfo } from "./AttackVfxPlayer";
import { playerShownWeapon, syncGeneralWeaponBadge } from "./GeneralWeaponBadge";
import { attackVfxFor } from "../shared/AttackVfxMapping";
import { HEAL_RING_ARROW_UP, HEAL_RING_COLORS, HEAL_RING_TEXTURE_PATH } from "../shared/HealRingStyle";
import { planUnitAttack } from "../shared/TroopAttackRuntime";
import { cavalryDustSpec, cavalryLookFor, troopTypeForStyle, type AttackPlan } from "../shared/TroopAttackProfile";
import { attackStyleFor } from "../shared/AttackStyle";
import { FLOOD_SPLASH_INTERVAL_SEC, FLOOD_SPLASH_SPEC, createMoveSfxThrottleState, moveBeatFor, tryAcquireMoveSfx } from "../shared/MoveFeedback";
import { DEPLOY_LANDING_PUFFS, RiderDeployDrop, deployFormationLastLandSec, deployFormationShakeTier, deployLandingDust, deployLandingMaterial, deployLandingThud, riderDeployRingPuffs } from "../shared/DeployLanding";
import { playBattleAudio, playBattleFootstep } from "../shared/BattleAudio";
import { effectiveBattleScale, isBattlePaused } from "../../core/systems/BattleTimeScale";
import { BattleScheduler } from "../shared/BattleScheduler";
import { CancellableDelayGroup } from "../shared/CancellableDelay";
import { EnemyFocusFx, type LaneArrow } from './EnemyFocusFx';
import { ENEMY_FOCUS, type FocusMark } from '../shared/EnemyReadability';
import { MoveDustEmitter } from "./MoveDustEmitter";
import { WeatherFxLayer } from "./WeatherFxLayer";
import { TacticVfxPlayer } from "./TacticVfxPlayer";
import { STATUS_PERSIST_VFX, pickPersistKind, selectLoopUnits, type LoopCandidate } from "../shared/StatusPersistVfx";
import { clearPendingTacticHit, type TacticVfxGroup } from "../shared/TacticVfxGroups";
import { SpineUnitOverlay } from "./SpineGeneralOverlay";
import { UnitSilhouetteFallback } from "./UnitSilhouetteFallback";
import { silhouetteSpecFor } from "../shared/MissingArtFallback";
import { isFemaleGender } from "../../core/systems/GeneralArtPaths";
import { generalGenderOf } from "../../ui/core/GeneralAvatarLoader";
import { GeneralPortraitStandee, STANDEE_HEIGHT_PX, needsStandeeFallback } from "./GeneralPortraitStandee";
import { headroomAdjust, infoBarLimitY, InfoBarRect } from '../shared/GeneralHeadroom';
import { GENERAL_HEADROOM_TUNING, GENERAL_INFOBAR_TUNING, currentGeneralMissingFallback, DENSE_SQUAD_TUNING, generalMissingFallbackOrder, generalSpineConfig, resolveRidingTier, setMountedList, squadMemberCount, TroopSpineConfigCache, troopSpineConfig } from '../shared/UnitPresentationConfig';
import { DuelExchange, DuelStaging } from '../shared/DuelPresentationCore';
import { DUEL_FINAL_FLASH } from '../shared/DuelStaging';
import type { DuelStagePorts } from './DuelStage';
import { countCrowdingNeighbors, type FootPoint } from '../shared/DenseSquad';
import type { UltReleaseBeat } from "../shared/UltReleaseBeat";
import { applyJuicePrefs, attackEaseFor, shouldPlayAttackLunge, battleHitStopGate, battleUltimateWindow, flashCurveFor, getBattleJuice, floatOffset, hitStopSecFor, juiceNowSec, knockbackMul, moveEaseFor, parseBattleJuice, resolveHitKind, setBattleJuice, shakeTierFor, type CastProfile, type HitKind } from "../shared/BattleJuice";
import { HitShakeGate, resolveTroopHit, type ShakeTierName, type TroopHitSpec } from '../shared/BattleJuice';
import { TROOP_HIT_DUST } from '../shared/MoveFeedback';
import { BattleJuiceFx } from "./BattleJuiceFx";
import { KillSpFlyIn } from "./KillSpFlyIn";
import { killSpTarget } from "../shared/KillSpTargetRegistry";
import { CastJuiceFx } from "./CastJuiceFx";
import { loadJuicePrefs, loadReduceMotionPref } from "../../core/systems/BattleSettingsView";
import { deathFadeSec, hitPushPx } from "../shared/ReduceMotionGate";
import { BATTLE_VISUAL_TIMING, hitScaleNeighborDepth, planHitFeedback, planMoveSegment } from "./BattlePresentationTiming";
import { ATTACKER_CUE_DOWN_SEC, ATTACKER_CUE_TOTAL_SEC, ATTACKER_CUE_UP_SEC, AttackerCueScaler } from "../shared/AttackerCueScale";
import { BuffGainEffectPool } from "./effects/BuffGainEffectPool";
import { compactStatText, statBonusTone, statWithBonusText, type StatBonusTone } from "../shared/StatBonusText";
import {
  ATTACK_SURGE_GOLD,
  ATTACK_SURGE_RED,
  DEFAULT_ATTACK_SURGE_CONFIG,
  attackSurgeTier,
  parseAttackSurgeConfig,
  type AttackSurgeConfig,
  type AttackSurgeTier,
} from "../shared/AttackSurgeHighlight";
import { hpChipOnChange, stepHpChip, unitHpBarState, type HpChipState, type UnitHpBarState } from "../shared/UnitHpBar";
import { GENERAL_HP_FLASH_SEC, generalHpDropped } from "../shared/GeneralHpFlash";
import { unitValueFloatType } from "../shared/DamageFloatType";
import { UnitStatusIconBar, StatusHaloPool, STATUS_ICON_SIZE } from "./UnitStatusIconBar";
import { UnitFeedbackGlowPool } from "./UnitFeedbackGlow";
import { groundShadowAlphaByte, groundShadowPose } from "./UnitGroundShadowModel";
import { unitDisplayMagnifyFor } from "../shared/UnitDisplayMagnify";

/** 單位接地陰影登記（表現層）：依 root 離地高度縮放／淡化 shadows；general 另有自有材質以便淡化 */
interface GroundShadowRig {
  readonly root: Node;
  readonly shadows: Node[];
  readonly baseScales: Vec3[];
  /** 僅武將持有：專屬 blob 材質，離場時銷毀；士兵共用材質，不逐一淡化 */
  readonly ownedMaterial: Material | null;
  lastScale: number;
  lastAlpha: number;
}
import { NameplateCombatFade, getBattleUiFeedback } from "../shared/BattleUiFeedback";
import { keepNameplateForKeyStatus, keepNameplateForReducedDebuff, nameplateShown } from "../shared/NameplateVisibility";
import { TileBuffMarkers } from "./TileBuffMarkers";
import type { TileBuffInfoLines } from "./TileBuffInfoCard";
import { UnitBuffPickupVfx } from "./UnitBuffPickupVfx";
import type { TileBuffBadge, TileBuffSpawnCell } from "../shared/TileBuffBadge";
import { BADGE_HIT_PRIORITY_SEC, BODY_AVOID_MAX_SHIFT_RATIO, BODY_FADE_ALPHA, BadgeAvoidSolver, badgeRectFromExtent, easePlateOffset, generalBodyRect, unionExtent, type LabelRect, type LocalExtent, type StackBadgeEntry } from "../shared/GeneralPlateAvoidance";
import { createIdentityMemo, createTtlCache } from "../shared/FrameCache";
import { STATUS_ICON_DEFS, buildUnitStatusContext, computeUnitStatusIcons, gainedTones, newlyGainedKinds, type StatusIconKind } from "../shared/UnitStatusIcons";
import { services } from "../../core/managers/ServiceLoader";
import { FLOAT_MISS_TEXT, FLOAT_TEXT_STYLES, FloatTextType, cellFloatAnchor, floatEffectiveHeight, floatHalfWidth, FLOAT_READABLE_TARGET } from "../../core/systems/FloatTextStyle";
import { currentRealPerDesign, readableScaleFor } from "../../ui/core/BattleReadableScale";
import { lootTextPlacement } from "../shared/TacticVfxHooks";
import { DEFEAT_VFX, clampDefeatOffsetY, defeatTextKeyOf, defeatTextOffsetOf,defeatVfxStats, isGeneralAvatarUnitId } from "./BattleFlowVfx";
import { vitalityRingView, type VitalityRingView } from "../../core/systems/VitalityBarView";
import { DeployMoveGate } from "../shared/DeployMoveGate";
import { KeyedMaterialCache } from "./UnitMaterialCache";
import { focusBoardCell } from '../shared/BattleBoardFocus';
import { UnitChibiPlaceholder } from "./UnitChibiPlaceholder";
import { SkillPreviewBadges } from './SkillPreviewBadges';
import type { SkillPreviewEntry } from '../runtime/BattleSkillPreview';
import { PageNodePool } from '../../ui/core/PageNodePool';

const { ccclass, property } = _decorator;
interface UnitView {
  /** 單位陣營：擊殺 SP 飛字（只在敵方倒下時飛）與敵方地形小標描邊色靠它判斷 */
  faction: Faction;
  worldNode: Node;   // 世界空間根節點，負責移動 tween（Unity: Root Transform）
  visualNode: Node;  // 本地空間效果層，負責 bump / recoil / charge（Unity: Visual Child Transform）
  ringNode?: Node;
  raftNode: Node;
  labelNode: Node;
  /** 名牌的 UITransform（快取，避免每幀 getComponent；PROG-2-10155） */
  labelTransform?: UITransform | null;
  attackLabel: Label;
  typeLabel: Label;
  hpLabel: Label;
  labelOpacity: UIOpacity;
  bottomNameLabel: Label | null;
  /** 敵方地形小標（PROG-2-10839）：站上極強／極差地形才顯示；第一次需要時建立，之後重用 */
  terrainTag?: Label | null;
  /** 頭頂血條（主戰場UI規格書 §3.1，PROG-2-1874） */
  hpBar: UnitHpBarSprites;
  /** 上一次畫的血條狀態與掉血殘影（PROG-2-9412）；殘影由每幀 update 推進。 */
  hpState?: UnitHpBarState;
  hpChip?: HpChipState | null;
  /** 主將 HP 數字：上一次顯示的值與閃紅還原資訊（主戰場UI規格補充_v2 §顯示規則） */
  lastShownHp?: number;
  hpFlash?: HpFlashRun | null;
  /** 頭頂狀態小圖示列（buff／debuff，PROG-2-9399） */
  statusBar: UnitStatusIconBar;
  /** 上一次盤點的狀態種類；null 代表還沒畫過（出陣時不彈出） */
  statusKinds: StatusIconKind[] | null;
  /** 主減益（有持續表現表者，PROG-2-10253）；null＝沒有。用來決定身上循環特效與顏色濾鏡 */
  persistKind: StatusIconKind | null;
  /** 已畫到 Spine 骨架上的濾鏡所對應的主減益；與 persistKind 不同時，下一幀 sync 後補畫（骨架可能還沒載好） */
  persistPainted?: StatusIconKind | null;
  /** 外部（如踩到地形 buff 格）要求下一次刷新時補播彈出＋光環：'buff' | 'debuff' */
  pendingStatusPulse: 'buff' | 'debuff' | null;
  /** 攻擊 ≥ 紅色門檻時，攻擊數字後方的脈動光環（PROG-2-9422）；第一次需要時才建立，之後重用 */
  surgeGlow?: Node;
  troopType: TroopType;
  /** playDeploy 等模型載入期間為 true：世界節點壓縮、名牌隱藏，避免陣營環與名牌以預設縮放先閃現 */
  deployHidden?: boolean;
}

/** 部署登場前的隱藏縮放（與登場動畫起點 0.01 同量級，非 0 以免矩陣退化） */
const DEPLOY_HIDDEN_SCALE = new Vec3(BATTLE_VISUAL_TIMING.deployAppearStartRatio, BATTLE_VISUAL_TIMING.deployAppearStartRatio, BATTLE_VISUAL_TIMING.deployAppearStartRatio);

interface UnitShapeProfile {
  bodyScale: Vec3;
  accentScale: Vec3;
  accentOffset: Vec3;
  accentRotation: Vec3;
}

interface GeneralView {
  worldNode: Node;
  labelNode: Node;
  attackLabel: Label;
  typeLabel: Label;
  hpLabel: Label;
  labelOpacity: UIOpacity;
  /** 名牌上方的武將名（戰場 UI 盤點 11/29：原本是空字串） */
  nameLabel: Label | null;
  /** 名牌左側精力能量環（PROG-2-1853） */
  vitalityRing: Graphics;
  vitalityText: Label;
  /** 名牌血量列下方精力細條（PROG-2-9432） */
  faction: Faction;
  /** 本體腳底（圖層座標）與名牌到腳底距離，部隊框避讓武將本體用（PROG-2-10118）；沒有骨架時為 undefined，物件每幀重用 */
  bodyFoot?: { x: number; y: number; labelToFoot: number };
  /** 主將 HP 數字：上一次顯示的值與閃紅還原資訊（主戰場UI規格補充_v2 §顯示規則） */
  lastShownHp?: number;
  hpFlash?: HpFlashRun | null;
}

/** 主將 HP 閃紅進行中的記錄：base 是閃前的顏色，token 用來辨識最新一次閃紅（連續受傷時只還原最後一次） */
interface HpFlashRun {
  base: Color;
  token: number;
}

/** 主將 HP 受傷閃紅的顏色（主戰場UI規格補充_v2：HP 數值閃紅 0.3s） */
const GENERAL_HP_FLASH_RED = new Color(255, 70, 70, 255);

interface BadgeView {
  rootNode: Node;
  attackLabel: Label;
  typeLabel: Label;
  hpLabel: Label;
  opacity: UIOpacity;
  bottomNameLabel: Label | null;  // 下排兵種名稱（將軍無用）
  /** 底框圖層代理節點（合批用；血條精靈掛這裡）。無合批圖層時就是名牌節點本身。 */
  bgParent: Node;
  /** 字圖層代理節點（合批用）；沒合批時是名牌節點本身。 */
  textParent: Node;
}

/** PROG-2-9715：主將出陣從待命點衝到出陣格的秒數（約一格半距離，比小兵前進稍快，表現「衝出去」） */
/** 受擊數字時單位脹縮 tween 的標籤，供 stopAllByTag 只停這一類、不影響移動等其他 tween。 */
const GENERAL_DASH_SEC = 0.55;
/** 出兵演出閘門的逾時保底（毫秒）：模型載入太久也不能讓移動永遠排隊（PROG-2-10674） */
const DEPLOY_GATE_MAX_WAIT_MS = 1500;
/** 主將素材載入最多等幾秒才起跑；超過就直接站格，不讓主將卡在待命點 */
const GENERAL_DASH_WAIT_SEC = 3;

/** 部隊頭頂 HUD 的版面常數與畫面比例（純資料，見 shared/UnitHudLayout；PROG-2-10266） */
/** 「+N SP」飛向主將時的落點上移量與最終放大倍率：避免壓住名牌（PROG-2-10289） */
const SP_GAIN_ABOVE_NAMEPLATE_PX = 96;
const SP_GAIN_ON_GENERAL_SCALE = 1.8;
const UNIT_STATUS_ICON_Y = UNIT_HUD_ROW_H / 2 + 4 + STATUS_ICON_SIZE / 2;
const UNIT_STATUS_ICON_X = -UNIT_HUD_W / 2;
/** 描邊色：我軍深藍、敵軍深紅；圓章染色同向 */
const UNIT_HUD_OUTLINE = { player: new Color(6, 20, 64, 255), enemy: new Color(80, 8, 8, 255) } as const;
const UNIT_HUD_DISC_TINT = { player: new Color(150, 195, 255, 255), enemy: new Color(255, 150, 140, 255) } as const;
/**
 * 頭頂名牌徽章風格（PROG-2-9705，對齊格子 buff 徽章）：深色底＋金圈、兵種放金圈圓章、字一律黑描邊。
 * 顏色取自 TileBuffMarkers 的金圈與描邊色，兩邊看起來是同一套 UI。
 */
const BADGE_FILL = new Color(22, 15, 9, 215);
const BADGE_RING = new Color(255, 214, 90, 255);
const BADGE_TEXT_OUTLINE = new Color(30, 18, 8, 255);
const BADGE_TEXT_OUTLINE_WIDTH = 3;
/**
 * 主將名牌的陣營色（主戰場UI規格書 §1：我方藍、敵方紅）：外框、內線、「將」圓章底與名字描邊。
 * 以前兩邊都是金框同色，只靠「將」字微弱色差分辨（戰場 UI 盤點 11/29）。
 * 圓章色系與部隊頭頂 HUD 的 UNIT_HUD_DISC_TINT／UNIT_HUD_OUTLINE 同向，主將與小兵看起來是同一套。
 */
const GENERAL_PLATE_SIDE = {
  player: { ring: new Color(120, 180, 255, 255), inner: new Color(160, 205, 255, 110), disc: new Color(18, 40, 92, 255), glyph: new Color(190, 220, 255, 255), name: new Color(205, 230, 255, 255) },
  enemy: { ring: new Color(255, 112, 96, 255), inner: new Color(255, 170, 150, 110), disc: new Color(100, 22, 20, 255), glyph: new Color(255, 190, 180, 255), name: new Color(255, 214, 205, 255) },
} as const;
/** 主將名字在名牌底板上方的間距與字級（名牌縮放 0.7 後約 20px 高） */
const GENERAL_NAME_GAP = 16;
const GENERAL_NAME_FONT = 24;

/** 名牌旁精力能量環半徑（PROG-2-1853） */
const VITALITY_RING_RADIUS = 24;

/** 精力環圖集版的子節點名稱（與 Graphics 退路互斥，同一時間只畫一種） */
const VITALITY_SPRITE_NAMES = ["VitalityRim", "VitalityDisc", "VitalityTrack", "VitalityArc"] as const;

/** 精力環用圖集白色圖染色：金邊圓、深底圓、軌道環、進度弧（Sprite FILLED RADIAL）；圖沒載到回 false，呼叫端改畫 Graphics */
function paintVitalityRingSprites(ringNode: Node, ratio: number, arcColor: Color): boolean {
  const discF = peekBattleBoxFrame(BATTLE_DISC_FRAME);
  const ringF = peekBattleBoxFrame(BATTLE_RING_FRAME);
  if (!discF || !ringF) {
    for (const name of VITALITY_SPRITE_NAMES) { const n = ringNode.getChildByName(name); if (n) n.active = false; }
    return false;
  }
  const put = (name: string, frame: SpriteFrame, size: number, color: Color, index: number): Sprite => {
    let node = ringNode.getChildByName(name);
    if (!node) { node = new Node(name); node.layer = ringNode.layer; ringNode.insertChild(node, index); }
    node.active = true;
    node.setPosition(0, 0, 0);
    const tf = node.getComponent(UITransform) ?? node.addComponent(UITransform);
    tf.setContentSize(size, size);
    const sp = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = frame;
    sp.color = color;
    return sp;
  };
  const R = VITALITY_RING_RADIUS;
  put("VitalityRim", discF, (R + 6) * 2, BADGE_RING, 0);
  put("VitalityDisc", discF, (R + 5) * 2, BADGE_FILL, 1);
  const track = put("VitalityTrack", ringF, R * 2 + 6, new Color(70, 70, 70, 220), 2);
  track.type = Sprite.Type.SIMPLE;
  const arc = put("VitalityArc", ringF, R * 2 + 6, arcColor, 3);
  arc.type = Sprite.Type.FILLED;
  arc.fillType = Sprite.FillType.RADIAL;
  arc.fillStart = 0;
  arc.fillRange = Math.max(0, Math.min(1, ratio));
  arc.node.active = ratio > 0;
  return true;
}
/** 命中點／特效瞄準的身體中心高度（畫面像素）：單位站位點在腳底，特效要打在身體上。 */
const HIT_BODY_Y = 26;
/** 奧義震飛：往後退的距離、拋高（單位高度倍數）、上升與落下秒數 */
const ULT_BLAST_BACK = 0.35;
const ULT_BLAST_LIFT = 0.9;
const ULT_BLAST_UP_SEC = 0.18;
const ULT_BLAST_DOWN_SEC = 0.22;
/** 放招光環以施放者身體中心為圓心（畫面像素，由腳底往上）。 */
const CAST_BODY_Y = 34;
/** 放招備援反應等待多久（秒）：這段時間內該單位若有真正的受擊就由受擊接手。 */
const CAST_REACT_MERGE_SEC = 0.15;
/** 命中火花噴出的方向：被打的人往身後飛（玩家方面向右、被打往左；敵方相反），火花跟著往那邊噴。 */
const hitSparkDir = (defenderFaction: Faction): number => (defenderFaction === Faction.Enemy ? 1 : -1);
/** 武將名牌徽章尺寸（createGeneralView 的 buildBadge 參數；避讓計算共用） */
const GENERAL_PLATE_WIDTH = 186;
/** ?gearLook=1 兵器圖掛在主將名牌左邊 */
const GENERAL_WEAPON_BADGE_X = -(GENERAL_PLATE_WIDTH / 2 + 24);
const GENERAL_PLATE_HEIGHT = 40;

/**
 * 主將名牌＋精力環在 Overlay 上的畫面邊界（以 1920x1080 為基準等比例換算）。
 * 只防止名牌出畫面，不避讓左側虎符列與右上鈕（PROG-2-10474 戰場專家裁決）：名牌與本體保持相對位置，
 * 名牌在畫面內時完全不動；只有真的要出畫面時才整體內縮。
 */
export function clampGeneralOverlayPosition(
  x: number,
  y: number,
  canvasWidth = 1920,
  canvasHeight = 1080,
): { x: number; y: number } {
  const safeW = canvasWidth > 0 ? canvasWidth : 1920;
  const safeH = canvasHeight > 0 ? canvasHeight : 1080;
  const scaleX = safeW / 1920;
  const scaleY = safeH / 1080;
  const halfW = safeW / 2;
  const halfH = safeH / 2;
  const edgeX = 110 * scaleX;   // 名牌半寬（186/2）加精力環與餘裕
  const edgeTop = 80 * scaleY;  // 名牌上方的名字與徽章
  const edgeBottom = 60 * scaleY;
  const minX = -(halfW - edgeX);
  const maxX = halfW - edgeX;
  const minY = -(halfH - edgeBottom);
  const maxY = halfH - edgeTop;
  return {
    x: Math.min(maxX, Math.max(minX, x)),
    y: Math.min(maxY, Math.max(minY, y)),
  };
}

/** 缺性別欄位的主將回查結果（名將索引→名冊→血統圖）；null＝查詢中。 */
const lookedUpGender = new Map<string, string | null>();

/** 女性主將的 id（缺圖替身要走女性路線）；null＝性別還在查（先不放替身，免得閃出男版）；其餘 undefined。 */
function femaleIdOf(general: { id: string; gender?: string } | null | undefined): string | null | undefined {
  if (!general) return undefined;
  let gender: string | null | undefined = general.gender;
  if (!gender) {
    gender = lookedUpGender.get(general.id);
    if (gender === undefined) {
      lookedUpGender.set(general.id, null);
      void generalGenderOf(general.id).catch((): undefined => undefined).then((found) => { lookedUpGender.set(general.id, found ?? ''); });
      return null;
    }
    if (gender === null) return null;
  }
  return isFemaleGender(gender) ? general.id : undefined;
}

@ccclass("UnitRenderer")
export class UnitRenderer extends Component {
  @property({ tooltip: "cube 單位高度" })
  public unitHeight = 0.72;

  @property({ tooltip: "cube 單位寬度" })
  public unitScale = 0.56;

  @property({ tooltip: "頭頂資訊距離單位的高度" })
  public labelHeight = 0.55;
  /** 部隊頭頂 HUD 的投影高度：數字列貼近隊伍頭頂（PROG-2-10266；PROG-2-10289 實測原 0.42 離頭頂 50～64px，降到 0.21 約 8～20px） */
  public unitLabelHeight = 0.21;

  @property({ tooltip: "主將 cube 相對小兵尺寸倍率" })
  public generalScaleMultiplier = 1.5;

  private boardRenderer: BoardRenderer | null = null;
  private worldCamera: Camera | null = null;
  private canvasNode: Node | null = null;
  private canvasMemo: ReturnType<typeof createIdentityMemo<Node, Canvas | null>> | null = null;
  private uiRootTfMemo: ReturnType<typeof createIdentityMemo<Node, UITransform | null>> | null = null;
  /** 減少動態偏好每 500ms 才重讀一次 localStorage，不再每幀讀（PROG-2-12133） */
  private reduceMotionCached: (() => boolean) | null = null;
  private worldRoot: Node | null = null;
  private uiRoot: Node | null = null;
  /** uiRoot 的 UITransform 快取（projectClampedGeneralLabel 每幀用；節點換或銷毀即重取） */
  private readonly uiRootTransformCache = new OwnerComponentCache<Node, UITransform>((n) => n.getComponent(UITransform));
  /** 部隊徽章分層合批（PROG-2-9713） */
  private badgeLayers: BadgeBatchLayers | null = null;
  private cubeMesh: Mesh | null = null;
  private discMesh: Mesh | null = null;  // 圓形陰影 mesh，對照 Unity: blob shadow disc
  private ringMesh: Mesh | null = null;  // Faction Ring mesh
  private raftMaterial: Material | null = null;
  /** 陣營環材質（每陣營一顆，開 GPU instancing：全場同陣營的環合成 1 個 draw call，PROG-2-10338） */
  private readonly factionRingMaterials = new Map<Faction, Material>();
  /** 腳下圓形影子材質：士兵影子與通用影子參數相同，全體共用一顆（PROG-2-11276） */
  private readonly blobShadowMaterials = new KeyedMaterialCache<'blob', Material>(() => this.createBlobShadowMaterial());
  /** 接地陰影登記表：key 為 unitId 或 `general:${faction}`；離場時 releaseGroundShadow 清除 */
  private readonly groundShadows = new Map<string, GroundShadowRig>();
  private atkLossPool: BuffGainEffectPool | null = null;
  private hpLossPool:  BuffGainEffectPool | null = null;
  /** 治療綠環（PROG-2-11720）：與 HP− 同一張環，改治療綠色、箭頭朝上。 */
  private healRingPool: BuffGainEffectPool | null = null;
  private readonly unitViews = new Map<string, UnitView>();
  /** PROG-2-12222：陣亡中單位的 tween 目標（停止用）。 */
  private readonly deathTweenTargets = new Map<string, object[]>();
  private readonly movingUnits = new Set<string>();
  /** 被招式逼退、還沒輪到演出的部隊：畫面先留在原地，等演出卡播完由 releaseHeldPushes 一起退 */
  private readonly heldPushes = new Map<string, HeldPush>();
  /** 主將目前在畫面上的腳點（overlay 座標，每幀同步時更新）；放招光對準它，不再用場邊待命點。 */
  private readonly generalShownFoot = new Map<Faction, { x: number; y: number }>();
  /** 主將目前站的世界座標（身體中心）；3D 區塊特效、戰法前搖／命中、敵方奧義預告圈都對準它，而不是場邊待命點。 */
  private readonly generalShownWorld = new Map<Faction, Vec3>();
  /** 延後事件排程器（PROG-2-11029）：受擊閃白還原、傷害跳字、腳步／落地聲後續拍；由 lateUpdate(dt) 推進，戰場暫停時凍結，onDestroy 清除 */
  private readonly scheduler = new BattleScheduler(() => isBattlePaused());
  /** 受擊數字脹縮的基準縮放（每個單位節點一份）；脹縮完整跑完後清除，被中斷時保留以免漂移。 */
  /** 演出 await 延時（PROG-2-11317）：元件銷毀（換場／再戰）時全數取消，避免舊場景續跑 */
  private readonly delays = new CancellableDelayGroup({
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
  /** 出兵演出閘門（PROG-2-10674）：演出未完成前節點釘在出兵格，移動演出排隊 */
  private readonly deployGate = new DeployMoveGate(
    (fn, ms) => setTimeout(fn, ms),
    (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    DEPLOY_GATE_MAX_WAIT_MS,
  );
  /** 被水流強制位移中的單位（PROG-2-10100）：播沉浮搖晃與水花、不播走路。 */
  private readonly carriedUnits = new Set<string>();
  /** 漂流單位距下次水花的剩餘秒數；單位離水或移除時一併清掉。 */
  private readonly splashTimers = new Map<string, number>();
  /**
   * PROG-2-9715：主將出陣衝刺。上場那一刻 Spine 從己方底線外的待命點跑到出陣格，之後跟小兵一樣站格、逐格走。
   * key＝格上主將單位 id；from＝待命點腳點，t＝已跑秒數。Unity 對照：一次性的 DOTween 位移，跑完即刪。
   */
  private readonly generalDashes = new Map<string, { from: { x: number; y: number }; t: number; wait: number }>();
  private readonly dyingUnits = new Set<string>();
  private readonly uiProjectionBuffer = new Vec3();
  private readonly skillPreviewBadges = new SkillPreviewBadges();
  private readonly screenProjectionBuffer = new Vec3();
  // lateUpdate 每幀重用的 Vec3 暫存，避免動態分配（對照 Unity: 快取 Vector3 工具變數）
  private readonly labelWorldPosBuf = new Vec3();
  private readonly generalViews = new Map<Faction, GeneralView>();
  /** 部隊資訊框避開武將名牌的目前 Y 位移（PROG-2-9434），每幀平滑逼近目標 */
  private readonly plateAvoidOffsets = new Map<string, number>();
  private readonly plateRectsBuf: LabelRect[] = [];
  /** PROG-2-10155：後備設定快取、避讓求解器（輸入沒變沿用上一幀）、部隊框外框物件池 */
  private readonly troopConfigCache = new TroopSpineConfigCache();
  private readonly badgeSolver = new BadgeAvoidSolver();
  /** 部隊框節點集合（弱參照），供 topUnitLabelIndex 由尾端找最上層部隊框 */
  private readonly badgeEntryPool: StackBadgeEntry[] = [];
  private readonly hasSpineFailed = (path: string): boolean => this.spineUnits.hasFailed(path);
  /** 部隊框避讓武將本體（PROG-2-10118）：本體矩形暫存、各框目前的透明度比例（1 = 不透明，不在表內） */
  private readonly bodyRectsBuf: LabelRect[] = [];
  private readonly bodyFadeAlpha = new Map<string, number>();
  /** 部隊框錯開（PROG-2-9440）：每幀重用的輸入陣列、各單位最後受擊時間（戰場時鐘） */
  private readonly badgeEntriesBuf: StackBadgeEntry[] = [];
  private readonly lastHitAt = new Map<string, number>();
  /** 攻擊者閃光的基準與計數（PROG-2-12497 後續：連續出手不逐次放大）；與 attackCueTweens 配對使用。 */
  private readonly attackCueScaler = new AttackerCueScaler();
  /** 出手提示線節點重用（PROG-2-12497）：每次命中不再 new Node＋Graphics，220ms 後歸還；onDestroy 清空 */
  private readonly attackCuePool = new PageNodePool(() => {
    const node = new Node('AttackCueLine');
    node.addComponent(Graphics);
    return node;
  });
  private readonly attackCueTweens = new WeakMap<Node, Tween<Node>>();
  private badgeClock = 0;
  private unsubVitality: (() => void) | null = null;
  /** 腳下光環節點池（PROG-2-9399），第一次需要時才建立 */
  private statusHalos: StatusHaloPool | null = null;
  /** 毒箭上身與治療用的色光節點池（PROG-2-9731），第一次需要時才建立 */
  private feedbackGlows: UnitFeedbackGlowPool | null = null;
  /** 名牌戰鬥淡出（PROG-2-9731）：攻擊、受擊演出期間淡出，結束後淡回 */
  private readonly plateFade = new NameplateCombatFade();
  /** 瞄準中可選的單位／主將名牌（PROG-2-10436）；主將 key 為 general:<faction> */
  private readonly plateFocus = new Set<string>();
  /** 目前因滿血且未瞄準而隱藏的名牌 */
  private readonly plateHidden = new Set<string>();
  private readonly healHolds = new Map<string, number>();
  private plateFadeApplied = false;
  /** 高倍率攻擊提示門檻（PROG-2-9422）；載入 data/attack-surge-highlight 前先用預設 */
  private attackSurgeConfig: AttackSurgeConfig = { ...DEFAULT_ATTACK_SURGE_CONFIG };
  private readonly attackSurgeGoldColor = new Color(ATTACK_SURGE_GOLD.r, ATTACK_SURGE_GOLD.g, ATTACK_SURGE_GOLD.b, ATTACK_SURGE_GOLD.a);
  private readonly attackSurgeRedColor = new Color(ATTACK_SURGE_RED.r, ATTACK_SURGE_RED.g, ATTACK_SURGE_RED.b, ATTACK_SURGE_RED.a);
  private readonly arrowShots = new ArrowShotView(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  private readonly slashShots = new SlashShotView(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** 攻擊特效試作（零貼圖單一 Graphics，JSON 驅動；?atkVfx=old 可退回舊特效） */
  /** PROG-2-10243：命中衝擊環／輝光、刀光拖尾、殘影（單一加色節點，開關在 battle-juice.json） */
  private readonly vfxTarget = { x: 0, y: 0 };
  private readonly juiceFx = new BattleJuiceFx(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** 擊殺敵方單位時光點飛入 SP 條（單一重用 Graphics，池上限 6；見 KillSpFlyIn.ts） */
  private readonly killSpFly = new KillSpFlyIn(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  private readonly castReactPending = new Map<string, { due: number; spec: ReturnType<typeof getBattleJuice>['cast']['profiles']['single']; kind: HitKind; lane: number; depth: number }>();
  private readonly castJuice = new CastJuiceFx(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  private readonly hitShakeGate = new HitShakeGate();
  private readonly attackVfx = new AttackVfxPlayer(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** 戰法分組特效（PROG-2-10138）：火／水／風／回復／加速／鼓舞／控制，單一加色 Graphics、預算見 TacticVfxGroups */
  private readonly tacticVfx = new TacticVfxPlayer(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** PROG-2-9407：落腳揚塵粒子，畫在 2D 疊層、單位後面（粒子池有上限，見 MoveDustEmitter） */
  private readonly moveSfxThrottle = createMoveSfxThrottleState();
  private readonly moveDust = new MoveDustEmitter(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** 敵方行動焦點環與出兵路線箭頭（PROG-2-11101） */
  private readonly enemyFocus = new EnemyFocusFx(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** 天氣氛圍粒子層（PROG-2-10393）：棋盤之上、單位疊層之下 */
  private readonly weatherFx = new WeatherFxLayer(() => this.canvasNode, () => this.uiRoot);
  private readonly spineUnits = new SpineUnitOverlay(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D,
    (id, x, y, facing, isLeader) => this.emitFootfallDust(id, x, y, facing, isLeader),
    (id, x, y, isLeader) => this.emitDeployLanding(id, x, y, isLeader));
  /** 沒有 Spine 的主將改用立繪站牌，不退回藍色通用棋子（issue #2238） */
  /** 最後一層後備（PROG-2-10379）：Spine／3D 主將模型都沒有時，場邊主將畫陣營色剪影 */
  private readonly silhouettes = new UnitSilhouetteFallback(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** Spine 還沒好之前的 Q 版替身（PROG-2-12123）：純 2D、全場共用一張圖、節點池重用，不載任何 3D 模型 */
  private readonly placeholders = new UnitChibiPlaceholder(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  private readonly generalStandees = new GeneralPortraitStandee(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
  /** 棋盤 buff 格標記（PROG-2-9411）：與頭頂狀態圖示同款，節點重用 */
  private readonly tileBuffMarkers = new TileBuffMarkers(
    () => this.uiRoot,
    (cell, node) => {
      const pos = this.boardRenderer?.getCellWorldPosition(cell.lane, cell.depth, 0);
      if (pos) this.projectWorldPoint(pos, node);
    },
  );
  /** 部隊吃到 buff 當下腳下的 2.5 秒大特效（PROG-2-9734） */
  private readonly unitBuffPickupVfx = new UnitBuffPickupVfx(
    () => this.uiRoot,
    () => this.tileBuffMarkers.groundNode(),
    () => this.canvasNode?.layer ?? Layers.Enum.UI_2D,
  );
  private readonly tileBuffFlyFrom = new Vec3();
  private readonly tileBuffFlyTo = new Vec3();
  private latestState: BattleState | null = null;

  onLoad(): void {
    this.cubeMesh = utils.MeshUtils.createMesh(primitives.box());
    // 建立圓形碟狀 mesh，用於地面陰影（far smaller than box）
    this.discMesh = utils.MeshUtils.createMesh(primitives.cylinder(0.5, 0.5, 0.01, { radialSegments: 20 }));
    // 建立六邊形環當作外發光
    this.ringMesh = utils.MeshUtils.createMesh(primitives.torus(0.40, 0.03, { radialSegments: 8, tubularSegments: 6 }));
    this.node.layer = Layers.Enum.DEFAULT;
    this.ensureRoots();
    // 格子 buff 標記在最底、揚塵在其上，兩者都壓在小兵底下（PROG-2-9708）
    this.spineUnits.setGroundNodes(() => [this.tileBuffMarkers.groundNode(), this.moveDust.groundNode(), ...this.enemyFocus.groundNodes()]);
    this.ensureSceneKeyLight();
    // 精力一變就即時刷新名牌能量環與細條（放招、回復、地形），不等整盤重繪（PROG-2-9432）
    this.unsubVitality = services().event.on(EVENT_NAMES.GeneralVitalityChanged, (d) => {
      const e = d as { faction: Faction; vitality: number; maxVitality: number };
      const view = this.generalViews.get(e.faction);
      if (!view) return;
      this.drawVitalityRing(view, vitalityRingView(e.vitality, e.maxVitality));
    });
  }

  public initialize(boardRenderer: BoardRenderer | null, worldCamera: Camera | null, canvasNode: Node | null): void {
    this.loadInnateRidingTiers();
    this.loadDuelArenaConfig();
    this.loadMountedList();
    this.boardRenderer = boardRenderer;
    this.worldCamera = worldCamera;
    this.canvasNode = canvasNode;
    this.ensureRoots();
    this.ensureSceneKeyLight();
    // FloatTextSystem 共用 3D→UI 座標轉換逻輯，需在 ensureRoots() 後設定
    if (this.uiRoot && this.worldCamera && this.canvasNode) {
      services().floatText.setup(this.uiRoot, this.worldCamera, this.canvasNode);
      // 跳字避開棋盤 buff 格的圖示與倍數（PROG-2-9415）
      services().floatText.setAvoidProvider(() => this.tileBuffMarkers.avoidRectsForFloatText());
      // 錯開佔位用真實時間，要把戰場倍率換算進去（PROG-2-10363）
      services().floatText.setTimeScaleProvider(() => effectiveBattleScale());
    }
    // fire-and-forget: 特效 Pool 初始化是非同步（需載入資源），不阻塞主流程
    void this.setupAllEffectPools();
    void this.loadAttackSurgeConfig();
    void this.loadBattleJuiceConfig();
  }

  /**
   * 戰前預載這場會出現的兵種 Spine（PROG-2-10078）：骨架資料先載好、節點池先預熱，
   * 單位上場時不必再等資源（騎兵的馬身骨架第一次載入實測 2 秒多）。回傳的 Promise 有逾時保底，不會卡住戰場載入。
   */
  public prewarmTroopSpines(troops: ReadonlyArray<{ troop: string; isEnemy: boolean; tallyTemplateId?: string | null }>): Promise<void> {
    this.ensureRoots();
    return Promise.all([
      this.placeholders.preload(),
      this.spineUnits.preload(troops.map(t => troopSpineConfig(t.troop, t.isEnemy, t.tallyTemplateId))),
    ]).then(() => undefined);
  }

  public renderState(state: BattleState): void {
    this.ensureRoots();
    this.latestState = state;
    this.weatherFx.setWeather(state.weather);

    const activeIds = new Set<string>();
    state.units.forEach(unit => {
      if (unit.currentHp <= 0) return;
      activeIds.add(unit.id);

      let view = this.unitViews.get(unit.id);
      if (!view) {
        view = this.createUnitView(unit);
        this.unitViews.set(unit.id, view);
      }

      this.updateUnitView(view, unit);
    });

    this.unitViews.forEach((view, unitId) => {
      if (!activeIds.has(unitId) && !this.dyingUnits.has(unitId)) {
        this.stopDeathTweens(unitId);
        this.removeUnitView(unitId, view);
      }
    });

    this.updateGeneralViews(state);
    this.syncTileBuffViews(state);
  }

  private removeUnitView(unitId: string, view: NonNullable<ReturnType<typeof this.unitViews.get>>): void {
    this.stopDeathTweens(unitId);
    if (view.surgeGlow) this.stopAttackSurgeGlow(view.surgeGlow);
    this.releaseGroundShadow(unitId);
    this.releaseUnitShell(view);
    view.worldNode.destroy();
    view.labelNode.destroy();
    this.spineUnits.remove(unitId);
    this.generalStandees.remove(unitId);
    this.placeholders.hide(unitId);
    if (view.persistKind) { this.tacticVfx.loopRelease(unitId, true); this.persistDirty = true; } // 陣亡：循環立即回收（PROG-2-10253）
    this.unitViews.delete(unitId);
    this.carriedUnits.delete(unitId);
    this.splashTimers.delete(unitId);
    this.generalDashes.delete(unitId);
  }

  /** 陣亡部隊歸隊：死亡演出留下的舊節點立刻回收，下一次重繪才會重建 */
  public resetDeadUnitView(unitId: string): void {
    const view = this.unitViews.get(unitId);
    if (view) this.removeUnitView(unitId, view);
    this.dyingUnits.delete(unitId);
  }

  private getBattleSurfaceLift(): number {
    return this.latestState?.battleTactic === BattleTactic.FloodAttack ? 0.16 : 0;
  }

  /**
   * 單位是否處在「被水沖／卡在水裡」的狀態（PROG-2-10100）：被水流強制位移中，或敵軍站在水攻的水流格上。
   * 我方站木筏不晃。主將不算（主將有自己的演出）。
   */
  private isFloodDrifting(unit: TroopUnit, isGeneral: boolean): boolean {
    if (isGeneral) return false;
    if (this.carriedUnits.has(unit.id)) return true;
    const state = this.latestState;
    if (state?.battleTactic !== BattleTactic.FloodAttack || unit.faction !== Faction.Enemy) return false;
    const effect = state.getTileEffect(unit.lane, unit.depth);
    return effect?.state === 'river-current' && effect.notes === 'scene-gambit:flood-attack';
  }

  /** 漂流中的單位開沉浮、隔一陣在腳點濺水花；沒漂就關掉並清計時。 */
  private updateFloodDrift(unitId: string, unit: TroopUnit, isGeneral: boolean, view: UnitView, dt: number): boolean {
    const drifting = this.isFloodDrifting(unit, isGeneral);
    this.spineUnits.setDrift(unitId, drifting);
    if (!drifting) { this.splashTimers.delete(unitId); return false; }
    const left = (this.splashTimers.get(unitId) ?? 0) - dt;
    if (left > 0) { this.splashTimers.set(unitId, left); return true; }
    this.splashTimers.set(unitId, FLOOD_SPLASH_INTERVAL_SEC);
    const foot = this.unitGroundFoot(view);
    if (foot) this.moveDust.emit(foot.x, foot.y, unit.faction === Faction.Enemy ? -1 : 1, FLOOD_SPLASH_SPEC, true);
    return true;
  }

  private shouldShowFloodRaft(unit: TroopUnit): boolean {
    return this.latestState?.battleTactic === BattleTactic.FloodAttack && unit.faction === Faction.Player;
  }

  private updateFloodRaft(view: UnitView, unit: TroopUnit): void {
    const raftNode = view.raftNode;
    const showRaft = this.shouldShowFloodRaft(unit);
    raftNode.active = showRaft;
    if (!showRaft) {
      return;
    }

    const profile = this.getShapeProfile(unit.type);
    const worldScale = view.worldNode.scale;
    const scaleX = Math.max(0.0001, worldScale.x);
    const scaleY = Math.max(0.0001, worldScale.y);
    const scaleZ = Math.max(0.0001, worldScale.z);

    const raftWorldWidth = this.unitScale * Math.max(1.12, profile.bodyScale.x * 1.22);
    const raftWorldDepth = this.unitScale * Math.max(0.88, Math.min(profile.bodyScale.z, 1.15) * 1.08);
    const raftWorldThickness = 0.042;
    const raftWorldYOffset = -(this.unitHeight * 0.65);

    raftNode.setPosition(0, raftWorldYOffset / scaleY, 0);
    raftNode.setScale(
      raftWorldWidth / scaleX,
      raftWorldThickness / scaleY,
      raftWorldDepth / scaleZ,
    );
  }

  private getUnitWorldPosition(lane: number, depth: number, yOffset?: number): Vec3 | null {
    if (!this.boardRenderer) {
      return null;
    }

    const resolvedYOffset = (yOffset ?? this.unitHeight * 0.5) + this.getBattleSurfaceLift();
    return this.boardRenderer.getCellWorldPosition(lane, depth, resolvedYOffset);
  }

  public async playDeploy(unit: TroopUnit | null): Promise<void> {
    if (!unit) return;
    focusBoardCell(unit.lane, unit.depth);

    let view = this.unitViews.get(unit.id);
    if (!view) {
      view = this.createUnitView(unit);
      this.unitViews.set(unit.id, view);
    }

    // 部署演出開始前節點仍是預設縮放，陣營環與名牌會先閃現；
    // 先壓縮並隱藏名牌，期間 applyPlayerVision 也會維持隱藏（refresh 夾進來不會把它放出來）。
    // PROG-2-10674：出兵演出（載入＋落下）完成前，節點釘在出兵格、移動演出排隊，落下後才走過去
    this.deployGate.open(unit.id, { lane: unit.lane, depth: unit.depth });
    view.deployHidden = true;
    this.applyDeployHidden(view);
    // 不再等 3D 模型：Q 版替身先頂著，Spine 好了同一幀換掉（PROG-2-12123）
    view.deployHidden = false;

    if (!view.worldNode.isValid) {
      this.deployGate.close(unit.id);
      return;
    }

    // 以正確狀態（formation 已就緒）更新視圖，取得最終尺寸與面向
    this.updateUnitView(view, unit);

    // PROG-2-9409：Spine 小隊由疊層演從上方落下（spineUnits.deploy）。3D 節點只縮放登場、不再從地下升起，
    // 否則名牌與 Spine 腳點會跟著往上滑，和下落方向相反；沒有 Spine 的單位照舊靠 3D 縮放登場。
    // PROG-2-9715：主將不從天上落下，改由 lateUpdate 從待命點衝到出陣格
    if (!this.isGeneralAvatarUnit(unit)) this.spineUnits.deploy(unit.id);
    const targetScale = view.worldNode.scale.clone();
    const startRatio = BATTLE_VISUAL_TIMING.deployAppearStartRatio;
    view.worldNode.setScale(new Vec3(targetScale.x * startRatio, targetScale.y * startRatio, targetScale.z * startRatio));
    this.updateFloodRaft(view, unit);

    // 落下演完才放行排隊的移動（PROG-2-10674）
    tween(view.worldNode)
      .to(BATTLE_VISUAL_TIMING.deployAppearSec, { scale: targetScale }, { easing: BATTLE_VISUAL_TIMING.deployAppearEasing })
      .call(() => this.deployGate.close(unit.id))
      .start();
  }

  /** 一格的地面中心、畫面寬度與「朝我方底線」的方向；棋盤或相機沒好時回 null */
  private cellScreenOf(lane: number, depth: number): { x: number; y: number; width: number; towardPlayerX: number; towardPlayerY: number } | null {
    const neighbor = depth + 1 < GAME_CONFIG.GRID_DEPTH ? depth + 1 : depth - 1;
    const a = this.getUnitWorldPosition(lane, depth, 0);
    const b = this.getUnitWorldPosition(lane, neighbor, 0);
    if (!a || !b) return null;
    // overlayPoint 回傳共用緩衝，先把第一點取出來
    const pa = this.overlayPoint(a);
    if (!pa) return null;
    const x = pa.x; const y = pa.y;
    const pb = this.overlayPoint(b);
    if (!pb) return null;
    const dist = Math.hypot(pb.x - x, pb.y - y);
    if (!(dist > 0)) return null;
    const sign = neighbor > depth ? -1 : 1; // depth 0 是我方底線
    return { x, y, width: dist, towardPlayerX: (sign * (pb.x - x)) / dist, towardPlayerY: (sign * (pb.y - y)) / dist };
  }

  /** 敵方移動／出手時在腳下畫焦點環；攻擊另在目標腳下畫第二色（PROG-2-11101）。我方行動不畫。 */
  private markEnemyFocus(actorId: string, target: { lane: number; depth: number } | { world: Vec3 }, action: 'move' | 'attack'): void {
    const actor = this.findUnitById(actorId);
    if (!actor || actor.faction !== Faction.Enemy || !this.enemyFocus) return;
    const cell = this.cellScreenOf(actor.lane, actor.depth);
    if (!cell) return;
    const radius = cell.width * ENEMY_FOCUS.radiusRatio;
    if (action === 'move') {
      if (!('lane' in target)) return;
      const to = this.cellScreenOf(target.lane, target.depth);
      if (to) this.enemyFocus.showFocus([{ kind: 'actor', x: to.x, y: to.y, radius }], 'move');
      return;
    }
    const marks: FocusMark[] = [{ kind: 'actor', x: cell.x, y: cell.y, radius }];
    const hit = 'lane' in target ? this.cellScreenOf(target.lane, target.depth) : this.overlayPoint(target.world);
    if (hit) marks.push({ kind: 'target', x: hit.x, y: hit.y, radius });
    this.enemyFocus.showFocus(marks, 'attack');
  }

  /** 敵軍出兵路線：在這幾路的我方入口畫指向我方的箭頭（PROG-2-11101） */
  public showEnemyLaneArrows(lanes: readonly number[]): void {
    const arrows: LaneArrow[] = [];
    for (const lane of lanes) {
      const cell = this.cellScreenOf(lane, 0);
      if (cell) arrows.push({ x: cell.x, y: cell.y, dx: cell.towardPlayerX, dy: cell.towardPlayerY, size: cell.width });
    }
    this.enemyFocus.showLaneArrows(arrows);
  }

  /** 記下招式逼退；同一隊連退幾格時起點留第一格、終點取最後一格 */
  public holdPush(unit: TroopUnit, fromLane: number, fromDepth: number, reason?: string): void {
    this.heldPushes.set(unit.id, mergeHeldPush(this.heldPushes.get(unit.id), { unit, fromLane, fromDepth, toLane: unit.lane, toDepth: unit.depth, reason }));
  }

  /** 播出所有等待中的逼退；回傳落點，沒有等待中的就回空陣列 */
  public releaseHeldPushes(): { lane: number; depth: number }[] {
    const held = Array.from(this.heldPushes.values());
    this.heldPushes.clear();
    for (const push of held) {
      if (!this.unitViews.get(push.unit.id)?.worldNode.isValid) continue;
      this.playMoveSegment(push.unit, push.fromLane, push.fromDepth, push.toLane, push.toDepth, push.reason);
    }
    if (held.length > 0) focusBoardCell(held[0].toLane, held[0].toDepth);
    return held.map((push) => ({ lane: push.toLane, depth: push.toDepth }));
  }

  public animateMove(unit: TroopUnit | null, fromLane: number, fromDepth: number, forcedMoveReason?: string): void {
    if (!unit) return;
    focusBoardCell(unit.lane, unit.depth);
    // 出兵演出未完成：這一段移動排隊，目標格取事件當下的格（同回合連走幾格時每格都照原順序播）（PROG-2-10674）
    const toLane = unit.lane;
    const toDepth = unit.depth;
    if (this.deployGate.enqueue(unit.id, () => {
      if (this.unitViews.get(unit.id)?.worldNode.isValid) this.playMoveSegment(unit, fromLane, fromDepth, toLane, toDepth, forcedMoveReason);
    })) return;
    this.playMoveSegment(unit, fromLane, fromDepth, toLane, toDepth, forcedMoveReason);
  }

  private playMoveSegment(unit: TroopUnit, fromLane: number, fromDepth: number, toLane: number, toDepth: number, forcedMoveReason?: string): void {
    this.boardRenderer?.flashActionCell(toLane, toDepth, 'move');
    this.heldPushes?.delete(unit.id); // 又有新的移動：以新的為準，舊的逼退不再補播
    let view = this.unitViews.get(unit.id);
    if (!view) {
      view = this.createUnitView(unit);
      this.unitViews.set(unit.id, view);
    }

    // 必須在 updateUnitView 之前記下：還在移動中代表同一瞬間剛收到前一格事件（或上一段 tween 未結束），
    // 這時節點的畫面位置才是正確起點；事件的 from 格只是最後一步的起點，會造成瞬移。
    const wasMoving = this.movingUnits.has(unit.id);
    const livePos = wasMoving ? view.worldNode.worldPosition.clone() : null;

    this.updateUnitView(view, unit);
    const eventFromPos = this.getUnitWorldPosition(fromLane, fromDepth);
    const toPos = this.getUnitWorldPosition(toLane, toDepth);
    if (!eventFromPos || !toPos) return;
    const plan = planMoveSegment(eventFromPos, toPos, livePos, wasMoving);
    const fromPos = wasMoving && livePos ? livePos : eventFromPos;

    // 停止該節點上一切進行中的 tween，避免多回合快速推進時舊 tween 的 .call() 把單位定位到前一回合的目標格
    Tween.stopAllByTarget(view.worldNode);
    this.carriedUnits.delete(unit.id);
    this.movingUnits.add(unit.id);
    view.worldNode.setWorldPosition(fromPos);
    this.markEnemyFocus?.(unit.id, { lane: toLane, depth: toDepth }, 'move');
    const isRiverCurrentMove = typeof forcedMoveReason === 'string' && forcedMoveReason.startsWith('river-current');
    if (isRiverCurrentMove) {
      this.playRiverCurrentMoveTween(view, unit, fromPos, toPos);
      return;
    }
    // 揚塵改由步態落腳時發（SpineUnitOverlay 的落腳通知 → emitFootfallDust），強制位移走路也一樣會出塵
    // PROG-2-10243：靜止起步用緩入緩出，行進中接續維持等速（避免每格抖一下）；關閉開關回到舊版等速
    tween(view.worldNode)
      .to(plan.durationSec, { worldPosition: toPos }, { easing: moveEaseFor(wasMoving) })
      .call(() => {
        this.movingUnits.delete(unit.id);
        view?.worldNode.setWorldPosition(toPos);
      })
      .start();
  }

  /**
   * PROG-2-9407：小兵每次落腳（walk 步態每 0.4 動畫秒一次）同時出腳步聲與揚塵，兩者共用 moveBeatFor 的同一個拍點。
   * 只改表現，不影響位移。兵種與腳下地形決定塵量；河流格、水軍不出塵。聲音只由帶頭者出，避免小隊三倍音量。
   */
  private emitFootfallDust(id: string, x: number, y: number, facing: 1 | -1, isLeader: boolean): void {
    const unit = this.latestState?.units.get(id);
    if (!unit) return;
    const beat = moveBeatFor(unit.type, this.latestState?.getCell(unit.lane, unit.depth)?.terrain);
    // PROG-2-11072：騎兵系依虎符模板換塵的粗細與顏色（重騎塵大色深、白馬塵小色淡）
    const dust = unit.type === TroopType.Cavalry ? cavalryDustSpec(beat.dust, cavalryLookFor(unit.tallyTemplateId)) : beat.dust;
    if (dust.kind !== 'none') this.moveDust.emit(x, y, facing, dust, isLeader);
    if (!isLeader) return;
    const { footstep } = beat;
    for (let i = 0; i < footstep.beats; i++) {
      // PROG-2-9729：分兵種變調 clip、隨機音量與延遲、總量上限都在 playBattleFootstep 內處理
      const play = (): void => { if (this.canPlayDeferredMoveSfx()) playBattleFootstep(unit.type, footstep.cue, footstep.volume); };
      if (i === 0) play(); else this.scheduler.schedule(i * footstep.intervalMs, play);
    }
  }

  /**
   * PROG-2-9409：部署落地瞬間一圈塵團往兩側吹開（粒子比走路大），帶頭者出落地聲。河流格、水軍不出塵，規則同走路。
   */
  private emitDeployLanding(id: string, x: number, y: number, isLeader: boolean): void {
    const unit = this.latestState?.units.get(id);
    if (!unit) return;
    const beat = moveBeatFor(unit.type, this.latestState?.getCell(unit.lane, unit.depth)?.terrain);
    const dust = deployLandingDust(beat.dust);
    if (dust.kind !== 'none') for (const puff of DEPLOY_LANDING_PUFFS) this.moveDust.emit(x + puff.dx, y, puff.driftFacing, dust, isLeader);
    // 騎術落下（riding-tiers.json deployDrop.fx = dust_ring）：騎兵落地再加外圍一圈塵，只由帶頭者出，避免小隊疊三圈
    if (isLeader && dust.kind !== 'none') for (const puff of riderDeployRingPuffs(unit.type, this.riderDeployDrop)) this.moveDust.emit(x + puff.dx, y, puff.driftFacing, dust, true);
    if (isLeader && dust.kind !== 'none') this.emitDeployImpact(unit.lane, unit.depth, x, y, this.latestState?.getCell(unit.lane, unit.depth)?.terrain);
    if (!isLeader) return;
    // PROG-2-10875：整陣最後一名士兵落地時一次輕微鏡頭微震（沿用「鏡頭震動」偏好關閉即不震；進行中的震動不疊）
    const shake = deployFormationShakeTier(getBattleJuice().cameraShake.enabled);
    if (shake) {
      const members = this.isGeneralAvatarUnit(unit) ? 1 : squadMemberCount(unit.currentHp, unit.getEffectiveMaxHp());
      this.scheduler.schedule(deployFormationLastLandSec(members) * 1000, () => { if (this.canPlayDeferredMoveSfx()) services().effect.playHitCameraShake(shake); });
    }
    const thud = deployLandingThud(beat.footstep, unit.type);
    for (let i = 0; i < thud.beats; i++) {
      const play = (): void => { if (this.canPlayDeferredMoveSfx() && tryAcquireMoveSfx(this.moveSfxThrottle, Date.now())) playBattleAudio(thud.cue, thud.volume); };
      if (i === 0) play(); else this.scheduler.schedule(i * thud.intervalMs, play);
    }
  }

  /** PROG-2-10875：帶頭者落地的衝擊：腳下落地圈、地形碎屑、格面下沉（河流不出，沿用揚塵規則）。 */
  private emitDeployImpact(lane: number, depth: number, x: number, y: number, terrain: string | null | undefined): void {
    const material = deployLandingMaterial(terrain);
    if (!material) return;
    this.moveDust.emitImpactRing(x, y);
    this.moveDust.emitDebris(x, y, material);
    this.boardRenderer?.playCellSink(lane, depth);
  }

  /**
   * 腳步／落地聲的後續拍用 scheduler 延後播放（暫停時凍結）；離開戰場後元件已銷毀、欄位被引擎清成 null，延後的拍要直接略過（避免 windowStartMs of null）。
   */
  private canPlayDeferredMoveSfx(): boolean {
    return this.isValid && Boolean(this.moveSfxThrottle);
  }

  public playSwapAdvanceAnimation(
    unit: TroopUnit | null,
    swapWithUnitId: string,
    fromLane: number,
    fromDepth: number,
    duration: number,
    swapPassengerFromLane?: number,
    swapPassengerFromDepth?: number,
    swapPassengerToLane?: number,
    swapPassengerToDepth?: number,
  ): void {
    if (!unit) return;

    let moverView = this.unitViews.get(unit.id);
    if (!moverView) {
      moverView = this.createUnitView(unit);
      this.unitViews.set(unit.id, moverView);
      this.updateUnitView(moverView, unit);
    }

    const passengerView = this.unitViews.get(swapWithUnitId);
    // 同一回合先走了幾格再換位時，節點還在上一段 tween 上；從目前畫面位置起算，避免瞬移
    const moverLive = this.movingUnits.has(unit.id) ? moverView.worldNode.worldPosition.clone() : null;
    const passengerLive = passengerView && this.movingUnits.has(swapWithUnitId) ? passengerView.worldNode.worldPosition.clone() : null;
    const moverFrom = moverLive ?? this.getUnitWorldPosition(fromLane, fromDepth);
    const moverTo = this.getUnitWorldPosition(unit.lane, unit.depth);
    const passengerUnit = this.findUnitById(swapWithUnitId);
    const passengerTo = (swapPassengerToLane !== undefined && swapPassengerToDepth !== undefined)
      ? this.getUnitWorldPosition(swapPassengerToLane, swapPassengerToDepth)
      : (passengerUnit ? this.getUnitWorldPosition(passengerUnit.lane, passengerUnit.depth) : null);
    const passengerFrom = passengerLive ?? ((swapPassengerFromLane !== undefined && swapPassengerFromDepth !== undefined)
      ? this.getUnitWorldPosition(swapPassengerFromLane, swapPassengerFromDepth)
      : (passengerView ? passengerView.worldNode.worldPosition.clone() : null));

    if (!moverFrom || !moverTo) return;

    Tween.stopAllByTarget(moverView.worldNode);
    this.movingUnits.add(unit.id);
    moverView.worldNode.setWorldPosition(moverFrom);

    const liftOffset = Math.max(0.28, this.unitHeight * 0.75);
    const midPos = moverFrom.clone().lerp(moverTo, 0.52);
    midPos.y += liftOffset;
    const moveDuration = Math.max(BATTLE_VISUAL_TIMING.swapAdvanceMinSec, duration);

    tween(moverView.worldNode)
      .to(moveDuration * 0.48, { worldPosition: midPos }, { easing: "sineOut" })
      .to(moveDuration * 0.52, { worldPosition: moverTo }, { easing: "quadInOut" })
      .call(() => {
        this.movingUnits.delete(unit.id);
        moverView?.worldNode.setWorldPosition(moverTo);
      })
      .start();

    if (passengerView && passengerFrom && passengerTo) {
      Tween.stopAllByTarget(passengerView.worldNode);
      this.movingUnits.add(swapWithUnitId);
      passengerView.worldNode.setWorldPosition(passengerFrom);
      const passengerMid = passengerFrom.clone().lerp(passengerTo, 0.48);
      passengerMid.y += liftOffset * 0.55;

      tween(passengerView.worldNode)
        .to(moveDuration * 0.46, { worldPosition: passengerMid }, { easing: "sineOut" })
        .to(moveDuration * 0.54, { worldPosition: passengerTo }, { easing: "quadInOut" })
        .call(() => {
          this.movingUnits.delete(swapWithUnitId);
          passengerView?.worldNode.setWorldPosition(passengerTo);
        })
        .start();
    }
  }

  public playDeath(unitId: string): void {
    this.castReactPending.delete(unitId);
    const view = this.unitViews.get(unitId);
    if (!view) return;

    this.dyingUnits.add(unitId);
    this.playDefeatComic(unitId, view.worldNode.worldPosition);
    this.playKillSpFly(view.faction, view.worldNode.worldPosition);
    if (this.spineUnits.play(unitId, 'fall')) {
      // PROG-2-10317：倒地後先躺一會（holdSec）再淡出（fadeSec），最後才回收；以前躺滿 1.8 秒後瞬間消失
      const dfx = getBattleJuice().deathFx;
      // 減少動態：小兵跳過淡出，躺完停留時間直接回收
      // PROG-2-12222：減少動態的小兵改短淡出（0.15 秒，無下沉、無碎屑）；武將與關閉時照原淡出
      if (dfx.enabled) this.spineUnits.fadeOutAndRemove(unitId, dfx.holdSec, deathFadeSec(isGeneralAvatarUnitId(unitId), loadReduceMotionPref(), dfx.fadeSec));
      else this.scheduleOnce(() => this.spineUnits.remove(unitId), 1.8);
    }

    // 死亡消融特效 (Tier 2 Instancing Dissolve)
    const dissolveObj = { val: 0 };
    const labelOpacity = view.labelOpacity;
    // PROG-2-12222：記下本次死亡的 tween 目標，單位回收（離場、重建）時一併停止，避免回收後 call 仍去碰已銷毀節點
    this.deathTweenTargets.set(unitId, [dissolveObj, labelOpacity]);
    tween(dissolveObj)
      .to(BATTLE_VISUAL_TIMING.deathDissolveSec, { val: 1.0 })
      .call(() => {
        this.deathTweenTargets.delete(unitId);
        if (!view.worldNode.isValid) return;
        if (view.surgeGlow) this.stopAttackSurgeGlow(view.surgeGlow);
        this.releaseGroundShadow(unitId);
        this.releaseUnitShell(view);
        view.worldNode.destroy();
        view.labelNode.destroy();
        this.unitViews.delete(unitId);
        this.carriedUnits.delete(unitId);
        this.splashTimers.delete(unitId);
        this.generalDashes.delete(unitId);
        this.dyingUnits.delete(unitId);
      })
      .start();

    // UI 血條/文字退隱保持原樣
    tween(labelOpacity)
      .to(BATTLE_VISUAL_TIMING.deathLabelFadeSec, { opacity: 0 })
      .start();
  }

  /** 停止某單位死亡期間的 tween（PROG-2-12222；比照 #4326 用 Tween.stopAllByTarget，tween.stop() 停不到既有 tween）。 */
  private stopDeathTweens(unitId: string): void {
    const targets = this.deathTweenTargets.get(unitId);
    if (!targets) return;
    for (const target of targets) Tween.stopAllByTarget(target);
    this.deathTweenTargets.delete(unitId);
  }

  public markDyingUnit(unitId: string): void {
    this.dyingUnits.add(unitId);
  }

  /**
   * 倒下的漫畫式演出（只加表現層，不碰戰鬥結算）：小星星＋衝擊線（畫面層 Graphics）、短字樣（FloatText 池）；
   * 武將另補一團放大的白煙。小兵的白煙由 BattleUIBridge 既有的 battle_death_vanish 負責。任何一環失敗都只 warn，不影響死亡流程。
   */
  private playDefeatComic(unitId: string, unitWorldPos: Vec3): void {
    try {
      const isGeneral = isGeneralAvatarUnitId(unitId);
      const pos = unitWorldPos.clone();
      pos.y += DEFEAT_VFX.liftWorldY;
      const p = this.overlayPoint(pos);
      if (p && this.attackVfx.playDefeat(p.x, p.y, isGeneral)) defeatVfxStats.burst++;
      if (p) this.juiceFx.playShards(p.x, p.y, isGeneral);
      if (isGeneral) {
        defeatVfxStats.general++;
        const smoke = services().effect.playBlock(DEFEAT_VFX.smokeBlock, pos, { sizeScale: DEFEAT_VFX.generalSmokeScale }, DEFEAT_VFX.generalSmokeSec);
        if (smoke) defeatVfxStats.smoke++;
      } else {
        defeatVfxStats.troop++;
      }
      // 擬聲字延後並往側上方偏移，錯開暴擊傷害數字與 +SP（BattleFlowVfx.DEFEAT_VFX）
      const defeatText = services().i18n.t(defeatTextKeyOf(isGeneral));
      const defeatOffset = defeatTextOffsetOf(unitId, FLOAT_TEXT_STYLES.defeat.fontSize);
      const rootHeight = this.uiRoot?.getComponent(UITransform)?.height ?? 0;
      if (rootHeight > 0 && this.worldCamera && this.canvasNode) {
        defeatOffset.y = clampDefeatOffsetY(this.toUiPosition(pos).y, defeatOffset.y, rootHeight);
      }
      this.scheduleOnce(() => this.spawnFloatText(defeatText, 'defeat', pos, unitId, defeatOffset), DEFEAT_VFX.textDelaySec);
      defeatVfxStats.text++;
      (globalThis as { __DEFEAT_VFX_STATS__?: unknown }).__DEFEAT_VFX_STATS__ = defeatVfxStats;
    } catch (error) { console.warn('[UnitRenderer] 倒下演出略過', error); }
  }

  /** 擊殺敵方單位：死亡位置飛光點到 SP 條（只在 SP 條已登記時動作；失敗只略過，不影響死亡流程）。 */
  private playKillSpFly(faction: Faction, worldPos: Vec3): void {
    if (faction !== Faction.Enemy || !this.uiRoot || !killSpTarget.node) return;
    try {
      const from = this.overlayPoint(worldPos);
      if (!from) return;
      const fx = from.x;
      const fy = from.y;
      const rootTf = this.uiRoot.getComponent(UITransform);
      if (!rootTf) return;
      const to = new Vec3();
      rootTf.convertToNodeSpaceAR(killSpTarget.node.worldPosition, to);
      this.killSpFly.playKill(fx, fy, to.x, to.y);
    } catch (error) { console.warn('[UnitRenderer] 擊殺 SP 飛入略過', error); }
  }

  public async playDeathAsync(unitId: string): Promise<void> {
    this.playDeath(unitId);
    await this.waitSeconds(BATTLE_VISUAL_TIMING.deathAwaitSec);
  }

  /**
   * plan 是 BattleUIBridge 這次出手已規劃好的攻擊檔案（動作、特效風格、連發；大戟士揮刺交替只能規劃一次，所以由呼叫端傳入）；
   * 沒傳就自己規劃一份（PROG-2-11072）。
   */
  public playAttackAnimation(attackerId: string, defenderLane: number, defenderDepth: number, plan?: AttackPlan): void {
    focusBoardCell(defenderLane, defenderDepth);
    this.boardRenderer?.flashActionCell(defenderLane, defenderDepth, 'attack');
    const attackerUnit = this.findUnitById(attackerId);
    const attackPlan = plan ?? planUnitAttack(attackerId, attackerUnit?.type, attackerUnit?.tallyTemplateId);
    // PROG-2-9400：依兵種播突刺／盾擊／劈砍／射箭分動作，缺動作時退回通用攻擊；PROG-2-11072：兵種攻擊檔案可換分動作與倍率
    this.spineUnits.play(attackerId, 'attack', attackPlan.style, attackPlan);
    const attackerNode = this.resolveCombatNode(attackerId);
    if (!attackerNode) return;
    if (!attackerUnit) return;

    this.markEnemyFocus?.(attackerId, { lane: defenderLane, depth: defenderDepth }, 'attack');
    this.playAttackVfx(attackerNode, attackPlan.variant ? troopTypeForStyle(attackPlan.style) : attackerUnit.type, this.getUnitWorldPosition(defenderLane, defenderDepth, attackerNode.worldPosition.y), undefined, undefined, attackPlan.volleys);
    this.playAttackJuice(attackerId, attackerNode, attackerUnit.type, this.getUnitWorldPosition(defenderLane, defenderDepth, attackerNode.worldPosition.y));
    if (attackerUnit.type === TroopType.Cavalry) {
      const targetPos = this.getUnitWorldPosition(defenderLane, defenderDepth, attackerNode.worldPosition.y);
      if (targetPos) {
        this.playCavalryChargeAnimation(attackerNode, targetPos);
      }
      return;
    }
    this.bumpNodeForward(attackerNode, attackerUnit.faction, 0.38);
  }

  /**
   * 攻擊打擊感（PROG-2-10243）：三段緩動位移（預備→出手→收招）、刀光拖尾、殘影。
   * 弓兵不揮刀光也不衝刺；騎兵有自己的衝鋒位移，只加殘影。全部純表現，各自開關在 battle-juice.json。
   */
  private playAttackJuice(attackerId: string, attackerNode: Node, troopType: TroopType, targetPos: Vec3 | null): void {
    try {
      const ease = attackEaseFor();
      const isArcher = troopType === TroopType.Archer;
      const isCavalry = troopType === TroopType.Cavalry;
      // PROG-2-11432：弓兵、騎兵補上出手前搖（純位移）；減少動態時不播
      if (ease && shouldPlayAttackLunge(isArcher || isCavalry, loadReduceMotionPref())) this.spineUnits.lunge(attackerId, ease);
      if (isArcher) return;
      // overlayPoint 回傳的是共用緩衝，第二次呼叫會蓋掉第一次，所以先把數字取出來
      const a = this.overlayPoint(attackerNode.worldPosition);
      if (!a) return;
      const ax = a.x; const ay = a.y;
      const b = targetPos ? this.overlayPoint(targetPos) : null;
      if (!b) return;
      if (!isCavalry) this.juiceFx.playTrail(ax, ay, b.x);
      this.juiceFx.playGhost(ax, ay, b.x);
    } catch (error) { console.warn('[UnitRenderer] 攻擊打擊感略過', error); }
  }

  public async playAttackAnimationAsync(attackerId: string, defenderLane: number, defenderDepth: number, plan?: AttackPlan): Promise<void> {
    const attackerUnit = this.findUnitById(attackerId);
    this.playAttackAnimation(attackerId, defenderLane, defenderDepth, plan);
    await this.waitSeconds(attackerUnit?.type === TroopType.Cavalry ? BATTLE_VISUAL_TIMING.cavalryAttackAwaitSec : BATTLE_VISUAL_TIMING.attackAwaitSec);
  }

  public playAttackGeneralAnimation(attackerId: string, defenderFaction: Faction): void {
    const attackerUnit = this.findUnitById(attackerId);
    if (attackerUnit) focusBoardCell(attackerUnit.lane, attackerUnit.depth);
    const attackPlan = planUnitAttack(attackerId, attackerUnit?.type, attackerUnit?.tallyTemplateId);
    this.spineUnits.play(attackerId, 'attack', attackPlan.style, attackPlan);
    const attackerNode = this.resolveCombatNode(attackerId);
    const defenderNode = this.generalViews.get(defenderFaction)?.worldNode ?? null;
    if (!attackerNode || !defenderNode) return;
    if (!attackerUnit) return;

    this.markEnemyFocus?.(attackerId, { world: defenderNode.worldPosition }, 'attack');
    this.playAttackVfx(attackerNode, attackPlan.variant ? troopTypeForStyle(attackPlan.style) : attackerUnit.type, defenderNode.worldPosition, undefined, undefined, attackPlan.volleys);
    this.playAttackJuice(attackerId, attackerNode, attackerUnit.type, defenderNode.worldPosition);
    if (attackerUnit.type === TroopType.Cavalry) {
      this.playCavalryChargeAnimation(attackerNode, defenderNode.worldPosition);
      return;
    }
    this.bumpNodeForward(attackerNode, attackerUnit.faction, 0.38);
  }

  public async playAttackGeneralAnimationAsync(attackerId: string, defenderFaction: Faction): Promise<void> {
    const attackerUnit = this.findUnitById(attackerId);
    this.playAttackGeneralAnimation(attackerId, defenderFaction);
    await this.waitSeconds(attackerUnit?.type === TroopType.Cavalry ? BATTLE_VISUAL_TIMING.cavalryAttackAwaitSec : BATTLE_VISUAL_TIMING.attackAwaitSec);
  }

  /**
   * 受擊表現（PROG-2-9401）：全身閃白 + 左右小抖動；重擊／爆擊再加輕微畫面震動。
   * 致命一擊只閃白，不抖也不震畫面（接著要播倒地與 boom，疊起來會亂）。
   * 抖動只作用在 Spine 疊層的畫面偏移與 Visual 子節點，不動 worldNode 的移動 tween。
   */
  /**
   * PROG-2-12497：攻擊者閃光＋攻擊線，讓玩家看得出是誰打誰。
   * 閃光只動攻擊者的 visualNode（不碰位移節點，移動中也不影響）；攻擊線是短暫的 Graphics，0.22 秒後歸還 attackCuePool（重用，不每次新建）。
   */
  private playAttackerCue(attackerId: string | null, defenderId: string): void {
    if (!attackerId || attackerId === defenderId) return;
    const aView = this.unitViews.get(attackerId);
    const dView = this.unitViews.get(defenderId);
    if (!aView?.worldNode?.isValid || !dView?.worldNode?.isValid) return;
    const vis = aView.visualNode;
    if (vis?.isValid) {
      // 基準取原始 scale：閃光進行中再次出手時停掉舊閃光、沿用原始值，不以中途值當基準
      const start = this.attackCueScaler.begin(vis, { x: vis.scale.x, y: vis.scale.y, z: vis.scale.z });
      if (start.stopPrevious) {
        this.attackCueTweens.get(vis)?.stop();
        vis.setScale(start.base.x, start.base.y, start.base.z);
      }
      const peak = new Vec3(start.peak.x, start.peak.y, start.peak.z);
      const base = new Vec3(start.base.x, start.base.y, start.base.z);
      const cue = tween(vis).to(ATTACKER_CUE_UP_SEC, { scale: peak }).to(ATTACKER_CUE_DOWN_SEC, { scale: base }).start();
      this.attackCueTweens.set(vis, cue);
      this.scheduler.schedule(ATTACKER_CUE_TOTAL_SEC * 1000, () => this.attackCueScaler.end(vis, start.token));
    }
    const parent = aView.worldNode.parent;
    if (!parent) return;
    const from = aView.worldNode.worldPosition.clone();
    const to = dView.worldNode.worldPosition.clone();
    const s = parent.getWorldScale().x || 1;
    // 取出時 acquire 已重置縮放／角度；這裡重設會變的屬性並重畫（池內節點可能殘留上一次的線）
    const lineNode = this.attackCuePool.acquire(parent);
    lineNode.layer = aView.worldNode.layer;
    lineNode.setWorldPosition(from);
    const g = lineNode.getComponent(Graphics)!;
    g.clear();
    g.lineWidth = 6;
    g.strokeColor = new Color(255, 233, 160, 230);
    g.moveTo(0, 0);
    g.lineTo((to.x - from.x) / s, (to.y - from.y) / s);
    g.stroke();
    this.scheduler.schedule(220, () => {
      // 戰場已銷毀（池已 clear）時節點已不在池內，直接略過
      if (lineNode.isValid && this.attackCuePool.owns(lineNode)) this.attackCuePool.release(lineNode);
    });
  }

  public playHitAnimation(defenderId: string, _attackerId: string | null, opts?: { heavy?: boolean; lethal?: boolean; crit?: boolean; blocked?: boolean }): void {
    // 放招反應與受擊合併：這個單位真正被結算命中，就由下面這套（分級頓格／閃白／擊退／火花）接手，放招的備援反應取消
    this.castReactPending.delete(defenderId);
    if (opts?.crit) this.playCritAt(this.unitViews.get(defenderId)?.worldNode);
    this.spineUnits.play(defenderId, 'hit');
    this.markBadgeHit(defenderId);
    const defenderView = this.unitViews.get(defenderId);
    const defenderNode = defenderView?.worldNode ?? null;
    const defenderUnit = this.findUnitById(defenderId);
    if (!defenderNode || !defenderUnit) return;
    this.playAttackerCue(_attackerId, defenderId);

    const plan = planHitFeedback(opts?.lethal === true, opts?.heavy === true);
    // 先打一次 Spine 疊層（小兵與武將化身都走這裡）；沒有 Spine 的單位走下面的 3D 後備
    // PROG-2-9412：Spine 單位另外往後推（以前的後退只動 3D 子節點，畫面上的小兵沒動），並與攻擊方一起頓格
    const shakePx = this.hitShakeAmplitudePx(defenderUnit.lane, defenderUnit.depth);
    // PROG-2-10239：命中種類（普攻／暴擊／奧義）決定頓格秒數；PROG-2-10243 起也決定閃白、擊退距離與衝擊環大小
    // PROG-2-10317：重擊（heavy）與護盾擋下（blocked）各有自己的頓格、閃白、擊退與火花，不再和普通擊長一樣
    const hitKind = resolveHitKind(opts?.crit === true, battleUltimateWindow.isActive(juiceNowSec()), opts?.heavy === true, opts?.blocked === true);
    // 致命一擊不抖，但要被打退一截再倒下（以前原地站著就倒，少了力道）；退距取受擊的一半
    // 兵種手感（1227-b）：盾兵看受擊方，其餘看出手方
    const troop = resolveTroopHit(_attackerId ? this.findUnitById(_attackerId)?.type : null, defenderUnit.type, hitKind, opts?.heavy === true);
    const fullPushPx = shakePx / BATTLE_VISUAL_TIMING.hitShakeAmplitudeRatio * BATTLE_VISUAL_TIMING.hitRecoilRatio * (troop?.knockbackMul ?? knockbackMul(hitKind));
    const pushPx = plan.shake ? fullPushPx : (opts?.lethal ? fullPushPx * 0.5 : 0);
    this.spineUnits.hit(defenderId, plan.shake ? shakePx : 0, plan.flash, pushPx, flashCurveFor(hitKind));
    this.applyHitStop(defenderId, _attackerId, hitKind, troop?.hitStopSec);
    this.playHitImpactFx(defenderNode, hitKind, hitSparkDir(defenderUnit.faction), troop?.extra);

    this.recoilNode(defenderNode, defenderUnit.faction);

    if (!opts?.lethal) this.playHitScreenShake(hitKind, opts?.heavy === true, troop?.shake);
  }

  /** 命中衝擊環＋輝光（PROG-2-10243）：以受擊者身體中心為圓心，大小隨命中種類；兩者都是加色單節點繪製。 */
  private playHitImpactFx(defenderNode: Node, kind: HitKind, sparkDir: number, extra?: TroopHitSpec['extra']): void {
    try {
      const p = this.overlayPoint(defenderNode.worldPosition);
      if (!p) return;
      const y = p.y + HIT_BODY_Y;
      // 打盾用擋下那組的小藍圈與藍白火花；箭只留小火花，不放衝擊環
      const look: HitKind = extra === 'coldSparks' && kind === 'normal' ? 'guard' : kind;
      this.juiceFx.playGlow(p.x, y, look);
      if (extra !== 'sparksOnly' || kind !== 'normal') this.juiceFx.playRing(p.x, y, look);
      this.juiceFx.playSparks(p.x, y, extra === 'sparksOnly' && kind === 'normal' ? 'guard' : look, sparkDir, extra === 'coldSparks');
      // 腳下的塵土與落石（減少動態時發射器自己不生成碎屑與圈）
      if (extra === 'dust' && !loadReduceMotionPref()) for (const puff of DEPLOY_LANDING_PUFFS) this.moveDust.emit(p.x + puff.dx, p.y, puff.driftFacing, TROOP_HIT_DUST, true);
      if (extra === 'rocks') { this.moveDust.emitDebris(p.x, p.y, 'stone'); this.moveDust.emitImpactRing(p.x, p.y); }
    } catch (error) { console.warn('[UnitRenderer] 命中衝擊特效略過', error); }
  }

  /** 命中頓格（PROG-2-10239）：scope=pair 只停攻守雙方；scope=all 停全場骨架動畫（minGapSec 限流）。 */
  private applyHitStop(defenderId: string, attackerId: string | null, kind: HitKind, troopSec?: number): void {
    const cfg = getBattleJuice();
    const sec = troopSec ?? hitStopSecFor(kind, cfg);
    if (!(sec > 0)) return;
    if (cfg.hitStop.enabled && cfg.hitStop.scope === 'all' && battleHitStopGate.allow(juiceNowSec(), cfg.hitStop.minGapSec)) {
      this.spineUnits.hitStopAll(sec);
      return;
    }
    this.spineUnits.hitStop(defenderId, sec);
    if (attackerId) this.spineUnits.hitStop(attackerId, sec);
  }

  /** 一格在畫面上的寬度（像素），受擊抖動幅度以它為基準；算不出來就用 100。 */
  private hitShakeAmplitudePx(lane: number, depth: number): number {
    let cellPx = 100;
    const a = this.getUnitWorldPosition(lane, depth);
    const b = this.getUnitWorldPosition(lane, hitScaleNeighborDepth(depth, GAME_CONFIG.GRID_DEPTH));
    if (a && b) {
      // overlayPoint 回傳共用緩衝，必須先把第一點取出來再算第二點
      const pa = this.overlayPoint(a);
      const ax = pa?.x ?? 0; const ay = pa?.y ?? 0;
      const pb = this.overlayPoint(b);
      if (pa && pb) {
        const dist = Math.hypot(pb.x - ax, pb.y - ay);
        if (dist > 20 && dist < 400) cellPx = dist;
      }
    }
    return cellPx * BATTLE_VISUAL_TIMING.hitShakeAmplitudeRatio;
  }

  /** 重擊／爆擊／奧義的畫面震動（輕中重三級，PROG-2-10239）；EffectSystem 內有重疊保護，連續重擊不會讓鏡頭漂移。 */
  private playHitScreenShake(kind: HitKind, heavy: boolean, troopTier?: ShakeTierName | null): void {
    const tier = troopTier === undefined ? shakeTierFor(kind, heavy) : troopTier;
    if (!tier || !this.hitShakeGate.allow(juiceNowSec(), tier, getBattleJuice().troop.shakeMinGapSec)) return;
    try {
      services().effect.playHitCameraShake(tier);
    } catch (error) { console.warn('[UnitRenderer] 畫面震動略過', error); }
  }

  public playDodgeAnimation(unitId: string): void { this.spineUnits.play(unitId, 'dodge'); }
  public playGeneralDodge(faction: Faction): void { this.spineUnits.play(this.generalSpineId(faction), 'dodge'); }

  public async playHitAnimationAsync(defenderId: string, attackerId: string | null, opts?: { heavy?: boolean; lethal?: boolean; crit?: boolean; blocked?: boolean }): Promise<void> {
    this.playHitAnimation(defenderId, attackerId, opts);
    await this.waitSeconds(BATTLE_VISUAL_TIMING.hitAwaitSec);
  }

  public async playBoundaryDamageSpinAsync(defenderId: string): Promise<void> {
    const defenderView = this.unitViews.get(defenderId);
    if (!defenderView) return;

    await this.waitForUnitMovementIdle(defenderId);

    const spinNode = defenderView.worldNode;
    const pulseNode = defenderView.visualNode;
    const originalEuler = spinNode.eulerAngles.clone();
    const originalPos = pulseNode.position.clone();
    const originalScale = pulseNode.scale.clone();
    const liftPos = originalPos.clone();
    liftPos.y += this.unitHeight * 0.08;
    const spunEuler = new Vec3(originalEuler.x, originalEuler.y + 360, originalEuler.z + 16);
    // 減少動態：不做縮放脈衝，只保留位移與旋轉（PROG-2-11088）
    const pulseScale = loadReduceMotionPref()
      ? originalScale.clone()
      : new Vec3(originalScale.x * 1.05, originalScale.y * 1.03, originalScale.z * 1.05);

    tween(spinNode)
      .to(BATTLE_VISUAL_TIMING.boundaryDamageSpinSec, { eulerAngles: spunEuler }, { easing: "quadInOut" })
      .start();

    // PROG-2-11110：有 Spine 的單位 visualNode 是隱藏的，它上面的 tween 不前進，脈衝等於沒播。
    // Spine 單位改由 SpineUnitOverlay 每幀併入位置與縮放；抬升＝一格寬的 8%，與 3D 後備的 unitHeight×0.08 同一個比例意圖。
    const unit = this.findUnitById(defenderId);
    const cellPx = unit ? this.hitShakeAmplitudePx(unit.lane, unit.depth) / BATTLE_VISUAL_TIMING.hitShakeAmplitudeRatio : 0;
    const spinePulsed = this.spineUnits.boundaryPulse(defenderId, BATTLE_VISUAL_TIMING.boundaryDamageSpinSec, cellPx * 0.08, loadReduceMotionPref() ? 0 : 0.05);
    if (!spinePulsed) {
      Tween.stopAllByTarget(pulseNode);
      tween(pulseNode)
        .parallel(
          tween<Node>()
            .to(BATTLE_VISUAL_TIMING.boundaryDamageSpinSec * 0.4, { position: liftPos }, { easing: "quadOut" })
            .to(BATTLE_VISUAL_TIMING.boundaryDamageSpinSec * 0.6, { position: originalPos }, { easing: "quadIn" }),
          tween<Node>()
            .to(BATTLE_VISUAL_TIMING.boundaryDamageSpinSec * 0.4, { scale: pulseScale }, { easing: "quadOut" })
            .to(BATTLE_VISUAL_TIMING.boundaryDamageSpinSec * 0.6, { scale: originalScale }, { easing: "quadIn" }),
        )
        .start();
    }

    await this.waitSeconds(BATTLE_VISUAL_TIMING.boundaryDamageSpinSec);
  }

  private playRiverCurrentMoveTween(view: UnitView, unit: TroopUnit, fromPos: Vec3, toPos: Vec3): void {
    const sinkDepth = Math.max(0.2, this.unitHeight * 0.32);
    const originalVisualPos = view.visualNode.position.clone();
    const originalVisualEuler = view.visualNode.eulerAngles.clone();
    const sinkVisualPos = originalVisualPos.clone();
    sinkVisualPos.y -= sinkDepth;
    const sinkVisualEuler = originalVisualEuler.clone();
    sinkVisualEuler.z += 30;
    const sinkSec = Math.max(0.18, BATTLE_VISUAL_TIMING.moveAdvanceSec * 0.18);
    const carrySec = Math.max(0.5, BATTLE_VISUAL_TIMING.moveAdvanceSec - sinkSec * 2.0);

    Tween.stopAllByTarget(view.worldNode);
    Tween.stopAllByTarget(view.visualNode);

    this.movingUnits.add(unit.id);
    this.carriedUnits.add(unit.id);
    view.worldNode.setWorldPosition(fromPos);
    view.visualNode.setPosition(originalVisualPos);
    view.visualNode.setRotationFromEuler(originalVisualEuler);

    // 以世界節點的位移 tween 作為完成訊號（PROG-2-10100）：有 Spine 的單位 visualNode 是隱藏的（active=false），
    // 隱藏節點上的 tween 不會前進；以前要等兩段 tween 都完成，movingUnits 永遠清不掉，單位被水沖過一次
    // 就一直被當成「移動中」（回合流程卡到逾時、疊層持續走路）。visualNode 的沉浮只是 3D 棋子的點綴，不當完成條件。
    tween(view.worldNode)
      .to(BATTLE_VISUAL_TIMING.moveAdvanceSec, { worldPosition: toPos }, { easing: 'linear' })
      .call(() => {
        Tween.stopAllByTarget(view.visualNode);
        this.movingUnits.delete(unit.id);
        this.carriedUnits.delete(unit.id);
        view.worldNode.setWorldPosition(toPos);
        view.visualNode.setPosition(originalVisualPos);
        view.visualNode.setRotationFromEuler(originalVisualEuler);
      })
      .start();

    tween(view.visualNode)
      .to(sinkSec, { position: sinkVisualPos, eulerAngles: sinkVisualEuler }, { easing: 'quadOut' })
      .to(carrySec, { position: sinkVisualPos, eulerAngles: sinkVisualEuler }, { easing: 'linear' })
      .to(sinkSec, { position: originalVisualPos, eulerAngles: originalVisualEuler }, { easing: 'quadIn' })
      .start();
  }

  /**
   * 主將受擊。recoil 一律播（閃避時橋接層也呼叫它當等待節奏）；
   * 閃白與抖動只在真的受傷時播（silent = true 表示閃避，略過）。PROG-2-9401。
   */
  public playGeneralHitAnimation(defenderFaction: Faction, _attackerId: string | null, opts?: { heavy?: boolean; lethal?: boolean; silent?: boolean; crit?: boolean }): void {
    if (opts?.crit) this.playCritAt(this.generalViews.get(defenderFaction)?.worldNode);
    const generalView = this.generalViews.get(defenderFaction);
    const defenderNode = generalView?.worldNode ?? null;
    if (!generalView || !defenderNode) return;

    this.recoilNode(defenderNode, defenderFaction);
    if (opts?.silent) return;

    const plan = planHitFeedback(opts?.lethal === true, opts?.heavy === true);
    const amplitudePx = plan.shake ? this.hitShakeAmplitudePx(2, 2) : 0;
    // PROG-2-10317：主將受擊以前只有閃白與抖動，沒有擊退與命中火花；補上與小兵同一套（命中種類決定大小）
    const generalKind = resolveHitKind(opts?.crit === true, battleUltimateWindow.isActive(juiceNowSec()), opts?.heavy === true);
    const generalPushPx = plan.shake ? amplitudePx / BATTLE_VISUAL_TIMING.hitShakeAmplitudeRatio * BATTLE_VISUAL_TIMING.hitRecoilRatio * knockbackMul(generalKind) : 0;
    this.playHitImpactFx(defenderNode, generalKind, hitSparkDir(defenderFaction));
    this.spineUnits.hit(this.generalSpineId(defenderFaction), amplitudePx, plan.flash, generalPushPx, flashCurveFor(generalKind));
    if (getBattleJuice().hitStop.enabled) this.applyHitStop(this.generalSpineId(defenderFaction), _attackerId, generalKind);
    if (!opts?.lethal) this.playHitScreenShake(generalKind, opts?.heavy === true);
  }

  public async playGeneralHitAnimationAsync(defenderFaction: Faction, attackerId: string | null, opts?: { heavy?: boolean; lethal?: boolean; silent?: boolean; crit?: boolean }): Promise<void> {
    this.playGeneralHitAnimation(defenderFaction, attackerId, opts);
    await this.waitSeconds(BATTLE_VISUAL_TIMING.hitAwaitSec);
  }

  public playGeneralValueChange(defenderFaction: Faction, value: number, isCrit = false, heavy = false, damageSource?: string): void {
    const generalView = this.generalViews.get(defenderFaction);
    if (!generalView) return;

    const worldPos = generalView.worldNode.worldPosition.clone();
    worldPos.y += this.unitHeight * 0.5;

    // 與小兵同一套樣式選擇：燃燒橘紅、中毒紫綠、暴擊、重擊、一般依陣營（不改傷害數值）
    const isPlayerSide = defenderFaction === Faction.Player;
    const floatType = unitValueFloatType('damage', isPlayerSide, isCrit, heavy, damageSource);
    this.spawnFloatText(`-${value}`, floatType, worldPos, `general:${defenderFaction}`);
  }

  /**
   * 主將 HP 數字掉血時閃紅 GENERAL_HP_FLASH_SEC 秒後還原（主戰場UI規格補充_v2 §顯示規則）。
   * 只看顯示中的 HP 變少；連續受傷時以最新一次為準，舊的還原計時會被 token 作廢。
   */
  private flashHpLabelOnDrop(view: { hpLabel: Label; lastShownHp?: number; hpFlash?: HpFlashRun | null }, nextHp: number): void {
    const dropped = generalHpDropped(view.lastShownHp, nextHp);
    view.lastShownHp = nextHp;
    if (!dropped || !isValid(view.hpLabel)) return;
    const base = (view.hpFlash?.base ?? view.hpLabel.color).clone();
    const token = (view.hpFlash?.token ?? 0) + 1;
    view.hpFlash = { base, token };
    view.hpLabel.color = GENERAL_HP_FLASH_RED.clone();
    this.scheduleOnce(() => {
      if (view.hpFlash?.token !== token) return;
      view.hpFlash = null;
      if (isValid(view.hpLabel)) view.hpLabel.color = base;
    }, GENERAL_HP_FLASH_SEC);
  }

  /** 閃避飄字（灰字「閃避」）：小兵被攻擊落空時，在被攻擊的單位頭上跳。PROG-2-9401。 */
  public playMissFloat(unit: TroopUnit | null): void {
    if (!unit || !this.uiRoot || !this.worldCamera || !this.canvasNode) return;
    const worldPos = this.getUnitWorldPosition(unit.lane, unit.depth);
    if (!worldPos) return;
    this.spawnFloatText(battleTr("battle.float.miss", FLOAT_MISS_TEXT), 'dmg_miss', worldPos, unit.id);
  }

  /** 主將閃避飄字。 */
  public playGeneralMissFloat(faction: Faction): void {
    const generalView = this.generalViews.get(faction);
    if (!generalView) return;
    const worldPos = generalView.worldNode.worldPosition.clone();
    worldPos.y += this.unitHeight * 0.5;
    this.spawnFloatText(battleTr("battle.float.miss", FLOAT_MISS_TEXT), 'dmg_miss', worldPos, `general:${faction}`);
  }

  public async playGeneralValueChangeAsync(defenderFaction: Faction, value: number, isCrit = false, heavy = false, damageSource?: string): Promise<void> {
    this.playGeneralValueChange(defenderFaction, value, isCrit, heavy, damageSource);
    await this.waitSeconds(BATTLE_VISUAL_TIMING.generalValueAwaitSec);
  }

  /** attackerName（PROG-2-12497）：傷害字前綴攻擊者名字前兩字，讓玩家看得出是誰打的；治療不加。 */
  public playValueChange(unit: TroopUnit | null, value: number, kind: "damage" | "heal", isCrit = false, heavy = false, damageSource?: string, attackerName?: string): void {
    if (!unit || !this.uiRoot || !this.worldCamera || !this.canvasNode) return;

    const worldPos = this.getUnitWorldPosition(unit.lane, unit.depth);


    if (!worldPos) return;

    // 傷害數字與受擊同一格出現（延遲設定為 0 時直接呼叫，不等下一個排程）；要錯開再調 valuePopupDelayMs。
    const showValue = (): void => {
      const sign = kind === "heal" ? "+" : "-";
      // 主戰場UI規格書 §3.2：暴擊用橘金放大字（PROG-2-1875）
      const dmgType: FloatTextType = unitValueFloatType(kind, unit.faction === Faction.Player, isCrit, heavy, damageSource);
      const fo = floatOffset(isCrit ? 'crit' : heavy ? 'heavy' : 'normal'); // 跳字偏頭頂右上，不蓋住被擊單位身體
      const prefix = kind === "damage" && attackerName ? `${Array.from(attackerName).slice(0, 2).join('')} ` : '';
      this.spawnFloatText(`${prefix}${sign}${value}`, dmgType, worldPos!, unit.id, fo);
    };
    if (BATTLE_VISUAL_TIMING.valuePopupDelayMs > 0) this.scheduler.schedule(BATTLE_VISUAL_TIMING.valuePopupDelayMs, showValue);
    else showValue();
  }

  public async playValueChangeAsync(unit: TroopUnit | null, value: number, kind: "damage" | "heal", isCrit = false, heavy = false, damageSource?: string, attackerName?: string): Promise<void> {
    this.playValueChange(unit, value, kind, isCrit, heavy, damageSource, attackerName);
    await this.waitSeconds(BATTLE_VISUAL_TIMING.unitValueAwaitSec);
  }

  public async waitForMovementIdle(maxWaitMs = BATTLE_VISUAL_TIMING.movementIdleMaxWaitMs): Promise<void> {
    const startedAt = Date.now();
    // 換場景後元件被銷毀，引擎會把欄位清成 null，但這個等待迴圈可能還在跑；先確認元件還活著再讀
    while (isValid(this, true) && this.movingUnits?.size > 0) {
      if (Date.now() - startedAt >= maxWaitMs) {
        return;
      }
      await this.waitMs(BATTLE_VISUAL_TIMING.movementIdlePollMs);
    }
  }

  public isMovementBusy(): boolean {
    return this.movingUnits.size > 0;
  }

  public async waitForUnitMovementIdle(unitId: string, maxWaitMs = BATTLE_VISUAL_TIMING.movementIdleMaxWaitMs): Promise<void> {
    const startedAt = Date.now();
    while (isValid(this, true) && this.movingUnits?.has(unitId)) {
      if (Date.now() - startedAt >= maxWaitMs) {
        return;
      }
      await this.waitMs(BATTLE_VISUAL_TIMING.movementIdlePollMs);
    }
  }

  /**
   * 飄字委托至 FloatTextSystem，由其統一管理物件池、動畫、maxConcurrent
   * 外觀設定請修改 FloatTextSystem.ts 中的 FLOAT_CONFIGS
   */
  /** anchorKey：同一單位短時間連續跳字會依序錯開（FloatTextSystem 內處理）。 */
  private spawnFloatText(text: string, type: FloatTextType, worldPos: Vec3, anchorKey?: string, offset?: { x: number; y: number }): void {
    // 武將因頭頂被資訊列蓋住而下移時，跳字用同一個位移值（和顯示、名牌共用 generalHeadroomDy）
    const dy = anchorKey ? this.generalHeadroomDy.get(anchorKey) ?? 0 : 0;
    const shifted = dy > 0 ? { x: offset?.x ?? 0, y: (offset?.y ?? 0) - dy } : offset;
    services().floatText.show(type, text, worldPos, anchorKey, shifted);
  }

  private waitSeconds(seconds: number): Promise<void> {
    return this.waitMs(seconds * 1000);
  }

  private waitMs(ms: number): Promise<void> {
    return this.delays.wait(ms);
  }

  private toUiPosition(worldPos: Vec3): Vec3 {
    const uiPos = new Vec3();
    const screenPos = new Vec3();
    this.worldCamera!.worldToScreen(worldPos, screenPos);
    const uiCamera = this.canvasNode!.getComponentInChildren(Camera);
    if (uiCamera) {
      const uiWorldPos = new Vec3();
      uiCamera.screenToWorld(screenPos, uiWorldPos);
      const uiTrans = this.uiRoot!.getComponent(UITransform);
      if (uiTrans) {
        uiTrans.convertToNodeSpaceAR(uiWorldPos, uiPos);
      }
    } else {
      this.worldCamera!.convertToUINode(worldPos, this.uiRoot!, uiPos);
    }
    return uiPos;
  }

  /** 還在飛的 SP 飄字（我方／敵方各一）：同時擊倒多名時併成一個總數，避免數字疊成一團。 */
  private flyingSp = new Map<boolean, { label: Label; amount: number }>();
  /** +SP 飄字重用（敵我各一條在飛），不每次新建銷毀 */
  private readonly spFloats = new PageNodePool(() => {
    const node = new Node('SP_GAIN');
    node.addComponent(UITransform).setContentSize(140, 36);
    node.addComponent(Label);
    return node;
  }, 2);

  public playSpGainAnimation(
    fromLane: number,
    fromDepth: number,
    amount: number,
    isPlayer: boolean,
    targetUiNode: Node | null = null,
  ): void {
    if (!this.uiRoot || !this.worldCamera || !this.canvasNode) return;

    const flying = this.flyingSp.get(isPlayer);
    if (flying && flying.label.isValid) {
      flying.amount += amount;
      flying.label.string = `+${flying.amount} SP`;
      return;
    }

    // 從擊敗的小兵位置產生
    const worldPos = this.getUnitWorldPosition(fromLane, fromDepth);
    if (!worldPos) return;

    const startPos = this.toUiPosition(worldPos);
    let endPos: Vec3;
    if (targetUiNode) {
      const uiTrans = this.uiRoot.getComponent(UITransform);
      const local = new Vec3();
      if (uiTrans) {
        uiTrans.convertToNodeSpaceAR(targetUiNode.worldPosition, local);
      }
      endPos = local;
    } else {
      const targetFaction = isPlayer ? Faction.Player : Faction.Enemy;
      const generalView = this.generalViews.get(targetFaction);
      const targetWorldPos = generalView?.worldNode.worldPosition.clone() ?? worldPos.clone();
      targetWorldPos.y += this.unitHeight * 0.8;
      endPos = this.toUiPosition(targetWorldPos);
      // 落點抬到名牌上緣之上，字不壓住名牌與血條（PROG-2-10289）
      endPos.y += SP_GAIN_ABOVE_NAMEPLATE_PX;
    }
    const finalScale = targetUiNode ? 3 : SP_GAIN_ON_GENERAL_SCALE;

    const floatNode = this.spFloats.acquire(this.uiRoot);
    floatNode.layer = this.canvasNode?.layer ?? Layers.Enum.UI_2D;
    const label = floatNode.getComponent(Label)!;
    // 字級／顏色／描邊改讀 FLOAT_TEXT_STYLES.sp_gain，與其他飄字一致（PROG-2-11066 #4）
    const spStyle = FLOAT_TEXT_STYLES.sp_gain;
    label.fontSize = spStyle.fontSize;
    label.lineHeight = spStyle.fontSize + 2;
    label.string = `+${amount} SP`;
    label.color = new Color(spStyle.color.r, spStyle.color.g, spStyle.color.b, 255);
    label.isBold = spStyle.isBold;
    label.enableOutline = spStyle.outlineWidth > 0;
    if (spStyle.outlineWidth > 0) {
      label.outlineColor = new Color(spStyle.outlineColor.r, spStyle.outlineColor.g, spStyle.outlineColor.b, spStyle.outlineColor.a);
      label.outlineWidth = spStyle.outlineWidth;
    }
    setCacheModeDeferred(label, Label.CacheMode.BITMAP);
    floatNode.setPosition(startPos);

    floatNode.setScale(new Vec3(1, 1, 1));
    this.flyingSp.set(isPlayer, { label, amount });

    // 先快後慢，並同步放大到三倍
    tween(floatNode)
      .to(0.18, {
        position: new Vec3(
          startPos.x + (endPos.x - startPos.x) * 0.72,
          startPos.y + (endPos.y - startPos.y) * 0.72 + 56,
          startPos.z,
        ),
        scale: new Vec3(Math.min(2.2, finalScale), Math.min(2.2, finalScale), Math.min(2.2, finalScale)),
      }, { easing: "quadOut" })
      .to(0.42, { position: endPos, scale: new Vec3(finalScale, finalScale, finalScale) }, { easing: "quadIn" })
      .call(() => {
        // 到達後不再併入新的擊殺
        if (this.flyingSp.get(isPlayer)?.label === label) this.flyingSp.delete(isPlayer);
        // 到達時閃一下，然後消失
        tween(floatNode)
          .to(0.1, { scale: new Vec3(1.5, 1.5, 1.5) })
          .to(0.1, { scale: new Vec3(0.1, 0.1, 0.1) })
          .call(() => this.spFloats.release(floatNode))
          .start();
      })
      .start();
  }

  /** 密集小隊（PROG-2-10978）：本幀小兵腳點，重用物件不配置；鄰隊判定用上一幀的快照，差一幀看不出來。 */
  private crowdFeet: FootPoint[] = [];
  private crowdPrevFeet: FootPoint[] = [];
  private crowdCount = 0;
  private crowdPrevCount = 0;
  private crowdNeighborsOf(id: string, x: number, y: number): number {
    const slot = this.crowdFeet[this.crowdCount] ?? (this.crowdFeet[this.crowdCount] = { id, x, y });
    slot.id = id; slot.x = x; slot.y = y;
    this.crowdCount += 1;
    return countCrowdingNeighbors(id, x, y, this.crowdPrevFeet, this.crowdPrevCount, DENSE_SQUAD_TUNING);
  }

  lateUpdate(dt = 0): void {
    this.scheduler.update(dt);
    this.applyGroundShadows();
    if (!this.uiRoot || !this.worldCamera) return;
    perfFrame();
    this.applyInfoBarFade(dt);
    const tAll = perfBegin();
    let t = tAll;
    this.crowdCount = 0;

    this.unitViews.forEach((view, unitId) => {
      const unit = this.latestState?.units.get(unitId);
      if (unit) {
        this.updateFloodRaft(view, unit);
      }
      this.projectWorldLabel(view.worldNode, view.labelNode, this.unitLabelHeight);
      if (unit) {
        const isGeneral = this.isGeneralAvatarUnit(unit);
        const general = isGeneral ? this.latestState?.getGeneral(unit.faction) : null;
        const config = isGeneral ? (general ? this.generalSpine(general, unit.faction) : null)
          : this.troopConfigCache.get(unit.type, unit.faction === Faction.Enemy, unit.tallyTemplateId, this.spineUnits.failedCount(), this.hasSpineFailed);
        // 主將沒有 Spine（或素材載不起來）：改畫立繪站牌，站位與 Spine 主將相同；站牌也載不到才留 3D 棋子（issue #2238）
        if (isGeneral && general && needsStandeeFallback(config?.path, path => this.spineUnits.hasFailed(path))) {
          this.spineUnits.remove(unitId);
          const side = this.boardGeneralFoot(unitId, unit.faction, view, dt);
          const shownStandee = this.generalStandees.sync(unitId, general.id, side?.x ?? view.labelNode.position.x,
            side?.y ?? view.labelNode.position.y - STANDEE_HEIGHT_PX, view.labelNode.active);
          view.visualNode.active = !shownStandee;
          if (shownStandee) this.placeholders.hide(unitId);
          else this.placeholders.sync(unitId, 'general', unit.faction === Faction.Enemy, side?.x ?? view.labelNode.position.x,
            side?.y ?? view.labelNode.position.y - STANDEE_HEIGHT_PX, view.labelNode.active, general.id, femaleIdOf(general));
        } else if (config) {
          this.generalStandees.remove(unitId);
          const p = view.labelNode.position;
          // PROG-2-9715：格上主將跟小兵一樣站在自己的格子上（以前釘在場邊待命點，玩家看不到主將出陣走格）
          const foot = isGeneral ? this.boardGeneralFoot(unitId, unit.faction, view, dt) : this.unitGroundFoot(view);
          // 頭頂被上方資訊列蓋住（最遠排騎馬武將）：只把顯示往下移，必要時等比縮小；格位與戰鬥計算不變
          const headroom = isGeneral && foot ? this.generalHeadroom(foot?.x ?? p.x, foot?.y ?? p.y - config.labelToFoot, config.labelToFoot) : null;
          if (isGeneral) this.spineUnits.setExtraScale(unitId, headroom?.scale ?? 1);
          if (headroom?.covered) this.infoBarCoveredNow = true;
          if (isGeneral) {
            const dyNow = headroom?.dy ?? 0;
            if (dyNow > 0) { this.generalHeadroomDy.set(unitId, dyNow); this.generalHeadroomDy.set(`general:${unit.faction}`, dyNow); }
            else { this.generalHeadroomDy.delete(unitId); this.generalHeadroomDy.delete(`general:${unit.faction}`); }
          }
          if (foot && headroom) foot.y -= headroom.dy;
          if (headroom && headroom.dy > 0) view.labelNode.setPosition(p.x, p.y - headroom.dy, p.z); // 名牌／血條跟著下移
          if (isGeneral) {
            this.generalShownFoot.set(unit.faction, { x: foot?.x ?? p.x, y: foot?.y ?? p.y - config.labelToFoot });
            const shownWorld = this.generalShownWorld.get(unit.faction) ?? new Vec3();
            view.worldNode.getWorldPosition(shownWorld);
            this.generalShownWorld.set(unit.faction, shownWorld);
          }
          // 被水沖／卡在水裡不播走路：疊層位移照跟，但動作改站姿＋沉浮（PROG-2-10100）
          const drifting = this.updateFloodDrift(unitId, unit, isGeneral, view, dt);
          const moving = this.movingUnits.has(unitId) || (isGeneral && this.generalDashes.has(unitId));
          const shown = this.spineUnits.sync(unitId, config, foot?.x ?? p.x, foot?.y ?? p.y - config.labelToFoot,
            unit.faction === Faction.Enemy ? -1 : 1, moving && !drifting, dt, view.labelNode.active,
            isGeneral ? 1 : squadMemberCount(unit.currentHp, unit.getEffectiveMaxHp()),
            isGeneral ? 0 : this.crowdNeighborsOf(unitId, foot?.x ?? p.x, foot?.y ?? p.y - config.labelToFoot));
          view.visualNode.active = !shown;
          // Spine 還沒好：同一個腳點先放 Q 版替身；Spine 顯示的同一幀收掉，不閃爍（PROG-2-12123）
          if (shown) this.placeholders.hide(unitId);
          else this.placeholders.sync(unitId, isGeneral ? 'general' : 'troop', unit.faction === Faction.Enemy,
            foot?.x ?? p.x, foot?.y ?? p.y - config.labelToFoot, view.labelNode.active, undefined, femaleIdOf(general));
          if (shown && view.persistPainted !== view.persistKind) {
            this.spineUnits.setTint(unitId, view.persistKind ? (STATUS_PERSIST_VFX[view.persistKind]?.tint ?? null) : null);
            view.persistPainted = view.persistKind;
          }
        } else {
          this.spineUnits.remove(unitId); view.visualNode.active = true;
          this.placeholders.sync(unitId, isGeneral ? 'general' : 'troop', unit.faction === Faction.Enemy, view.labelNode.position.x, view.labelNode.position.y - (isGeneral ? STANDEE_HEIGHT_PX : 110), view.labelNode.active, undefined, femaleIdOf(general));
        }
      }
    });
    perfEnd('unitViews', t); t = perfBegin();
    [this.crowdFeet, this.crowdPrevFeet] = [this.crowdPrevFeet, this.crowdFeet];
    this.crowdPrevCount = this.crowdCount;

    this.generalViews.forEach((view, faction) => {
      this.projectClampedGeneralLabel(view);
      const general = this.latestState?.getGeneral(faction);
      const config = general && this.generalSpine(general, faction);
      if (config) {
        const p = view.labelNode.position;
        const side = this.generalSidelineFoot(faction);
        const shown = this.spineUnits.sync(`general:${faction}`, config, side?.x ?? p.x, side?.y ?? p.y - config.labelToFoot,
          faction === Faction.Enemy ? -1 : 1, false, dt);
        const fx = side?.x ?? p.x;
        const fy = side?.y ?? p.y - config.labelToFoot;
        if (general) this.syncGeneralFallback(view, faction, general, config.path, shown, fx, fy);
        if (shown) {
          if (view.bodyFoot) { view.bodyFoot.x = fx; view.bodyFoot.y = fy; view.bodyFoot.labelToFoot = config.labelToFoot; }
          else view.bodyFoot = { x: fx, y: fy, labelToFoot: config.labelToFoot };
        } else view.bodyFoot = undefined;
      } else {
        view.bodyFoot = undefined; this.spineUnits.remove(`general:${faction}`);
        const p = view.labelNode.position; const side = this.generalSidelineFoot(faction);
        if (general) this.syncGeneralFallback(view, faction, general, undefined, false, side?.x ?? p.x, side?.y ?? p.y - STANDEE_HEIGHT_PX);
      }
    });
    perfEnd('generalViews', t); t = perfBegin();
    this.applyNameplateFade(dt);
    this.updatePlateVisibility();
    this.avoidGeneralPlates(dt);
    perfEnd('avoidPlates', t); t = perfBegin();
    // 直拿手機戰場小兵與主將顯示放大（只動骨架節點，步行速度不變）；橫拿／非戰場為 1
    this.spineUnits.setDisplayMagnify(unitDisplayMagnifyFor(activeBattlePhoneFrame()?.layout.orientation));
    this.spineUnits.update(dt);
    perfEnd('spineUnits', t); t = perfBegin();
    this.stepHpChips(dt);
    perfEnd('hpChips', t); t = perfBegin();
    this.moveDust.update(dt);
    if (this.latestState) this.weatherFx.setWeather(this.latestState.weather); // 狀態物件是活的：回合換天氣不必等下次 renderState
    this.weatherFx.update(dt);
    this.arrowShots.update(dt);
    this.slashShots.update(dt);
    this.attackVfx.update(dt);
    this.juiceFx.update(dt);
    this.killSpFly.update(dt);
    this.castJuice.update(dt);
    this.flushCastReactions();
    this.updatePersistLoops();
    this.tacticVfx.update(dt);
    perfEnd('fxShots', t); t = perfBegin();

    this.tileBuffMarkers.update(dt);
    this.unitBuffPickupVfx.update(dt);
    perfEnd('tileBuff', t); t = perfBegin();
    // 徽章代理節點跟上本幀最終位置（投影、避讓都做完之後；PROG-2-9713）
    this.badgeLayers?.sync();
    perfEnd('badgeSync', t);
    perfEnd('lateUpdate', tAll);
  }

  /** 減益持續循環（PROG-2-10253）：本輪被選中播循環的單位 id；只在主減益變動時重算 */
  private readonly persistSelected: string[] = [];
  private persistDirty = false;
  private persistScale = 1;
  private persistScaleFrame = 0;

  /**
   * 每幀把「被選中的減益單位」腳點登記給 TacticVfxPlayer 畫循環（名額 ≤ MAX_LOOP_UNITS，selectLoopUnits 取捨）。
   * 取名額只在主減益變動時重算；每幀只做 ≤ 6 次投影，不配置新物件（投影緩衝重用）。
   */
  private updatePersistLoops(): void {
    const state = this.latestState;
    if (this.persistDirty && state) {
      this.persistDirty = false;
      const cands: LoopCandidate[] = [];
      this.unitViews.forEach((view, unitId) => {
        if (!view.persistKind || !view.labelNode.active) return;
        const unit = state.units.get(unitId);
        if (!unit || unit.isDead()) return;
        const generalOf = this.isGeneralAvatarUnit(unit) ? (unit.faction === Faction.Player ? 'player' : 'enemy') : null;
        cands.push({ id: unitId, kind: view.persistKind, generalOf, centerDist: Math.abs(unit.lane - (GAME_CONFIG.GRID_LANES - 1) / 2) + Math.abs(unit.depth - (GAME_CONFIG.GRID_DEPTH - 1) / 2) });
      });
      const picked = selectLoopUnits(cands);
      this.persistSelected.length = 0;
      for (const id of picked) this.persistSelected.push(id);
    }
    this.tacticVfx.loopBegin();
    if (this.persistSelected.length > 0 && state) {
      if (this.persistScaleFrame-- <= 0) {
        this.persistScaleFrame = 20;
        const first = this.unitViews.get(this.persistSelected[0]);
        const unit = state.units.get(this.persistSelected[0]);
        const w = unit ? this.getUnitWorldPosition(unit.lane, unit.depth) : null;
        const p = w ? this.tacticFxPoint(w) : null;
        if (p && first) this.persistScale = p.scale;
      }
      for (const id of this.persistSelected) {
        const view = this.unitViews.get(id);
        const unit = state.units.get(id);
        if (!view?.persistKind || !unit || unit.isDead() || !view.labelNode.active) continue;
        const world = view.worldNode.getWorldPosition(this.labelWorldPosBuf);
        world.y -= this.unitHeight * 0.5;
        const p = this.overlayPoint(world);
        if (p) this.tacticVfx.loopOffer(id, view.persistKind, p.x, p.y, unit.faction === Faction.Player ? 1 : -1, this.persistScale);
      }
    }
    this.tacticVfx.loopEnd();
  }

  /** 數值帶增減量時字串變長，單行縮字塞進徽章（PROG-2-1870） */
  private shrinkToFit(label: Label): void {
    label.enableWrapText = false;
    label.overflow = Label.Overflow.SHRINK;
  }

  /** 讀戰場打擊感參數（PROG-2-10239，data/battle-juice.json）；讀不到沿用預設（不影響戰鬥） */
  private async loadBattleJuiceConfig(): Promise<void> {
    void this.killSpFly.loadConfig();
    try {
      const raw = await services().resource.loadJson<unknown>("data/battle-juice", { tags: ["battle"] });
      setBattleJuice(applyJuicePrefs(parseBattleJuice(raw), loadJuicePrefs()));
    } catch {
      setBattleJuice(applyJuicePrefs(parseBattleJuice(null), loadJuicePrefs()));
    }
    // 衝擊環／輝光／刀光／殘影任一項開著才預熱加色節點，全關就完全不建
    const j = getBattleJuice();
    if (j.impactRing.enabled || j.glow.enabled || j.sparks.enabled || j.bladeTrail.enabled || j.afterimage.enabled || j.cast.enabled) this.juiceFx.prewarm();
  }

  /** 讀高倍率攻擊提示門檻；讀不到就沿用預設（不影響戰鬥） */
  private async loadAttackSurgeConfig(): Promise<void> {
    try {
      const raw = await services().resource.loadJson<unknown>("data/attack-surge-highlight", { tags: ["battle"] });
      this.attackSurgeConfig = parseAttackSurgeConfig(raw);
    } catch {
      this.attackSurgeConfig = { ...DEFAULT_ATTACK_SURGE_CONFIG };
    }
  }

  private attackSurgeColor(tier: Exclude<AttackSurgeTier, "none">): Color {
    return tier === "red" ? this.attackSurgeRedColor : this.attackSurgeGoldColor;
  }

  /**
   * 紅色門檻的脈動光環：數字後方一圈紅色柔光，慢速放大縮回並明暗呼吸。
   * 只在開／關切換時動 tween，同一狀態重複刷新不重建。
   */
  private applyAttackSurgeGlow(view: UnitView, on: boolean): void {
    const existing = view.surgeGlow;
    if (!on) {
      if (existing && existing.active) this.stopAttackSurgeGlow(existing);
      return;
    }
    if (existing && existing.active) return;
    const glow = existing ?? this.createAttackSurgeGlow(view);
    if (!glow) return;
    const opacity = glow.getComponent(UIOpacity) ?? glow.addComponent(UIOpacity);
    glow.active = true;
    glow.setScale(1, 1, 1);
    opacity.opacity = 210;
    if (loadReduceMotionPref()) return; // 減少動態：停在靜態光暈，不做呼吸脈動（PROG-2-11088）
    const half = Math.max(0.2, this.attackSurgeConfig.pulsePeriodSec / 2);
    tween(glow)
      .repeatForever(tween(glow)
        .to(half, { scale: new Vec3(1.22, 1.22, 1) }, { easing: "sineInOut" })
        .to(half, { scale: new Vec3(0.96, 0.96, 1) }, { easing: "sineInOut" }))
      .start();
    tween(opacity)
      .repeatForever(tween(opacity)
        .to(half, { opacity: 70 }, { easing: "sineInOut" })
        .to(half, { opacity: 210 }, { easing: "sineInOut" }))
      .start();
  }

  private stopAttackSurgeGlow(glow: Node): void {
    Tween.stopAllByTarget(glow);
    const opacity = glow.getComponent(UIOpacity);
    if (opacity) Tween.stopAllByTarget(opacity);
    glow.active = false;
  }

  /**
   * 光環畫在攻擊數字那一格的最底層：內部深色底讓紅字看得清楚，外圈三道由內而外漸淡的紅邊，
   * 呼吸時像一圈往外擴散的紅光。（實機發現整片紅色柔光會把紅字吃掉，所以內部不鋪紅）
   */
  private createAttackSurgeGlow(view: UnitView): Node | null {
    const segment = view.attackLabel.node.parent;
    if (!segment || !isValid(segment)) return null;
    const tf = segment.getComponent(UITransform);
    const w = tf?.width ?? 60;
    const h = tf?.height ?? 28;
    const node = new Node("AttackSurgeGlow");
    node.layer = segment.layer;
    segment.insertChild(node, 0);
    node.addComponent(UITransform).setContentSize(w + 20, h + 16);
    const g = node.addComponent(Graphics);
    g.fillColor = new Color(24, 8, 8, 200);
    g.roundRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, (h / 2 + 2) * 0.85);
    g.fill();
    const rings: ReadonlyArray<readonly [number, number]> = [[3, 240], [7, 130], [11, 60]];
    for (const [pad, alpha] of rings) {
      g.lineWidth = 3;
      g.strokeColor = new Color(255, 70, 60, alpha);
      // 圓角半徑略小於半高：剛好等於半高時兩端描邊會冒出尖角
      g.roundRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, (h / 2 + pad) * 0.85);
      g.stroke();
    }
    node.addComponent(UIOpacity);
    view.surgeGlow = node;
    return node;
  }

  private statToneColor(tone: StatBonusTone): Color {
    if (tone === "up") return new Color(110, 255, 120, 255);
    if (tone === "down") return new Color(255, 120, 110, 255);
    return new Color(245, 245, 245, 255);
  }

  /** 掠奪金色飄字（戰法系統 §H-3，PROG-2-1852）：多行依序飄出，避免疊在一起 */
  public playLootTexts(lane: number, depth: number, texts: readonly string[]): void {
    const worldPos = this.getUnitWorldPosition(lane, depth);
    if (!worldPos) return;
    texts.forEach((text, index) => {
      const place = lootTextPlacement(index, FLOAT_TEXT_STYLES.loot.fontSize);
      this.scheduleOnce(() => this.spawnFloatText(text, 'loot', worldPos, undefined, { x: place.x, y: place.y }), place.delaySec);
    });
  }

  public playBuffConsumeValue(lane: number, depth: number, text: string, floatType: FloatTextType = 'status'): void {
    const worldPos = this.getUnitWorldPosition(lane, depth);
    if (!worldPos) return;
    // 帶格子錨點：同一格短時間連發的地形／buff／狀態字會依序錯開，不再疊成一團（PROG-2-10045）
    // 橫拿時狀態字若會往上飄蓋到右上角敵城血條，整條往下挪（PROG-2-12796）；直拿回 0，不動
    const dy = this.landscapeFoeBarDropFor(text, floatType, worldPos);
    this.spawnFloatText(text, floatType, worldPos, cellFloatAnchor(lane, depth), dy !== 0 ? { x: 0, y: dy } : undefined);
  }

  /** 橫拿時狀態字避開敵城血條要往下挪的量（UI 單位，負值）；直拿或不會蓋到回 0。 */
  private landscapeFoeBarDropFor(text: string, floatType: FloatTextType, worldPos: Vec3): number {
    const frame = activeBattlePhoneFrame();
    if (!frame || frame.layout.orientation !== 'landscape') return 0;
    const style = FLOAT_TEXT_STYLES[floatType];
    const k = readableScaleFor(currentRealPerDesign(), FLOAT_READABLE_TARGET);
    const uiPos = this.toUiPosition(worldPos);
    return landscapeFoeBarDropDy(
      frame, uiPos.x, uiPos.y,
      floatHalfWidth(text, { fontSize: style.fontSize }) * k,
      (floatEffectiveHeight(style) * k) / 2,
      style.risePixels * k,
    );
  }

  /**
   * 部隊站上極強（S）或極差（D）地形時，名牌右側顯示小標；其他等級傳 null 隱藏（PROG-2-10839）。
   * 小標是狀態不是事件，不飄字、不佔飄字節流；每單位只建一個節點，之後只切換顯示與文字。
   */
  public setTerrainAptitudeTag(unitId: string, grade: 'S' | 'D' | null): void {
    const view = this.unitViews.get(unitId);
    if (!view) return;
    if (grade === null) {
      if (view.terrainTag) view.terrainTag.node.parent!.active = false;
      return;
    }
    let tag = view.terrainTag ?? null;
    if (!tag) {
      tag = this.createBadgeSegment(view.labelNode, "TerrainTag", terrainTagCenterX(1), UNIT_TERRAIN_TAG_W, UNIT_TERRAIN_TAG_H, new Color(0, 0, 0, 0), new Color(255, 255, 255, 255), UNIT_TERRAIN_TAG_FONT);
      tag.outlineColor = UNIT_HUD_OUTLINE[view.faction === Faction.Enemy ? "enemy" : "player"];
      tag.outlineWidth = 3;
      tag.enableOutline = true;
      this.shrinkToFit(tag);
      setCacheModeDeferred(tag, Label.CacheMode.BITMAP);
      view.terrainTag = tag;
    }
    this.fitTerrainTag(tag);
    tag.string = services().i18n.t(`ui.battle.terrain_tag.${grade}`);
    tag.color = grade === "S" ? new Color(255, 214, 102, 255) : new Color(255, 120, 120, 255);
    tag.node.parent!.active = true;
  }

  /** 依目前視窗縮放補足小標尺寸（PROG-2-10839 修正）：小視窗字高不足時整塊放大，大視窗維持原尺寸 */
  private fitTerrainTag(tag: Label): void {
    const boost = terrainTagBoostFor(Math.min(view.getScaleX(), view.getScaleY()));
    const w = UNIT_TERRAIN_TAG_W * boost;
    const h = UNIT_TERRAIN_TAG_H * boost;
    const seg = tag.node.parent!;
    seg.setPosition(new Vec3(terrainTagCenterX(boost), 0, 0));
    seg.getComponent(UITransform)?.setContentSize(w, h);
    tag.node.getComponent(UITransform)?.setContentSize(w, h);
    tag.fontSize = UNIT_TERRAIN_TAG_FONT * boost;
    tag.lineHeight = tag.fontSize + 2;
  }

  /**
   * 根據 delta 分派到對應特效 Pool：ATK± / HP±。
   * 由 BattleScene.onTileBuffConsumed 呼叫。
   *
   * 對照 Unity：直接呼叫不同 ParticleSystem.Play() 實例
   */
  public playBuffEffect(unitId: string, lane: number, depth: number, attackDelta: number, hpDelta: number): void {
    const worldPos = this.getUnitWorldPosition(lane, depth, 0.02);
    if (!worldPos) return;
    UCUFLogger.info(LogCategory.BATTLE, `[UnitRenderer] playBuffEffect unit=${unitId} lane=${lane} depth=${depth} atk=${attackDelta} hp=${hpDelta}`);
    // 增益（ATK+／HP+）已改由 UnitBuffPickupVfx 的腳下特效負責，這裡只剩減益
    if (attackDelta < 0) this.atkLossPool?.play(worldPos);
    if (hpDelta < 0)     this.hpLossPool?.play(worldPos);
  }

  /** 建立 2 個 BuffGainEffectPool：ATK−、HP−（增益已改由腳下特效負責，PROG-2-9734） */
  private async setupAllEffectPools(): Promise<void> {
    if (!this.worldRoot) return;

    const makePool = (label: string): BuffGainEffectPool => {
      const n = new Node(label);
      n.layer = Layers.Enum.DEFAULT;
      this.worldRoot!.addChild(n);
      const pool = n.addComponent(BuffGainEffectPool);
      pool.setCameraNode(this.worldCamera?.node ?? null);
      return pool;
    };

    const debuffRing = new Color(96, 28, 28, 220);
    const debuffMain = new Color(190, 72, 72, 236);
    const debuffArrow = new Color(128, 42, 42, 220);

    this.atkLossPool = makePool("Pool_AtkLoss");
    this.hpLossPool  = makePool("Pool_HpLoss");
    this.healRingPool = makePool("Pool_HealRing");

    const healRing = HEAL_RING_COLORS;
    await Promise.all([
      this.healRingPool.initialize({ variant: "HpLoss", prefabPath: "fx/buff/buff_debuff_3d", ringTexturePath: HEAL_RING_TEXTURE_PATH, mainTexturePath: "vfx_core:textures/icons/tex_icon_addlife", arrowTexturePath: "vfx_core:textures/shapes/tex_shape_arrow_addlife", sparkTexturePath: "vfx_core:textures/glow/ex_hit_flash", arrowUp: HEAL_RING_ARROW_UP, useDualArrows: true, mainRotationDeg: 90, ringColor: new Color(healRing.ring.r, healRing.ring.g, healRing.ring.b, healRing.ring.a), mainColor: new Color(healRing.main.r, healRing.main.g, healRing.main.b, healRing.main.a), arrowColor: new Color(healRing.arrow.r, healRing.arrow.g, healRing.arrow.b, healRing.arrow.a), label: "HealRing" }),
      this.atkLossPool.initialize({ variant: "AtkLoss", prefabPath: "fx/buff/buff_debuff_3d", ringTexturePath: "vfx_core:textures/rings/tex_ring_addatk",  mainTexturePath: "vfx_core:textures/icons/tex_icon_addatk",  arrowTexturePath: "vfx_core:textures/shapes/tex_shape_arrow_addatk",  sparkTexturePath: "vfx_core:textures/glow/ex_hit_flash",  arrowUp: false, mainScaleMultiplier: 0.78, ringColor: debuffRing, mainColor: debuffMain, arrowColor: debuffArrow, label: "AtkLoss" }),
      this.hpLossPool.initialize({ variant: "HpLoss", prefabPath: "fx/buff/buff_debuff_3d", ringTexturePath: "vfx_core:textures/rings/tex_ring_addlife", mainTexturePath: "vfx_core:textures/icons/tex_icon_addlife", arrowTexturePath: "vfx_core:textures/shapes/tex_shape_arrow_addlife", sparkTexturePath: "vfx_core:textures/glow/ex_hit_flash", arrowUp: false, useDualArrows: true, mainRotationDeg: 90, ringColor: debuffRing, mainColor: debuffMain, arrowColor: debuffArrow, label: "HpLoss" }),
    ]);
    UCUFLogger.info(LogCategory.BATTLE, "[UnitRenderer] ✅ 全部特效 Pool 初始化完成 (ATK−, HP−)");
  }

  private ensureRoots(): void {
    if (!this.worldRoot) {
      this.worldRoot = new Node("UnitWorldRoot");
      this.worldRoot.layer = Layers.Enum.DEFAULT;
      this.node.addChild(this.worldRoot);
    }

    if (!this.uiRoot && this.canvasNode) {
      // 為了避免層級與佈局變形影響，直接掛在 Canvas 底下
      let uiRoot = this.canvasNode.getChildByName("UnitOverlayRoot");
      if (!uiRoot) {
        uiRoot = new Node("UnitOverlayRoot");
        uiRoot.layer = this.canvasNode.layer;
        this.canvasNode.addChild(uiRoot);
        const tf = uiRoot.addComponent(UITransform);
        const canvasTf = this.canvasNode.getComponent(UITransform);
        if (canvasTf) {
          tf.setContentSize(canvasTf.contentSize);
        } else {
          tf.setContentSize(new Size(1920, 1080));
        }
        uiRoot.setPosition(Vec3.ZERO);
      }
      // 置於 Canvas 最底層，確保 3D 浮動名牌／武將徽章永遠排在 HUD／設定／結算視窗之下（Issue #2159）
      uiRoot.setSiblingIndex(0);
      this.uiRoot = uiRoot;
      this.uiRootTransformCache.clear();
    } else if (this.uiRoot) {
      this.uiRoot.setSiblingIndex(0);
    }
  }

  private updateGeneralViews(state: BattleState): void {
    this.updateSingleGeneralView(Faction.Player, state.playerGeneral);
    this.updateSingleGeneralView(Faction.Enemy, state.enemyGeneral);
  }

  private updateSingleGeneralView(faction: Faction, general: GeneralUnit | null): void {
    const avatarOnBoard = this.hasGeneralAvatarOnBoard(faction);
    if (general && general.currentHp <= 0 && !avatarOnBoard && this.spineUnits.play(`general:${faction}`, 'fall')) {
      // Spine 武將留在場上演倒地，只收掉標籤
      const fallen = this.generalViews.get(faction);
      if (fallen) fallen.labelOpacity.opacity = 0;
      return;
    }
    if (!general || general.currentHp <= 0 || avatarOnBoard) {
      this.removeGeneralView(faction);
      return;
    }

    let view = this.generalViews.get(faction);
    if (!view) {
      view = this.createGeneralView(faction);
      this.generalViews.set(faction, view);
    }

    const centerLane = Math.floor(GAME_CONFIG.GRID_LANES / 2);
    const frontDepth = faction === Faction.Player ? 0 : GAME_CONFIG.GRID_DEPTH - 1;
    const inwardDepth = faction === Faction.Player ? 1 : GAME_CONFIG.GRID_DEPTH - 2;
    const front = this.getUnitWorldPosition(centerLane, frontDepth, this.unitHeight * 0.75);
    const inward = this.getUnitWorldPosition(centerLane, inwardDepth, this.unitHeight * 0.75);
    if (front && inward) {
      const step = inward.clone().subtract(front).multiplyScalar(1.05);
      const behind = front.clone().subtract(step);
      view.worldNode.setWorldPosition(behind);
    }

    this.alignNodeToFactionFacing(view.worldNode, faction);


    view.worldNode.setScale(Vec3.ONE);

    view.attackLabel.string = `+${Math.round(general.attackBonus * 100)}%`;
    view.typeLabel.string = battleTr("battle.unit.general_tag", "將");
    view.hpLabel.string = `${Math.max(0, general.currentHp)}`;
    this.flashHpLabelOnDrop(view, Math.max(0, general.currentHp));
    // 名牌走武將名多語（life.find.name.<id>）；未收錄者退回原名
    const generalShownName = battleGeneralDisplayName(general.id, general.name, battleTr);
    if (view.nameLabel && view.nameLabel.string !== generalShownName) view.nameLabel.string = generalShownName;
    this.drawVitalityRing(view, vitalityRingView(general.vitality, general.maxVitality));
    view.labelOpacity.opacity = 255;
    if (faction === Faction.Player) syncGeneralWeaponBadge(view.labelNode, general.id, GENERAL_WEAPON_BADGE_X);
    const label = this.projectClampedGeneralLabel(view);

    // Spine 2D 武將站在標籤下方；載入完成後隱藏 3D 模型
    const config = this.generalSpine(general, faction);
    this.spineUnits.revive(`general:${faction}`);
    const side = this.generalSidelineFoot(faction);
    const shown = !!config && this.spineUnits.sync(`general:${faction}`, config, side?.x ?? label.x, side?.y ?? label.y - config.labelToFoot,
      faction === Faction.Enemy ? -1 : 1, false, 0);
    if (!config) this.spineUnits.remove(`general:${faction}`);
    this.syncGeneralFallback(view, faction, general, config?.path, shown, side?.x ?? label.x, side?.y ?? label.y - (config?.labelToFoot ?? STANDEE_HEIGHT_PX));
  }

  /**
   * 場邊主將還沒有 Spine 時的後備（PROG-2-10379、PROG-2-12123）：
   * Spine 沒有或確定載不起來 → 本人立繪站牌；站牌還在載或也載不到 → Q 版替身；替身圖都沒載到 → 陣營色人形剪影。
   * Spine 還在載入時直接放 Q 版替身（不再載 3D 模型）。Spine 顯示中一律收掉後備外觀。
   */
  private syncGeneralFallback(view: GeneralView, faction: Faction, general: { id: string; gender?: string }, spinePath: string | undefined, spineShown: boolean, x: number, y: number): void {
    const id = `general:${faction}`;
    if (spineShown) {
      this.generalStandees.remove(id);
      this.silhouettes.remove(id);
      this.placeholders.hide(id);
      return;
    }
    // PROG-2-12230：回退順序由設定決定；預設 Q 版替身 → 剪影（不用立繪站牌，比例與小兵一致）
    const fallbackOrder = generalMissingFallbackOrder(currentGeneralMissingFallback());
    if (fallbackOrder.includes('standee') && needsStandeeFallback(spinePath, path => this.spineUnits.hasFailed(path))) {
      if (this.generalStandees.sync(id, general.id, x, y, view.labelNode.active)) {
        this.silhouettes.remove(id);
        this.placeholders.hide(id);
        return;
      }
    } else this.generalStandees.remove(id);
    // 沒有 Spine（或載不起來）的主將帶上 id，讓替身先用本人的 Q 版圖；Spine 只是還在載的不帶
    const ownArtId = needsStandeeFallback(spinePath, path => this.spineUnits.hasFailed(path)) ? general.id : undefined;
    if (this.placeholders.sync(id, 'general', faction === Faction.Enemy, x, y, view.labelNode.active, ownArtId, femaleIdOf(general))) this.silhouettes.remove(id);
    else this.silhouettes.sync(id, silhouetteSpecFor(faction === Faction.Enemy, null, true), x, y, view.labelNode.active);
  }

  /** 武將出招：Spine 武將播一次長槍突刺 */
  /** PROG-2-9410：武將放招前蓄力（Spine 主將聚氣膨脹＋顫動）；沒有 Spine 主將時回 false，不影響流程。 */
  public playGeneralCharge(faction: Faction, durationSec: number): boolean {
    return this.spineUnits.charge(this.generalSpineId(faction), durationSec);
  }

  /**
   * 放招蓄力收束光環（PROG-2-10317）：在 durSec 秒內由大收束到施放者身上。profile 決定外觀（單體／範圍／輔助）。
   * 與既有的 Spine 聚氣膨脹、戰法分組前搖同時進行，不增加總時長。取不到位置回 false。
   */
  /** 放招光的錨點：主將畫面上的腳點＋抬高 liftPx；還沒記到腳點（主將未顯示）才退回場邊待命點（抬到身體高度）。 */
  private castAnchor(faction: Faction, liftPx: number): { x: number; y: number } | null {
    const foot = this.generalShownFoot.get(faction);
    if (foot) return { x: foot.x, y: foot.y + liftPx };
    const world = this.getGeneralSidelineWorldPosition(faction);
    const p = world ? this.overlayPoint(world) : null;
    return p ? { x: p.x, y: p.y + CAST_BODY_Y } : null;
  }

  public playCastGather(faction: Faction, durSec: number, profile: CastProfile): boolean {
    const a = this.castAnchor(faction, 0);
    return !!a && this.juiceFx.playGather(a.x, a.y, faction === Faction.Player ? 1 : -1, durSec, profile);
  }

  /**
   * 放招瞬間（PROG-2-10317）：爆發特效（閃白＋衝擊環；單體再加朝前光束）→ 鏡頭震動 → 施放者頓格 →
   * 受影響單位同步反應（閃白、抖動、後推、頓格；格子由戰法命中資料提供，沒有就略過，不亂猜）→ 奧義再加衝擊波、速度線、暗幕與命中大字。
   * 全部資料驅動（data/battle-juice.json 的 cast）；cast.enabled=false 時什麼都不做。
   */
  /** 奧義特寫開始前：收掉上一招留在場上的招名大字與壓暗 */
  public clearCastWords(): void {
    this.castJuice?.clearUlt();
  }

  /** 奧義 cut-in 結束的出手頓幀（UltReleaseBeat）：頓住骨架動畫、全場微震、白閃；秒數與等級全在 battle-juice.json。純表現。 */
  /** 奧義命中爆發的那一刻：全場重震＋白閃（減少動態時不震） */
  public playUltImpact(): void {
    try {
      const cfg = getBattleJuice();
      if (cfg.cameraShake.enabled && !loadReduceMotionPref()) services().effect.playHitCameraShake('heavy');
      this.castJuice.playReleaseFlash(0.12, 0.55);
    } catch (error) { console.warn('[UnitRenderer] 奧義爆發震動略過', error); }
  }

  /**
   * 奧義命中爆發：小兵往後上方震飛再落回原格，腳下炸出衝擊波與碎屑。
   * 動的是單位節點（受擊彈退動的是它的子節點 Visual，兩者不打架）；小兵圖每幀跟著單位節點投影。
   */
  public async playUltBlast(unitId: string): Promise<void> {
    const node = this.unitViews.get(unitId)?.worldNode;
    const unit = this.findUnitById(unitId);
    if (!node?.isValid || !unit) return;
    const p = this.overlayPoint(node.worldPosition);
    if (p) {
      this.juiceFx.playUltBurst(p.x, p.y + HIT_BODY_Y, hitSparkDir(unit.faction));
      this.juiceFx.playShards(p.x, p.y + HIT_BODY_Y, false);
    }
    if (loadReduceMotionPref()) return;
    const home = node.position.clone();
    const fwd = this.getBoardForwardVector(unit.faction) || new Vec3(0, 0, 1);
    const apex = new Vec3(home.x - fwd.x * ULT_BLAST_BACK, home.y - fwd.y * ULT_BLAST_BACK + this.unitHeight * ULT_BLAST_LIFT, home.z - fwd.z * ULT_BLAST_BACK);
    Tween.stopAllByTarget(node);
    tween(node)
      .to(ULT_BLAST_UP_SEC, { position: apex }, { easing: 'quadOut' })
      .to(ULT_BLAST_DOWN_SEC, { position: home }, { easing: 'quadIn' })
      .start();
    await this.waitSeconds(ULT_BLAST_UP_SEC + ULT_BLAST_DOWN_SEC);
    if (node.isValid) node.setPosition(home);
  }

  public playUltReleaseBeat(beat: UltReleaseBeat): void {
    try {
      if (beat.hitStopSec > 0) this.spineUnits.hitStopAll(beat.hitStopSec);
      if (beat.shake) services().effect.playHitCameraShake(beat.shake);
      if (beat.flashSec > 0) this.castJuice.playReleaseFlash(beat.flashSec, beat.flashAlpha);
    } catch (error) { console.warn('[UnitRenderer] 奧義出手頓幀略過', error); }
  }

  public playCastRelease(opts: { faction: Faction; profile: CastProfile; ultimate: boolean; skillName?: string; cells?: ReadonlyArray<{ lane: number; depth: number }> }): void {
    if (opts.cells?.length) focusBoardCell(opts.cells[0].lane, opts.cells[0].depth);
    const cfg = getBattleJuice();
    if (!cfg.cast.enabled) return;
    try {
      const spec = cfg.cast.profiles[opts.profile];
      const dir = opts.faction === Faction.Player ? 1 : -1;
      const cp = this.castAnchor(opts.faction, CAST_BODY_Y);
      const cx = cp?.x ?? 0, cy = cp?.y ?? 0;
      if (cp) {
        this.juiceFx.playBurst(cx, cy, dir, opts.profile);
        if (opts.ultimate) this.juiceFx.playUltBurst(cx, cy, dir);
      }
      const tier = opts.ultimate ? cfg.cast.ult.shake : spec.shake;
      if (tier && cfg.cameraShake.enabled) services().effect.playHitCameraShake(tier);
      if (cfg.hitStop.enabled) {
        const stop = Math.min(cfg.hitStop.maxSec, opts.ultimate ? Math.max(spec.casterHitStopSec, cfg.hitStop.ultimateSec) : spec.casterHitStopSec);
        if (stop > 0) this.spineUnits.hitStop(this.generalSpineId(opts.faction), stop);
      }
      this.playCastTargetReaction(opts.cells, spec, opts.ultimate ? 'ultimate' : 'normal');
      if (opts.ultimate && opts.skillName) this.castJuice.playUlt(opts.skillName, 0, 60);
      else if (opts.ultimate) this.castJuice.playUlt('', 0, 60);
    } catch (error) { console.warn('[UnitRenderer] 放招爆發略過', error); }
  }

  private unitIdAtCell(lane: number, depth: number): string | null {
    const units = this.latestState?.units;
    if (!units) return null;
    for (const u of units.values()) if (u.lane === lane && u.depth === depth) return u.id;
    return null;
  }

  /** 放招瞬間受影響單位的反應：閃白＋抖動＋後推＋頓格（最多 maxReactCells 格；每格找得到單位才動）。 */
  private playCastTargetReaction(cells: ReadonlyArray<{ lane: number; depth: number }> | undefined, spec: ReturnType<typeof getBattleJuice>['cast']['profiles']['single'], kind: HitKind): void {
    const max = getBattleJuice().cast.maxReactCells;
    if (!cells || cells.length === 0 || max <= 0) return;
    let n = 0;
    for (const cell of cells) {
      if (n >= max) break;
      const id = this.unitIdAtCell(cell.lane, cell.depth);
      if (!id) continue;
      // 與受擊手感合併成一套：先掛起，短時間內該單位若走真正的受擊（playHitAnimation，含重擊／擋下分級）就由它接手，這裡不再重複；
      // 沒有被結算命中的單位（純控場、位移等）才由放招反應補上。
      this.castReactPending.set(id, { due: juiceNowSec() + CAST_REACT_MERGE_SEC, spec, kind, lane: cell.lane, depth: cell.depth });
      n++;
    }
  }

  /** 到期且沒被真正受擊接手的放招反應才播（閃白＋抖動＋後推＋頓格＋輝光）。 */
  private flushCastReactions(): void {
    if (this.castReactPending.size === 0) return;
    const now = juiceNowSec();
    const cfg = getBattleJuice();
    const hitStopOn = cfg.hitStop.enabled;
    for (const [id, r] of this.castReactPending) {
      if (now < r.due) continue;
      this.castReactPending.delete(id);
      const spec = r.spec;
      const curve = flashCurveFor(r.kind);
      if (spec.targetFlash || spec.targetShakePx > 0 || spec.targetPushPx > 0) this.spineUnits.hit(id, spec.targetShakePx, spec.targetFlash, spec.targetPushPx, curve);
      if (hitStopOn && spec.targetHitStopSec > 0) this.spineUnits.hitStop(id, spec.targetHitStopSec);
      const world = this.getUnitWorldPosition(r.lane, r.depth);
      const p = world ? this.overlayPoint(world) : null;
      if (p && (spec.targetFlash || spec.targetShakePx > 0)) this.juiceFx.playGlow(p.x, p.y + HIT_BODY_Y, r.kind);
    }
  }

  /** 世界點投影到疊層，並回傳「一格寬約幾個 64px」當特效縮放（取不到投影回 null） */
  private tacticFxPoint(world: Vec3): { x: number; y: number; scale: number } | null {
    const a = this.overlayPoint(world);
    if (!a) return null;
    const ax = a.x, ay = a.y;
    const cell = this.boardRenderer?.cellSize ?? 1;
    const b = this.overlayPoint(new Vec3(world.x + cell, world.y, world.z));
    const scale = b ? Math.abs(b.x - ax) / 64 : 1;
    return { x: ax, y: ay, scale: scale > 0.2 ? scale : 1 };
  }

  /** 戰法前搖（PROG-2-10138）：施放方主將身上匯聚，時間與蓄力同長。沒歸類或取不到位置回 false。 */
  public playTacticWindup(group: TacticVfxGroup, faction: Faction, durSec: number): boolean {
    const world = this.getGeneralSidelineWorldPosition(faction);
    const p = world ? this.tacticFxPoint(world) : null;
    return !!p && this.tacticVfx.playWindup(group, p.x, p.y, faction === Faction.Player ? 1 : -1, p.scale, durSec);
  }

  /** 戰法命中＋餘韻（PROG-2-10138）：在受影響單位所在格播；cells 為空時改在施放者身上播。回傳實際播出的格數。 */
  public playTacticHit(group: TacticVfxGroup, faction: Faction, cells: ReadonlyArray<{ lane: number; depth: number }>): number {
    const facing = faction === Faction.Player ? 1 : -1;
    let played = 0;
    if (cells.length === 0) {
      const world = this.getGeneralSidelineWorldPosition(faction);
      const p = world ? this.tacticFxPoint(world) : null;
      return p && this.tacticVfx.playHit(group, p.x, p.y, facing, p.scale) ? 1 : 0;
    }
    for (const cell of cells) {
      const world = this.getUnitWorldPosition(cell.lane, cell.depth);
      const p = world ? this.tacticFxPoint(world) : null;
      if (p && this.tacticVfx.playHit(group, p.x, p.y, facing, p.scale)) played++;
    }
    return played;
  }

  /** 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：讓指定單位播施法動作（騎兵有 cast，缺時退回攻擊動作）；找不到回 false。 */
  public qaPlayUnitCast(unitId: string): boolean {
    return this.unitViews.has(unitId) ? this.spineUnits.playCast(unitId) : false;
  }

  /** 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：目前畫面上所有單位 id（含武將化身），唯讀。 */
  public qaViewUnitIds(): string[] {
    return Array.from(this.unitViews.keys());
  }

  public playGeneralAttackPose(faction: Faction): void {
    this.spineUnits.playCast(this.generalSpineId(faction));
    // PROG-2-9353：沒有目標位置，朝對方武將方向在自身前方播刀光；任何一方不在場就略過
    const self = this.generalViews.get(faction)?.worldNode;
    const foe = this.generalViews.get(faction === Faction.Player ? Faction.Enemy : Faction.Player)?.worldNode;
    if (self && foe) this.playAttackVfx(self, 'general', foe.worldPosition, 0.2, this.generalVfxInfo(faction));
  }

  /** 攻擊特效試作掛鉤：武將走武器模板、小兵依風格；沒就緒或開關關閉回 false，呼叫端沿用舊特效 */
  private tryAttackVfx(troopType: string, general: GeneralVfxInfo | undefined, ax: number, ay: number, tx: number, ty: number, ratio: number, isArrow: boolean): boolean {
    const style = attackStyleFor(troopType);
    const hit = troopType === 'general' && general ? this.attackVfx.playGeneral(general, ax, ay, tx, ty)
      : this.attackVfx.playTroop(style === 'generic' ? '' : style, ax, ay, tx, ty, ratio); // 槍／步／弓／盾／騎都走新特效，未知兵種退回舊特效
    if (hit && (isArrow || (troopType === 'general' && !!general && generalWeaponOf(general) === 'bow'))) this.arrowShots.shoot(ax, ay, tx, ty);
    return hit;
  }

  private generalVfxInfo(faction: Faction): GeneralVfxInfo | undefined {
    const g = this.latestState?.getGeneral(faction) as unknown as GeneralVfxInfo | undefined;
    if (!g) return undefined;
    // ?gearLook=1：我方武將身上有武器就照那件演出；沒有就維持原本的兵器
    const weapon = faction === Faction.Player ? playerShownWeapon(g.id)?.weapon : null;
    return { id: g.id, role: g.role, element: g.element, troopAptitude: g.troopAptitude, ...(weapon ? { weapon } : {}) };
  }

  /** 試作／QA：以指定武將 id 在場上兩位武將之間播一次攻擊（施法）特效，不動戰鬥狀態 */
  public previewGeneralAttackVfx(generalId: string, faction: Faction, role?: string): void {
    const self = this.generalViews.get(faction)?.worldNode;
    const foe = this.generalViews.get(faction === Faction.Player ? Faction.Enemy : Faction.Player)?.worldNode;
    if (self && foe) this.playAttackVfx(self, 'general', foe.worldPosition, 0.2, { id: generalId, role });
  }

  /**
   * PROG-2-9353：攻擊特效。近戰播刀光（走 EffectSystem.playBlock，與受擊特效同一池）；弓兵飛箭（畫面層 Sprite 池）。
   * 一次攻擊最多一個特效；演出失敗不可影響戰鬥流程。
   */
  private playAttackVfx(attackerNode: Node, troopType: string, targetPos: Vec3 | null, ratio = 0.67, general?: GeneralVfxInfo, volleys: readonly number[] = []): void {
    if (!targetPos) return;
    try {
      const vfx = attackVfxFor(troopType);
      const from = attackerNode.worldPosition;
      // 特效瞄準身體中心而不是腳底（overlayPoint 是單位站位點），否則刀光會落在單位下方的空地
      const a = this.overlayPoint(from); const ax = a?.x ?? 0; const ay = (a?.y ?? 0) + HIT_BODY_Y;
      const target = this.overlayPoint(targetPos);
      if (a && target) { this.vfxTarget.x = target.x; this.vfxTarget.y = target.y + HIT_BODY_Y; }
      // PROG-2-11072：連弩連發——首發之後每隔一小段再飛一支箭（座標先取出數字，延後執行時才不受緩衝被改影響）
      if (a && target && vfx.kind === 'arrow' && volleys.length > 0) {
        const tx = this.vfxTarget.x, ty = this.vfxTarget.y;
        for (const offsetSec of volleys) this.scheduler.schedule(offsetSec * 1000, () => this.arrowShots.shoot(ax, ay, tx, ty));
      }
      if (a && target && this.tryAttackVfx(troopType, general, ax, ay, this.vfxTarget.x, this.vfxTarget.y, ratio, vfx.kind === 'arrow')) return;
      if (vfx.kind === 'arrow') {
        if (a && target) {
          this.arrowShots.shoot(ax, ay, target.x, target.y);
          // PROG-2-9400：箭飛到才在命中點小爆一下
          this.slashShots.playShots(vfx.shots, ax, ay, target.x, target.y, ratio);
        }
        return;
      }
      // PROG-2-9367/9400：依兵種畫在畫面層（刺光、衝擊圈、月牙、塵土）；貼圖還沒載好的那一下退回原本的粒子刀光，不漏播
      if (a && target && this.slashShots.playShots(vfx.shots, ax, ay, target.x, target.y, ratio)) return;
      const pos = new Vec3(from.x + (targetPos.x - from.x) * ratio, from.y + (targetPos.y - from.y) * ratio, from.z + (targetPos.z - from.z) * ratio);
      services().effect.playBlock(vfx.effectId, pos, undefined, 0.6);
    } catch (error) { console.warn('[UnitRenderer] 攻擊特效略過', error); }
  }

  /** 暴擊命中光：金色較大星形閃光畫在畫面層；沒就緒或特效關閉就略過，不影響戰鬥流程 */
  private playCritAt(node: Node | null | undefined): void {
    if (!node) return;
    try {
      const p = this.overlayPoint(node.worldPosition);
      // 新的三層爆點（中心白熱＋外環＋火花）已涵蓋暴擊命中；舊的星芒只在爆點關閉時退回使用
      const j = getBattleJuice();
      if (p && !(j.impactRing.enabled || j.sparks.enabled || j.glow.enabled)) this.attackVfx.playCrit(p.x, p.y);
    } catch (error) { console.warn('[UnitRenderer] 暴擊特效略過', error); }
  }

  /** 武將中招（閃避不呼叫）：Spine 武將播一次受擊後退 */
  public playGeneralKnockback(faction: Faction): void {
    this.spineUnits.play(this.generalSpineId(faction), 'hit');
  }

  private generalSpineId(faction: Faction): string {
    const side = `general:${faction}`;
    if (this.spineUnits.exists(side)) return side;
    const prefix = faction === Faction.Player ? 'player-general-' : 'enemy-general-';
    for (const id of this.unitViews.keys()) if (id.startsWith(prefix) && this.spineUnits.exists(id)) return id;
    return side;
  }

  private ensureGeneralSpineId(faction: Faction): string {
    const id = this.generalSpineId(faction);
    if (this.spineUnits.exists(id)) return id;
    const general = this.latestState?.getGeneral(faction);
    const config = general && this.generalSpine(general, faction);
    const foot = this.generalSidelineFoot(faction);
    if (config && foot) this.spineUnits.sync(id, config, foot.x, foot.y, faction === Faction.Enemy ? -1 : 1, false, 0);
    return id;
  }

  public playDuelPresentation(winner: 0 | 1 | null, fallen: boolean, exchanges: readonly DuelExchange[], onExchange?: (event: DuelExchange) => void, staging?: DuelStaging): Promise<boolean> {
    this.spineUnits.setDuelStaging(staging);
    return this.spineUnits.playDuel(this.ensureGeneralSpineId(Faction.Player), this.ensureGeneralSpineId(Faction.Enemy), winner, fallen, exchanges, this.duelSidelineArena(), onExchange);
  }

  /** 單挑演出的壓暗、加速、頓格與震動出口；兩將中點用推鏡前的畫面比例座標（y 向上） */
  public duelStagePorts(): DuelStagePorts | null {
    this.ensureRoots();
    const uiRoot = this.uiRoot;
    const size = uiRoot?.getComponent(UITransform)?.contentSize;
    if (!uiRoot || !this.worldCamera || !size || !(size.width > 0) || !(size.height > 0)) return null;
    const arena = this.duelSidelineArena();
    return {
      camera: this.worldCamera as unknown as DuelStagePorts['camera'],
      overlayRoot: uiRoot,
      focus: arena ? { x: arena.x / size.width + 0.5, y: arena.y / size.height + 0.5 } : { x: 0.5, y: 0.35 },
      dim: (side) => this.spineUnits.dimDuel(side),
      setSpeed: (speed) => this.spineUnits.setDuelSpeed(speed),
      impact: (impact) => {
        const cfg = getBattleJuice();
        const stop = Math.min(cfg.hitStop.maxSec, impact.hitStopSec);
        if (cfg.hitStop.enabled && stop > 0) this.spineUnits.duelUnitIds().forEach(id => this.spineUnits.hitStop(id, stop));
        try {
          if (impact.flash) this.castJuice.playReleaseFlash(DUEL_FINAL_FLASH.sec, DUEL_FINAL_FLASH.alpha);
          if (impact.shake && cfg.cameraShake.enabled) services().effect.playHitCameraShake(impact.shake);
        } catch (error) { console.warn('[UnitRenderer] 單挑打擊特效略過', error); }
      },
    };
  }

  /**
   * 單挑站位（PROG-2-10578）：站在棋盤格內，預設棋盤正中央（data/battle-duel-arena.json）。
   * 原 PROG-2-9719 場邊站位在棋盤上移（PROG-2-10567）後落在 HUD 血條後面、也在格子外，雙方被蓋住。
   * 作法：取小數格座標，對相鄰四格世界座標雙線性內插，再投影到 UI 層。
   */
  private duelSidelineArena(): { x: number; y: number } | null {
    const lanes = GAME_CONFIG.GRID_LANES, depth = GAME_CONFIG.GRID_DEPTH;
    const g = resolveDuelArenaGridPoint(lanes, depth, this.duelArenaConfig);
    const l0 = Math.floor(g.lane), l1 = Math.min(lanes - 1, l0 + 1), d0 = Math.floor(g.depth), d1 = Math.min(depth - 1, d0 + 1);
    const fl = g.lane - l0, fd = g.depth - d0;
    const c00 = this.getUnitWorldPosition(l0, d0, 0), c10 = this.getUnitWorldPosition(l1, d0, 0);
    const c01 = this.getUnitWorldPosition(l0, d1, 0), c11 = this.getUnitWorldPosition(l1, d1, 0);
    if (!c00 || !c10 || !c01 || !c11) return null;
    const near = c00.clone().multiplyScalar(1 - fl).add(c10.clone().multiplyScalar(fl));
    const far = c01.clone().multiplyScalar(1 - fl).add(c11.clone().multiplyScalar(fl));
    const p = this.overlayPoint(near.multiplyScalar(1 - fd).add(far.multiplyScalar(fd)));
    return p ? { x: p.x, y: p.y } : null;
  }

  private duelArenaConfig: BattleDuelArenaConfig = DEFAULT_BATTLE_DUEL_ARENA;
  private loadDuelArenaConfig(): void {
    resources.load(BATTLE_DUEL_ARENA_PATH, JsonAsset, (err, asset) => {
      if (!err && asset) this.duelArenaConfig = parseBattleDuelArenaConfig(asset.json);
    });
  }

  /** 單挑演出逾時保底（PROG-2-9404）：強制收掉進行中的交鋒動畫，讓雙方回到正常跟隨 */
  public abortDuelPresentation(): void {
    this.spineUnits.abortDuel();
  }

  onDestroy(): void { this.scheduler.clear(); this.spFloats.clear(); this.attackCuePool.clear(); this.ringShells.clear(); this.raftShells.clear(); this.delays.cancelAll(); this.deployGate.cancelAll(); clearPendingTacticHit(); this.unsubVitality?.(); this.unsubVitality = null; this.spineUnits.clear(); this.releaseAllGroundShadows(); this.generalStandees.clear(); this.silhouettes.clear(); this.placeholders.destroy(); this.moveDust.destroy(); this.weatherFx.destroy(); this.attackVfx.destroy(); this.juiceFx.destroy(); this.castJuice.destroy(); this.tacticVfx.destroy(); this.arrowShots.dispose(); this.slashShots.dispose(); services().floatText?.setAvoidProvider(null); services().floatText?.setTimeScaleProvider(null); this.releaseOwnedMaterials(); }

  /** 戰場結束：釋放本類自建的共用材質（影子、陣營環、浮木、武將 toon）與網格。 */
  private releaseOwnedMaterials(): void {
    this.blobShadowMaterials.disposeAll();
    this.factionRingMaterials.forEach(mat => mat.destroy());
    this.factionRingMaterials.clear();
    this.raftMaterial?.destroy();
    this.raftMaterial = null;
    for (const mesh of [this.cubeMesh, this.discMesh, this.ringMesh]) mesh?.destroy();
  }

  /** 登記一組接地陰影：記下靜止尺寸，之後依 root 離地高度縮放（武將另外淡化）。同 key 重登會先釋放舊的。 */
  private registerGroundShadow(key: string, root: Node, shadows: Node[], ownedMaterial: Material | null): void {
    this.releaseGroundShadow(key);
    this.groundShadows.set(key, {
      root,
      shadows,
      baseScales: shadows.map(n => n.scale.clone()),
      ownedMaterial,
      lastScale: 1,
      lastAlpha: 1,
    });
  }

  /** 離場清除接地陰影登記，並銷毀武將專屬材質（節點本身隨單位 worldNode 銷毀）。 */
  private releaseGroundShadow(key: string): void {
    const rig = this.groundShadows.get(key);
    if (!rig) return;
    this.groundShadows.delete(key);
    rig.ownedMaterial?.destroy();
  }

  private releaseAllGroundShadows(): void {
    Array.from(this.groundShadows.keys()).forEach(key => this.releaseGroundShadow(key));
  }

  /** 每幀依單位離地高度（worldNode 的 y）更新接地陰影；貼地時不做任何寫入。 */
  private applyGroundShadows(): void {
    this.groundShadows.forEach((rig, key) => {
      if (!rig.root.isValid) { this.releaseGroundShadow(key); return; }
      const pose = groundShadowPose(rig.root.position.y, this.unitHeight);
      if (pose.scale === rig.lastScale && pose.alpha === rig.lastAlpha) return;
      rig.lastScale = pose.scale;
      rig.lastAlpha = pose.alpha;
      rig.shadows.forEach((node, i) => {
        if (!node.isValid) return;
        const base = rig.baseScales[i];
        node.setScale(base.x * pose.scale, base.y, base.z * pose.scale);
      });
      if (rig.ownedMaterial) rig.ownedMaterial.setProperty('mainColor', new Color(0, 0, 0, groundShadowAlphaByte(pose.alpha)));
    });
  }

  /** 腳下圓形影子材質（builtin-unlit 半透明黑）。士兵影子與通用影子共用此參數。 */
  private createBlobShadowMaterial(): Material {
    const mat = new Material();
    mat.initialize({
      effectName: 'builtin-unlit',
      technique: 1, // transparent blend
      states: { rasterizerState: { cullMode: gfx.CullMode.NONE } },
    });
    mat.setProperty('mainColor', new Color(0, 0, 0, 90));
    return mat;
  }

  private createGeneralView(faction: Faction): GeneralView {
    this.ensureRoots();

    const worldNode = new Node(`General_${faction}`);
    worldNode.layer = Layers.Enum.DEFAULT;
    this.worldRoot!.addChild(worldNode);

    const shadowNode = new Node("GeneralShadow");
    shadowNode.layer = Layers.Enum.DEFAULT;
    worldNode.addChild(shadowNode);
    shadowNode.setPosition(0, -(this.unitHeight * this.generalScaleMultiplier * 0.5) + 0.008, 0);
    shadowNode.setScale(new Vec3(0.28, 1.0, 0.22));
    const shadowMr = shadowNode.addComponent(MeshRenderer);
    shadowMr.mesh = this.discMesh ?? this.cubeMesh;
    // 武將用專屬材質，才能隨離地高度淡化（不影響共用的士兵陰影）
    const generalShadowMaterial = this.createBlobShadowMaterial();
    shadowMr.setSharedMaterial(generalShadowMaterial, 0);
    this.registerGroundShadow(`general:${faction}`, worldNode, [shadowNode], generalShadowMaterial);

    const labelNode = new Node(`GeneralLabel_${faction}`);
    labelNode.layer = this.canvasNode?.layer ?? Layers.Enum.UI_2D;
    this.uiRoot?.addChild(labelNode);
    const badge = this.buildBadge(labelNode, GENERAL_PLATE_WIDTH, GENERAL_PLATE_HEIGHT, faction);
    // 武將 HUD 標籤陣營色：玩家藍、敵軍紅
    badge.typeLabel.color = GENERAL_PLATE_SIDE[faction === Faction.Enemy ? 'enemy' : 'player'].glyph;
    const ring = this.buildVitalityRing(labelNode, GENERAL_PLATE_WIDTH);
    // 武將 HUD 單一化：生命只留名牌上的活力圈，不另疊細條（PROG-2-10080）

    const view: GeneralView = {
      worldNode,
      labelNode,
      attackLabel: badge.attackLabel,
      typeLabel: badge.typeLabel,
      hpLabel: badge.hpLabel,
      labelOpacity: badge.opacity,
      nameLabel: badge.bottomNameLabel,
      vitalityRing: ring.graphics,
      vitalityText: ring.label,
      faction,
    };

    return view;
  }

  private removeGeneralView(faction: Faction): void {
    const view = this.generalViews.get(faction);
    if (!view) return;
    this.spineUnits.remove(`general:${faction}`);
    this.silhouettes.remove(`general:${faction}`);
    this.placeholders.hide(`general:${faction}`);
    view.worldNode.destroy();
    view.labelNode.destroy();
    this.releaseGroundShadow(`general:${faction}`);
    this.generalViews.delete(faction);
  }

  /** uiRoot 底下最上層的部隊框兄弟索引；沒有回 -1（PROG-2-10155：由尾端往前找，不再逐框 getSiblingIndex）。 */
  private topUnitLabelIndex(): number {
    const hud = this.hudRoot;
    return hud && hud.isValid && hud.parent === this.uiRoot && hud.children.length > 0 ? hud.getSiblingIndex() : -1;
  }

  /**
   * 名牌優先（PROG-2-9434）：部隊集中在武將附近時，部隊頭頂資訊框會壓到武將名牌（能量環、將血量、精力條）。
   * 名牌排到最上層；與名牌重疊的部隊框往上或往下推開（取較短方向），位移平滑逼近，避免部隊走動時跳動。
   * 部隊框位置每幀由投影重設，這裡在投影後加位移，不會累積。
   */
  private avoidGeneralPlates(dt: number): void {
    const plates = this.plateRectsBuf;
    plates.length = 0;
    // 名牌只排到最上層部隊框之上；之後加進來的傷害跳字等特效仍在名牌之上
    // PROG-2-10155：getSiblingIndex 是線性搜尋，原本每個部隊框每幀各搜一次；改由 uiRoot 子節點尾端往前找第一個部隊框
    let topUnitIndex = -2; // -2＝還沒找；只有名牌存在時才找
    this.generalViews.forEach((view) => {
      const label = view.labelNode;
      if (!label.active) return;
      if (topUnitIndex === -2) topUnitIndex = this.topUnitLabelIndex();
      if (label.getSiblingIndex() < topUnitIndex) label.setSiblingIndex(topUnitIndex);
      const s = label.scale.x;
      // 名牌本體寬 186＋底板 10；左側另有能量環（見 buildVitalityRing 的位置）
      const left = (GENERAL_PLATE_WIDTH / 2 + 5 + VITALITY_RING_RADIUS + 8 + VITALITY_RING_RADIUS + 6) * s;
      const right = (GENERAL_PLATE_WIDTH + 10) / 2 * s;
      const halfH = (GENERAL_PLATE_HEIGHT + 14) / 2 * s;
      // 單排名牌底板中心在上排（GENERAL_PLATE_HEIGHT / 2 + 2，未縮放）
      plates.push({ x: label.position.x + (right - left) / 2, y: label.position.y + (GENERAL_PLATE_HEIGHT / 2 + 2) * s, halfW: (left + right) / 2, halfH });
    });
    // PROG-2-9440：部隊框彼此也錯開；剛受擊的框先擺（留原位），其他框讓開
    this.badgeClock += dt > 0 ? dt : 0;
    const entries = this.badgeEntriesBuf;
    let entryCount = 0;
    this.unitViews.forEach((view, unitId) => {
      const label = view.labelNode;
      if (!label.active) return;
      const tf = view.labelTransform ?? (view.labelTransform = label.getComponent(UITransform));
      const s = label.scale.x;
      const p = label.position;
      const hitAt = this.lastHitAt.get(unitId);
      // 物件池：不每幀 new 項目與矩形（PROG-2-10155）
      const entry = this.badgeEntryPool[entryCount] ?? (this.badgeEntryPool[entryCount] = { id: unitId, rect: { x: 0, y: 0, halfW: 0, halfH: 0 }, priority: 0 });
      entry.id = unitId;
      entry.priority = hitAt !== undefined && this.badgeClock - hitAt < BADGE_HIT_PRIORITY_SEC ? 1 : 0;
      if (tf) {
        const r = badgeRectFromExtent(p.x, p.y, s, this.badgeLocalExtent(view, tf));
        entry.rect.x = r.x; entry.rect.y = r.y; entry.rect.halfW = r.halfW; entry.rect.halfH = r.halfH;
      } else { entry.rect.x = p.x; entry.rect.y = p.y; entry.rect.halfW = 63; entry.rect.halfH = 31; }
      entries[entryCount] = entry;
      entryCount += 1;
    });
    entries.length = entryCount;
    // PROG-2-10118：武將本體優先看得清楚。部隊框先往本體腳下讓開，讓不開才降半透明；
    // 讓開後的位置再交給部隊框彼此錯開。目標值每幀重算，實際位移／透明度用平滑逼近，避免閃爍。
    // PROG-2-10155：輸入（名牌、本體、各框外框與優先序）與上一幀相同就沿用上一幀結果（BadgeAvoidSolver）。
    const bodies = this.bodyRectsBuf;
    bodies.length = 0;
    let maxShift = 0;
    this.generalViews.forEach((view) => {
      const foot = view.bodyFoot;
      if (!view.labelNode.active || !foot) return;
      bodies.push(generalBodyRect(foot.x, foot.y, foot.labelToFoot));
      maxShift = Math.max(maxShift, foot.labelToFoot * BODY_AVOID_MAX_SHIFT_RATIO);
    });
    const solved = this.badgeSolver.solve(entries, plates, bodies, maxShift);
    const bodyDy = solved.bodyDy;
    const bodyFaded = solved.bodyFaded;
    const targets = solved.targets;
    const baseOpacity = Math.round(Math.min(1, Math.max(0, this.plateFade.alpha)) * 255);
    this.unitViews.forEach((view, unitId) => {
      const label = view.labelNode;
      const current = this.plateAvoidOffsets.get(unitId) ?? 0;
      if (!label.active) {
        if (current !== 0) this.plateAvoidOffsets.delete(unitId);
        this.bodyFadeAlpha.delete(unitId);
        return;
      }
      const next = easePlateOffset(current, (bodyDy.get(unitId) ?? 0) + (targets.get(unitId) ?? 0), dt);
      if (next === 0) this.plateAvoidOffsets.delete(unitId);
      else {
        this.plateAvoidOffsets.set(unitId, next);
        const p = label.position;
        label.setPosition(p.x, p.y + next, p.z);
      }
      this.applyBodyFade(view, unitId, bodyFaded.has(unitId), baseOpacity, dt);
    });
    for (const unitId of this.plateAvoidOffsets.keys()) {
      if (!this.unitViews.has(unitId)) this.plateAvoidOffsets.delete(unitId);
    }
    for (const unitId of this.bodyFadeAlpha.keys()) {
      if (!this.unitViews.has(unitId)) this.bodyFadeAlpha.delete(unitId);
    }
    for (const unitId of this.lastHitAt.keys()) {
      if (!this.unitViews.has(unitId)) this.lastHitAt.delete(unitId);
    }
  }

  /**
   * 部隊框讓不開武將本體時的半透明（PROG-2-10118）：透明度比例平滑往目標靠，與全場名牌淡出相乘；
   * 比例回到 1 時寫回淡出基準值並移出表，之後不再碰該框的透明度。陣亡中的框由死亡流程自己控制，不介入。
   */
  private applyBodyFade(view: UnitView, unitId: string, faded: boolean, baseOpacity: number, dt: number): void {
    if (this.dyingUnits.has(unitId) || !isValid(view.labelOpacity)) { this.bodyFadeAlpha.delete(unitId); return; }
    if (this.plateHidden.has(unitId)) return;
    const current = this.bodyFadeAlpha.get(unitId) ?? 1;
    const target = faded ? BODY_FADE_ALPHA : 1;
    if (current === 1 && target === 1) return;
    const eased = dt > 0 ? current + (target - current) * Math.min(1, dt * 14) : target;
    const next = Math.abs(eased - target) < 0.02 ? target : eased;
    if (next === 1) {
      this.bodyFadeAlpha.delete(unitId);
      view.labelOpacity.opacity = baseOpacity;
      return;
    }
    this.bodyFadeAlpha.set(unitId, next);
    view.labelOpacity.opacity = Math.round(baseOpacity * next);
  }

  /** QA／測試：部隊框因武將本體而半透明的比例（1 不在表內） */
  public debugBodyFadeAlpha(): Record<string, number> {
    return Object.fromEntries(this.bodyFadeAlpha);
  }

  /**
   * 部隊框在名牌本地座標的完整外框（PROG-2-9701）：框本體＋上方血條＋狀態圖示列。
   * 9440 只算框本體，血條與「士／命」圖示會壓到上方的框。
   */
  private badgeLocalExtent(view: UnitView, tf: UITransform): LocalExtent {
    const halfW = (tf.contentSize.width + 10) / 2;
    const halfH = tf.contentSize.height / 2;
    let ext: LocalExtent = { left: -halfW, right: halfW, top: halfH, bottom: -halfH };
    const bar = view.hpBar?.node;
    if (bar?.active) ext = { ...ext, top: Math.max(ext.top, bar.position.y + UNIT_HP_BAR_H / 2) };
    return unionExtent(ext, view.statusBar?.localExtent() ?? null);
  }

  /** 受擊時記下時間並把框排到部隊框最上層（不蓋過傷害跳字等特效；PROG-2-9440） */
  private markBadgeHit(unitId: string): void {
    this.lastHitAt.set(unitId, this.badgeClock);
    const label = this.unitViews.get(unitId)?.labelNode;
    if (!label?.isValid || !this.hudRoot || label.parent !== this.hudRoot) return;
    const last = this.hudRoot.children.length - 1;
    if (label.getSiblingIndex() < last) label.setSiblingIndex(last);
    this.badgeLayers?.bringToFront(label);
  }

  /** QA／測試：部隊框目前的避讓位移 */
  public debugPlateAvoidOffsets(): Record<string, number> {
    return Object.fromEntries(this.plateAvoidOffsets);
  }

  private projectClampedGeneralLabel(view: GeneralView): Vec3 {
    this.projectWorldLabel(view.worldNode, view.labelNode, this.labelHeight + 0.28);
    const rootSize = this.uiRootTransformCache.get(this.uiRoot)?.contentSize;
    const pos = view.labelNode.position;
    const clamped = clampGeneralOverlayPosition(pos.x, pos.y, rootSize?.width, rootSize?.height);
    if (clamped.x !== pos.x || clamped.y !== pos.y) {
      view.labelNode.setPosition(clamped.x, clamped.y, pos.z);
    }
    return view.labelNode.position;
  }

  private projectWorldLabel(worldNode: Node, labelNode: Node, yOffset: number): void {
    if (!this.uiRoot || !this.worldCamera || !this.canvasNode) return;

    // 加上高度偏移後投影到螢幕空間
    const worldPos = worldNode.getWorldPosition(this.labelWorldPosBuf);
    worldPos.y += yOffset;

    // 引擎 API 同時處理 UI 相機與 Canvas 縮放；不可拿3D螢幕深度交給UI相機screenToWorld。
    this.projectToOverlay(worldPos, labelNode);
  }

  /** 帶模型的兩個外殼節點走共用池；世界節點與 Visual 仍每次新建（特效與延遲回呼握著它們的引用） */
  private readonly ringShells = new PageNodePool(() => this.newShellNode("FactionRing"), 24);
  private readonly raftShells = new PageNodePool(() => this.newShellNode("Raft"), 24);

  private newShellNode(name: string): Node {
    const node = new Node(name);
    node.layer = Layers.Enum.DEFAULT;
    node.addComponent(MeshRenderer);
    return node;
  }

  private mountUnitShell(worldNode: Node, faction: Faction): { ringNode: Node; raftNode: Node } {
    // 陣營外發光環 Faction Ring
    const ringNode = this.ringShells.acquire(worldNode);
    // 稍微高於陰影避免 z-fighting，並壓扁
    ringNode.setPosition(0, -(this.unitHeight * 0.5) + 0.02, 0);
    ringNode.setScale(new Vec3(0.85, 0.2, 0.85)); // 縮小六邊形底盤
    const ringMr = ringNode.getComponent(MeshRenderer)!;
    ringMr.mesh = this.ringMesh ?? this.cubeMesh; // 若 mesh 初始化失敗仍有備案
    ringMr.setSharedMaterial(this.getFactionRingMaterial(faction), 0);

    const raftNode = this.raftShells.acquire(worldNode);
    raftNode.setPosition(0, 0, 0);
    const raftMr = raftNode.getComponent(MeshRenderer)!;
    raftMr.mesh = this.cubeMesh ?? this.discMesh;
    raftMr.setSharedMaterial(this.getFloodRaftMaterial(), 0);
    raftNode.active = false;
    return { ringNode, raftNode };
  }

  /** 要在 worldNode.destroy() 之前呼叫 */
  private releaseUnitShell(view: { ringNode?: Node; raftNode?: Node }): void {
    if (view.ringNode) this.ringShells?.release(view.ringNode);
    if (view.raftNode) this.raftShells?.release(view.raftNode);
  }

  private createUnitView(unit: TroopUnit): UnitView {
    this.heldPushes?.delete(unit.id); // 重開一場時沒播到的逼退不可留給新部隊
    this.ensureRoots();

    const worldNode = new Node(`Unit_${unit.id}`);
    worldNode.layer = Layers.Enum.DEFAULT;
    this.worldRoot!.addChild(worldNode);
    // 第一個 playDeploy 可能要等模型下載；不能讓名牌先停在世界原點。
    const initialPosition = this.getUnitWorldPosition(unit.lane, unit.depth);
    if (initialPosition) worldNode.setWorldPosition(initialPosition);

    // 效果層：bump / recoil / charge 動畫在此子節點的 local position 播放，
    // 父節點 worldNode 的 worldPosition tween（移動）永遠不受影響。
    // 對照 Unity：就像在 Visual Object 子節點上播受擊動畫，Root 移動不中斷。
    const visualNode = new Node("Visual");
    visualNode.layer = Layers.Enum.DEFAULT;
    worldNode.addChild(visualNode);

    // 陰影（blob shadow）：不再建立於整體 WorldNode，改為掛載在每個士兵腳下或將軍腳下，以避免位置偏差
    // -- 此段移除 --

    const { ringNode, raftNode } = this.mountUnitShell(worldNode, unit.faction);

    // 合批圖層要排在徽章節點之前建立：武將名牌以「最上層部隊徽章節點」為基準往上排，才會蓋在圖層之上
    const badgeLayers = this.ensureBadgeLayers();
    const labelNode = new Node(`UnitLabel_${unit.id}`);
    labelNode.layer = this.canvasNode?.layer ?? Layers.Enum.UI_2D;
    this.ensureHudRoot()?.addChild(labelNode);
    const hudScale = hudScaleFor(this.uiRoot?.getComponent(UITransform)?.width ?? 0, this.uiRoot?.getComponent(UITransform)?.height ?? 0);
    const badge = this.buildUnitHud(labelNode, unit.type, unit.faction, badgeLayers, hudScale);
    const hpBar = new UnitHpBarSprites(labelNode, badge.bgParent);

    // 敵軍單位：HUD 上方標籤顯示紅色，不需修改 badge.hpLabel（已是豉紅）
    if (unit.faction === Faction.Enemy) {
      badge.typeLabel.color = new Color(255, 130, 130, 255);
      if (badge.bottomNameLabel) {
        badge.bottomNameLabel.color = new Color(255, 160, 160, 255);
      }
    }

    const view: UnitView = {
      faction: unit.faction,
      worldNode,
      visualNode,
      ringNode,
      raftNode,
      labelNode,
      attackLabel: badge.attackLabel,
      typeLabel: badge.typeLabel,
      hpLabel: badge.hpLabel,
      labelOpacity: badge.opacity,
      bottomNameLabel: badge.bottomNameLabel,
      hpBar,
      statusBar: new UnitStatusIconBar(labelNode, UNIT_STATUS_ICON_X, UNIT_STATUS_ICON_Y, badgeLayers ? { bg: badge.bgParent, text: badge.textParent } : null),
      statusKinds: null,
      persistKind: null,
      pendingStatusPulse: null,
      troopType: unit.type,
    };

    // 替身圖先載起來，單位第一次出現就有 Q 版圖可放（PROG-2-12123）
    void this.placeholders.preload();

    return view;
  }

  private updateUnitView(view: UnitView, unit: TroopUnit): void {
    // 出兵演出未完成：節點釘在出兵格，不跟邏輯格跳到移動後的位置（PROG-2-10674）
    const cell = this.deployGate.cellOf(unit.id) ?? { lane: unit.lane, depth: unit.depth };
    const worldPos = this.getUnitWorldPosition(cell.lane, cell.depth);
    if (worldPos && !this.movingUnits.has(unit.id) && !this.heldPushes?.has(unit.id)) {
      view.worldNode.setWorldPosition(worldPos);
    }

    // 單位本體一律是 2D（Spine 或 Q 版替身）
    view.worldNode.setScale(Vec3.ONE);
    this.applyPlayerVision(view, unit);

    const attackBonus = unit.getEffectiveAttack() - unit.attack;
    const hpBonus = unit.getEffectiveMaxHp() - unit.maxHp;
    // 主戰場UI規格書 §3.1：Buff 帶來的數值變化顯示成「35 (+10)」（PROG-2-1870）
    const isGeneral = this.isGeneralAvatarUnit(unit);
    view.attackLabel.string = statWithBonusText(unit.getEffectiveAttack(), attackBonus, isGeneral ? battleTr("battle.unit.stat.atk", "攻 ") : "");
    view.typeLabel.string = isGeneral ? battleTr("battle.unit.general_tag", "將") : troopTypeGlyph(unit.type);
    // PROG-2-9731：治療三步——血條最後才升，期間顯示治療前的血量（別處刷新也不會提早跳）
    const shownHp = this.healHolds.get(unit.id) ?? unit.currentHp;
    // 小兵 HUD 數字欄只有 62 寬，「240 (+160)」會被縮到看不清：小兵只顯示總數加一個正負號，增減量看點選面板（PROG-2-10289）
    view.hpLabel.string = isGeneral
      ? statWithBonusText(Math.max(0, shownHp), hpBonus, battleTr("battle.unit.stat.hp", "命 "))
      : compactStatText(Math.max(0, shownHp), hpBonus);
    // PROG-2-9422（Q-C1 選 A）：攻擊疊到 2 倍以上變金、4 倍以上變紅加脈動光環，敵我都適用
    const surgeTier = attackSurgeTier(unit.getEffectiveAttack(), unit.attack, this.attackSurgeConfig);
    view.attackLabel.color = surgeTier === "none" ? this.statToneColor(statBonusTone(attackBonus)) : this.attackSurgeColor(surgeTier);
    this.applyAttackSurgeGlow(view, surgeTier === "red");
    const hpTone = this.statToneColor(statBonusTone(hpBonus));
    // 閃紅進行中先記下新的底色，閃完再還原成這個顏色；不在閃紅中才直接套用
    if (view.hpFlash) view.hpFlash.base = hpTone.clone();
    else view.hpLabel.color = hpTone;
    if (isGeneral) this.flashHpLabelOnDrop(view, Math.max(0, shownHp));
    view.troopType = unit.type;
    view.labelOpacity.opacity = 255;
    if (isGeneral && unit.faction === Faction.Player) syncGeneralWeaponBadge(view.labelNode, this.latestState?.getGeneral(unit.faction)?.id, GENERAL_WEAPON_BADGE_X);
    const hpState = unitHpBarState(shownHp, unit.getEffectiveMaxHp(), unit.faction === Faction.Player);
    if (view.hpState) view.hpChip = hpChipOnChange(view.hpChip ?? null, view.hpState.ratio, hpState.ratio);
    view.hpState = hpState;
    view.hpBar.draw(hpState, view.hpChip?.lag);
    this.refreshStatusIcons(view, unit);

    // 更新下排兵種名稱（小兵顯示完整對應名稱，將軍化身只顯示武將名；「將」徽章已另外標示，不加開發用括號字）
    if (view.bottomNameLabel) {
      const avatarGeneral = this.isGeneralAvatarUnit(unit) ? this.latestState?.getGeneral(unit.faction) : undefined;
      view.bottomNameLabel.string = this.isGeneralAvatarUnit(unit)
        ? (avatarGeneral ? battleGeneralDisplayName(avatarGeneral.id, avatarGeneral.name, battleTr) : unit.name)
        : unit.name;
    }

    this.updateFloodRaft(view, unit);

    // worldNode 統一控制所有單位面向（cube placeholder 與 formation 模式皆相同）
    // formationRoot 不再負責旋轉，各 soldier 以 0° local rotation 繼承 worldNode 方向
    this.alignNodeToFactionFacing(view.worldNode, unit.faction);
    this.projectWorldLabel(view.worldNode, view.labelNode, this.unitLabelHeight);
  }

  // ── PROG-2-9731 戰場 UI 演出（名牌戰鬥淡出、毒上身、治療光）──────────────

  /** 攻擊／受擊演出開始：名牌淡出（可重入，與 endCombatPresentation 成對） */
  public beginCombatPresentation(): void { this.plateFadeAlive()?.begin(); }
  public endCombatPresentation(): void { this.plateFadeAlive()?.end(); }
  /** 佇列清空或治療要讓玩家看血條時：放掉所有淡出計數，名牌馬上開始淡回 */
  public releaseNameplateFade(): void { this.plateFadeAlive()?.releaseNow(); }
  /** 瞄準中的可選目標（單位 id 或 general:<faction>）；名牌規則見 nameplateShown */
  /** 奧義前搖凍結名單：名單內單位的骨骼動畫暫停（空陣列即解除）。只影響演出。 */
  public setUltFreezeIds(ids: readonly string[]): void {
    this.spineUnits.setFrozenIds(ids);
  }

  public setPlateFocus(ids: readonly string[]): void {
    this.plateFocus.clear();
    for (const id of ids) this.plateFocus.add(id);
  }
  /** 元件已被銷毀（Cocos 會把欄位清成 null，橋接層仍可能握著舊參照）時回 null，名牌淡出入口一律走這裡 */
  private plateFadeAlive(): NameplateCombatFade | null {
    return this.isValid && this.plateFade ? this.plateFade : null;
  }
  /** 治療事件一到先把該單位的顯示血量定在治療前，等血條那一步才放開（只記第一次，連續治療不被覆蓋） */
  public holdHealHp(unitId: string, hpBefore: number): void { if (!this.healHolds.has(unitId)) this.healHolds.set(unitId, hpBefore); }
  /** 放開血量定格；不帶 id 放開全部（演出佇列結束的保底，避免血條卡在舊值） */
  public releaseHealHp(unitId?: string): void { if (unitId === undefined) this.healHolds.clear(); else this.healHolds.delete(unitId); }
  /** QA 用：目前名牌不透明度比例（0~1） */
  public debugNameplateAlpha(): number { return this.plateFadeAlive()?.alpha ?? 1; }

  /** 每幀依名牌規則（滿血且未瞄準則隱藏）更新名牌透明度；陣亡與倒地交給死亡流程 */
  private updatePlateVisibility(): void {
    const state = this.latestState;
    const reduce = (this.reduceMotionCached ??= createTtlCache(loadReduceMotionPref, 500, Date.now))();
    this.unitViews.forEach((view, id) => {
      if (!isValid(view.labelOpacity) || this.dyingUnits.has(id)) return;
      const unit = state?.units.get(id);
      if (!unit || unit.isDead()) return;
      // 減少動態：滿血但有減益時名牌（含狀態圖示）保底顯示，避免減益完全看不到（PROG-2-11289）
      let hasDebuff = false;
      const kinds = view.statusKinds;
      if (kinds) for (let i = 0; i < kinds.length; i++) { if (STATUS_ICON_DEFS[kinds[i]].isDebuff) { hasDebuff = true; break; } }
      const keep = keepNameplateForReducedDebuff(reduce, hasDebuff) || keepNameplateForKeyStatus(kinds);
      this.setPlateShown(view.labelOpacity, id, nameplateShown(unit.currentHp, unit.maxHp, this.plateFocus.has(id), keep));
    });
    this.generalViews.forEach((view, faction) => {
      if (!isValid(view.labelOpacity)) return;
      const general = state?.getGeneral(faction);
      if (!general || general.isDead()) return;
      const key = `general:${faction}`;
      this.setPlateShown(view.labelOpacity, key, nameplateShown(general.currentHp, general.maxHp, this.plateFocus.has(key)));
    });
  }

  private setPlateShown(opacity: UIOpacity, key: string, shown: boolean): void {
    if (shown) {
      if (this.plateHidden.delete(key)) opacity.opacity = 255;
      return;
    }
    this.plateHidden.add(key);
    opacity.opacity = 0;
  }

  /** 每幀把淡出比例套到所有名牌；已陣亡淡出中的名牌與倒地隱藏（opacity 0）的主將名牌不動 */
  private applyNameplateFade(dt: number): void {
    const a = this.plateFade.step(dt);
    const faded = a < 0.999;
    if (!faded && !this.plateFadeApplied) return;
    const v = faded ? Math.round(a * 255) : 255;
    this.unitViews.forEach((view, id) => {
      if (this.dyingUnits.has(id) || !isValid(view.labelOpacity)) return;
      if (this.plateHidden.has(id)) return;
      view.labelOpacity.opacity = v;
    });
    this.generalViews.forEach((view) => {
      if (!isValid(view.labelOpacity) || view.labelOpacity.opacity === 0) return;
      view.labelOpacity.opacity = v;
    });
    this.plateFadeApplied = faded;
  }

  private glowPool(): UnitFeedbackGlowPool {
    if (!this.feedbackGlows) this.feedbackGlows = new UnitFeedbackGlowPool(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
    return this.feedbackGlows;
  }

  /** QA 用：色光累計播放次數 */
  public debugGlowPlayCount(): number { return this.feedbackGlows?.playCount ?? 0; }

  /** 高光光跡的掛點（PROG-2-11159，BattleHighlightFx 用） */
  public highlightRoot(): Node | null { return this.uiRoot ?? null; }

  public highlightFootOf(unitId: string): { x: number; y: number } | null {
    const view = this.unitViews.get(unitId);
    const foot = view ? this.unitGroundFoot(view) : null;
    return foot ? { x: foot.x, y: foot.y } : null;
  }

  /** 主將腳點：在棋盤上取部隊，否則取場邊立繪 */
  public highlightGeneralFoot(faction: Faction): { x: number; y: number } | null {
    return this.highlightFootOf(this.generalSpineId(faction)) ?? this.generalSidelineFoot(faction);
  }

  /** 毒箭上身：受擊者身上罩一團紫綠光（顏色、大小、秒數見 battle-ui-feedback.json poisonHit） */
  public playPoisonHit(unitId: string): void {
    const view = this.unitViews.get(unitId);
    if (!view) return;
    const foot = this.unitGroundFoot(view);
    if (!foot) return;
    const c = getBattleUiFeedback().poisonHit;
    this.glowPool().play(foot.x, foot.y, { fill: c.flashFillColor, edge: c.flashEdgeColor, peakAlpha: c.flashPeakAlpha, sec: c.flashSec, radiusX: c.flashRadiusX, radiusY: c.flashRadiusY, rise: c.flashRise });
  }

  /** 治療綠環（PROG-2-11720）：治療時在被治療者身上播一次 addlife 綠環，與治療光同時出現。 */
  public playHealRing(lane: number, depth: number): void {
    const worldPos = this.getUnitWorldPosition(lane, depth, 0.02);
    if (!worldPos) return;
    this.healRingPool?.play(worldPos);
  }

  /** 治療光：綠白光暈由下往上升（治療三步的第一步） */
  public playHealLight(unitId: string): void {
    const view = this.unitViews.get(unitId);
    if (!view) return;
    const foot = this.unitGroundFoot(view);
    if (!foot) return;
    const c = getBattleUiFeedback().heal;
    this.glowPool().play(foot.x, foot.y, { fill: c.lightFillColor, edge: c.lightEdgeColor, peakAlpha: c.lightPeakAlpha, sec: c.lightSec, radiusX: c.lightRadiusX, radiusY: c.lightRadiusY, rise: c.lightRise });
  }

  /** 治療綠字（第二步）；與 playValueChange 的 heal 一樣走 'heal' 類型，但不帶受擊小跳 */
  public playHealFloat(unit: TroopUnit | null, amount: number): void {
    if (!unit) return;
    const worldPos = this.getUnitWorldPosition(unit.lane, unit.depth);
    if (!worldPos) return;
    this.spawnFloatText(`+${amount}`, 'heal', worldPos, unit.id);
  }

  /** 狀態字用毒紫綠類型（毒箭上身） */
  public playPoisonFloat(lane: number, depth: number, text: string): void {
    const worldPos = this.getUnitWorldPosition(lane, depth);
    if (!worldPos) return;
    this.spawnFloatText(text, 'poison', worldPos, cellFloatAnchor(lane, depth));
  }

  /**
   * 盤點單位狀態並更新頭頂小圖示（PROG-2-9399）。
   * updateUnitView 只在狀態刷新事件時呼叫；簽名沒變不重畫。新增狀態時圖示彈出＋腳下光環。
   */
  private refreshStatusIcons(view: UnitView, unit: TroopUnit): void {
    const ctx = buildUnitStatusContext(unit, this.latestState, services().buff.getBuffs(unit.id));
    const list = computeUnitStatusIcons(unit, ctx);
    // 頭頂圖示版面：近排（世界縮放 ≥0.5）帶文字；螢幕倍率＝名牌世界縮放×設計→CSS 像素倍率（補償用）
    const worldScale = view.labelNode.getWorldScale().x;
    const { changed } = view.statusBar.apply(list, worldScale, worldScale * designToScreenScale());
    const gained = changed ? newlyGainedKinds(view.statusKinds, list.allKinds) : [];
    if (changed) {
      view.statusKinds = list.allKinds;
      // PROG-2-10253：減益持續視覺——主減益換了才重算名額與顏色濾鏡（簽名不變不重畫）
      const persist = pickPersistKind(list.allKinds);
      if (persist !== view.persistKind) {
        view.persistKind = persist;
        this.persistDirty = true;
      }
    }
    const pending = view.pendingStatusPulse;
    view.pendingStatusPulse = null;
    if (gained.length === 0 && !pending) return;

    const tones = gainedTones(gained);
    if (gained.length > 0) view.statusBar.pop(gained);
    else view.statusBar.pop(null); // 只有外部要求（吃到格子 buff）時，整排輕彈一次
    if (!view.labelNode.active) return;
    // 同時有增益與減益時各放一圈；外部要求的色別補在沒有的那一邊
    const wantBuff = tones.buff || pending === 'buff';
    const wantDebuff = tones.debuff || pending === 'debuff';
    this.playStatusHalo(view, wantBuff, wantDebuff);
  }

  private playStatusHalo(view: UnitView, buff: boolean, debuff: boolean): void {
    if (!this.uiRoot) return;
    if (!this.statusHalos) this.statusHalos = new StatusHaloPool(() => this.uiRoot, () => this.canvasNode?.layer ?? Layers.Enum.UI_2D);
    const foot = this.unitGroundFoot(view);
    if (!foot) return;
    if (buff) this.statusHalos.play(foot.x, foot.y, false);
    if (debuff) this.statusHalos.play(foot.x, foot.y, true);
  }

  /**
   * 單位踩到地形 buff 格拿到效果時呼叫（BattleUIBridge）：下一次刷新補播圖示彈出與腳下光環。
   * 若同一次刷新已因新增圖示而播過，不會重複（pending 只在沒有新增時才補播）。
   */
  public playStatusGain(unitId: string, isDebuff: boolean): void {
    const view = this.unitViews.get(unitId);
    if (!view) return;
    view.pendingStatusPulse = isDebuff ? 'debuff' : 'buff';
  }

  /** 點空格子的 buff 格說明小卡（PROG-2-10858） */
  public showTileBuffInfo(cell: { lane: number; depth: number }, lines: TileBuffInfoLines): void {
    this.tileBuffMarkers.showInfo(cell, lines);
  }

  /** 放招前傷害預覽（PROG-2-11160）：受波及單位頭上顯示預估傷害，名牌同時亮出方便對照兵力 */
  public showSkillPreview(entries: readonly SkillPreviewEntry[]): void {
    this.setPlateFocus(entries.map((entry) => entry.unitId));
    this.skillPreviewBadges.show(entries, (id) => this.unitViews.get(id)?.labelNode ?? null, (key) => services().i18n.t(key));
  }

  public hideSkillPreview(): void {
    this.setPlateFocus([]);
    this.skillPreviewBadges.hide();
  }

  public hideTileBuffInfo(): void {
    this.tileBuffMarkers.hideInfo();
  }

  /** 路上 buff 格生成的出場過場（PROG-2-10770）；標記已由 renderState 建好，這裡只播動畫 */
  public playTileBuffSpawnFx(cells: readonly TileBuffSpawnCell[]): void {
    this.tileBuffMarkers.playSpawn(cells);
  }

  /**
   * 吃到 buff 格（PROG-2-9411）：格子上的圖示飛到單位頭頂圖示列，抵達時頭頂整排彈一下、腳下亮光環。
   * 要在刷新畫面（標記被收起）之前呼叫；那格沒有標記或單位已不在畫面上時，退回原本的刷新時補播。
   */
  public playTileBuffPickup(unitId: string, lane: number, depth: number, badge: TileBuffBadge, factor: number): void {
    const view = this.unitViews.get(unitId);
    // 吃到的當下：部隊腳下播 2.5 秒大特效（跟著部隊走，依倍率分級）；與頭頂圖示飛入互不等待
    if (view) this.unitBuffPickupVfx.play(unitId, () => (isValid(view.worldNode) ? this.unitGroundFoot(view) : null), badge.kind.startsWith('attack') ? 'attack' : 'hp', badge.isDebuff, factor);
    const from = this.tileBuffMarkers.iconPositionOf({ lane, depth }, this.tileBuffFlyFrom);
    if (!view || !from || !view.labelNode.active) { this.playStatusGain(unitId, badge.isDebuff); return; }
    const target = (): Vec3 | null => {
      const label = view.labelNode;
      if (!isValid(label)) return null;
      const k = label.scale.x || 1;
      const p = label.position;
      return this.tileBuffFlyTo.set(p.x + (UNIT_STATUS_ICON_X + STATUS_ICON_SIZE / 2) * k, p.y + UNIT_STATUS_ICON_Y * k, 0);
    };
    this.tileBuffMarkers.flyPickup(from, badge, target, () => {
      if (!isValid(view.labelNode)) return;
      view.statusBar.pop(null);
      this.playStatusHalo(view, !badge.isDebuff, badge.isDebuff);
    });
  }

  /**
   * 部隊頭頂 HUD（PROG-2-10266）：[兵種圓章] 兵數 單行，無底板。沿用 BadgeBatchLayers 三層（圓章底／剪影／字），
   * 兵種剪影與圓章同在戰場圖集（battle_badge_*），數字走 BITMAP 點陣快取。攻擊值與兵種名稱不顯示
   * （節點放在停用的 Unused 下，updateUnitView 照常寫字不報錯），兵種名稱改由點選資訊面板顯示。
   */
  private buildUnitHud(rootNode: Node, troopType: TroopType, faction: Faction, layers: BadgeBatchLayers | null, scale: number): BadgeView {
    const side = faction === Faction.Enemy ? "enemy" : "player";
    rootNode.addComponent(UITransform).setContentSize(UNIT_HUD_W, UNIT_HUD_ROW_H);
    const opacity = rootNode.addComponent(UIOpacity);
    opacity.opacity = 255;
    rootNode.setScale(scale, scale, 1);
    const bgParent = layers ? layers.proxyFor(rootNode, "bg") : rootNode;
    const textParent = layers ? layers.proxyFor(rootNode, "text") : rootNode;
    const iconParent = layers ? layers.proxyFor(rootNode, "icon") : rootNode;
    const clear = new Color(0, 0, 0, 0);
    const white = new Color(245, 245, 245, 255);

    const hpLabel = this.createBadgeSegment(textParent, "HpBadge", UNIT_HUD_NUM_X, UNIT_HUD_NUM_W, UNIT_HUD_FONT + 6, clear, white, UNIT_HUD_FONT);
    hpLabel.node.parent!.setPosition(UNIT_HUD_NUM_X, 0, 0);
    hpLabel.outlineColor = UNIT_HUD_OUTLINE[side];
    hpLabel.outlineWidth = 4;
    this.shrinkToFit(hpLabel);

    const typeLabel = this.createBadgeSegment(textParent, "TypeBadge", UNIT_HUD_ICON_X, UNIT_HUD_ICON_D, UNIT_HUD_ICON_D, clear, white, 20);
    typeLabel.node.parent!.setPosition(UNIT_HUD_ICON_X, 0, 0);
    this.shrinkToFit(typeLabel);
    const iconNode = new Node("TypeIcon");
    iconNode.layer = iconParent.layer;
    iconParent.addChild(iconNode);
    const iconSize = UNIT_HUD_ICON_D * 0.8;
    iconNode.addComponent(UITransform).setContentSize(iconSize, iconSize);
    iconNode.setPosition(UNIT_HUD_ICON_X, 0, 0);
    const icon = iconNode.addComponent(Sprite);
    icon.type = Sprite.Type.SIMPLE;
    icon.sizeMode = Sprite.SizeMode.CUSTOM;
    TroopTypeBadge.attach(icon, { size: UNIT_HUD_ICON_D, discParent: bgParent, glyph: typeLabel }).setType(troopType);
    const disc = bgParent.getChildByName("TypeDisc")?.getComponent(Sprite);
    if (disc) disc.color = UNIT_HUD_DISC_TINT[side];

    // 點陣快取：打包進動態圖集，與其他徽章文字共用貼圖可合批；不用 CHAR（字元圖集是全專案共用的稀缺預算）
    for (const l of [typeLabel, hpLabel]) setCacheModeDeferred(l, Label.CacheMode.BITMAP);

    const unused = new Node("Unused");
    unused.layer = rootNode.layer;
    unused.active = false;
    rootNode.addChild(unused);
    const attackLabel = this.createBadgeSegment(unused, "AttackBadge", 0, 40, 20, clear, white, 16);
    const nameNode = new Node("NameLabel");
    nameNode.layer = rootNode.layer;
    unused.addChild(nameNode);
    nameNode.addComponent(UITransform).setContentSize(100, 20);
    const nameLabel = nameNode.addComponent(Label);
    nameLabel.string = "";
    return { rootNode, attackLabel, typeLabel, hpLabel, opacity, bottomNameLabel: nameLabel, bgParent, textParent };
  }

  /** 推進各單位的掉血殘影並重畫（PROG-2-9412）；沒有殘影的單位不動。 */
  private stepHpChips(dt: number): void {
    for (const view of this.unitViews.values()) {
      if (!view.hpChip || !view.hpState) continue;
      view.hpChip = stepHpChip(view.hpChip, view.hpState.ratio, dt);
      if (view.hpBar?.isValid) view.hpBar.draw(view.hpState, view.hpChip?.lag);
    }
  }

  /** 名牌左側精力能量環（武將壽命系統 §UI，PROG-2-1853）：底環＋精力弧＋百分比 */
  private buildVitalityRing(labelNode: Node, badgeWidth: number): { graphics: Graphics; label: Label } {
    const ringNode = new Node("VitalityRing");
    ringNode.layer = labelNode.layer;
    labelNode.addChild(ringNode);
    ringNode.setPosition(-(badgeWidth / 2 + 5 + VITALITY_RING_RADIUS + 8), GENERAL_PLATE_HEIGHT / 2 + 2, 0); // 與單排名牌同高
    ringNode.addComponent(UITransform).setContentSize(VITALITY_RING_RADIUS * 2 + 12, VITALITY_RING_RADIUS * 2 + 12);
    const graphics = ringNode.addComponent(Graphics);

    const textNode = new Node("VitalityText");
    textNode.layer = labelNode.layer;
    ringNode.addChild(textNode);
    textNode.addComponent(UITransform).setContentSize(VITALITY_RING_RADIUS * 2 - 6, 24);
    const label = textNode.addComponent(Label);
    label.fontSize = 17;
    label.lineHeight = 20;
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableOutline = true;
    label.outlineColor = BADGE_TEXT_OUTLINE;
    label.outlineWidth = 2;
    setCacheModeDeferred(label, Label.CacheMode.BITMAP);
    return { graphics, label };
  }

  private drawVitalityRing(view: GeneralView, ring: VitalityRingView): void {
    const g = view.vitalityRing;
    const [r, gr, b] = ring.color;
    // 圖集白色圓盤／圓環染色（PROG-2-battle-ui-atlas）：圖沒載到就留在 Graphics 退路
    const painted = paintVitalityRingSprites(g.node, ring.ratio, new Color(r, gr, b, 255));
    g.enabled = !painted;
    if (painted) {
      view.vitalityText.string = ring.text;
      view.vitalityText.color = ring.band === "exhausted" ? new Color(170, 170, 170, 255) : new Color(r, gr, b, 255);
      return;
    }
    g.clear();
    g.fillColor = BADGE_FILL;
    g.circle(0, 0, VITALITY_RING_RADIUS + 5);
    g.fill();
    g.lineWidth = 2.5;
    g.strokeColor = BADGE_RING;
    g.circle(0, 0, VITALITY_RING_RADIUS + 6);
    g.stroke();
    g.lineWidth = 6;
    g.strokeColor = new Color(70, 70, 70, 220);
    g.circle(0, 0, VITALITY_RING_RADIUS);
    g.stroke();
    if (ring.ratio > 0) {
      g.strokeColor = new Color(r, gr, b, 255);
      const start = Math.PI / 2;
      g.arc(0, 0, VITALITY_RING_RADIUS, start, start - ring.ratio * Math.PI * 2, false);
      g.stroke();
    }
    view.vitalityText.string = ring.text;
    view.vitalityText.color = ring.band === "exhausted" ? new Color(170, 170, 170, 255) : new Color(r, gr, b, 255);
  }

  /**
   * 部隊頭頂 HUD 專用根節點（PROG-2-10266）：永遠排在 uiRoot 最底（索引 0），之後建立的特效、跳字、武將名牌都在它之上，
   * 特效不會被 HUD 蓋住；與 uiRoot 同座標同尺寸。uiRoot 換了（重建戰場）就重建。
   */
  private hudRoot: Node | null = null;
  private ensureHudRoot(): Node | null {
    const ui = this.uiRoot;
    if (!ui) return null;
    if (!this.hudRoot || !this.hudRoot.isValid || this.hudRoot.parent !== ui) {
      const n = new Node("UnitHudRoot");
      n.layer = this.canvasNode?.layer ?? Layers.Enum.UI_2D;
      const tf = n.addComponent(UITransform);
      const uiTf = ui.getComponent(UITransform);
      if (uiTf) tf.setContentSize(uiTf.contentSize);
      ui.addChild(n);
      n.setSiblingIndex(0);
      this.hudRoot = n;
    }
    return this.hudRoot;
  }

  /** 部隊徽章合批圖層（PROG-2-9713）：uiRoot 換了（重建戰場）就重建 */
  private ensureBadgeLayers(): BadgeBatchLayers | null {
    if (!this.uiRoot) return null;
    const hud = this.ensureHudRoot();
    if (!hud) return null;
    if (!this.badgeLayers || !this.badgeLayers.isValid || this.badgeLayers.bg.parent !== hud) {
      this.badgeLayers = new BadgeBatchLayers(hud, this.canvasNode?.layer ?? Layers.Enum.UI_2D);
    }
    return this.badgeLayers;
  }

  /** 武將名牌（單排、Graphics 版）；部隊頭頂 HUD 改走 buildUnitHud（PROG-2-10266）。 */
  private buildBadge(rootNode: Node, width: number, height: number, faction: Faction): BadgeView {
    const side = GENERAL_PLATE_SIDE[faction === Faction.Enemy ? "enemy" : "player"];
    const rootTf = rootNode.addComponent(UITransform);
    rootTf.setContentSize(width, height * 2 + 10);
    const opacity = rootNode.addComponent(UIOpacity);
    opacity.opacity = 255;

    // 將 HUD 縮小 (原本尺寸偏大)
    rootNode.setScale(0.7, 0.7, 1);

    const textParent = rootNode;
    const bw = width + 10;
    // 單排名牌（武將）：沒有下排名稱，底板只包上排，位置仍以原上排為準（PROG-2-10080）
    const bh = height + 14;
    const bgCenterY = height / 2 + 2;
    {
      // 背景底板：提升頭頂資訊可讀性
      const bgNode = new Node("Bg");
      bgNode.layer = rootNode.layer;
      rootNode.addChild(bgNode);
      bgNode.setPosition(0, bgCenterY, 0);
      const bgTf = bgNode.addComponent(UITransform);
      bgTf.setContentSize(bw, bh);
      // 徽章底：圖集九宮格（底板＋外圈＋內線，都在 battle-atlas）；圖沒載到時退回 Graphics
      const plateFill = peekBattleBoxFrame(BATTLE_PLATE_FRAME);
      const plateRing = peekBattleBoxFrame(BATTLE_PLATE_RING_FRAME);
      const platePainted = !!plateFill && !!plateRing
        && paintBoxSprite(bgNode, 'PlateFill', plateFill, BADGE_FILL, bw, bh, 0, 0, true, 0)
        && paintBoxSprite(bgNode, 'PlateRing', plateRing, side.ring, bw, bh, 0, 0, true, 1)
        && paintBoxSprite(bgNode, 'PlateInner', plateRing, side.inner, bw - 8, bh - 8, 0, 0, true, 2);
      if (!platePainted) {
      const bgGraphics = bgNode.addComponent(Graphics);
      // 徽章底：深色底＋金圈外框＋內側淡金細線（PROG-2-9705）
      bgGraphics.fillColor = BADGE_FILL;
      bgGraphics.roundRect(-bw / 2, -bh / 2, bw, bh, 10);
      bgGraphics.fill();
      bgGraphics.lineWidth = 3;
      bgGraphics.strokeColor = side.ring;
      bgGraphics.roundRect(-bw / 2, -bh / 2, bw, bh, 10);
      bgGraphics.stroke();
      bgGraphics.lineWidth = 1.5;
      bgGraphics.strokeColor = side.inner;
      bgGraphics.roundRect(-bw / 2 + 4, -bh / 2 + 4, bw - 8, bh - 8, 7);
      bgGraphics.stroke();
      }
    }

    const segmentHeight = height;
    let gap = 8;
    if (width > 180) gap = 12;

    // 上排：戰力 + 兵種符號 + 生命
    const totalGap = gap * 2;
    const sideWidth = Math.floor((width - 44 - totalGap) * 0.5);
    const centerWidth = width - sideWidth * 2 - totalGap;
    const offset = (centerWidth + gap) * 0.5 + sideWidth * 0.5;
    const topRowY = segmentHeight / 2 + 2;

    const attackLabel = this.createBadgeSegment(
      textParent,
      "AttackBadge",
      -offset,
      sideWidth,
      segmentHeight,
      new Color(69, 36, 94, 0),
      new Color(109, 255, 105, 255),
      22,
    );
    // 將上排三塊徽章上移
    attackLabel.node.parent!.setPosition(-offset, topRowY, 0);
    this.shrinkToFit(attackLabel);

    const typeLabel = this.createBadgeSegment(
      textParent,
      "TypeBadge",
      0,
      centerWidth,
      segmentHeight,
      new Color(36, 38, 44, 0),
      new Color(245, 245, 245, 255),
      18,
    );
    typeLabel.node.parent!.setPosition(0, topRowY, 0);
    const discR = segmentHeight / 2 + 1;
    {
      const discNode = new Node("TypeDisc");
      discNode.layer = rootNode.layer;
      const typeSeg = typeLabel.node.parent!;
      typeSeg.insertChild(discNode, 0);
      discNode.addComponent(UITransform).setContentSize(segmentHeight + 8, segmentHeight + 8);
      // 兵種圓盤：圖集白圓（染 side.disc）＋白圓環（染 side.ring）；圖沒載到時退回 Graphics
      const discFrame = peekBattleBoxFrame(BATTLE_DISC_FRAME);
      const ringFrame = peekBattleBoxFrame(BATTLE_RING_FRAME);
      const discPainted = !!discFrame && !!ringFrame
        && paintBoxSprite(discNode, 'DiscFill', discFrame, side.disc, discR * 2, discR * 2, 0, 0, true, 0)
        && paintBoxSprite(discNode, 'DiscRing', ringFrame, side.ring, discR * 2, discR * 2, 0, 0, true, 1);
      if (!discPainted) {
      const disc = discNode.addComponent(Graphics);
      disc.fillColor = side.disc;
      disc.circle(0, 0, discR);
      disc.fill();
      disc.lineWidth = 2.5;
      disc.strokeColor = side.ring;
      disc.circle(0, 0, discR);
      disc.stroke();
      }
    }

    const hpLabel = this.createBadgeSegment(
      textParent,
      "HpBadge",
      offset,
      sideWidth,
      segmentHeight,
      new Color(44, 44, 48, 0),
      new Color(255, 104, 104, 255),
      22,
    );
    hpLabel.node.parent!.setPosition(offset, topRowY, 0);
    this.shrinkToFit(hpLabel);
    // 點陣快取（PROG-2-9713）：打包進動態圖集，徽章文字共用貼圖可合批；不用 CHAR 的原因見下方名稱標籤。
    // 必須在 SHRINK 設好之後才切：切換快取模式會立刻重排，若當下還是 NONE＋空字串，節點會被自動縮成寬 6，之後縮字就看不見
    // 兵種字只有一兩個字、徽章分段尺寸固定：也設成 SHRINK 固定外框，下面三個才能一起延後重排（PROG-2-9718）
    this.shrinkToFit(typeLabel);
    // 三個都是 SHRINK 固定外框：切快取模式的強制重排改標髒、幀末一次刷新（PROG-2-9718）
    for (const l of [attackLabel, typeLabel, hpLabel]) setCacheModeDeferred(l, Label.CacheMode.BITMAP);

    // 武將名：放在底板上方（下方是主將立繪的頭，會被蓋住）；由 updateSingleGeneralView 寫入
    const nameLabelNode = new Node("NameLabel");
    nameLabelNode.layer = rootNode.layer;
    textParent.addChild(nameLabelNode);
    nameLabelNode.setPosition(0, bgCenterY + bh / 2 + GENERAL_NAME_GAP, 0);
    const nameTf = nameLabelNode.addComponent(UITransform);
    nameTf.setContentSize(width, segmentHeight);
    const nameStrLabel = nameLabelNode.addComponent(Label);
    nameStrLabel.string = "";   // 顯式清空：Cocos Label 預設值為 "label"，避免未賦值時顯示佔位文字
    nameStrLabel.fontSize = GENERAL_NAME_FONT;
    nameStrLabel.lineHeight = segmentHeight;
    nameStrLabel.isBold = true;
    nameStrLabel.horizontalAlign = HorizontalTextAlignment.CENTER;
    nameStrLabel.verticalAlign = VerticalTextAlignment.CENTER;
    nameStrLabel.color = side.name.clone();
    nameStrLabel.enableOutline = true;
    nameStrLabel.outlineColor = UNIT_HUD_OUTLINE[faction === Faction.Enemy ? "enemy" : "player"];
    nameStrLabel.outlineWidth = BADGE_TEXT_OUTLINE_WIDTH;
    // 點陣快取（PROG-2-9713）：畫好的字打包進動態圖集，所有徽章文字共用貼圖可合批。
    // 不用 CHAR：字元圖集是全專案共用的稀缺預算（見 UIPreviewStyleBuilder 的 charAtlasGuard），預算不足會被退回且數字會畫壞。
    // 外框固定（寬 width、高 segmentHeight）：過長的名稱縮字塞進徽章；SHRINK 先設好，切快取的重排才能延後（PROG-2-9718）
    this.shrinkToFit(nameStrLabel);
    setCacheModeDeferred(nameStrLabel, Label.CacheMode.BITMAP);

    // 以擴充屬性保存引用，供 updateUnitView 快速更新
    (rootNode as any)._bottomNameLabel = nameStrLabel;

    return { rootNode, attackLabel, typeLabel, hpLabel, opacity, bottomNameLabel: nameStrLabel, bgParent: rootNode, textParent: rootNode };
  }

  private findUnitById(unitId: string): TroopUnit | null {
    return this.latestState?.units.get(unitId) ?? null;
  }

  private hasGeneralAvatarOnBoard(faction: Faction): boolean {
    const prefix = faction === Faction.Player ? "player-general-" : "enemy-general-";
    for (const unitId of this.unitViews.keys()) {
      if (unitId.startsWith(prefix)) {
        return true;
      }
    }
    return false;
  }

  /** 天生騎術表（data/riding-tiers.json 的 acquire.innate），讀一次；讀到前為 null，只看武將自己的 ridingTier。 */
  private innateRidingTiers: Record<string, number> | null = null;
  private innateRidingLoading = false;

  /** 開戰前就開始讀，讓第一次建立武將骨架時已拿到天生騎術表。 */
  private loadInnateRidingTiers(): void {
    if (this.innateRidingTiers || this.innateRidingLoading) return;
    this.innateRidingLoading = true;
    resources.load('data/riding-tiers', JsonAsset, (err, asset) => {
      if (err || !asset) return;
      const json = asset.json as { acquire?: { innate?: Record<string, number> }; tiers?: Array<{ tier?: number; deployDrop?: RiderDeployDrop }> };
      this.innateRidingTiers = json?.acquire?.innate ?? {};
      // 騎術一級的落下特效（騎兵部署）；讀不到就沒有落下特效，不影響落地本身
      this.riderDeployDrop = json?.tiers?.find(t => t.tier === 1)?.deployDrop ?? null;
    });
  }
  /** 騎術一級的落下特效設定（data/riding-tiers.json tiers[tier=1].deployDrop）；讀到前為 null。 */
  private riderDeployDrop: RiderDeployDrop | null = null;

  /** 騎乘對照表（data/mounted-list.json，spine-trial 產生）載入一次；讀到前騎乘退回舊包。 */
  private mountedListLoading = false;
  private loadMountedList(): void {
    if (this.mountedListLoading) return;
    this.mountedListLoading = true;
    resources.load('data/mounted-list', JsonAsset, (err, asset) => {
      if (!err && asset) setMountedList(asset.json);
    });
  }

  private generalSpine(general: { id: string; templateId?: string | null; ridingTier?: number }, _faction: Faction) {
    this.loadMountedList();
    this.loadInnateRidingTiers();
    const tier = resolveRidingTier(general.id, general.ridingTier ?? 0, this.innateRidingTiers);
    return generalSpineConfig(general.id, general.templateId, tier, path => this.spineUnits.hasFailed(path));
  }

  private isGeneralAvatarUnit(unit: TroopUnit): boolean {
    return isGeneralAvatarUnitId(unit.id);
  }

  private createBadgeSegment(
    rootNode: Node,
    name: string,
    x: number,
    width: number,
    height: number,
    background: Color,
    textColor: Color,
    fontSize: number,
  ): Label {
    const segmentNode = new Node(name);
    segmentNode.layer = this.canvasNode?.layer ?? Layers.Enum.UI_2D;
    rootNode.addChild(segmentNode);
    segmentNode.setPosition(new Vec3(x, 0, 0));

    const tf = segmentNode.addComponent(UITransform);
    tf.setContentSize(width, height);

    // 全透明的底板看不到，卻仍佔一次繪製（每個名牌三塊）；透明時不建立（PROG-2-9310）
    if (background.a > 0) {
      const bgNode = new Node("Background");
      bgNode.layer = segmentNode.layer;
      segmentNode.addChild(bgNode);
      const bgTf = bgNode.addComponent(UITransform);
      bgTf.setContentSize(width, height);

      const graphics = bgNode.addComponent(Graphics);
      graphics.fillColor = background;
      graphics.roundRect(-width * 0.5, -height * 0.5, width, height, 7);
      graphics.fill();
    }

    const textNode = new Node("Text");
    textNode.layer = segmentNode.layer;
    segmentNode.addChild(textNode);
    const textTf = textNode.addComponent(UITransform);
    textTf.setContentSize(width, height);

    const label = textNode.addComponent(Label);
    label.string = "";
    label.fontSize = fontSize;
    label.lineHeight = fontSize + 2;
    label.color = textColor;
    label.isBold = true;
    label.enableOutline = true;
    label.outlineColor = BADGE_TEXT_OUTLINE;
    label.outlineWidth = BADGE_TEXT_OUTLINE_WIDTH;
    label.horizontalAlign = HorizontalTextAlignment.CENTER;
    label.verticalAlign = VerticalTextAlignment.CENTER;
    // 徽章字一律點陣快取（與 HP／兵種徽章同規格），省下每個徽章各占一次繪製
    setCacheModeDeferred(label, Label.CacheMode.BITMAP);
    return label;
  }

  private resolveCombatNode(id: string | null): Node | null {
    if (!id) return null;
    // unitViews 包含一般小兵及武將化身（ID 格式："player-general-N" / "enemy-general-N"）
    return this.unitViews.get(id)?.worldNode ?? null;
  }

  private syncTileBuffViews(state: BattleState): void {
    this.tileBuffMarkers.sync(state.tileBuffs.values());
  }

  /**
   * 3D 世界點 → 螢幕 → Canvas 相機 → UnitOverlayRoot 本地座標。
   * 網頁建置下 convertToUINode 回傳以左下角為原點的座標，標籤整批偏到右上角（#2107-4／10），
   * 改走 worldToScreen + Canvas 相機 screenToWorld + convertToNodeSpaceAR；取不到 Canvas 相機才退回舊 API。
   */
  private projectToOverlay(worldPos: Vec3, target: Node): void {
    const point = typeof this.overlayPoint === 'function'
      ? this.overlayPoint(worldPos)
      : UnitRenderer.prototype.overlayPoint.call(this, worldPos);
    if (point) target.setPosition(point);
  }

  private overlayPoint(worldPos: Vec3): Vec3 | null {
    if (!this.uiRoot || !this.worldCamera) return null;
    // 每幀會被呼叫多次：Canvas／UITransform 以節點身分快取，不重複 getComponent（PROG-2-12133）
    const canvasComp = (this.canvasMemo ??= createIdentityMemo((n: Node) => n.getComponent(Canvas)))(this.canvasNode);
    const uiCamera = canvasComp?.cameraComponent;
    const rootTf = (this.uiRootTfMemo ??= createIdentityMemo((n: Node) => n.getComponent(UITransform)))(this.uiRoot);
    if (!uiCamera || !rootTf) {
      this.worldCamera.convertToUINode(worldPos, this.uiRoot, this.uiProjectionBuffer);
      return this.uiProjectionBuffer;
    }
    const screen = this.worldCamera.worldToScreen(worldPos, this.screenProjectionBuffer);
    screen.z = 0;
    uiCamera.screenToWorld(screen, this.uiProjectionBuffer);
    rootTf.convertToNodeSpaceAR(this.uiProjectionBuffer, this.uiProjectionBuffer);
    this.uiProjectionBuffer.z = 0;
    return this.uiProjectionBuffer;
  }

  /** 主將待命點的世界座標（己方底線外、中路），抬到身體高度；主將技能光效打在這裡（PROG-2-9365）。棋盤還沒建好時回傳 null。 */
  public getGeneralSidelineWorldPosition(faction: Faction): Vec3 | null {
    const shown = this.generalShownWorld.get(faction);
    if (shown) return shown.clone(); // 主將已在格上顯示：特效跟著施放者站的位置
    const ground = this.generalSidelineWorld(faction);
    if (!ground) return null;
    ground.y += this.unitHeight * 0.5;
    return ground;
  }

  /**
   * 主將在畫面上的位置，以 UI 世界座標回傳（可直接丟給任何 UI 節點的 convertToNodeSpaceAR）。
   * 敵方奧義預告圈用它對準施放的敵將；棋盤或相機還沒好時回傳 null。（PROG-2-10942）
   */
  public getGeneralUiWorldPosition(faction: Faction): Vec3 | null {
    const world = this.getGeneralSidelineWorldPosition(faction);
    const point = world ? this.overlayPoint(world) : null;
    if (!point || !this.uiRoot?.isValid) return null;
    return Vec3.transformMat4(new Vec3(), point, this.uiRoot.worldMatrix);
  }

  private generalSidelineWorld(faction: Faction): Vec3 | null {
    const lane = Math.floor(GAME_CONFIG.GRID_LANES / 2);
    const frontDepth = faction === Faction.Player ? 0 : GAME_CONFIG.GRID_DEPTH - 1;
    const innerDepth = faction === Faction.Player ? 1 : GAME_CONFIG.GRID_DEPTH - 2;
    const front = this.getUnitWorldPosition(lane, frontDepth, 0);
    const inner = this.getUnitWorldPosition(lane, innerDepth, 0);
    if (!front || !inner) return null;
    return front.clone().subtract(inner.clone().subtract(front).multiplyScalar(1.05));
  }

  /** 主將待命點位於己方底線外；定位點為地面腳底。 */
  private generalSidelineFoot(faction: Faction): { x: number; y: number } | null {
    const world = this.generalSidelineWorld(faction);
    if (!world) return null;
    const p = this.overlayPoint(world);
    return p ? { x: p.x, y: p.y } : null;
  }

  /**
   * PROG-2-9715：格上主將的腳點。第一次出現時從待命點衝到格子（GENERAL_DASH_SEC 秒、先快後慢），之後就是格子腳點。
   * 衝刺期間 moving=true，疊層會播跑步、揚塵與腳步聲，跟小兵前進同一套。
   */
  private boardGeneralFoot(unitId: string, faction: Faction, view: UnitView, dt: number): { x: number; y: number } | null {
    const ground = this.unitGroundFoot(view);
    if (!ground) return null;
    let dash = this.generalDashes.get(unitId);
    if (!dash && !this.spineUnits.exists(unitId) && !this.generalStandees.has(unitId)) {
      const from = this.generalSidelineFoot(faction);
      if (from) { dash = { from, t: 0, wait: 0 }; this.generalDashes.set(unitId, dash); }
    }
    if (!dash) return ground;
    // 素材還在載入：先停在待命點，載好才起跑，玩家才看得到衝出去；載太久（GENERAL_DASH_WAIT_SEC）就放棄衝刺直接站格
    if (!this.spineUnits.isShown(unitId) && !this.generalStandees.has(unitId)) {
      dash.wait += Math.max(0, dt);
      if (dash.wait < GENERAL_DASH_WAIT_SEC) return dash.from;
      this.generalDashes.delete(unitId);
      return ground;
    }
    dash.t += Math.max(0, dt);
    const k = Math.min(1, dash.t / GENERAL_DASH_SEC);
    if (k >= 1) { this.generalDashes.delete(unitId); return ground; }
    const e = 1 - (1 - k) * (1 - k);
    return { x: dash.from.x + (ground.x - dash.from.x) * e, y: dash.from.y + (ground.y - dash.from.y) * e };
  }

  /** 武將顯示下移量（UI 像素，每幀更新）：顯示、名牌、跳字共用同一個值；key 是單位 id 與 `general:陣營`。 */
  private readonly generalHeadroomDy = new Map<string, number>();
  /** 武將頭頂與上方資訊列下緣的關係：回要下移／縮小的量，沒被蓋住回 null。UI 圖層座標，y 向上。 */
  private generalHeadroom(footX: number, footY: number, labelToFoot: number): { dy: number; scale: number; covered: boolean } | null {
    const tf = this.uiRoot?.getComponent(UITransform);
    if (!tf) return null;
    const h = tf.contentSize.height;
    const topY = h * (1 - tf.anchorY);
    const t = GENERAL_HEADROOM_TUNING;
    const body = labelToFoot * 0.9;
    // 先看腳底 x 是否在頂部資訊列底下：是就以資訊列實際下緣為上界（位移與縮放另有資料檔設定）
    const ib = GENERAL_INFOBAR_TUNING;
    const barLimit = infoBarLimitY(footX, tf.contentSize.width * ib.halfWidthRatio, this.infoBarRects(), h * ib.marginRatio);
    const r = barLimit !== null
      ? headroomAdjust(footY, body, Math.min(barLimit, topY - h * t.topLimitRatio), h * ib.maxShiftRatio, ib.minScale)
      : headroomAdjust(footY, body, topY - h * t.topLimitRatio, h * t.maxShiftRatio, t.minScale);
    // 位移（最多半格，腳留在自己的格子）後頭部仍在資訊列底下：回報給資訊列淡出
    const covered = barLimit !== null && (footY - r.dy) + body * r.scale > barLimit + 0.5;
    return r.dy > 0 || r.scale < 1 || covered ? { ...r, covered } : null;
  }

  /** 本幀有武將頭部被資訊列蓋住（下一幀開頭用來淡出資訊列） */
  private infoBarCoveredNow = false;
  private infoBarFaded = false;

  /** 資訊列有人站在後面就淡成半透明、離開再還原；資訊列位置與內容不動。 */
  private applyInfoBarFade(dt: number): void {
    const target = this.infoBarCoveredNow ? GENERAL_INFOBAR_TUNING.fadeOpacity * 255 : 255;
    this.infoBarCoveredNow = false;
    if (!this.infoBarFaded && target >= 255) return;
    let allDone = true;
    for (const n of this.infoBarNodes) {
      if (!n.isValid) continue;
      const op = n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
      const step = Math.max(dt, 1 / 60) * 255 * 6;
      const next = op.opacity < target ? Math.min(target, op.opacity + step) : Math.max(target, op.opacity - step);
      op.opacity = next;
      if (next !== target) allDone = false;
    }
    this.infoBarFaded = !(allDone && target >= 255);
  }

  private infoBarNodes: Node[] = [];
  private infoBarNextLookup = 0;
  private readonly infoBarRectBuf: InfoBarRect[] = [];
  private readonly infoBarVec = new Vec3();

  /** 頂部資訊列（資源列與我敵軍血條）在 uiRoot 座標的矩形；找不到節點就回空陣列（不避讓）。 */
  private infoBarRects(): readonly InfoBarRect[] {
    const root = this.uiRoot;
    const canvas = this.canvasNode;
    if (!root || !canvas) return this.infoBarRectBuf;
    if (this.infoBarNodes.length === 0 || this.infoBarNodes.some((n) => !n.isValid)) {
      const now = Date.now();
      if (now < this.infoBarNextLookup) return this.infoBarRectBuf;
      this.infoBarNextLookup = now + 1000;
      const found: Node[] = [];
      const visit = (n: Node, depth: number): void => {
        if (n.name === 'BattleResourceBar' || n.name === 'PlayerFortressBar' || n.name === 'EnemyFortressBar') { found.push(n); return; }
        if (depth >= 3) return;
        for (const c of n.children) visit(c, depth + 1);
      };
      visit(canvas, 0);
      this.infoBarNodes = found;
    }
    const rects = this.infoBarRectBuf;
    rects.length = 0;
    const rootWorld = root.getWorldPosition(this.infoBarVec);
    const rx = rootWorld.x;
    const ry = rootWorld.y;
    const rs = root.getWorldScale();
    const sx = rs.x || 1;
    const sy = rs.y || 1;
    for (const n of this.infoBarNodes) {
      if (!n.activeInHierarchy) continue;
      const u = n.getComponent(UITransform);
      if (!u) continue;
      const w = n.getWorldPosition(this.infoBarVec);
      const ws = n.getWorldScale();
      const halfW = (u.contentSize.width * u.anchorX * ws.x) / sx;
      const halfH = (u.contentSize.height * u.anchorY * ws.y) / sy;
      const cx = (w.x - rx) / sx;
      const cy = (w.y - ry) / sy;
      rects.push({ left: cx - halfW, right: cx + (u.contentSize.width * (1 - u.anchorX) * ws.x) / sx, bottom: cy - halfH });
    }
    return rects;
  }

  private unitGroundFoot(view: UnitView): { x: number; y: number } | null {
    const world = view.worldNode.getWorldPosition(this.labelWorldPosBuf);
    world.y -= this.unitHeight * 0.5;
    const p = this.overlayPoint(world);
    return p ? { x: p.x, y: p.y } : null;
  }

  private projectWorldPoint(worldPos: Vec3, targetNode: Node): void {
    if (!this.uiRoot || !this.worldCamera || !this.canvasNode) return;
    // 與單位名牌同一投影 API，免除每個 Buff 每幀搜尋 Canvas 的相機子樹。
    this.projectToOverlay(worldPos, targetNode);
  }

  private bumpNodeForward(node: Node, faction: Faction, distance: number): void {
    const visual = node.getChildByName("Visual");
    if (visual) {
      // worldNode 已經依據陣營轉向，使其 local 的 +X 軸正對著前方（敵方）
      // 因此在 Visual 的 local 空間中，往前衝就是沿著正 X 軸移動
      const ws = node.worldScale;
      // 攻擊方往前撞擊 -> 撞上後停頓(Hit Stop, 頓幀) -> 彈回
      const localBump = new Vec3(distance / ws.x, 0, 0);
      Tween.stopAllByTarget(visual);
      tween(visual)
        .to(BATTLE_VISUAL_TIMING.attackBumpForwardSec, { position: localBump }, { easing: "quadIn" })
        .delay(BATTLE_VISUAL_TIMING.attackHitStopSec) // 打擊頓幀
        .to(BATTLE_VISUAL_TIMING.attackRecoverSec, { position: new Vec3() }, { easing: "quadOut" })
        .start();
    } else {
      // 將軍節點（無 Visual 子節點）：直接動世界座標
      const worldPos = node.worldPosition;
      const forward = this.getBoardForwardVector(faction) || new Vec3(0, 0, 1);
      const bumpPos = worldPos.clone().add(forward.clone().normalize().multiplyScalar(distance));
      tween(node)
        .to(BATTLE_VISUAL_TIMING.attackBumpForwardSec, { worldPosition: bumpPos }, { easing: "quadIn" })
        .delay(BATTLE_VISUAL_TIMING.attackHitStopSec) // 打擊頓幀
        .to(BATTLE_VISUAL_TIMING.attackRecoverSec, { worldPosition: worldPos.clone() }, { easing: "quadOut" })
        .start();
    }
  }

  private recoilNode(node: Node, defenderFaction: Faction): void {
    const visual = node.getChildByName("Visual");
    if (visual) {
      // worldNode 已經轉向前方 (+X為正前)
      // 受擊彈退就是在 local 空間往 -X 移動
      const ws = node.worldScale;
      // 減少動態：擊退位移歸零，但 tween 時長照走（節奏不變）
      const localRecoil = new Vec3(-hitPushPx(0.2 / ws.x, loadReduceMotionPref()), 0, 0);
      Tween.stopAllByTarget(visual);
      tween(visual)
        .delay(BATTLE_VISUAL_TIMING.recoilStartDelaySec) // 等待攻擊方撞過來才播放受擊
        .to(BATTLE_VISUAL_TIMING.recoilPushSec, { position: localRecoil }, { easing: "quadOut" }) // 擊退
        .delay(BATTLE_VISUAL_TIMING.recoilHitStopSec) // 受擊頓幀
        .to(BATTLE_VISUAL_TIMING.recoilRecoverSec, { position: new Vec3() }, { easing: "quadIn" }) // 歸位
        .start();
    } else {
      // 將軍節點（無 Visual 子節點）：直接動世界座標
      const worldPos = node.worldPosition;
      const forward = this.getBoardForwardVector(defenderFaction) || new Vec3(0, 0, 1);
      const recoilDir = forward.clone().multiplyScalar(-0.2);
      const recoilPos = worldPos.clone().add(recoilDir);
      tween(node)
        .delay(BATTLE_VISUAL_TIMING.recoilStartDelaySec)
        .to(BATTLE_VISUAL_TIMING.recoilPushSec, { worldPosition: recoilPos }, { easing: "quadOut" })
        .delay(BATTLE_VISUAL_TIMING.recoilHitStopSec)
        .to(BATTLE_VISUAL_TIMING.recoilRecoverSec, { worldPosition: worldPos.clone() }, { easing: "quadIn" })
        .start();
    }
  }

  private getShapeProfile(type: TroopType): UnitShapeProfile {
    if (type === TroopType.Cavalry) {
      return {
        bodyScale: new Vec3(0.78, 0.72, 1.35),
        accentScale: new Vec3(0.36, 0.42, 0.55),
        accentOffset: new Vec3(0, 0.28, 0.46),
        accentRotation: new Vec3(0, 0, 0),
      };
    }
    if (type === TroopType.Shield) {
      return {
        bodyScale: new Vec3(0.92, 1.02, 0.82),
        accentScale: new Vec3(0.42, 0.82, 0.18),
        accentOffset: new Vec3(0.45, 0.0, 0),
        accentRotation: new Vec3(0, 0, 0),
      };
    }
    if (type === TroopType.Archer) {
      return {
        bodyScale: new Vec3(0.72, 1.15, 0.62),
        accentScale: new Vec3(0.12, 0.85, 0.5),
        accentOffset: new Vec3(0.34, 0.05, 0),
        accentRotation: new Vec3(0, 0, 26),
      };
    }
    if (type === TroopType.Pikeman) {
      return {
        bodyScale: new Vec3(0.78, 1.08, 0.68),
        accentScale: new Vec3(0.1, 1.5, 0.1),
        accentOffset: new Vec3(0.38, 0.28, 0),
        accentRotation: new Vec3(0, 0, 20),
      };
    }
    if (type === TroopType.Engineer) {
      return {
        bodyScale: new Vec3(0.92, 0.82, 0.82),
        accentScale: new Vec3(0.48, 0.28, 0.48),
        accentOffset: new Vec3(-0.12, 0.48, 0),
        accentRotation: new Vec3(0, 0, 0),
      };
    }
    if (type === TroopType.Medic) {
      return {
        bodyScale: new Vec3(0.82, 1.0, 0.72),
        accentScale: new Vec3(0.24, 0.24, 0.24),
        accentOffset: new Vec3(0, 0.7, 0),
        accentRotation: new Vec3(0, 0, 45),
      };
    }
    if (type === TroopType.Navy) {
      return {
        bodyScale: new Vec3(1.25, 0.52, 1.1),
        accentScale: new Vec3(0.35, 0.58, 0.35),
        accentOffset: new Vec3(0, 0.34, 0),
        accentRotation: new Vec3(0, 0, 0),
      };
    }

    return {
      bodyScale: new Vec3(0.88, 0.98, 0.76),
      accentScale: new Vec3(0.2, 0.52, 0.2),
      accentOffset: new Vec3(0, 0.64, 0),
      accentRotation: new Vec3(0, 0, 0),
    };
  }

  /**
   * 夜襲視野（PROG-2-2132）：視野外的敵軍連同標籤一起不畫。
   * 世界節點用縮放隱藏，不可設 active=false：tween 會暫停，movingUnits 清不掉，回合流程要等到逾時。
   * 可見時不動縮放，由呼叫端依顯示模式設定，所以要在設完縮放之後呼叫。
   */
  private applyPlayerVision(view: UnitView, unit: TroopUnit): void {
    if (view.deployHidden) { this.applyDeployHidden(view); return; }
    const visible = !this.latestState || isUnitVisibleToPlayer(this.latestState, unit);
    view.labelNode.active = visible;
    if (!visible) view.worldNode.setScale(Vec3.ZERO);
  }

  /** 部署登場前：世界節點縮到幾乎看不見（含陣營環）、名牌關掉；不可 active=false（理由同 applyPlayerVision）。 */
  private applyDeployHidden(view: UnitView): void {
    if (view.worldNode.isValid) view.worldNode.setScale(DEPLOY_HIDDEN_SCALE);
    if (view.labelNode.isValid) view.labelNode.active = false;
  }

  private alignNodeToFactionFacing(node: Node, faction: Faction, yawOffsetDeg: number = 0): boolean {
    // 計算棋盤前方向量並只套用 Y 軸旋轉
    const forward = this.getBoardForwardVector(faction);
    if (!forward) {
      return false;
    }

    // 本專案所有 troop / hero GLB 模型的視覺正面為 local +X 方向
    // 需要求 R_y(theta) 使得 R_y(theta) * (+X_local) = forward_world
    // 即：cos(theta) = f_x, -sin(theta) = f_z  →  theta = atan2(-f_z, f_x)
    // 驗證（boardYaw=0）：
    //   player forward=(0,0,+1) → atan2(-1, 0) = -90° → local +X 指向 +Z（面向敵方 depth 增大方向）✓
    //   enemy  forward=(0,0,-1) → atan2( 1, 0) = +90° → local +X 指向 -Z（面向我方 depth 減小方向）✓
    const RAD2DEG = 180 / Math.PI;
    const yawRad = Math.atan2(-forward.z, forward.x);
    const yawDeg = yawRad * RAD2DEG + yawOffsetDeg;

    node.setRotationFromEuler(0, yawDeg, 0);
    return true;
  }

  private getBoardForwardVector(faction: Faction): Vec3 | null {
    if (!this.boardRenderer) {
      return null;
    }

    const centerLane = Math.floor(GAME_CONFIG.GRID_LANES / 2);
    const fromDepth = faction === Faction.Player ? 0 : GAME_CONFIG.GRID_DEPTH - 1;
    const toDepth = faction === Faction.Player ? 1 : GAME_CONFIG.GRID_DEPTH - 2;
    const from = this.boardRenderer.getCellWorldPosition(centerLane, fromDepth, 0);
    const to = this.boardRenderer.getCellWorldPosition(centerLane, toDepth, 0);
    const forward = to.subtract(from);
    forward.y = 0;
    if (forward.lengthSqr() <= 0.0001) {
      return null;
    }
    forward.normalize();
    return forward;
  }

  /**
   * 陣營外發光環材質。以前每個單位 new 一顆材質，材質不同就不能合批，33 個單位 33 個 draw（還被 UI 相機重畫一次）。
   * builtin-unlit 內建 USE_INSTANCING（decode-base 已含），同網格＋同材質的環走 instancing，每陣營 1 個 draw。
   * 顏色是材質層級（不是每實例屬性），所以藍／紅各一顆；外觀與舊版逐像素相同。
   */
  private getFactionRingMaterial(faction: Faction): Material {
    const cached = this.factionRingMaterials.get(faction);
    if (cached) return cached;
    const mat = new Material();
    mat.initialize({
      effectName: 'builtin-unlit',
      technique: 1, // transparent
      defines: { USE_INSTANCING: true },
      states: { rasterizerState: { cullMode: gfx.CullMode.NONE } },
    });
    // 給予透明陣營色
    mat.setProperty('mainColor', faction === Faction.Player ? new Color(80, 160, 255, 180) : new Color(255, 80, 80, 180)); // 我軍藍／敵軍紅發光
    this.factionRingMaterials.set(faction, mat);
    return mat;
  }

  private getFloodRaftMaterial(): Material {
    if (this.raftMaterial) {
      return this.raftMaterial;
    }

    const mat = new Material();
    mat.initialize({
      effectName: 'builtin-unlit',
      technique: 1,
      states: {
        rasterizerState: { cullMode: gfx.CullMode.NONE },
      },
    });
    mat.setProperty('mainColor', new Color(160, 118, 76, 235));
    this.raftMaterial = mat;
    return mat;
  }


  private ensureSceneKeyLight(): void {
    const scene = this.node.scene;
    if (!scene) {
      return;
    }

    const existing = scene.getComponentInChildren(DirectionalLight);
    if (existing) {
      const anyLight = existing as any;
      if (typeof anyLight.illuminance === 'number' && anyLight.illuminance < 30000) {
        anyLight.illuminance = 45000;
      }
      return;
    }

    const lightNode = new Node('RuntimeKeyLight');
    lightNode.layer = Layers.Enum.DEFAULT;
    scene.addChild(lightNode);
    lightNode.setRotationFromEuler(-52, -28, 0);

    const light = lightNode.addComponent(DirectionalLight) as any;
    if (light) {
      if ('illuminance' in light) {
        light.illuminance = 45000;
      }
      if ('color' in light) {
        light.color = new Color(255, 244, 228, 255);
      }
    }
  }

  private toTroopName(type: TroopType): string {
    return battleTr(troopLabelKey(type), troopFallbackName(type));
  }

  private playCavalryChargeAnimation(node: Node, targetWorldPos: Vec3): void {
    const worldPos = node.worldPosition;
    // 取得衝鋒的世界方向
    const direction = targetWorldPos.clone().subtract(worldPos);
    direction.y = 0;
    if (direction.lengthSqr() <= 0.0001) return;
    direction.normalize();

    const visual = node.getChildByName("Visual");
    if (visual) {
      const ws = node.worldScale;
      // 在 visual 的 local 空間，正前方是 +X 軸。所以衝鋒方向是正 X
      const liftLocal = new Vec3(0, 0.18 / ws.y, 0);
      const chargeLocal = new Vec3(0.5 / ws.x, 0, 0); // 取代依照方向計算，一律往 local +X 衝
      
      Tween.stopAllByTarget(visual);
      tween(visual)
        .parallel(
          tween<Node>()
            .to(BATTLE_VISUAL_TIMING.cavalryLiftSec, { position: liftLocal }, { easing: "quadOut" })
            .to(BATTLE_VISUAL_TIMING.cavalryImpactSec, { position: chargeLocal }, { easing: "quadIn" }) // 衝撞
            .delay(BATTLE_VISUAL_TIMING.cavalryHitStopSec) // 打擊頓幀
            .to(BATTLE_VISUAL_TIMING.cavalryRecoverSec, { position: new Vec3() }, { easing: "quadOut" }),
          tween<Node>()
            // 上揚：繞著 local Z 軸旋轉 (因為 local +X 是前方)
            .to(BATTLE_VISUAL_TIMING.cavalryLiftSec, { eulerAngles: new Vec3(0, 0, 18) }, { easing: "quadOut" })
            // 前傾衝刺：繞著 local Z 軸反向旋轉
            .to(BATTLE_VISUAL_TIMING.cavalryImpactSec, { eulerAngles: new Vec3(0, 0, -12) }, { easing: "quadIn" })
            .delay(BATTLE_VISUAL_TIMING.cavalryHitStopSec)
            .to(BATTLE_VISUAL_TIMING.cavalryRecoverSec, { eulerAngles: new Vec3() }, { easing: "quadOut" }),
        )
        .start();
    } else {
      // 將軍騎兵（無 Visual 子節點）：fallback 直接動世界座標
      const originalPos = worldPos.clone();
      const originalEuler = node.eulerAngles.clone();
      const liftPos = originalPos.clone().add(new Vec3(0, 0.18, 0));
      const impactPos = originalPos.clone().add(direction.clone().multiplyScalar(0.5));
      Tween.stopAllByTarget(node);
      tween(node)
        .parallel(
          tween<Node>()
            .to(BATTLE_VISUAL_TIMING.cavalryLiftSec, { worldPosition: liftPos }, { easing: "quadOut" })
            .to(BATTLE_VISUAL_TIMING.cavalryImpactSec, { worldPosition: impactPos }, { easing: "quadIn" })
            .delay(BATTLE_VISUAL_TIMING.cavalryHitStopSec)
            .to(BATTLE_VISUAL_TIMING.cavalryRecoverSec, { worldPosition: originalPos }, { easing: "quadOut" }),
          tween<Node>()
            // 將軍沒有 visual，所以旋轉比較複雜，這裡簡化處理或者保持原本的 X 軸
            .to(BATTLE_VISUAL_TIMING.cavalryLiftSec, { eulerAngles: new Vec3(originalEuler.x, originalEuler.y, originalEuler.z + 18) }, { easing: "quadOut" })
            .to(BATTLE_VISUAL_TIMING.cavalryImpactSec, { eulerAngles: new Vec3(originalEuler.x, originalEuler.y, originalEuler.z - 12) }, { easing: "quadIn" })
            .delay(BATTLE_VISUAL_TIMING.cavalryHitStopSec)
            .to(BATTLE_VISUAL_TIMING.cavalryRecoverSec, { eulerAngles: originalEuler }, { easing: "quadOut" }),
        )
        .start();
    }
  }
}
