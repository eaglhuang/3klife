/**
 * FirstYearMeetLines — 第一年初見台詞的新接線（純邏輯，不依賴 cc）。
 *
 * - 開關：data/first-year-flow.json 的 firstYearMeetLines，預設 false。關著＝每個出口都照舊路徑走，行為與改造前相同。
 * - 六少年大街相遇（FirstYearMeetPage）：開著時取 story.first_year_meet.line.<武將id>.1／.2，隨機擇一（另一句當備援）。
 * - 14 位武將（大廳／生活層的一般初見）：只在第一年新流程、原句全被略過（取不到句）時，
 *   開著就取 story.first_year_meet.first_year.<武將id>。例外：FIRST_YEAR_OVERRIDE_MEET_IDS 的武將原句還有一句沒被略過，
 *   旗標開時照樣改用新句（原句仍留在原檔，只在這裡換掉）。
 * - 沒有譯文＝回 null，呼叫端退回既有通用句；絕不回傳鍵名或空字串。
 * - 取到的句子仍經 isLineBlockedFor（未成年 gate）。
 */
import { firstYearFlowConfig } from '../systems/FirstYearFlow';
import { isLineBlockedFor } from '../systems/AdultGate';

/** 查譯文：有譯文回字串，沒有回 null（不可回鍵名） */
export type MeetTextLookup = (key: string) => string | null;

/** 只有這 14 位在第一年新流程用專用句（六少年走 line.<id>.1／.2，不在此表） */
export const FIRST_YEAR_ONLY_MEET_IDS: readonly string[] = [
    'ahui-nan', 'fei-shi', 'fu-tong', 'guan-xing', 'liu-yan', 'lu-ling-qi', 'luo-xian',
    'ma-liang', 'peng-yang', 'xu-shu', 'xun-yu', 'yu-fan', 'zhang-bao-enemy', 'zhang-xian',
];

const FIRST_YEAR_ONLY_SET = new Set<string>(FIRST_YEAR_ONLY_MEET_IDS);

/**
 * 原句還有沒被略過的句子、卻要換成專用句的武將（傅彤：原句「看你的樣子是個可以信任的人，我傅彤先報上名號。」沒列在略過表）。
 * 這幾位不看「原句取得到就不換」，旗標開、第一年新流程、有譯文就用專用句。
 */
export const FIRST_YEAR_OVERRIDE_MEET_IDS: readonly string[] = ['fu-tong'];

const FIRST_YEAR_OVERRIDE_SET = new Set<string>(FIRST_YEAR_OVERRIDE_MEET_IDS);

export function isFirstYearMeetLinesOn(): boolean {
    return firstYearFlowConfig().firstYearMeetLines === true;
}

export function youthMeetLineKey(generalId: string, which: 1 | 2): string {
    return `story.first_year_meet.line.${generalId}.${which}`;
}

export function firstYearOnlyMeetKey(generalId: string): string {
    return `story.first_year_meet.first_year.${generalId}`;
}

/** 由 i18n.t 組出查譯文函式：翻不到（回傳等於鍵名或空白）一律當沒有譯文 */
export function meetLookupFrom(t: (key: string) => string): MeetTextLookup {
    return (key) => {
        const text = t(key);
        return typeof text === 'string' && text !== key && text.trim().length > 0 ? text.trim() : null;
    };
}

function usable(generalId: string, text: string | null): string | null {
    return text && !isLineBlockedFor(generalId, text) ? text : null;
}

/**
 * 六少年大街相遇的新句。旗標關、或兩句都沒譯文，回 null（呼叫端用原本的 pick）。
 * random 預設 Math.random；先抽到的那句若沒譯文，改用另一句。
 */
export function youthMeetLineText(generalId: string, lookup: MeetTextLookup, random: () => number = Math.random): string | null {
    if (!isFirstYearMeetLinesOn()) return null;
    const first: 1 | 2 = random() < 0.5 ? 1 : 2;
    const order: Array<1 | 2> = first === 1 ? [1, 2] : [2, 1];
    for (const which of order) {
        const text = usable(generalId, lookup(youthMeetLineKey(generalId, which)));
        if (text) return text;
    }
    return null;
}

/**
 * 14 位武將的第一年專用句。條件全部成立才回字串：
 * 旗標開、第一年新流程（skipActive）、在 FIRST_YEAR_ONLY_MEET_IDS 內、有譯文，
 * 且原句取不到（picked 為 false）；FIRST_YEAR_OVERRIDE_MEET_IDS 的武將不看 picked（原句取得到也換）。
 * 呼叫端要先用這個結果、再退回原句（pick），否則覆寫的武將拿不到新句。
 */
export function firstYearOnlyMeetLineText(
    generalId: string,
    picked: boolean,
    skipActive: boolean,
    lookup: MeetTextLookup,
): string | null {
    if (!isFirstYearMeetLinesOn() || !skipActive || !FIRST_YEAR_ONLY_SET.has(generalId)) return null;
    if (picked && !FIRST_YEAR_OVERRIDE_SET.has(generalId)) return null;
    return usable(generalId, lookup(firstYearOnlyMeetKey(generalId)));
}
