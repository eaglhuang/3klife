import { inspiredTacticName } from './InspiredTacticMap';
import { skillNameOf } from './skill/SkillCatalog';

/**
 * 戰法查不到名稱時的後備名：畫面顯示「無名戰法」，不露內部代號；開發模式印警告帶代號。
 * 純模組（伺服器重演也會載到），翻譯與開發旗標由宿主注入。
 */
export const TACTIC_UNNAMED_KEY = 'ui.tactic.unnamed';
const FALLBACK_ZH_TW = '無名戰法';
const CODE = /^(tactic-|TACA?_|TACTIC_)/;

let translate: ((key: string) => string) | null = null;
let dev = false;
const warned = new Set<string>();

export function setTacticFallbackHost(host: { t: ((key: string) => string) | null; dev: boolean }): void {
    translate = host.t;
    dev = host.dev;
}

export function unnamedTacticName(id: string): string {
    // 呼叫端的查名表沒有時，先找支援卡戰法語系鍵（TACA_xx 只有這裡有名稱）與共用名表
    const key = `ui.academy.flow.tactic.${id}`;
    const own = translate?.(key);
    if (own && own !== key) return own;
    const known = skillNameOf(id) ?? inspiredTacticName(id);
    if (known) return known;
    if (dev && !warned.has(id)) {
        warned.add(id);
        console.warn(`[TacticName] 戰法查不到名稱：${id}`);
    }
    const text = translate?.(TACTIC_UNNAMED_KEY);
    return text && text !== TACTIC_UNNAMED_KEY ? text : FALLBACK_ZH_TW;
}

/** 舊資料欄位裡可能是中文招名，也可能是代號：代號才換後備名 */
export function tacticLabelOrUnnamed(value: string): string {
    return CODE.test(value) ? unnamedTacticName(value) : value;
}
