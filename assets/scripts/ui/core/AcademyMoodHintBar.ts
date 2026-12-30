// @spec-source → 學府培育心情低落提示條（academy-gap-audit-1211 A5；12/04 裁決「加心情」；flow 總覽 39 號）
/**
 * AcademyMoodHintBar — 學府心情低落提示條（獨立元件，純邏輯，不依賴 cc，不接畫面）。
 *
 * 做三件事：
 * 1. 心情落在引擎的低落分段時才顯示（判定沿用 AcademyMoodNotice；門檻讀 academy-growth-rules.json，不寫死）。
 * 2. 顯示一句白話提示，並標出建議的動作 id：取本季可去的外出去處中，心情加成最高的一個（沿用外出選單資料）。
 *    沒有可去的去處時建議 id 為 null，仍顯示提示句。
 * 3. 心情正常時隱藏（show 為 false，文案清空）。
 *
 * 輸出 AcademyFlowViewState，節點 id 見 academy-mood-hint-bar-main.json，由 applyFlowView 套用。
 * 所有函式都是純函式：不修改傳入的快照。
 */
import { ACADEMY_GROWTH_RULES } from '../../core/systems/nurture/AcademyGrowthRules';
import { moodNotice } from '../../core/systems/nurture/AcademyMoodNotice';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { buildAcademyOutingMenuModel, type AcademyOutingMenuPickId } from './AcademyOutingMenuView';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

/** 提示句的語系鍵 */
export const ACADEMY_MOOD_HINT_TEXT_KEY = 'ui.academy.moodhint.text';

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_MOOD_HINT_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_MOOD_HINT_TEXT_KEY]: '心情差，訓練容易失敗，建議外出散心',
};

export interface AcademyMoodHintModel {
    /** 是否顯示提示條（心情落在低落分段） */
    readonly show: boolean;
    /** 目前心情分段 id（來自引擎分段） */
    readonly tierId: string;
    /** 目前心情值；快照缺值時取引擎初始值 */
    readonly mood: number;
    /** 建議的動作 id（外出去處）；不顯示或沒有可去的去處時為 null */
    readonly suggestedActionId: AcademyOutingMenuPickId | null;
}

/** 本季可去的外出去處中，心情加成（mood.max）最高者；同分取選單順序較前者。沒有則回 null。 */
function pickSuggestedActionId(snapshot: Readonly<AcademyStateSnapshot>): AcademyOutingMenuPickId | null {
    const outings = buildAcademyOutingMenuModel(snapshot).items.filter((i) => i.kind === 'outing' && i.enabled);
    let best: { id: AcademyOutingMenuPickId; gain: number } | null = null;
    for (const item of outings) {
        if (best === null || item.mood.max > best.gain) best = { id: item.id, gain: item.mood.max };
    }
    return best === null ? null : best.id;
}

/** 建立提示條資料。不修改傳入的快照。 */
export function buildAcademyMoodHintModel(snapshot: Readonly<AcademyStateSnapshot>): AcademyMoodHintModel {
    const notice = moodNotice(snapshot.mood, 0);
    return {
        show: notice.show,
        tierId: notice.tierId,
        mood: snapshot.mood ?? ACADEMY_GROWTH_RULES.mood.initial,
        suggestedActionId: notice.show ? pickSuggestedActionId(snapshot) : null,
    };
}

function textOf(lookup: AcademyFlowTextLookup, key: string): string {
    const localized = lookup(key);
    return localized === key ? (ACADEMY_MOOD_HINT_FALLBACK_ZH_TW[key] ?? key) : localized;
}

/** 把提示條資料轉成畫面節點內容：顯示與否、提示句。隱藏時文案清空。 */
export function academyMoodHintView(
    model: Readonly<AcademyMoodHintModel>,
    lookup: AcademyFlowTextLookup,
): AcademyFlowViewState {
    return {
        texts: { moodHintText: model.show ? textOf(lookup, ACADEMY_MOOD_HINT_TEXT_KEY) : '' },
        actives: { moodHintBar: model.show },
        enabled: {},
    };
}
