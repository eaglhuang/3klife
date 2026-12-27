// @spec-source → 學府精力消耗失敗率分段模型與教官同格協同規格書.md (doc_spec_1133) §5；學府支援卡與教官池規格書.md (doc_spec_1264) §6.3、§7（PROG-2-11258）
/**
 * AcademyCourseStation — 教官站到哪一課、給多少加成、訓練後好感（純邏輯，不依賴 cc、不依賴引擎）。
 *
 * - 站位只由「入學種子 + 回合 + 教官 id」決定，不消耗引擎亂數、不落盤：SL 重讀與存讀檔結果相同，舊存檔直接適用。
 * - 單位教官加成 = 稀有度基值 ×（專長課 100% / 其他 offSpecialtyPct，現定 0：只剩人數協同與羈絆）×（1 + 好感比例 × bondScalePct）。
 * - 同格協同：每多一位 +synergyPctPerExtraMentor。
 * - 彩圈（友情訓練）：好感達同門特訓門檻且在自己專長課，另乘一個倍率區。
 * - 玩家帶入的教官不足 residentFillTo 位時，由書院駐院名師補位（只參與站位，好感另存 courseResidentBonds）。
 *
 * Unity 對照：像一個只吃資料表的靜態計算器，引擎與畫面共用，保證預覽與結算同一套。
 */
import placementJson from '../../../../resources/data/academy-course-placement.json';
import mentorTrainingJson from '../../../../resources/data/academy-mentor-training-config.json';
import { hmacSha256Hex } from '../../../shared/foundation/Sha256';
import { DEFAULT_SUPPORT_RULES, supportEffectValue, supportTrainPct } from '../../../shared/support/SupportRules';
import type { IAcademyCourseMentor, AcademyMentorRarity } from './AcademyCoursePlacement';
import { ACADEMY_HOUSE_LEARNING_CONFIG } from './AcademyHouseLearning';
import { AcademyRng } from './AcademyDeterministicRng';
import { bondRingTrainPct } from './AcademyBondRingTraining';
import { isSameSchoolReady, SAME_SCHOOL_BONUS_PCT } from './AcademySameSchoolTraining';
import { ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, AcademyId, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';

export interface AcademyMentorTrainingConfig {
    schemaVersion: 1;
    presence: { burstRatePct: number };
    train: { bondGain: number; specialtyBondMultiplier: number };
    resonance: { bondMin: number; bonusPct: number };
    /** 師門支援卡站課設定（PROG-2-11386）：同堂羈絆基值、席數、一堂上限、focus→得意課 */
    support: { sameClassBond: number; seats: number; perCourseMax: number; specialtyByFocus: Record<string, AcademyStatKey>; friendshipEnabled: boolean };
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
        support: normalizeSupportStationConfig(r.support),
    };
}

