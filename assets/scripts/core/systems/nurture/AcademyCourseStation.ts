// @spec-source → 學府精力消耗失敗率分段模型與教官同格協同規格書.md (doc_spec_1133) §5；學府支援卡與教官池規格書.md (doc_spec_1264) §6.3、§7（PROG-2-11258）
/**
 * AcademyCourseStation — 教官站到哪一課、給多少加成、訓練後好感（純邏輯，不依賴 cc、不依賴引擎）。
 *
 * - 站位只由「入學種子 + 回合 + 教官 id」決定，不消耗引擎亂數、不落盤：SL 重讀與存讀檔結果相同，舊存檔直接適用。
 * - 單位教官加成 = 稀有度基值 ×（專長課 100% / 其他 50%）×（1 + 好感比例 × bondScalePct）。
 * - 同格協同：每多一位 +synergyPctPerExtraMentor。
 * - 彩圈（友情訓練）：好感達同門特訓門檻且在自己專長課，另乘一個倍率區。
 * - 玩家帶入的教官不足 residentFillTo 位時，由書院駐院名師補位（只參與站位，好感另存 courseResidentBonds）。
 *
 * Unity 對照：像一個只吃資料表的靜態計算器，引擎與畫面共用，保證預覽與結算同一套。
 */
import placementJson from '../../../../resources/data/academy-course-placement.json';
import mentorTrainingJson from '../../../../resources/data/academy-mentor-training-config.json';
import { hmacSha256Hex } from '../../../shared/foundation/Sha256';
import type { IAcademyCourseMentor, AcademyMentorRarity } from './AcademyCoursePlacement';
import { AcademyRng } from './AcademyDeterministicRng';
import { isSameSchoolReady, SAME_SCHOOL_BONUS_PCT } from './AcademySameSchoolTraining';
import { ACADEMY_STAT_KEYS, AcademyId, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';

export interface AcademyMentorTrainingConfig {
    schemaVersion: 1;
    presence: { burstRatePct: number };
    train: { bondGain: number; specialtyBondMultiplier: number };
    resonance: { bondMin: number; bonusPct: number };
}

function configFail(path: string, why: string): never {
    throw new Error(`academy-mentor-training-config: ${path} ${why}`);
}

function configNum(v: unknown, path: string, min: number, max: number): number {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) configFail(path, `必須是 ${min}～${max} 的數字，收到 ${String(v)}`);
    return v as number;
}

/** 教官站位與師承共鳴設定；缺欄位或型別錯誤一律 fail-fast（丟錯） */
export function normalizeAcademyMentorTrainingConfig(raw: unknown): AcademyMentorTrainingConfig {
    const r = raw as Record<string, Record<string, unknown>>;
    if ((raw as { schemaVersion?: unknown }).schemaVersion !== 1) configFail('schemaVersion', '必須是 1');
    return {
        schemaVersion: 1,
        presence: { burstRatePct: configNum(r.presence?.burstRatePct, 'presence.burstRatePct', 0, 100) },
        train: {
            bondGain: configNum(r.train?.bondGain, 'train.bondGain', 0, 100),
            specialtyBondMultiplier: configNum(r.train?.specialtyBondMultiplier, 'train.specialtyBondMultiplier', 1, 10),
        },
        resonance: {
            bondMin: configNum(r.resonance?.bondMin, 'resonance.bondMin', 0, 100),
            bonusPct: configNum(r.resonance?.bonusPct, 'resonance.bonusPct', 100, 1000),
        },
    };
}

/** 教官站專長課機率／好感／共鳴數值（academy-mentor-training-config.json，PROG-2-10496） */
export const ACADEMY_MENTOR_TRAINING = normalizeAcademyMentorTrainingConfig(mentorTrainingJson);

export interface AcademyResidentMentorDef {
    id: string;
    baseId: string;
    name: string;
    specialty: AcademyStatKey;
    rarity: AcademyMentorRarity;
}

interface AcademyCoursePlacementConfig {
    absentPct: number;
    trainBoostPctByRarity: Record<AcademyMentorRarity, number>;
    offSpecialtyPct: number;
    bondScalePct: number;
    trainBoostCapPct: number;
    synergyPctPerExtraMentor: number;
    synergyCapPct: number;
    rainbowCapPct: number;
    /** 同一課程站亮過彩圈後，之後幾回合不再亮（0 = 不冷卻；PROG-2-11320） */
    rainbowCooldownTurns: number;
    firstRainbowResonance: boolean;
    specialtyByGeneralId: Record<string, string>;
    residentFillTo: number;
    residents: AcademyResidentMentorDef[];
}

