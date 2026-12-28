// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileTypes — 學府手機版選課頁與上課演出之間的共用介面（不依賴 cc）。
 *
 * 規則與數值沿用引擎結果，這裡只描述畫面要用的資料。
 * 「蓄勢爆發」是對玩家的名稱，引擎內仍叫 rainbow。
 */

/** 總旗標：預設開；關閉時直式也走原本的 AcademySessionPage 版面 */
export const ACADEMY_MOBILE_UI_ON = true;

export type AcademyStatKey = 'str' | 'int' | 'lea' | 'pol' | 'cha';

/** 一位陪練在這堂課的貢獻；amount 是整數，已照比例分好 */
export interface LessonMentorShare {
    id: string;
    name: string;
    /** 是否符合蓄勢爆發（引擎的 rainbow） */
    burst: boolean;
    amount: number;
}

/** 主要能力的實際增加量拆解：base + 各陪練 amount 的總和必等於 total */
export interface LessonGainSplit {
    stat: AcademyStatKey;
    total: number;
    base: number;
    mentors: LessonMentorShare[];
}

/** 上課演出的輸入：一律在引擎結算之後才建立，演出不影響結果 */
export interface LessonSceneInput {
    studentId: string;
    /** 本人立繪用的 id（有 portraitKey 用它）；沒給＝studentId */
    studentArtId?: string;
    studentName: string;
    /** 學員性別（缺＝男）；沒圖時決定剪影髮型 */
    studentGender?: string | null;
    /** 學員年齡（缺或 ≥15＝teen）；決定 child／teen 圖與剪影 */
    studentAge?: number | null;
    stat: AcademyStatKey;
    /** 已查好語系的課程標題 */
    title: string;
    /** 頂牌文字「課名 Lv・場地」（已查語系）；沒給就用 title */
    plaque?: string;
    failed: boolean;
    /** 本次增益裡教官帶來的點數（引擎實算）；算不出就不給，畫面不寫 */
    mentorGain?: number;
    split: LessonGainSplit;
    /** 本課以外也有增加的能力 */
    extraGains: { stat: AcademyStatKey; amount: number }[];
    /** 主要能力結算條：訓練前、訓練後、上限 */
    before: number;
    after: number;
    cap: number;
    /** 翻譯函式（照學府既有 sessionText 的寫法：鍵、zh 預設值、{0} 參數）；演出中語系切換時場景會重新呼叫 */
    tr: (key: string, fallback: string, ...args: (string | number)[]) => string;
    /** 心情變化（選填）：訓練前後的心情；沒有就不畫。引擎目前只給心情的 id 與名稱，沒有上下順序 */
    mood?: { before: { id: string; label: string }; after: { id: string; label: string } };
}

/** 上課演出的控制把手 */
export interface LessonSceneHandle {
    /** 直接跳到結束；重複呼叫無作用 */
    skip(): void;
    /** 離頁時呼叫：停 tween、銷毀節點、釋放圖，不再觸發 onDone */
    dispose(): void;
}

/** 演出總長（毫秒，1 倍速） */
export const LESSON_SCENE_MS = 2800;

// ── 選課畫面資料（引擎結果換成畫面要用的數字；只讀，選填，不影響舊版面） ──

/** 某堂課會來的一位陪練 */
export interface MobileCourseMentor {
    id: string;
    name: string;
    /** 這位陪練貢獻的加成（百分點，含彩圈） */
    bonusPct: number;
    /** 蓄勢爆發（引擎 rainbow） */
    burst: boolean;
    /** 沒有對應人物的支援卡：不畫頭像 */
    noHead?: boolean;
}

/** 一堂課的預估 */
export interface MobileCourse {
    stat: AcademyStatKey;
    /** 課名（已查語系） */
    name: string;
    /** 成功時預估增加（已含陪練加成與上限） */
    gain: number;
    failPct: number;
    bonusPct: number;
    /** 本課有蓄勢爆發 */
    burst: boolean;
    /** 練習當下受傷風險（受傷依精力開關開著才有） */
    injuryRisk?: 'low' | 'mid' | 'high';
    mentors: MobileCourseMentor[];
    /** 引擎現在實際擋住訓練的原因（清談／事件未完成、已結業）；沒擋住不給 */
    blocked?: 'DEBATE' | 'EVENT' | 'GRADUATED';
}

/** 右側直排的陪練：全部這回合會來的人，每人一筆 */
export interface MobileMentor {
    id: string;
    name: string;
    /** 好感 0～100 */
    bond: number;
    /** 他來的那堂課正好是他擅長的課時填課別，否則 null */
    specialty: AcademyStatKey | null;
    burst: boolean;
    /** 目前被排在哪一堂課 */
    stat: AcademyStatKey;
    /** 沒有對應人物的支援卡：不畫頭像 */
    noHead?: boolean;
}

export interface AcademyMobileData {
    studentId: string;
    /** 本人立繪用的 id（有 portraitKey 用它）；沒給＝studentId */
    studentArtId?: string;
    studentName: string;
    /** 學生性別與年齡（缺＝男、teen）；決定學生圖與剪影 */
    studentGender?: string | null;
    studentAge?: number | null;
    turnNo: number;
    turnsLeft: number;
    energy: number;
    energyMax: number;
    /** 五圍數值與等第 */
    stats: { stat: AcademyStatKey; name: string; value: number; grade: string }[];
    knowledge: number;
    /** 屬性上限（演出結算條用） */
    statCap: number;
    /** 學堂等級 0～5（存檔的 facilityLevel，五堂課共用）；缺值視為 0 */
    facilityLevel?: number;
    courses: MobileCourse[];
    mentors: MobileMentor[];
}

/** 教官彩圈只有這一個判斷（右側名單、課程圓鈕小頭、爆發演出共用）：引擎的蓄勢爆發，成立條件含「擅長本課」；不擅長一律普通框 */
export function mentorRingLit(m: { readonly burst: boolean }): boolean {
    return m.burst;
}

/** 選中那堂課本回合參與的教官（與圓鈕小頭同一份課程資料、同一排序）；沒選課或沒人＝空 */
/** 練習鈕旁受傷風險文字（例：受傷風險 低）；沒有等級回空字串。T 為已查語系的譯文函式 */
export function injuryRiskLabel(T: (key: string, fallback: string) => string, risk: MobileCourse['injuryRisk']): string {
    if (!risk) return '';
    const FALLBACK = { low: '低', mid: '中', high: '高' } as const;
    return `${T('injury_risk', '受傷風險')} ${T(`injury_risk_${risk}`, FALLBACK[risk])}`;
}

export function courseRoster(mobile: AcademyMobileData, stat: AcademyStatKey | null | undefined): MobileMentor[] {
    const course = mobile.courses.find((c) => c.stat === stat);
    if (!course) return [];
    return [...course.mentors]
        .sort((a, b) => Number(mentorRingLit(b)) - Number(mentorRingLit(a)))
        .filter((m) => !m.noHead)
        .map((m) => {
            const known = mobile.mentors.find((x) => x.id === m.id);
            return { id: m.id, name: m.name, bond: known?.bond ?? 0, specialty: known?.specialty ?? null, burst: m.burst, stat: course.stat };
        });
}
