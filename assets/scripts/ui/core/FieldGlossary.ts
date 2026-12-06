/**
 * FieldGlossary — 名冊欄位的白話名詞說明（純邏輯，不依賴 cc）。
 *
 * 新手看不懂的欄位名，點一下就顯示一句白話說明。本檔只負責：
 *   1. 哪些欄位有說明（FIELD_GLOSSARY_IDS）
 *   2. 名冊欄頭節點名 → 說明 id（rosterColumnToGlossaryId）
 *   3. 每個說明對應的 i18n 鍵（fieldGlossaryKeys）與查不到鍵時的 zh-TW 退回文字（FIELD_GLOSSARY_FALLBACK_ZH_TW）
 *
 * 文案本體放 resources/i18n/{locale}.json 的 ui.glossary.* 鍵，畫面程式不寫死中文。
 * 說明內容依據 docs/遊戲規格文件/系統規格書/數值系統.md §E-1（六色屬性）、§E-5（適性等級）、§E-6（年齡階段能力修正）；陣營僅依武將資料的 faction 欄（shu／wei／wu／其他）白話描述，規格書無正式陣營定義。
 * 規格沒寫明實際效果的欄位不在此表內（精神狀態、結緣百分比、情報百分比、委任目前名冊沒有此欄，未納入）。
 *
 * 點擊彈窗的 UI 接線不在本檔範圍；見 PR 描述的待接線清單。
 */

export const FIELD_GLOSSARY_IDS = ['str', 'int', 'lea', 'pol', 'cha', 'luk', 'troop', 'age', 'faction'] as const;

export type FieldGlossaryId = typeof FIELD_GLOSSARY_IDS[number];

/** 名冊欄頭節點名（GeneralListComposite 的 ColStr 等）→ 說明 id；沒列在這裡的欄位沒有說明 */
const ROSTER_COLUMN_TO_GLOSSARY: Readonly<Record<string, FieldGlossaryId>> = {
    ColStr: 'str',
    ColInt: 'int',
    ColLea: 'lea',
    ColPol: 'pol',
    ColCha: 'cha',
    ColLuk: 'luk',
    ColTroop: 'troop',
    ColAge: 'age',
    ColFaction: 'faction',
};

/** 欄頭節點名 → 說明 id；無說明的欄位回傳 null */
export function rosterColumnToGlossaryId(columnNodeName: string): FieldGlossaryId | null {
    return ROSTER_COLUMN_TO_GLOSSARY[columnNodeName] ?? null;
}

export interface FieldGlossaryKeys {
    readonly title: string;
    readonly body: string;
}

/** 說明對應的 i18n 鍵（標題＝欄位名，內文＝一句白話） */
export function fieldGlossaryKeys(id: FieldGlossaryId): FieldGlossaryKeys {
    return { title: `ui.glossary.${id}.title`, body: `ui.glossary.${id}.body` };
}

/** 關閉鍵的 i18n 鍵（zh-TW 為「知道了」） */
export const FIELD_GLOSSARY_CLOSE_KEY = 'ui.glossary.close';

/** 查不到鍵時的 zh-TW 退回文字；與 resources/i18n/zh-TW.json 的 ui.glossary.* 同步（測試會比對） */
export const FIELD_GLOSSARY_FALLBACK_ZH_TW: Readonly<Record<FieldGlossaryId | 'close', { title?: string; body: string }>> = {
    str:   { title: '武力', body: '影響武將在戰場上的物理攻擊威力。' },
    int:   { title: '智力', body: '影響武將施展計策時造成的傷害。' },
    lea:   { title: '統率', body: '影響部隊的生命值與防禦。' },
    pol:   { title: '政治', body: '影響治理與登用的成功率。' },
    cha:   { title: '魅力', body: '影響商業收益與結緣的成功率。' },
    luk:   { title: '運氣', body: '影響暴擊與事件觸發的機率。' },
    troop: { title: '最強兵種', body: '武將適性最高的兵種與等級（S 最高、D 最低），等級會影響該兵種的攻防與移動。' },
    age:   { title: '年齡', body: '武將的年紀。年紀影響能力：少年、老年較弱，壯年最強。' },
    faction: { title: '陣營', body: '武將所屬的國家或勢力（蜀、魏、吳三國，其他為他國或中立）。' },
    close: { body: '知道了' },
};

/** 依 i18n 查詢函式取出說明文字；查回原鍵（未翻譯）時改用 zh-TW 退回文字 */
export function fieldGlossaryText(
    id: FieldGlossaryId,
    t: (key: string) => string,
): { title: string; body: string; closeLabel: string } {
    const keys = fieldGlossaryKeys(id);
    const fallback = FIELD_GLOSSARY_FALLBACK_ZH_TW[id];
    const title = t(keys.title);
    const body = t(keys.body);
    return {
        title: title === keys.title ? (fallback.title ?? id) : title,
        body: body === keys.body ? fallback.body : body,
        closeLabel: (() => {
            const label = t(FIELD_GLOSSARY_CLOSE_KEY);
            return label === FIELD_GLOSSARY_CLOSE_KEY ? FIELD_GLOSSARY_FALLBACK_ZH_TW.close.body : label;
        })(),
    };
}

/** 欄頭文字寬度的粗估（名冊欄頭都是 CJK 短字，一字約一個字級）；用來把 ⓘ 鈕排在文字後面 */
export function headerTextWidth(text: string, fontSize: number): number {
    return Array.from(text).length * Math.max(0, fontSize);
}

/**
 * ⓘ 鈕中心相對欄頭左緣的 x：排在文字之後（依對齊方式），且夾在欄寬之內。
 * align＝欄頭文字對齊；textWidth＝文字寬（headerTextWidth）；gap＝文字與鈕的間距；iconSize＝鈕的視覺直徑。
 */
export function glossaryInfoCenterX(
    align: 'left' | 'center' | 'right',
    colWidth: number,
    textWidth: number,
    gap: number,
    iconSize: number,
): number {
    const half = iconSize / 2;
    let x: number;
    if (align === 'left') x = textWidth + gap + half;
    else if (align === 'right') x = colWidth - textWidth - gap - half;
    else x = colWidth / 2 + textWidth / 2 + gap + half;
    return Math.max(half, Math.min(colWidth - half, x));
}
