/**
 * TacticDisplayName — 戰法顯示名的唯一取名函式（所有畫面共用，不露代號）。
 *
 * 順序：學府戰法語系鍵 → 呼叫端的戰法庫 → 學府技能表 → 靈感戰法表（含舊規格 id 反查戰法庫）→「無名戰法」。
 */
import { inspiredTacticName } from '../InspiredTacticMap';
import { TACTIC_LIBRARY_TO_SPEC_ID } from '../SortieDeploy';
import { skillNameOf } from './SkillCatalog';

export const TACTIC_UNNAMED_KEY = 'ui.tactic.unnamed';
export const TACTIC_UNNAMED_ZH_TW = '無名戰法';

/** 語系查詢：查不到時回傳原鍵 */
export type TacticTextLookup = (key: string) => string;
/** 戰法庫顯示名查詢；查無回 undefined */
export type TacticNameSource = (tacticId: string) => string | undefined;

function localized(lookup: TacticTextLookup | undefined, key: string): string | undefined {
    const text = lookup?.(key);
    return text && text !== key ? text : undefined;
}

export function tacticDisplayName(tacticId: string, lookup?: TacticTextLookup, source?: TacticNameSource): string {
    // 舊存檔的戰法清單可能直接記中文名
    if (/[\u3400-\u9fff]/.test(tacticId)) return tacticId;
    const fromSource = (id: string): string | undefined => {
        const name = source?.(id);
        return name && name !== id ? name : undefined;
    };
    return localized(lookup, `ui.academy.flow.tactic.${tacticId}`)
        ?? fromSource(tacticId)
        ?? skillNameOf(tacticId)
        ?? inspiredTacticName(tacticId)
        ?? Object.keys(TACTIC_LIBRARY_TO_SPEC_ID)
            .filter((libraryId) => TACTIC_LIBRARY_TO_SPEC_ID[libraryId] === tacticId)
            .map(fromSource)
            .find((name) => !!name)
        ?? localized(lookup, TACTIC_UNNAMED_KEY)
        ?? TACTIC_UNNAMED_ZH_TW;
}
