/**
 * CityOwnerHistory — 逐城易主紀錄（PROG-2-12274，純邏輯，不依賴 cc）。
 *
 * 每城只留最近 3 筆（HISTORY_KEEP）：季別、原持有者、新持有者；新的在前。
 * 由 applyCityOwnerChange／季末 city_captured 事件寫入，天下大地圖資訊卡顯示「去年秋：袁紹軍→曹操軍」。
 * 季別 season 為絕對季序（0 起算，season%4：0 春 1 夏 2 秋 3 冬）；呼叫端不知道季序時填 null，
 * 該筆只顯示「原→新」，不顯示季別。
 * 文字走 t(key, zhTW) 注入（畫面端傳 tr），申請檔見 i18n-requests/PROG-2-12274.json。
 */

export const HISTORY_KEEP = 3;

export interface OwnerChangeRecord {
    readonly season: number | null;
    readonly fromNation: string | null;
    readonly toNation: string;
}

/** 城 id → 紀錄（新的在前） */
export type CityOwnerHistory = Readonly<Record<string, readonly OwnerChangeRecord[]>>;

export type Translate = (key: string, zhTW: string) => string;

/**
 * 整句模板填值（單次掃描，值裡含 `{n}` 也不會被再替換）。
 * 占位符編號沿用各鍵既有的寫法（`{0}`、`{1}`、`{2}`），vals 以編號字串為鍵。
 */
export function fillSlots(tpl: string, vals: Readonly<Record<string, string>>): string {
    return tpl.replace(/\{(\d+)\}/g, (m, k: string) => (Object.prototype.hasOwnProperty.call(vals, k) ? vals[k] : m));
}

/** 寫入一筆易主紀錄（不改輸入）；原持有者與新持有者相同的不記。 */
export function recordOwnerChange(
    history: CityOwnerHistory,
    cityId: string,
    rec: OwnerChangeRecord,
    keep: number = HISTORY_KEEP,
): CityOwnerHistory {
    if (!cityId || rec.fromNation === rec.toNation) return history;
    const prev = history[cityId] ?? [];
    return { ...history, [cityId]: [rec, ...prev].slice(0, Math.max(1, keep)) };
}

export function recentOwnerChanges(history: CityOwnerHistory, cityId: string): readonly OwnerChangeRecord[] {
    return history[cityId] ?? [];
}

const SEASON_ZH = ['春', '夏', '秋', '冬'];

/** 季別文字（今年春／去年秋／前年冬／N年前夏）；季序不明或比現在還新回 null。 */
export function seasonWhen(season: number | null, current: number | null, t: Translate): string | null {
    if (season === null || current === null || !isFinite(season) || !isFinite(current) || season < 0 || current < season) return null;
    const q = season % 4;
    const ago = Math.floor(current / 4) - Math.floor(season / 4);
    const seasonName = t(`battle.env.season.${q + 1}`, SEASON_ZH[q]);
    const year = ago === 0 ? t('world.map.card.hist.year.this', '今年')
        : ago === 1 ? t('world.map.card.hist.year.last', '去年')
        : ago === 2 ? t('world.map.card.hist.year.prev', '前年')
        : fillSlots(t('world.map.card.hist.year.ago', '{0}年前'), { 0: String(ago) });
    return fillSlots(t('world.map.card.hist.when', '{0}{1}'), { 0: year, 1: seasonName });
}

/** 單筆紀錄的一行字：「去年秋：袁紹軍→曹操軍」；沒有季別時只有「袁紹軍→曹操軍」。 */
export function historyLine(
    rec: OwnerChangeRecord, current: number | null, nameOf: (nationId: string) => string | undefined, t: Translate,
): string {
    const none = t('world.map.owner.none', '無主');
    const some = t('world.map.owner.some', '有主');
    const from = rec.fromNation ? (nameOf(rec.fromNation) ?? some) : none;
    const to = nameOf(rec.toNation) ?? some;
    const when = seasonWhen(rec.season, current, t);
    return when ? fillSlots(t('world.map.card.hist.line', '{0}：{1}→{2}'), { 0: when, 1: from, 2: to })
        : fillSlots(t('world.map.card.hist.pair', '{0}→{1}'), { 0: from, 1: to });
}

/** 某城資訊卡要列的易主行；沒有紀錄回空陣列（畫面端不顯示該段）。 */
export function historyLines(
    history: CityOwnerHistory, cityId: string, current: number | null,
    nameOf: (nationId: string) => string | undefined, t: Translate,
): string[] {
    return recentOwnerChanges(history, cityId).map((r) => historyLine(r, current, nameOf, t));
}
