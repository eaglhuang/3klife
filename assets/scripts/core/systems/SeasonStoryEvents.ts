/**
 * SeasonStoryEvents — 一次性季事件（指定遊戲年＋季出現一次的劇情小卡，純邏輯，不依賴 cc）
 *
 * 過季進到該年該季時挑出（GameSession.advanceSeason）；進大廳時本季還沒看過的再補一次（GameSession.pendingSeasonStories），
 * 所以看卡前關掉遊戲，同一季重開仍看得到；過了那一季不補。
 * 「看過」＝按掉小卡時 story.trigger 寫進既有的 storyMeta.seen（story-config.json 每列一筆同名劇本），不加存檔欄位。
 * 只給翻譯鍵：文字不寫在資料與這裡。選項目前沒有任何數值效果。
 */
export const SEASON_STORY_SCHEMA_VERSION = 1;

export interface SeasonStoryEvent {
    readonly id: string;
    readonly clueId: string;
    readonly year: number;
    /** 1 春、2 夏、3 秋、4 冬 */
    readonly season: number;
    /** 依序取第一位在名冊者；空陣列＝不需要武將 */
    readonly generalIds: readonly string[];
    readonly titleKey: string;
    readonly bodyKey: string;
    readonly optionAKey?: string;
    readonly optionBKey?: string;
    /** 出場人在過季時才決定：交情最高、在世、在名冊的成年武將（不看 generalIds）；找不到就不出 */
    readonly pick?: 'closest-friend';
    /** 出場的是女將時改用的內文鍵 */
    readonly femaleBodyKey?: string;
}

export interface SeasonStoryFriend {
    readonly id: string;
    readonly name: string;
    readonly female: boolean;
}

export interface SeasonStoryTable {
    readonly schemaVersion: number;
    /** 總開關 */
    readonly enabled: boolean;
    readonly events: readonly SeasonStoryEvent[];
}

/** 挑出的小卡；generalId 是實際出場的武將（不需要武將時為空字串） */
export interface SeasonStoryCard extends SeasonStoryEvent {
    readonly generalId: string;
    /** 沒有武將資料的劇情人物：立繪位置畫寫著這個名字的暫代像 */
    readonly standInName?: string;
    /** 內文的 {0}（pick 卡才有） */
    readonly generalName?: string;
    /** 旁白的中文後備（只有帶 standInName 的卡用） */
    readonly bodyZh?: string;
    /** 台詞鍵：翻譯表沒收到就用同位置的 lineZh，兩者都沒有就整句不顯示 */
    readonly lineKeys?: readonly string[];
    /** 台詞的中文後備，順序同 lineKeys */
    readonly lineZh?: readonly string[];
    /** 台詞裡的 {名稱} 代換 */
    readonly vars?: Readonly<Record<string, string>>;
    /** 每句前面的說話者（順序同 lineKeys，最後多一格給 bodyKey）；空字串不加 */
    readonly speakers?: readonly string[];
    /** 有值就多一顆「前往」：開這項生活技能 */
    readonly goSkillId?: string;
    /** 有值就多一顆「升級」：把這座城升一階 */
    readonly goUpgradeCityId?: string;
}

/** 看過紀錄劇本的 id（story-config.json 每列小卡一筆） */
export const seasonStoryId = (eventId: string): string => `SEASON_STORY_${eventId}`;

/** 回傳錯誤清單，空陣列代表合格 */
export function validateSeasonStoryEvents(raw: unknown): string[] {
    const root = raw as Partial<SeasonStoryTable> | null;
    if (!root || typeof root !== 'object' || !Array.isArray(root.events)) return ['缺 events 陣列'];
    const errors: string[] = [];
    if (root.schemaVersion !== SEASON_STORY_SCHEMA_VERSION) errors.push(`schemaVersion 必須是 ${SEASON_STORY_SCHEMA_VERSION}`);
    if (typeof root.enabled !== 'boolean') errors.push('enabled 必須是布林');
    const seen = new Set<string>();
    root.events.forEach((event, index) => {
        const errorsOfRow = rowErrors(event);
        if (seen.has(event?.id)) errorsOfRow.push('id 重複');
        seen.add(event?.id);
        errors.push(...errorsOfRow.map((e) => `events[${index}] ${e}`));
    });
    return errors;
}

function rowErrors(event: SeasonStoryEvent | null | undefined): string[] {
    if (!event || typeof event !== 'object') return ['必須是物件'];
    const errors: string[] = [];
    for (const key of ['id', 'clueId', 'titleKey', 'bodyKey'] as const) {
        if (typeof event[key] !== 'string' || !event[key]) errors.push(`缺 ${key}`);
    }
    if (!Number.isInteger(event.year) || event.year < 1) errors.push('year 不合法');
    if (![1, 2, 3, 4].includes(event.season)) errors.push('season 不合法');
    if (!Array.isArray(event.generalIds)) errors.push('缺 generalIds 陣列');
    if (!event.optionAKey !== !event.optionBKey) errors.push('選項要兩個都給');
    return errors;
}

/** 進到 (year, season) 時要出的小卡。總開關關著、缺武將、資料列不合格都不出 */
export function pickSeasonStoryEvents(
    table: SeasonStoryTable,
    year: number,
    season: number,
    presentGeneralIds: ReadonlySet<string>,
    closestFriend: () => SeasonStoryFriend | null = () => null,
): SeasonStoryCard[] {
    if (table?.enabled !== true || !Array.isArray(table.events)) return [];
    const cards: SeasonStoryCard[] = [];
    for (const event of table.events as readonly SeasonStoryEvent[]) {
        if (rowErrors(event).length > 0 || event.year !== year || event.season !== season) continue;
        if (event.pick === 'closest-friend') {
            const who = closestFriend();
            if (who) cards.push({ ...event, generalId: who.id, generalName: who.name, bodyKey: (who.female && event.femaleBodyKey) || event.bodyKey });
            continue;
        }
        const generalId = event.generalIds.find((id) => presentGeneralIds.has(id));
        if (event.generalIds.length > 0 && !generalId) continue;
        cards.push({ ...event, generalId: generalId ?? '' });
    }
    return cards;
}