function normalizeSupportStationConfig(raw: unknown): AcademyMentorTrainingConfig['support'] {
    const s = (raw ?? {}) as Record<string, unknown>;
    const map = s.specialtyByFocus as Record<string, unknown> | undefined;
    if (!map || typeof map !== 'object') configFail('support.specialtyByFocus', '必須是物件');
    const specialtyByFocus: Record<string, AcademyStatKey> = {};
    for (const focus of Object.keys(map as object)) {
        const stat = (map as Record<string, unknown>)[focus];
        if (!isStat(stat)) configFail(`support.specialtyByFocus.${focus}`, `必須是 ${ACADEMY_STAT_KEYS.join('／')} 其中之一`);
        specialtyByFocus[focus] = stat as AcademyStatKey;
    }
    return {
        sameClassBond: configNum(s.sameClassBond, 'support.sameClassBond', 0, 100),
        seats: configNum(s.seats, 'support.seats', 1, 10),
        perCourseMax: configNum(s.perCourseMax, 'support.perCourseMax', 1, 10),
        specialtyByFocus,
        // 支援卡友情訓練（PROG-2-12504）：缺值視為關閉，舊設定行為不變
        friendshipEnabled: s.friendshipEnabled === true,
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
    /** 雲遊名師（客串）：站課訓練加成乘 guestMultPct/100（PROG-2-12573）；缺省視為非客串 */
    guest?: boolean;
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
    /** 任何一課亮過彩圈後，之後幾回合五課都不再亮（0 = 不限；PROG-2-11441，讓整局彩圈次數落在 6～10 次） */
    rainbowGlobalCooldownTurns: number;
    firstRainbowResonance: boolean;
    /** 整局彩圈次數上限；達到後不再亮（PROG-2-11600，規格 6～10 次；建議值待 PM 校準） */
    rainbowMaxPerRun: number;
    /** 保底：第幾回合之前（不含）至少要亮 1 次；到了前一回合還沒亮過，專長課強制亮（0 = 不保底；建議值待 PM 校準） */
    rainbowGuaranteeBeforeTurn: number;
    /** 保底視窗長度（回合）：只在 beforeTurn 之前的最後幾回合強制，訓練失敗那回合不算亮，下一回合仍會補強制（建議值待 PM 校準） */
    rainbowGuaranteeWindowTurns: number;
    /** 整局下限：進入最後 rainbowFloorLastTurns 回合時，累計仍少於此次數就強制補亮（0 = 不補；建議值待 PM 校準） */
    rainbowMinPerRun: number;
    rainbowFloorLastTurns: number;
    /** 雲遊名師（guest: true）站課訓練加成倍率，百分比整數；缺值視為 100（不變）（PROG-2-12573，provisional） */
    guestMultPct?: number;
    specialtyByGeneralId: Record<string, string>;
    residentFillTo: number;
    /** 駐院名師的起始好感（未寫入 courseResidentBonds 前的預設）；讓每一課一開始就有可亮彩圈的教官（PROG-2-11441） */
    residentInitialBond: number;
    /** true：先補齊五維都有得意教官（缺哪課補哪課），再補到 residentFillTo */
    residentCoverAllStats: boolean;
    /** 開學前幾回合（含）駐院名師必到場且站自己的得意課（新生導覽）；0 = 不啟用（PROG-2-11441） */
    residentEarlyAttendTurns: number;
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
    /** 雲遊名師（客串）旗標，只有駐院名師且資料標 guest 時才有（PROG-2-12573） */
    guest?: boolean;
    /** 來源：教官武將（缺省）或師門支援卡（PROG-2-11386） */
    source?: 'teacher' | 'support';
    cardId?: string;
    /** 支援卡等級與傳承（只有 support 有；B3 起 limitBreak 才影響等級上限） */
    level?: number;
    limitBreak?: number;
    /** 支援卡的卡面倍率（support-cards 的 mult） */
    mult?: number;
}

/** 支援卡站課快照（gimmickStatePayload.supportCards[i]）；欄位缺值時用安全預設 */
interface RawSupportSlot {
    cardId?: unknown;
    name?: unknown;
    bond?: unknown;
    focus?: unknown;
    rarity?: unknown;
    mult?: unknown;
    level?: unknown;
    limitBreak?: unknown;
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

/** 師門支援卡快照：只收有 cardId 的，依 support.seats 截斷；舊存檔沒有此欄位回空陣列 */
function rawSupportsOf(state: Readonly<AcademyStateSnapshot>): RawSupportSlot[] {
    const list = (state.gimmickStatePayload as { supportCards?: unknown }).supportCards;
    if (!Array.isArray(list)) return [];
    return (list as RawSupportSlot[]).filter((s) => !!s && typeof s.cardId === 'string').slice(0, ACADEMY_MENTOR_TRAINING.support.seats);
}

function clampLevel(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

/** 支援卡 focus → 得意課；對應表在 academy-mentor-training-config.json support.specialtyByFocus，未知 focus 退回 int */
function specialtyOfFocus(focus: unknown): AcademyStatKey {
    const stat = typeof focus === 'string' ? ACADEMY_MENTOR_TRAINING.support.specialtyByFocus[focus] : undefined;
    return isStat(stat) ? stat : 'int';
}

/**
 * 本屆參與站位的人：玩家帶入的教官（不足 residentFillTo 時補駐院名師）＋師門支援卡（另占 support.seats 席，不占教官槽）。
 * 沒有任何教官與支援卡的快照回空陣列；舊存檔沒有 supportCards 時結果與改版前相同。
 */
export function academyCourseRoster(state: Readonly<AcademyStateSnapshot>): AcademyStationedRoster[] {
    const raw = rawMentorsOf(state);
    const supports = rawSupportsOf(state);
    if (raw.length === 0 && supports.length === 0) return [];
    const roster: AcademyStationedRoster[] = raw.map((m) => {
        const id = m.generalId as string;
        const listed = ACADEMY_COURSE_CONFIG.specialtyByGeneralId[id];
        const specialty = isStat(m.specialty) ? m.specialty : isStat(listed) ? listed : CATEGORY_SPECIALTY[String(m.category)] ?? 'int';
        return { id, name: typeof m.name === 'string' ? m.name : id, bond: clampBond(m.bond), specialty, rarity: academyMentorRarityOf(m.rarity), resident: false };
    });
    // 舊存檔（駐院名師上線前存的、進行到一半）沒有 courseResidentBonds：不補駐院名師，進度與站位維持原樣。
    // 新局由 createAcademySnapshot 寫入空的 courseResidentBonds，第 1 回合缺值也視為新局。
    const legacyMidRun = state.courseResidentBonds === undefined && state.currentTurn > 1;
    if (raw.length > 0 && !legacyMidRun && state.academyId === AcademyId.YINGCHUAN) {
        const cfg = ACADEMY_COURSE_CONFIG;
        const addResident = (def: AcademyResidentMentorDef): void => {
            roster.push({
                id: def.id, name: def.name, bond: clampBond(state.courseResidentBonds?.[def.id] ?? cfg.residentInitialBond),
                specialty: def.specialty, rarity: def.rarity, resident: true,
                ...(def.guest === true ? { guest: true } : {}),
            });
        };
        const taken = (def: AcademyResidentMentorDef): boolean => roster.some((m) => m.id === def.baseId || m.name.indexOf(def.name) >= 0);
        if (cfg.residentCoverAllStats) {
            // 五維都要有得意教官，彩圈才五維都出得來：缺哪一課，補該課第一位尚未在場的駐院名師
            for (const key of ACADEMY_STAT_KEYS) {
                if (roster.some((m) => m.specialty === key)) continue;
                const def = cfg.residents.find((r) => r.specialty === key && !taken(r));
                if (def) addResident(def);
            }
        }
        for (const def of cfg.residents) {
            if (roster.length >= cfg.residentFillTo) break;
            if (taken(def)) continue;
            addResident(def);
        }
    }
    for (const s of supports) {
        roster.push({
            id: s.cardId as string,
            name: typeof s.name === 'string' ? s.name : (s.cardId as string),
            bond: clampBond(s.bond),
            specialty: specialtyOfFocus(s.focus),
            rarity: academyMentorRarityOf(s.rarity),
            resident: false,
            source: 'support',
            cardId: s.cardId as string,
            level: clampLevel(s.level),
            limitBreak: typeof s.limitBreak === 'number' && Number.isFinite(s.limitBreak) ? Math.max(0, Math.floor(s.limitBreak)) : 0,
            mult: typeof s.mult === 'number' && Number.isFinite(s.mult) && s.mult > 0 ? s.mult : 1,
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
function courseBiasPickPct(): number {
    return ACADEMY_HOUSE_LEARNING_CONFIG.courseBiasPickPct;
}

function rollStation(state: Readonly<AcademyStateSnapshot>, mentor: AcademyStationedRoster): AcademyStatKey | null {
    if (mentor.resident && state.currentTurn <= ACADEMY_COURSE_CONFIG.residentEarlyAttendTurns) return mentor.specialty;
    const rng = academyTurnRng(state, `station|${mentor.id}`);
    if (rng.chance(ACADEMY_COURSE_CONFIG.absentPct, 100, 'course-absent')) return null;
    if (rng.chance(ACADEMY_MENTOR_TRAINING.presence.burstRatePct, 100, 'course-specialty')) return mentor.specialty;
    const bias = state.courseBiasStat;
    // 課程偏向：非專長出席時有一定機率改上偏向課（專長課已先走上面的專長判定，不受影響）
    if (bias && bias !== mentor.specialty && rng.chance(courseBiasPickPct(), 100, 'course-bias')) return bias;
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
    if (last !== undefined && state.currentTurn - last <= ACADEMY_COURSE_CONFIG.rainbowCooldownTurns) return true;
    const globalCooldown = ACADEMY_COURSE_CONFIG.rainbowGlobalCooldownTurns;
    if (globalCooldown <= 0) return false;
    return ACADEMY_STAT_KEYS.some((key) => {
        const turn = state.rainbowLastTurn?.[key];
        return turn !== undefined && state.currentTurn - turn <= globalCooldown;
    });
}

/** 本局已亮過幾次彩圈（舊存檔缺值視為 0） */
export function rainbowTotalOf(state: Readonly<AcademyStateSnapshot>): number {
    return state.rainbowTotalCount ?? 0;
}

/** 保底（保底那一堂不會訓練失敗，否則「強制出現」會被失敗吃掉）：(1) 還沒亮過彩圈、且在 beforeTurn 之前最後 windowTurns 回合內；(2) 最後幾回合累計仍少於下限。專長課略過好感與冷卻也亮 */
export function rainbowGuaranteed(state: Readonly<AcademyStateSnapshot>): boolean {
    const cfg = ACADEMY_COURSE_CONFIG;
    const total = rainbowTotalOf(state);
    const before = cfg.rainbowGuaranteeBeforeTurn;
    const neverLit = total === 0 && !(state.rainbowLastTurn && Object.keys(state.rainbowLastTurn).length > 0);
    if (before > 0 && neverLit && state.currentTurn >= before - cfg.rainbowGuaranteeWindowTurns && state.currentTurn < before) return true;
    // 整局下限：最後幾回合累計還沒到下限，補亮（收尾補課，不讓整局少於 rainbowMinPerRun 次）
    return cfg.rainbowMinPerRun > 0 && total < cfg.rainbowMinPerRun
        && state.currentTurn > ACADEMY_TOTAL_TURNS - cfg.rainbowFloorLastTurns;
}

/** 一格的總加成百分點：訓練加成（封頂）加協同，再乘彩圈（封頂） */
export function academyStationBonusPct(boost: number, rainbowSum: number, synergyPct: number): number {
    const cfg = ACADEMY_COURSE_CONFIG;
    const base = 100 + Math.min(cfg.trainBoostCapPct, boost) + synergyPct;
    return Math.floor((base * (100 + Math.min(cfg.rainbowCapPct, rainbowSum))) / 100) - 100;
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
    const support = ACADEMY_MENTOR_TRAINING.support;
    const rainbowCapped = rainbowTotalOf(state) >= cfg.rainbowMaxPerRun;
    for (const mentor of academyCourseRoster(state)) {
        const stat = rollStation(state, mentor);
        if (!stat) continue;
        // 一堂同堂上限（規格 §7.1）：超出的人這回合視同沒到場
        if (out[stat].mentors.length >= support.perCourseMax) continue;
        const isSpecialty = stat === mentor.specialty;
        if (mentor.source === 'support') {
            // 支援卡（規格 §6.3、§7.2）：基值＝卡的 trainBoost 實際值，不乘好感係數
            const card = { rarity: mentor.rarity, mult: mentor.mult ?? 1 };
            const trainPart = Math.floor((supportTrainPct(card, mentor.level ?? 1, DEFAULT_SUPPORT_RULES) * (isSpecialty ? 100 : cfg.offSpecialtyPct)) / 100);
            const bondPct = supportEffectValue(DEFAULT_SUPPORT_RULES, 'bondGain', card, mentor.level ?? 1);
            // 友情訓練（PROG-2-12504）：羈絆達同門門檻、站在得意課，與教官同一套冷卻／上限／保底規則
            const friendship = support.friendshipEnabled && isSpecialty && state.resonanceLockTurns === 0 && !rainbowCapped
                && (rainbowGuaranteed(state) || (isSameSchoolReady(mentor.bond) && !rainbowCooling(state, stat)));
            const friendPart = friendship ? SAME_SCHOOL_BONUS_PCT - 100 : 0;
            const ringPart = bondRingTrainPct(mentor.bond, friendship);
            boost[stat] += trainPart + ringPart;
            rainbowSum[stat] += friendPart;
            if (friendship) out[stat].rainbowCount += 1;
            out[stat].mentors.push({
                id: mentor.id, source: 'support', cardId: mentor.cardId, name: mentor.name, bond: mentor.bond, isSpecialty, rainbow: friendship, rarity: mentor.rarity,
                bonusPct: trainPart + ringPart + friendPart,
                bondGain: Math.floor(support.sameClassBond * (1 + bondPct / 100)),
            });
            continue;
        }
        const rainbow = isSpecialty && state.resonanceLockTurns === 0 && !rainbowCapped
            && (rainbowGuaranteed(state) || (isSameSchoolReady(mentor.bond) && !rainbowCooling(state, stat)));
        const bondFactor = 100 + Math.floor((mentor.bond * cfg.bondScalePct) / ACADEMY_BOND_MAX);
        const baseTrainPart = Math.floor((cfg.trainBoostPctByRarity[mentor.rarity] * (isSpecialty ? 100 : cfg.offSpecialtyPct) * bondFactor) / 10000);
        // 雲遊名師（客串）收益乘 guestMultPct/100，無條件捨去；非客串 ×100 不變
        const trainPart = mentor.guest ? Math.floor((baseTrainPart * (cfg.guestMultPct ?? 100)) / 100) : baseTrainPart;
        const rainbowPart = rainbow ? SAME_SCHOOL_BONUS_PCT - 100 : 0;
        const ringPart = bondRingTrainPct(mentor.bond, rainbow);
        boost[stat] += trainPart + ringPart;
        rainbowSum[stat] += rainbowPart;
        if (rainbow) out[stat].rainbowCount += 1;
        out[stat].mentors.push({
            id: mentor.id, name: mentor.name, bond: mentor.bond, isSpecialty, rainbow, rarity: mentor.rarity,
            bonusPct: trainPart + ringPart + rainbowPart,
            bondGain: train.bondGain * (isSpecialty ? train.specialtyBondMultiplier : 1),
        });
    }
    for (const key of ACADEMY_STAT_KEYS) {
        const station = out[key];
        station.synergyPct = Math.min(cfg.synergyCapPct, Math.max(0, station.mentors.length - 1) * cfg.synergyPctPerExtraMentor);
        station.bonusPct = academyStationBonusPct(boost[key], rainbowSum[key], station.synergyPct);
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
    const supports = rawSupportsOf(state);
    return mentors.map((mentor) => {
        const after = Math.min(ACADEMY_BOND_MAX, mentor.bond + mentor.bondGain);
        if (mentor.source === 'support') {
            const card = supports.find((s) => s.cardId === mentor.id);
            if (card) card.bond = after;
            const unlocked = ACADEMY_MENTOR_TRAINING.support.friendshipEnabled && !isSameSchoolReady(mentor.bond) && isSameSchoolReady(after);
            return { id: mentor.id, before: mentor.bond, after, unlockedRainbow: unlocked };
        }
        const slot = slots.find((m) => m.generalId === mentor.id);
        if (slot) slot.bond = after;
        else state.courseResidentBonds = { ...state.courseResidentBonds, [mentor.id]: after };
        return { id: mentor.id, before: mentor.bond, after, unlockedRainbow: !isSameSchoolReady(mentor.bond) && isSameSchoolReady(after) };
    });
}
