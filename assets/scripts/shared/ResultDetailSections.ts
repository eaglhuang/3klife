// @spec-source → PROG-2-9424 結算視窗分區排版
/**
 * ResultDetailSections — 把結算明細（一行一筆的字串）分成戰況／兵力／獎勵／戰後紀事四區，
 * 並把每行拆成「欄名＋內容」，讓結算視窗能分區、放大字級排版，而不是整段塞進一個標籤縮字。
 *
 * 明細由好幾個系統各自產生（兵源結算、戰績、獎勵、覺醒、擒獲……），這裡只看行首分類，
 * 不改產生端；沒對到規則的行一律放「戰後紀事」，新系統加行也不會消失。
 *
 * Unity 對照：把 Debug 文字訊息依前綴分組丟進不同的 UI List section。
 */

export type ResultSectionId = 'battle' | 'troops' | 'rewards' | 'other';

/** 區段顯示順序 */
export const RESULT_SECTION_ORDER: readonly ResultSectionId[] = ['battle', 'troops', 'rewards', 'other'];

/** 區段標題的多語系鍵與找不到翻譯時的預設中文 */
export const RESULT_SECTION_TITLE: Readonly<Record<ResultSectionId, { key: string; fallback: string }>> = {
    battle: { key: 'ui.result.section.battle', fallback: '戰況' },
    troops: { key: 'ui.result.section.troops', fallback: '兵力' },
    rewards: { key: 'ui.result.section.rewards', fallback: '獎勵' },
    other: { key: 'ui.result.section.other', fallback: '戰後紀事' },
};

export interface ResultDetailRow {
    /** 欄名（例如「出征軍勢」「虎豹騎」）；整行是敘述句時為空字串 */
    key: string;
    /** 內容；「｜」已換成間隔號 */
    value: string;
}

/**
 * 援兵救場的結算呈現（PROG-2-10601）：標題換成白話的解圍標題，敗因直接展開在彈窗主畫面，
 * 不放進可收合的「戰後紀事」。文字已由呼叫端翻好。
 */
export interface ResultReliefView {
    title: string;
    /** 頭像旁的勝負說明（取代「取得大勝」之類的預設文案） */
    summary: string;
    causeHeading: string;
    causes: readonly string[];
}

export interface ResultDetailSection {
    id: ResultSectionId;
    rows: ResultDetailRow[];
}

const BATTLE_PREFIX = /^(軍師診斷|時限到|本場戰績|敵軍久攻|雙方|戰況)/;
const TROOP_PREFIX = /^(出征軍勢|城市兵源|兵源|補兵|傷兵|救治傷兵|陣亡)/;
const REWARD_PREFIX = /^(戰後獎賞|戰利品|獎勵|獲得|掉落|首勝|額外獎勵)/;
/** 欄名最長幾個字：超過就當成敘述句，不拆欄 */
const MAX_KEY_CHARS = 8;
const VALUE_SEPARATOR = '　·　';

/** 行首字翻譯器（key, 繁中原文）；與 LineTranslate 的 key 共用同一套鍵 */
export type ResultHeadTranslate = (key: string, zh: string) => string;

/**
 * 各區行首字的翻譯鍵：產生端（戰績、兵力、戰後獎賞）用同一個鍵組字，分區時才認得出譯文行首。
 * 譯文與繁中相同時不額外加規則，所以繁中分區結果與改版前一致。
 */
const HEAD_KEYS: Readonly<Record<'battle' | 'troops' | 'rewards', readonly { key: string; zh: string }[]>> = {
    battle: [
        { key: 'settle.head.battle', zh: '本場戰績' },
        // 戰敗診斷與時限行（PROG-2-11121）：譯文行首也要認得出來，否則非繁中會掉到「其他」區
        { key: 'battle.defeat.diagnosis_head', zh: '軍師診斷' },
        { key: 'battle.timeup.head', zh: '時限到' },
        { key: 'battle.timeup.enemy_head', zh: '敵軍久攻不下' },
    ],
    troops: [
        { key: 'settle.head.pool', zh: '出征軍勢' },
        { key: 'settle.head.city', zh: '城市兵源' },
        { key: 'settle.head.wounded', zh: '傷兵' },
        { key: 'settle.head.healed', zh: '救治傷兵' },
        { key: 'settle.head.killed', zh: '陣亡' },
        { key: 'settle.head.refund', zh: '兵源回扣' },
    ],
    rewards: [
        { key: 'settle.aft.head.win', zh: '戰後獎賞' },
        { key: 'settle.aft.head.draw', zh: '戰後犒賞' },
        { key: 'settle.aft.head.loss', zh: '戰敗代價' },
        { key: 'settle.head.loot', zh: '戰利品' },
    ],
};
const TALLY_WORD: { key: string; zh: string } = { key: 'settle.sortie.deployed', zh: '投入' };

