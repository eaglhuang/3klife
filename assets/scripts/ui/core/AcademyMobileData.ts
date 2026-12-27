// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileData — 把引擎快照與課程卡換成手機版選課畫面要的資料（純函式，不依賴 cc，只讀）。
 * 數字都是引擎算好的，這裡不重算、不改規則。
 */
import { ACADEMY_ENERGY_MAX, ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, type AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import type { IAcademyCourseCard } from '../../core/systems/nurture/AcademyCoursePlacement';
import { readSnapshotKnowledgeLedger } from '../../core/systems/nurture/AcademyKnowledgeLedger';
import { statLabelText, type AcademyFlowTextLookup } from './AcademyFlowView';
import { statGradeOf } from './AcademyStageView';
import { YINGCHUAN_GIMMICK } from '../../core/systems/nurture/YingchuanAcademy';
import type { AcademyMobileData, MobileCourse, MobileMentor } from '../coreux/AcademyMobileTypes';
import { ACADEMY_COURSE_CONFIG } from '../../core/systems/nurture/AcademyCourseStation';
import { readAcademyAptitude } from '../../core/systems/nurture/AcademyAptitude';
import { catalogCardArtGeneralId, instructorArtGeneralIdOf, isInstructorCardId, isInstructorCatalogCardId, type InstructorCardArtEntry, type InstructorCatalogCardRef } from '../../core/systems/InstructorCardArt';
import { MENTOR_HEAD_FILE_STEMS } from './AcademyMentorHeadIds';
import cardArtJson from '../../../resources/data/instructor-card-art-map.json';
import catalogJson from '../../../resources/data/instructor-cards.json';

/**
 * 陪練 id → 找頭像用的武將 id。站課名單的 id 不一定是武將 id：駐院名師是 resident-*（用 baseId），
 * 支援卡是 SUP_* / ICARD_*（用卡片對應的人物）。沒有對應人物的卡回 null（畫面不畫頭像）。
 */
export function mentorArtIdOf(id: string): string | null {
    const resident = ACADEMY_COURSE_CONFIG.residents.find((r) => r.id === id);
    if (resident) return resident.baseId;
    if (isInstructorCardId(id)) {
        const hit = instructorArtGeneralIdOf(id, cardArtJson.entries as readonly InstructorCardArtEntry[]);
        return hit === id ? null : hit;
    }
    if (isInstructorCatalogCardId(id)) {
        const hit = catalogCardArtGeneralId(id, catalogJson.cards as unknown as readonly InstructorCatalogCardRef[]);
        return hit === id ? null : hit;
    }
    return id;
}

/** 先祖教官的 id 前綴；去掉才是人物 id */
const ANCESTOR_PREFIX = /^MENTOR_ANCESTOR_/;

/** 有頭像對象就換成武將 id；沒有就保留原 id 並標記不畫頭像 */
function headRef(id: string): { id: string; noHead?: boolean } {
    const art = mentorArtIdOf(id.replace(ANCESTOR_PREFIX, ''));
    // 沒有 Q 頭或頭像檔的武將不列入陪練（條與圖示一併不畫）
    return art && MENTOR_HEAD_FILE_STEMS.has(art.replace(/-/g, '_')) ? { id: art } : { id, noHead: true };
}

export interface AcademyMobileDataInput {
    snapshot: Readonly<AcademyStateSnapshot>;
    cards: readonly IAcademyCourseCard[];
    studentName: string;
    studentPortraitKey?: string | null;
    studentGender?: string | null;
    studentAge?: number | null;
    lookup: AcademyFlowTextLookup;
}

export function academyMobileDataOf(input: AcademyMobileDataInput): AcademyMobileData {
    const { snapshot: s, cards, lookup } = input;
    const nameOf = (stat: (typeof ACADEMY_STAT_KEYS)[number]): string => statLabelText(lookup, stat);
    // 能不能選照引擎：同一個 blockingInteraction（訓練與休息會被擋）與結業狀態
    const gimmickBlock = YINGCHUAN_GIMMICK.blockingInteraction?.(s as AcademyStateSnapshot);
    const blocked = s.graduated ? 'GRADUATED' as const : gimmickBlock === 'EVENT' || gimmickBlock === 'DEBATE' ? gimmickBlock : undefined;
    // 適性只在入學時旗標開啟的局才顯示；舊檔與進行中培育（aptitudeEnabled 非 true）一律不標示
    const apt = s.aptitudeEnabled === true ? readAcademyAptitude(s.aptitude) : {};
    const courses: MobileCourse[] = ACADEMY_STAT_KEYS.map((stat) => {
        const c = cards.find((x) => x.stat === stat);
        return {
            stat,
            name: nameOf(stat),
            gain: c?.gainPreview ?? 0,
            failPct: c?.failRatePct ?? 0,
            ...(c?.energyCost !== undefined ? { energyCost: c.energyCost } : {}),
            bonusPct: c?.bonusPct ?? 0,
            burst: !!c?.rainbow,
            ...(apt[stat] ? { aptitude: apt[stat] } : {}),
            ...(blocked ? { blocked } : {}),
            mentors: (c?.mentors ?? []).map((m) => ({ ...headRef(m.id), name: m.name, bonusPct: m.bonusPct, burst: m.rainbow })),
        };
    });
    const mentors: MobileMentor[] = [];
    const seen = new Set<string>();
    for (const stat of ACADEMY_STAT_KEYS) {
        for (const m of cards.find((x) => x.stat === stat)?.mentors ?? []) {
            if (seen.has(m.id)) continue;
            seen.add(m.id);
            mentors.push({ ...headRef(m.id), name: m.name, bond: Math.max(0, Math.min(100, m.bond)), specialty: m.isSpecialty ? stat : null, burst: m.rainbow, stat });
        }
    }
    // 彩圈（爆發）的人排前面，其次好感高的
    mentors.sort((a, b) => Number(b.burst) - Number(a.burst) || b.bond - a.bond);
    const turn = Math.min(s.currentTurn, ACADEMY_TOTAL_TURNS);
    return {
        studentId: s.childId,
        studentArtId: input.studentPortraitKey?.trim() || s.childId,
        studentName: input.studentName,
        studentGender: input.studentGender,
        studentAge: input.studentAge,
        turnNo: turn,
        turnsLeft: Math.max(0, ACADEMY_TOTAL_TURNS - turn),
        energy: Math.max(0, Math.round(s.energy)),
        energyMax: s.energyMax ?? ACADEMY_ENERGY_MAX,
        stats: ACADEMY_STAT_KEYS.map((stat) => ({ stat, name: nameOf(stat), value: s.stats[stat], grade: statGradeOf(s.stats[stat]) })),
        knowledge: readSnapshotKnowledgeLedger(s).balance,
        statCap: ACADEMY_STAT_CAP,
        facilityLevel: s.facilityLevel ?? 0,
        courses,
        mentors,
    };
}
