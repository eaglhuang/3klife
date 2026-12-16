/**
 * GeneralMentorLine
 *
 * 武將人物詳情頁「師承：○○」那一行的資料整理（純函式，不依賴 cc，可直接單元測試）。
 * 資料：assets/resources/data/general-mentors.json（grade：history 正史／romance 演義／folk 傳說或虛構）。
 * 一位武將最多顯示 2 筆；沒有資料就不顯示；老師是 NPC 時名字走 npcMentors 的 nameKey。
 * 傳承頁不使用這裡（避免與「傳承師」混淆）。
 */
import mentorsJson from '../../../../resources/data/general-mentors.json';

/** 出問題時改成 false 即整行隱藏。 */
export const GENERAL_MENTOR_LINE_ENABLED = true;

export const GENERAL_MENTOR_LINE_MAX = 2;

export type MentorBadgeKind = 'history' | 'romance' | 'legend' | 'fiction';

export interface MentorEntryData {
    generalId: string;
    mentorId: string;
    grade: string;
    folkKind?: string;
}

export interface MentorNpcData {
    id: string;
    nameKey: string;
}

export interface MentorLineItem {
    mentorName: string;
    badge: MentorBadgeKind;
    /** 徽記文字（正史／演義／傳說／虛構），已寫明傳說或虛構。 */
    badgeText: string;
    /** 徽記色：金／銀／灰。 */
    badgeColor: string;
}

export const MENTOR_BADGE_COLORS: Readonly<Record<MentorBadgeKind, string>> = {
    history: '#D4A530',
    romance: '#B8BEC6',
    legend: '#8A8A8A',
    fiction: '#8A8A8A',
};

const BADGE_TEXT: Readonly<Record<MentorBadgeKind, { key: string; zhTW: string }>> = {
    history: { key: 'ui.general.mentor.badge.history', zhTW: '正史' },
    romance: { key: 'ui.general.mentor.badge.romance', zhTW: '演義' },
    legend: { key: 'ui.general.mentor.badge.legend', zhTW: '傳說' },
    fiction: { key: 'ui.general.mentor.badge.fiction', zhTW: '虛構' },
};

export function mentorBadgeKind(entry: MentorEntryData): MentorBadgeKind | null {
    if (entry.grade === 'history') return 'history';
    if (entry.grade === 'romance') return 'romance';
    if (entry.grade === 'folk') return entry.folkKind === 'legend' ? 'legend' : 'fiction';
    return null;
}

export interface BuildMentorLineInput {
    generalId: string;
    entries?: readonly MentorEntryData[];
    npcMentors?: readonly MentorNpcData[];
    /** 武將總表 id → 顯示名；查不到回 null/undefined。 */
    generalName: (id: string) => string | null | undefined;
    /** 取翻譯：缺譯時回 fallback。 */
    tr: (key: string, zhTW: string) => string;
    enabled?: boolean;
}

/** 回傳要顯示的師承項目（最多 2 筆）；沒資料、旗標關閉、查不到老師名字的筆數都不出現。 */
export function buildMentorLines(input: BuildMentorLineInput): MentorLineItem[] {
    if (input.enabled === false) return [];
    const entries = input.entries ?? (mentorsJson.entries as MentorEntryData[]);
    const npcs = input.npcMentors ?? (mentorsJson.npcMentors as MentorNpcData[]);
    const out: MentorLineItem[] = [];
    for (const e of entries) {
        if (e.generalId !== input.generalId) continue;
        const badge = mentorBadgeKind(e);
        if (!badge) continue;
        const npc = npcs.find((n) => n.id === e.mentorId);
        const name = npc ? input.tr(npc.nameKey, '') : input.generalName(e.mentorId) ?? '';
        if (!name || name === npc?.nameKey) continue;
        const b = BADGE_TEXT[badge];
        out.push({ mentorName: name, badge, badgeText: input.tr(b.key, b.zhTW), badgeColor: MENTOR_BADGE_COLORS[badge] });
        if (out.length >= GENERAL_MENTOR_LINE_MAX) break;
    }
    return out;
}