interface ExtraHeads {
    battle: readonly string[];
    troops: readonly string[];
    rewards: readonly string[];
    /** 兵力分項行的「：投入」標記（譯文不同時才有） */
    tally: readonly string[];
}

const NO_EXTRA_HEADS: ExtraHeads = { battle: [], troops: [], rewards: [], tally: [] };

/** 譯文與繁中不同時才加入行首規則（繁中路徑不變） */
function extraHeadsOf(translate?: ResultHeadTranslate): ExtraHeads {
    if (!translate) return NO_EXTRA_HEADS;
    const words = (list: readonly { key: string; zh: string }[]): string[] =>
        list.map((h) => translate(h.key, h.zh)).filter((t) => t && t.length > 0 && !list.some((h) => h.zh === t));
    const tallyWord = translate(TALLY_WORD.key, TALLY_WORD.zh);
    return {
        battle: words(HEAD_KEYS.battle),
        troops: words(HEAD_KEYS.troops),
        rewards: words(HEAD_KEYS.rewards),
        tally: tallyWord && tallyWord !== TALLY_WORD.zh ? [`：${tallyWord}`] : [],
    };
}

/** 判斷一行明細屬於哪一區（translate 不傳時只認繁中行首） */
export function classifyResultLine(line: string, translate?: ResultHeadTranslate): ResultSectionId {
    const text = line.trim();
    const extra = extraHeadsOf(translate);
    const starts = (heads: readonly string[]): boolean => heads.some((h) => text.startsWith(h));
    if (BATTLE_PREFIX.test(text) || starts(extra.battle)) return 'battle';
    if (TROOP_PREFIX.test(text) || /^[^：]{1,8}：投入/.test(text) || starts(extra.troops) || extra.tally.some((t) => text.includes(t))) return 'troops';
    if (REWARD_PREFIX.test(text) || starts(extra.rewards)) return 'rewards';
    return 'other';
}

/** 拆欄名：「虎豹騎：投入 1200｜返還 1200」→ key 虎豹騎；「出征軍勢 3000｜返還 2300」→ key 出征軍勢 */
export function splitResultRow(line: string, heads: readonly string[] = [], valueSeparator: string = VALUE_SEPARATOR): ResultDetailRow {
    const text = line.trim();
    const colon = text.indexOf('：');
    let key = '';
    let value = text;
    // 譯文行首（如 en「Sortie force」）整段當欄名，不受繁中 8 字上限限制；需接空白或「：」才算
    const head = [...heads].sort((a, b) => b.length - a.length).find((h) => text.startsWith(h) && (text[h.length] === ' ' || text[h.length] === '：'));
    if (head) {
        key = head;
        value = text.slice(head.length + 1);
    } else if (colon > 0 && colon <= MAX_KEY_CHARS) {
        key = text.slice(0, colon);
        value = text.slice(colon + 1);
    } else if (/^\S{1,6} [+\-−]?\d/.test(text) && !text.includes('｜')) {
        // 「民心 -3」這種短數值行：空白前當欄名，數值靠右欄對齊
        const space = text.indexOf(' ');
        key = text.slice(0, space);
        value = text.slice(space + 1);
    } else if (text.includes('｜')) {
        // 「出征軍勢 3000｜返還 2300」：第一段的空白前面當欄名
        const first = text.split('｜')[0];
        const space = first.indexOf(' ');
        if (space > 0 && space <= MAX_KEY_CHARS) {
            key = first.slice(0, space);
            value = text.slice(space + 1);
        }
    }
    return { key, value: value.split('｜').map((part) => part.trim()).filter((part) => part.length > 0).join(valueSeparator) };
}

/**
 * 整份明細分區；空區段不輸出，順序固定為戰況→兵力→獎勵→戰後紀事。
 * valueSeparator：各段之間的分隔（日文傳 '\n'，每段自成一行，避免在詞中斷行）。
 */
export function buildResultSections(lines: readonly string[], translate?: ResultHeadTranslate, valueSeparator: string = VALUE_SEPARATOR): ResultDetailSection[] {
    const buckets = new Map<ResultSectionId, ResultDetailRow[]>();
    for (const raw of lines) {
        for (const line of raw.split('\n')) {
            if (line.trim().length === 0) continue;
            const id = classifyResultLine(line, translate);
            const rows = buckets.get(id) ?? [];
            const extra = extraHeadsOf(translate);
            rows.push(splitResultRow(line, [...extra.battle, ...extra.troops, ...extra.rewards], valueSeparator));
            buckets.set(id, rows);
        }
    }
    return RESULT_SECTION_ORDER.filter((id) => (buckets.get(id)?.length ?? 0) > 0).map((id) => ({ id, rows: buckets.get(id)! }));
}
