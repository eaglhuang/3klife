// @spec-source → 學府精力消耗失敗率分段模型與教官同格協同規格書.md (doc_spec_1133) §5；學府支援卡與教官池規格書.md (doc_spec_1264) §6.3、§7（PROG-2-11258）
/**
 * AcademyCoursePlacement — 每回合教官站位、同格協同與彩圈訓練（純邏輯，不依賴 cc）。
 *
 * 畫面端的唯一入口：站位與加成在 AcademyCourseStation，收益公式在 AcademyTrainingEngine，
 * 這裡只組合兩者，所以卡片上的預覽值就是按下去的結算值。
 */
import { stationAcademyCourses } from './AcademyCourseStation';
import { previewAcademyTrain } from './AcademyTrainingEngine';
import { ACADEMY_INJURY_ENERGY, injuryRiskLevelOf, injuryTriggerChancePct, type AcademyInjuryRiskLevel } from './AcademyInjury';
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';

export type AcademyStat = AcademyStatKey;
export type AcademyMentorRarity = 'R' | 'SR' | 'SSR';

export interface IAcademyCourseMentor {
    id: string;
    /** 來源：教官武將（缺省＝teacher）或師門支援卡（support，PROG-2-11386） */
    source?: 'teacher' | 'support';
    /** 支援卡的 cardId（source 為 support 時；此時 id 同為 cardId） */
    cardId?: string;
    name: string;
    /** 目前好感 0～100（本回合訓練前） */
    bond: number;
    /** 站在自己的專長課 */
    isSpecialty: boolean;
    /** 彩圈：好感達門檻且在專長課 */
    rainbow: boolean;
    rarity: AcademyMentorRarity;
    /** 這位教官貢獻的加成（百分點，含彩圈） */
    bonusPct: number;
    /** 訓練這一課時這位教官增加的好感（未受 100 上限截斷前） */
    bondGain: number;
}

export interface IAcademyCourseCard {
    stat: AcademyStat;
    mentors: IAcademyCourseMentor[];
    /** 訓練成功時實際加到屬性的點數（已受屬性上限約束） */
    gainPreview: number;
    /** 本課教官總加成（百分點，0 = 無加成，85 = ×1.85） */
    bonusPct: number;
    /** 失敗率（百分比 0～100，整數） */
    failRatePct: number;
    rainbow: boolean;
    rainbowCount: number;
    /** 同格協同加成（百分點，已含在 bonusPct） */
    synergyPct: number;
    /** 練習當下受傷風險等級；受傷依精力開關關閉時不帶此欄 */
    injuryRisk?: AcademyInjuryRiskLevel;
}

export interface IAcademyTrainBondChange {
    id: string;
    before: number;
    after: number;
    /** 這次訓練讓好感首次達到彩圈門檻 */
    unlockedRainbow: boolean;
}

export interface IAcademyTrainFx {
    turn: number;
    stat: AcademyStat;
    gain: number;
    rainbow: boolean;
    rainbowCount: number;
    mentorIds: string[];
    failed: boolean;
    /** 體力不濟受挫（潁川：智力成長減半），此時 gain 低於預覽值 */
    setback: boolean;
    bonusPct: number;
    bondChanges: IAcademyTrainBondChange[];
    /** 觸發「重大共鳴」打斷點 */
    resonance: boolean;
    /** 頓悟：觸發時帶額外增益與台詞序號（畫面挑句用）；未觸發或沒開頓悟缺值 */
    breakthrough?: { extraGain: number; lineIndex: number };
    /** 學年挑戰課程成長加成被截掉：aptitude＝適性總倍率封頂、stat＝屬性上限；未截斷或旗標關閉時不帶此欄 */
    challengeCapped?: 'aptitude' | 'stat';
}

/** 本回合五個屬性課程卡（順序同 ACADEMY_STAT_KEYS）；同一快照永遠得到同一結果 */
export function getAcademyCourseCards(state: Readonly<AcademyStateSnapshot>): IAcademyCourseCard[] {
    const stations = stationAcademyCourses(state);
    // 受傷風險：與引擎擲骰同一個函式（練習前精力＝目前精力）；開關關閉時不帶欄位
    const injuryRisk = ACADEMY_INJURY_ENERGY.enabled ? injuryRiskLevelOf(injuryTriggerChancePct(state.energy, state.mood)) : undefined;
    return ACADEMY_STAT_KEYS.map((stat) => {
        const station = stations[stat];
        const preview = previewAcademyTrain(state, stat, station.bonusPct);
        return {
            stat,
            mentors: station.mentors,
            gainPreview: preview.gain,
            bonusPct: station.bonusPct,
            failRatePct: Math.round(preview.failRate * 100),
            rainbow: station.rainbowCount > 0,
            rainbowCount: station.rainbowCount,
            synergyPct: station.synergyPct,
            ...(injuryRisk !== undefined ? { injuryRisk } : {}),
        };
    });
}

/** 上一次行動的訓練演出資料；上一動作是休息或尚未訓練回 null */
export function getAcademyLastTrainFx(state: Readonly<AcademyStateSnapshot>): IAcademyTrainFx | null {
    return state.lastTrainFx ?? null;
}
