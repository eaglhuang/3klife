// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §13.1～13.5（PROG-2-10464，provisional）
/**
 * SpiritBeastRoster — 命紋靈獸輪換、初陣揚名觸發與三段覺醒代碼的純邏輯（不依賴 cc）
 *
 * 規則要點：
 * - 第 1 世（incarnation ≤ 1）固定本命靈獸，不抽。
 * - 之後每世在開蒙禮完成時抽一次；權重：本命 30、其餘 14；兩位傳承師的因子色對應原型各 +10；
 *   圖鑑未收集的原型權重 ×1.5；金色因子不指定原型，不加權。
 * - 亂數以 deriveUnit（存檔種子＋「武將#世」＋儀式季用途）衍生，同輸入同結果，存讀檔不重抽。
 *   「同一世不可再換」由呼叫端保存結果達成，本模組不重抽。
 * - 初陣揚名：一世一次；需已完成儀式、該場首次發動傳承本事；本事來源優先傳承因子／名將天賦弱化版，
 *   無則以家學奧義代替；仍無則不觸發。加成只加一次、不進共鳴率。
 * - 三段覺醒：beastStage 缺值或非法值一律視為 1。
 * - provisional：權重與初陣揚名加成數值見 spirit-beast-roster.json，待戰場專家確認。
 * - 純邏輯不輸出文字，只輸出代碼；玩家可見字串走 i18n key。
 */
import rosterConfigRaw from '../../../resources/data/spirit-beast-roster.json';
import { deriveUnit, pickWeighted } from '../mission/MissionRng';

export type BeastStage = 1 | 2 | 3;
export type DebutSource = 'factor' | 'homeSecret' | 'none';

export interface SpiritBeastRosterConfig {
    provisional: boolean;
    beasts: string[];
    rotation: {
        native: number;
        other: number;
        teacherColor: number;
        unseenMul: number;
        firstIncarnationNative: boolean;
    };
    colorToBeast: Record<string, string>;
    debut: { atkMul: number; durationSec: number };
}

export interface BeastRollInput {
    generalId: string;
    /** 第幾世（1 起算） */
    incarnation: number;
    saveSeed: number;
    /** 儀式季，用於區分同一世內不同用途的亂數 */
    ritualSeason: number;
    /** 依武將五維最高屬性對應的本命原型 */
    nativeBeast: string;
    /** 兩位傳承師的因子色（金色或未知色會被忽略） */
    teacherColors: readonly string[];
    /** 圖鑑已收集的原型 */
    collectedBeasts: readonly string[];
}

export interface DebutInput {
    ritualDone: boolean;
    debutDone: boolean;
    /** 該場是否為首次發動傳承本事 */
    lifeSkillUsedThisBattle: boolean;
    source: DebutSource;
}

export interface DebutResult {
    trigger: boolean;
    atkMul: number;
    durationSec: number;
}

export function loadSpiritBeastRosterConfig(raw: unknown): SpiritBeastRosterConfig {
    const o = raw as Partial<SpiritBeastRosterConfig> | null;
    if (!o || !Array.isArray(o.beasts) || !o.rotation || !o.colorToBeast || !o.debut) {
        throw new Error('spirit-beast-roster: 欄位缺漏');
    }
    if (o.beasts.length !== 6 || new Set(o.beasts).size !== 6) {
        throw new Error('spirit-beast-roster: beasts 必須為 6 個不重複原型');
    }
    const r = o.rotation;
    const nums: Array<[string, unknown]> = [
        ['rotation.native', r.native], ['rotation.other', r.other], ['rotation.teacherColor', r.teacherColor],
        ['rotation.unseenMul', r.unseenMul], ['debut.atkMul', o.debut.atkMul], ['debut.durationSec', o.debut.durationSec],
    ];
    for (const [name, v] of nums) {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
            throw new Error(`spirit-beast-roster: ${name} 缺漏或非數字`);
        }
    }
    if (typeof r.firstIncarnationNative !== 'boolean') {
        throw new Error('spirit-beast-roster: rotation.firstIncarnationNative 缺漏');
    }
    for (const [color, beast] of Object.entries(o.colorToBeast)) {
        if (!o.beasts.includes(beast)) {
            throw new Error(`spirit-beast-roster: colorToBeast.${color} 指向未知原型 ${beast}`);
        }
    }
    return o as SpiritBeastRosterConfig;
}

const ROSTER_CONFIG_DEFAULT = (): SpiritBeastRosterConfig => loadSpiritBeastRosterConfig(rosterConfigRaw);

/** 各原型權重（未歸一化）；第 1 世且 firstIncarnationNative 時呼叫端應直接取本命，不會走到這裡 */
export function beastWeights(input: BeastRollInput, config: SpiritBeastRosterConfig = ROSTER_CONFIG_DEFAULT()): Map<string, number> {
    const { rotation, colorToBeast, beasts } = config;
    if (!beasts.includes(input.nativeBeast)) {
        throw new Error(`spirit-beast-roster: 未知本命原型 ${input.nativeBeast}`);
    }
    const weights = new Map<string, number>();
    for (const beast of beasts) {
        let w = beast === input.nativeBeast ? rotation.native : rotation.other;
        for (const color of input.teacherColors) {
            if (colorToBeast[color] === beast) w += rotation.teacherColor;
        }
        if (!input.collectedBeasts.includes(beast)) w *= rotation.unseenMul;
        weights.set(beast, w);
    }
    return weights;
}

/** 開蒙禮完成時抽定本世靈獸（同輸入同結果） */
export function rollSpiritBeast(input: BeastRollInput, config: SpiritBeastRosterConfig = ROSTER_CONFIG_DEFAULT()): string {
    if (input.incarnation <= 1 && config.rotation.firstIncarnationNative) {
        return input.nativeBeast;
    }
    const weights = beastWeights(input, config);
    const u = deriveUnit(input.saveSeed, `${input.generalId}#${input.incarnation}`, `spirit-beast:${input.ritualSeason}`);
    return pickWeighted(config.beasts, (b) => weights.get(b) ?? 0, u);
}

/** 初陣揚名：一世一次，需儀式完成、首次發動傳承本事，且有可用來源 */
export function resolveDebutTrigger(input: DebutInput, config: SpiritBeastRosterConfig = ROSTER_CONFIG_DEFAULT()): DebutResult {
    const trigger = input.ritualDone
        && !input.debutDone
        && input.lifeSkillUsedThisBattle
        && input.source !== 'none';
    return {
        trigger,
        atkMul: trigger ? config.debut.atkMul : 1,
        durationSec: trigger ? config.debut.durationSec : 0,
    };
}

/** 三段覺醒：缺值或非法值視為 1（舊檔相容） */
export function normalizeBeastStage(raw: unknown): BeastStage {
    return raw === 2 || raw === 3 ? raw : 1;
}