export const ACADEMY_COURSE_CONFIG = placementJson as unknown as AcademyCoursePlacementConfig;

export const ACADEMY_BOND_MAX = 100;

/** 沒有指定專長時，依策論系別推定（沿用潁川同氣相求的對應） */
const CATEGORY_SPECIALTY: Record<string, AcademyStatKey> = { SKY: 'int', EARTH: 'pol', PEOPLE: 'pol' };

export interface AcademyStationedRoster {
    id: string;
    name: string;
    bond: number;
    specialty: AcademyStatKey;
    rarity: AcademyMentorRarity;
    resident: boolean;
}

interface RawMentorSlot {
    generalId?: unknown;
    name?: unknown;
    bond?: unknown;
    category?: unknown;
    specialty?: unknown;
    rarity?: unknown;
}

function isStat(value: unknown): value is AcademyStatKey {
    return ACADEMY_STAT_KEYS.indexOf(value as AcademyStatKey) >= 0;
}

/** 稀有度字串 → 站位用稀有度；不認得的一律 R */
export function academyMentorRarityOf(value: unknown): AcademyMentorRarity {
    return value === 'SSR' || value === 'SR' ? value : 'R';
}

function clampBond(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(ACADEMY_BOND_MAX, Math.floor(value))) : 0;
}

function rawMentorsOf(state: Readonly<AcademyStateSnapshot>): RawMentorSlot[] {
    const list = (state.gimmickStatePayload as { mentors?: unknown }).mentors;
    return Array.isArray(list) ? (list as RawMentorSlot[]).filter((m) => !!m && typeof m.generalId === 'string') : [];
}

/** 本屆參與站位的教官：玩家帶入者 + 不足時的駐院名師；沒有帶任何教官的快照回空陣列 */
export function academyCourseRoster(state: Readonly<AcademyStateSnapshot>): AcademyStationedRoster[] {
    const raw = rawMentorsOf(state);
    if (raw.length === 0) return [];
    const roster: AcademyStationedRoster[] = raw.map((m) => {
        const id = m.generalId as string;
        const listed = ACADEMY_COURSE_CONFIG.specialtyByGeneralId[id];
        const specialty = isStat(m.specialty) ? m.specialty : isStat(listed) ? listed : CATEGORY_SPECIALTY[String(m.category)] ?? 'int';
        return { id, name: typeof m.name === 'string' ? m.name : id, bond: clampBond(m.bond), specialty, rarity: academyMentorRarityOf(m.rarity), resident: false };
    });
    if (state.academyId !== AcademyId.YINGCHUAN) return roster;
    for (const def of ACADEMY_COURSE_CONFIG.residents) {
        if (roster.length >= ACADEMY_COURSE_CONFIG.residentFillTo) break;
        if (roster.some((m) => m.id === def.baseId || m.name.indexOf(def.name) >= 0)) continue;
        roster.push({
            id: def.id, name: def.name, bond: clampBond(state.courseResidentBonds?.[def.id]),
            specialty: def.specialty, rarity: def.rarity, resident: true,
        });
    }
    return roster;
}

/** 本回合專用亂數：與引擎種子鏈分開，所以同一回合重讀多少次都一樣 */
export function academyTurnRng(state: Readonly<AcademyStateSnapshot>, label: string): AcademyRng {
    const key = state.inheritSeedHex ?? `${state.clanUuid}|${state.childId}|${state.academyId}`;
    return new AcademyRng(hmacSha256Hex(`course|${state.currentTurn}|${label}`, key));
}

/** 這位教官本回合站哪一課；缺席回 null */
function rollStation(state: Readonly<AcademyStateSnapshot>, mentor: AcademyStationedRoster): AcademyStatKey | null {
    const rng = academyTurnRng(state, `station|${mentor.id}`);
    if (rng.chance(ACADEMY_COURSE_CONFIG.absentPct, 100, 'course-absent')) return null;
    if (rng.chance(ACADEMY_MENTOR_TRAINING.presence.burstRatePct, 100, 'course-specialty')) return mentor.specialty;
    const others = ACADEMY_STAT_KEYS.filter((k) => k !== mentor.specialty);
    return others[rng.nextInt(others.length, 'course-other')];
}

