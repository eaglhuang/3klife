/**
 * PrisonCell — 監獄畫面的純邏輯（不依賴 cc）
 *
 * 職責：
 *   - 把 session.prison.prisoners（已關押的俘虜）整理成監獄列表的資料列
 *   - 計算被關了幾季（以季為單位）：以被俘當下的 capturedSeason 為準（= totalSeasonsElapsed），
 *     舊存檔沒有 capturedSeason 時退而讀 imprisonedSeason，兩者都缺才顯示「不詳」
 *   - 所屬勢力：讀選填欄位 factionId（戰場補上前一律顯示「不詳」）
 *   - 探望台詞：依俘虜與當下季數決定性地挑一句，同一個人同一季看到的台詞不會跳來跳去
 *
 * 只讀存檔狀態，不改關押、招降、釋放等處置（規格未定，留給後續裁決）。
 * 畫面字串集中在 PRISON_TEXT，四語系分檔見 assets/resources/i18n/parts/prison.*.json（同鍵）。
 */
import type { PrisonEntry } from './PrisonerOfWar';

/** 戰場補欄位前後都能讀：capturedSeason、factionId 皆為選填 */
export type PrisonEntryWithOptionalFields = PrisonEntry & {
    readonly capturedSeason?: number | null;
    readonly factionId?: string | null;
};

export interface PrisonCellRow {
    targetUid: string;
    targetName: string;
    /** 被關了幾季（至少 0）；缺入獄季回 null，畫面顯示「不詳」 */
    seasonsHeld: number | null;
    /** 所屬勢力名（魏／蜀／吳）；缺值或不認得的代號回 null，畫面顯示「不詳」 */
    factionLabel: string | null;
    /** 每季產出情報 */
    intelPerSeason: number;
    /** 每季產出資源 */
    resourcePerSeason: number;
}

/** 畫面用字（zh-TW 基底；同鍵譯文在 i18n/parts/prison.*.json） */
export const PRISON_TEXT = {
    title: '監獄',
    unknown: '不詳',
    empty: '牢裡目前沒有俘虜，大家都很守規矩。',
    visit: '探望',
    prev: '上一頁',
    next: '下一頁',
    close: '關閉',
    entry: '監獄',
    countLine: '關押中 {n} 人',
    pageLine: '第 {page} / {total} 頁',
    heldLine: '被關：{v}',
    factionLine: '勢力：{v}',
    seasonUnit: '季',
    recruitBtn: '招降',
    releaseBtn: '釋放',
    recruitOk: '{name}心服口服，願意歸順，加入我方麾下。',
    recruitFail: '{name}不肯低頭，過幾季再來談吧。',
    recruitBlocked: '{name}還在氣頭上，現在談不成。',
    recruitNoData: '{name}的資料不全，沒辦法談。',
    releaseDone: '放了{name}，{nation}對我們的印象好了一些。',
    releaseDoneNoNation: '放了{name}，他感激你的寬大。',
    notFound: '找不到這位俘虜。',
    giftWine: '酒',
    giftBook: '書',
    giftClothes: '衣',
    'giftReply.Loyal': '你還肯送東西來，我記你這份情。',
    'giftReply.Brave': '痛快！這酒夠味，改天咱們真刀真槍再喝一回。',
    'giftReply.Wise': '這書我正缺，你倒有心。',
    'giftReply.Playful': '哈，衣服挺合身，下次再帶點好玩的！',
    'giftReply.none': '來看我啊，謝啦。',
    giftNotice: '{name}：{reply}（好感 +{n}）',
    visitCapped: '{name}：這季你已經來看我好幾回了，下季再來吧。',
} as const;

const FACTION_NAMES: Readonly<Record<string, string>> = { wei: '魏', shu: '蜀', wu: '吳' };

/** 勢力代號轉顯示名；缺值或未知代號回 null */
export function factionLabelOf(factionId: string | null | undefined): string | null {
    if (!factionId) return null;
    return FACTION_NAMES[factionId] ?? null;
}

/** 被關了幾季；季數倒退回 0；缺入獄季回 null（舊存檔） */
export function seasonsHeldOf(imprisonedSeason: number | null | undefined, nowSeason: number): number | null {
    if (typeof imprisonedSeason !== 'number' || !Number.isFinite(imprisonedSeason)) return null;
    const held = Math.floor(nowSeason) - Math.floor(imprisonedSeason);
    return Number.isFinite(held) && held > 0 ? held : 0;
}

/** 組監獄列表；保持存檔中的關押順序（先關的在前）。被關季數以 capturedSeason 為準，缺值時退而讀 imprisonedSeason */
export function buildPrisonCellRows(prisoners: readonly PrisonEntryWithOptionalFields[], nowSeason: number): PrisonCellRow[] {
    return prisoners.map((p) => ({
        targetUid: p.targetUid,
        targetName: p.targetName,
        seasonsHeld: seasonsHeldOf(p.capturedSeason ?? p.imprisonedSeason, nowSeason),
        factionLabel: factionLabelOf(p.factionId),
        intelPerSeason: p.yieldPerSeason.intel,
        resourcePerSeason: p.yieldPerSeason.resource,
    }));
}

/** 探望台詞（白話、輕鬆，不寫血腥或悲慘字眼） */
export const PRISON_VISIT_LINES: readonly string[] = [
    '這牢房的月亮看久了，倒也挺清靜的。',
    '你還記得來看我，我算是沒白等。',
    '飯菜還行，就是床板硬了點，我每天都在做伏地挺身。',
    '想通了再來找我聊聊吧，我不急，反正時間多的是。',
    '輸給你我服氣，只是心裡還不甘，順便背背兵書打發時間。',
];

/** 決定性的探望台詞：同一位俘虜、同一季，永遠回同一句 */
export function pickVisitLine(targetUid: string, nowSeason: number, lines: readonly string[] = PRISON_VISIT_LINES): string {
    if (lines.length === 0) return '';
    let hash = 0;
    const key = `${targetUid}#${Math.floor(nowSeason)}`;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return lines[hash % lines.length];
}
