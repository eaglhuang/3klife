/**
 * AcademyOutingEncounter — 學府外出時遇到其他武將（相遇）的判定（純邏輯，不依賴 cc）。
 *
 * - 數值與文案 key 全在 assets/resources/data/academy-outing-encounter.json，這裡只讀取。
 * - 相遇機率 = 基礎 + 地點加成 + 季節加成 + 心情加成（每 10 點心情 moodPctPerTen），夾在 minPct～maxPct。
 * - 候選武將由呼叫端傳入（教官池／同學名冊）；本模組不新增武將、不讀武將資料。
 * - 亂數走 deriveRngSeed(根種子鍵, 固定標籤, 回合)，同存檔同回合重播必得同一結果（防 SL）。
 * - 相遇後好感增量依地點範圍抽出，夾在 favor.min～favor.max；好感達 bondCandidateAt 時回傳結緣候選旗標。
 *   旗標只是提示，是否真的開啟結緣由結緣系統決定。
 * - 不改外出的結算（心情、精力仍由 AcademyOutingRecuperate 處理），也不接畫面。
 */
import encounterJson from '../../../../resources/data/academy-outing-encounter.json';
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { AcademyRng } from './AcademyDeterministicRng';
import { outingSeasonOf } from './AcademyOutingEventPick';

export interface AcademyOutingEncounterPlaceRule {
    readonly placeKey: string;
    readonly chanceBonusPct: number;
    readonly favorGain: { readonly min: number; readonly max: number };
    readonly titleKey: string;
    readonly lineKeys: readonly string[];
}

export interface AcademyOutingEncounterRulesFile {
    readonly schemaVersion: number;
    readonly maxEncountersPerOuting: number;
    readonly chance: {
        readonly basePct: number;
        readonly minPct: number;
        readonly maxPct: number;
        readonly moodPctPerTen: number;
        readonly seasonPct: Readonly<Record<string, number>>;
    };
    readonly favor: { readonly min: number; readonly max: number; readonly bondCandidateAt: number };
    readonly places: Readonly<Record<string, AcademyOutingEncounterPlaceRule>>;
}

/** 相遇數值與文案 key，來自 academy-outing-encounter.json。 */
export const ACADEMY_OUTING_ENCOUNTER_RULES = encounterJson as unknown as AcademyOutingEncounterRulesFile;

export interface AcademyOutingEncounterInput {
    /** 根種子鍵（學府的 inheritSeedHex，舊存檔退回字串） */
    readonly rootKey: string;
    /** 出遊發生的回合（種子因子） */
    readonly turn: number;
    /** 季序（0 起算，與 seasonIndexOf 一致） */
    readonly seasonIndex: number;
    /** 地點 id（market／teahouse／hill／garden）；其他地點不產生相遇 */
    readonly placeId: string;
    /** 出遊當下的心情 */
    readonly mood: number;
    /** 與候選武將目前的好感（候選由呼叫端選，這裡只拿來算增量後的結果） */
    readonly currentFavor: number;
    /** 候選武將 id（教官池／同學名冊）；空陣列則不相遇 */
    readonly candidateIds: readonly string[];
}

export interface AcademyOutingEncounterResult {
    readonly encountered: boolean;
    readonly generalId: string | null;
    readonly titleKey: string | null;
    readonly lineKey: string | null;
    /** 本次好感增量（未相遇為 0） */
    readonly favorDelta: number;
    /** 增量後好感（夾限後；未相遇時等於 currentFavor） */
    readonly newFavor: number;
    /** 是否為結緣候選（相遇且增量後好感達 bondCandidateAt） */
    readonly bondCandidate: boolean;
    /** 本次計算出的相遇機率（百分比，已夾限） */
    readonly chancePct: number;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** 相遇機率（百分比）：基礎 + 地點 + 季節 + 心情，夾在 minPct～maxPct。地點不在表內回傳 0。 */
export function encounterChancePct(placeId: string, seasonIndex: number, mood: number): number {
    const rules = ACADEMY_OUTING_ENCOUNTER_RULES;
    const place = Object.prototype.hasOwnProperty.call(rules.places, placeId) ? rules.places[placeId] : undefined;
    if (!place) return 0;
    const season = outingSeasonOf(seasonIndex);
    const seasonBonus = rules.chance.seasonPct[season] ?? 0;
    const moodBonus = Math.floor(Math.max(0, mood) / 10) * rules.chance.moodPctPerTen;
    const raw = rules.chance.basePct + place.chanceBonusPct + seasonBonus + moodBonus;
    return clamp(raw, rules.chance.minPct, rules.chance.maxPct);
}

/**
 * 依地點、季、心情與好感，確定性地判定這次外出是否遇到其他武將。
 * 純函式：不修改傳入的任何物件。
 */
export function rollAcademyOutingEncounter(input: AcademyOutingEncounterInput): AcademyOutingEncounterResult {
    const rules = ACADEMY_OUTING_ENCOUNTER_RULES;
    const chancePct = encounterChancePct(input.placeId, input.seasonIndex, input.mood);
    const noEncounter: AcademyOutingEncounterResult = {
        encountered: false,
        generalId: null,
        titleKey: null,
        lineKey: null,
        favorDelta: 0,
        newFavor: input.currentFavor,
        bondCandidate: false,
        chancePct,
    };
    const place = Object.prototype.hasOwnProperty.call(rules.places, input.placeId) ? rules.places[input.placeId] : undefined;
    if (!place || input.candidateIds.length === 0 || rules.maxEncountersPerOuting <= 0) {
        return noEncounter;
    }

    const rng = new AcademyRng(deriveRngSeed(input.rootKey, 'academy-outing-encounter', input.turn));
    const roll = rng.nextInt(100, 'encounter-roll');
    if (roll >= chancePct) {
        return noEncounter;
    }

    const generalId = input.candidateIds[rng.nextInt(input.candidateIds.length, 'encounter-pick')];
    const span = place.favorGain.max - place.favorGain.min + 1;
    const favorDelta = place.favorGain.min + rng.nextInt(span, 'encounter-favor');
    const lineKey = place.lineKeys[rng.nextInt(place.lineKeys.length, 'encounter-line')];
    const newFavor = clamp(input.currentFavor + favorDelta, rules.favor.min, rules.favor.max);

    return {
        encountered: true,
        generalId,
        titleKey: place.titleKey,
        lineKey,
        favorDelta,
        newFavor,
        bondCandidate: newFavor >= rules.favor.bondCandidateAt,
        chancePct,
    };
}
