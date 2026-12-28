/**
 * ChildAuditStory — 「託付孩子旁聽回來」季劇情卡（六張，第 7～9 年的春與秋；純邏輯，不依賴 cc）
 *
 * 總開關是 data/child-audit-story.json 的 enabled（獨立於 season-story-events），預設關；關著時不出、不寫任何紀錄。
 * 時間看遊戲真正的第幾年（不看入學年、不看年齡）。出場條件：名冊有託付孩子，且還沒入學府（沒在念、也沒結業）；
 * 大廳觸發，不需要任何人在學府。
 * 看過沿用 story.trigger → storyMeta.seen（story-config.json 每列一筆 SEASON_STORY_<id>），不加存檔欄位，不給獎勵。
 * 只給翻譯鍵：文字不寫在資料與這裡；{0}＝孩子名字（generalName）。
 */
import { FIRST_YEAR_ENTRUSTED_CHILD } from './FirstYearFlow';
import type { SeasonStoryCard } from './SeasonStoryEvents';

export const CHILD_AUDIT_STORY_SCHEMA_VERSION = 1;

export interface ChildAuditStoryEvent {
    readonly id: string;
    readonly year: number;
    /** 1 春、2 夏、3 秋、4 冬 */
    readonly season: number;
    readonly titleKey: string;
    readonly bodyKey: string;
}

export interface ChildAuditStoryTable {
    readonly schemaVersion: number;
    /** 總開關 */
    readonly enabled: boolean;
    readonly events: readonly ChildAuditStoryEvent[];
}

/** 名冊上只需要這三欄；academyGradSettled 是學府結業寫下的旗標 */
export interface ChildAuditRosterEntry {
    readonly id: string;
    readonly name?: string;
    readonly academyGradSettled?: unknown;
}

/** 回傳錯誤清單，空陣列代表合格 */
export function validateChildAuditStory(raw: unknown): string[] {
    const root = raw as Partial<ChildAuditStoryTable> | null;
    if (!root || typeof root !== 'object' || !Array.isArray(root.events)) return ['缺 events 陣列'];
    const errors: string[] = [];
    if (root.schemaVersion !== CHILD_AUDIT_STORY_SCHEMA_VERSION) errors.push(`schemaVersion 必須是 ${CHILD_AUDIT_STORY_SCHEMA_VERSION}`);
    if (typeof root.enabled !== 'boolean') errors.push('enabled 必須是布林');
    const seen = new Set<string>();
    root.events.forEach((event, index) => {
        if (!event || typeof event !== 'object') { errors.push(`events[${index}] 必須是物件`); return; }
        for (const key of ['id', 'titleKey', 'bodyKey'] as const) {
            if (typeof event[key] !== 'string' || !event[key]) errors.push(`events[${index}] 缺 ${key}`);
        }
        if (seen.has(event.id)) errors.push(`events[${index}] id 重複`);
        seen.add(event.id);
        if (!Number.isInteger(event.year) || event.year < 1) errors.push(`events[${index}] year 不合法`);
        if (![1, 2, 3, 4].includes(event.season)) errors.push(`events[${index}] season 不合法`);
    });
    return errors;
}

/**
 * 進到 (year, season) 時要出的那一張（沒有就回 null）。
 * 總開關關著、資料不合格、名冊沒有孩子、孩子已入學府（學府目前收的是他，或已結業），都不出。
 * academyChildId 是學府目前收的孩子 id（沒有就 null）。
 */
export function pickChildAuditStory(
    table: ChildAuditStoryTable,
    year: number,
    season: number,
    roster: readonly ChildAuditRosterEntry[],
    academyChildId: string | null = null,
): SeasonStoryCard | null {
    if (table?.enabled !== true || validateChildAuditStory(table).length > 0) return null;
    const event = table.events.find((row) => row.year === year && row.season === season);
    if (!event) return null;
    const child = roster.find((g) => g.id === FIRST_YEAR_ENTRUSTED_CHILD.id);
    if (!child || child.academyGradSettled === true || academyChildId === child.id) return null;
    return {
        ...event,
        clueId: `AUDIT-${event.id}`,
        generalIds: [child.id],
        generalId: child.id,
        generalName: child.name ?? '',
    };
}
