/**
 * LegacyBloodlineBridge
 *
 * Batch 0 Step 1：統一收斂外部模組對舊 Bloodline* 檔案的直接 import 依賴。
 * 待 #3130 / #3156 / #3183 併入後，第二支 PR 將替換內部實作並移除舊 Bloodline* 檔案。
 */
export { BloodlineTacticAdapter } from '../../battle/BloodlineTacticAdapter';
export { BloodlineGraph, PEDIGREE_SLOTS, createEmptyPedigree, pedigreeSlotGeneration } from './BloodlineGraph';
export type { Pedigree, PedigreeSlot } from './BloodlineGraph';

export {
  BLOODLINE_RESONANCE_RULES_JSON,
  configureBloodlineResonanceRules,
  performBloodlineResonance,
  applyResonanceOutcomeToGeneral,
} from '../systems/BloodlineResonance';
export type {
  BloodlineResonanceRulesConfig,
  BloodlineResonanceResult,
  BloodlineResonanceLockedOutcome,
} from '../systems/BloodlineResonance';

export { applyBloodlineInfusion } from '../systems/BloodlineInfusion';
export type { SpiritCardInfusionState } from '../systems/BloodlineInfusion';

export { isBloodlineGuaranteedRound, isBloodlineMatch } from '../systems/BloodlineGuarantee';

export {
  isEmptyChildLedger,
  normalizeChildLedger,
  CHILD_FAVOR_DEFAULT,
  addChildFavor,
  addChildInteraction,
  childInteractionCountOf,
  childTalkCountOf,
  childTalkedThisYear,
  cloneChildLedger,
  childFavorOf,
  recordChildTalk,
  emptyChildLedger,
  seedChildFavor,
} from '../systems/BloodlineChildLedger';
export type { BloodlineChildLedgerState } from '../systems/BloodlineChildLedger';

export {
  isEmptyBloodlineGrowth,
  normalizeBloodlineGrowthSave,
  applyBloodlineEffectsToLedger,
  applyBloodlineStatDeltas,
  queueBloodlineGrowthEvents,
  resolvePendingBloodlineEvent,
} from '../systems/BloodlineGrowthSettlement';
export type { BloodlineGrowthSave, PendingBloodlineEvent } from '../systems/BloodlineGrowthSettlement';

export { BloodlineEpithetService } from '../systems/BloodlineEpithetService';
export type { BloodlineEpithetDef } from '../systems/BloodlineEpithetService';

export { BEAST_ARCHETYPE_LABELS, beastForGeneral } from '../systems/BloodlineBeast';
export { bloodlineCurveBetween, sampleCubicBezier } from '../systems/BloodlineCurve';
export type { CurvePoint } from '../systems/BloodlineCurve';

export {
  patInfant,
  patsLeft,
  isInfant,
  infantPatReplyLine,
  infantAnecdoteLine,
} from '../systems/BloodlineInfantCare';
export type { InfantCareState } from '../systems/BloodlineInfantCare';

export {
  checkNextStage,
  normalizeUltimateState,
  ULTIMATE_MAX_STAGE,
} from '../systems/BloodlineTransmissionUltimate';
export type {
  UltimateAwakenReason,
  UltimateProgressInput,
  UltimateState,
} from '../systems/BloodlineTransmissionUltimate';

export {
  GIFT_STAT_KEYS,
  oathKinOfParents,
  rollOathGift,
  oathGiftLine,
} from '../systems/BloodlineOathGift';
export type { GiftStage, OathGift } from '../systems/BloodlineOathGift';

export { bloodlineBirthLines } from '../systems/BloodlineBirthLines';
export {
  bloodlineSilverCost,
  emptyBloodlineEventState,
  loadBloodlineY3Y5Events,
} from '../systems/BloodlineY3Y5Events';
export type { BloodlineEventState, BloodlineEventTable } from '../systems/BloodlineY3Y5Events';