export interface AcademyCourseStation {
    mentors: IAcademyCourseMentor[];
    /** 教官總加成（百分點）：(1 + 修業加成 + 同格協同) × (1 + 彩圈) − 1 */
    bonusPct: number;
    synergyPct: number;
    rainbowCount: number;
}

/** 課程站是否還在彩圈冷卻期（剛亮過彩圈，冷卻回合內不再亮） */
function rainbowCooling(state: Readonly<AcademyStateSnapshot>, stat: AcademyStatKey): boolean {
    const last = state.rainbowLastTurn?.[stat];
    return last !== undefined && state.currentTurn - last <= ACADEMY_COURSE_CONFIG.rainbowCooldownTurns;
}

/** 五課的站位與加成。惡意中斷鎖定期間不亮彩圈 */
export function stationAcademyCourses(state: Readonly<AcademyStateSnapshot>): Record<AcademyStatKey, AcademyCourseStation> {
    const cfg = ACADEMY_COURSE_CONFIG;
    const train = ACADEMY_MENTOR_TRAINING.train;
    const out = {} as Record<AcademyStatKey, AcademyCourseStation>;
    const boost: Record<string, number> = {};
    const rainbowSum: Record<string, number> = {};
    for (const key of ACADEMY_STAT_KEYS) {
        out[key] = { mentors: [], bonusPct: 0, synergyPct: 0, rainbowCount: 0 };
        boost[key] = 0;
        rainbowSum[key] = 0;
    }
    for (const mentor of academyCourseRoster(state)) {
        const stat = rollStation(state, mentor);
        if (!stat) continue;
        const isSpecialty = stat === mentor.specialty;
        const rainbow = isSpecialty && state.resonanceLockTurns === 0 && isSameSchoolReady(mentor.bond) && !rainbowCooling(state, stat);
        const bondFactor = 100 + Math.floor((mentor.bond * cfg.bondScalePct) / ACADEMY_BOND_MAX);
        const trainPart = Math.floor((cfg.trainBoostPctByRarity[mentor.rarity] * (isSpecialty ? 100 : cfg.offSpecialtyPct) * bondFactor) / 10000);
        const rainbowPart = rainbow ? SAME_SCHOOL_BONUS_PCT - 100 : 0;
        boost[stat] += trainPart;
        rainbowSum[stat] += rainbowPart;
        if (rainbow) out[stat].rainbowCount += 1;
        out[stat].mentors.push({
            id: mentor.id, name: mentor.name, bond: mentor.bond, isSpecialty, rainbow, rarity: mentor.rarity,
            bonusPct: trainPart + rainbowPart,
            bondGain: train.bondGain * (isSpecialty ? train.specialtyBondMultiplier : 1),
        });
    }
    for (const key of ACADEMY_STAT_KEYS) {
        const station = out[key];
        station.synergyPct = Math.min(cfg.synergyCapPct, Math.max(0, station.mentors.length - 1) * cfg.synergyPctPerExtraMentor);
        const base = 100 + Math.min(cfg.trainBoostCapPct, boost[key]) + station.synergyPct;
        station.bonusPct = Math.floor((base * (100 + Math.min(cfg.rainbowCapPct, rainbowSum[key]))) / 100) - 100;
    }
    return out;
}

export interface AcademyBondApplied {
    id: string;
    before: number;
    after: number;
    unlockedRainbow: boolean;
}

/** 訓練後同格教官好感上升（改寫傳入的快照） */
export function applyAcademyCourseBonds(state: AcademyStateSnapshot, mentors: readonly IAcademyCourseMentor[]): AcademyBondApplied[] {
    const slots = rawMentorsOf(state);
    return mentors.map((mentor) => {
        const after = Math.min(ACADEMY_BOND_MAX, mentor.bond + mentor.bondGain);
        const slot = slots.find((m) => m.generalId === mentor.id);
        if (slot) slot.bond = after;
        else state.courseResidentBonds = { ...state.courseResidentBonds, [mentor.id]: after };
        return { id: mentor.id, before: mentor.bond, after, unlockedRainbow: !isSameSchoolReady(mentor.bond) && isSameSchoolReady(after) };
    });
}
