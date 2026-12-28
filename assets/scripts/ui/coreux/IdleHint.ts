/**
 * IdleHint — 第一年過後，大廳提示一次「很久沒用的現成功能」（預覽版 ?idleHints=1，預設關）。
 *
 * 只看存檔裡本來就有的使用紀錄（不加欄位）：征伐＝各勢力的 campaignSeason；政務＝domesticLog.lastSeason。
 * 「提示過」只記在記憶體：一季最多一則、同一個功能這次遊玩只提一次，重新整理會再提。
 */
import { Node } from 'cc';
import moraleRule from '../../../resources/data/morale-unrest-warning.json';
import { mountUiPopup } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiWrite } from '../kit/UiKitNodes';
import { uxText, type UxLookup } from './UxText';

/** 連續幾季沒用才提（暫定） */
export const IDLE_SEASONS = 4;
/** 第一年是季序 0～3 */
const FIRST_YEAR_SEASONS = 4;

export type IdleFeature = 'campaign' | 'domestic';

export interface IdleHintState {
    readonly season: number;
    readonly inFirstYear: boolean;
    /** 各功能最後一次使用的季序；從沒用過是 null */
    readonly lastUsed: Readonly<Record<IdleFeature, number | null>>;
    readonly unlocked: (feature: IdleFeature) => boolean;
    /** 民心預警開著而且目前偏低（dc-38），或功能引導開著（dc-39）：這時不出聲 */
    readonly otherHint: boolean;
}

export const IDLE_HINT_ORDER: readonly IdleFeature[] = ['campaign', 'domestic'];

export function idleHintEnabled(preview: boolean, search = ''): boolean {
    return preview && /[?&]idleHints=1(&|$)/.test(search);
}

export function otherHintActive(search: string, morale: number | null): boolean {
    if (/[?&](featureIntro|moraleWarnDemo)=1(&|$)/.test(search)) return true;
    return /[?&]moraleWarn=1(&|$)/.test(search) && morale !== null && morale < moraleRule.threshold;
}

export function lastCampaignSeason(nations: readonly { readonly campaignSeason?: number }[]): number | null {
    const used = nations.map((n) => n.campaignSeason).filter((s): s is number => typeof s === 'number');
    return used.length ? Math.max(...used) : null;
}

export function pickIdleFeature(state: IdleHintState, done: ReadonlySet<IdleFeature>): IdleFeature | null {
    if (state.inFirstYear || state.otherHint || state.season < FIRST_YEAR_SEASONS) return null;
    return IDLE_HINT_ORDER.find((f) => {
        const last = state.lastUsed[f];
        const idle = last === null ? state.season : state.season - last;
        return !done.has(f) && state.unlocked(f) && idle >= IDLE_SEASONS;
    }) ?? null;
}

export const IDLE_HINT_ZH: Readonly<Record<string, string>> = {
    'ui.idle_hint.title': '這一季可以做什麼',
    'ui.idle_hint.campaign': '有一陣子沒出征了，這一季可以看看要打誰。',
    'ui.idle_hint.domestic': '有一陣子沒派內政差事了，這一季可以安排一件。',
    'ui.idle_hint.go': '帶我去',
    'ui.idle_hint.later': '知道了',
};

export function openIdleHint(host: Node, feature: IdleFeature, go: () => void, lookup?: UxLookup): void {
    const t = uxText(IDLE_HINT_ZH, lookup);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'idle_hint', size: 'small', title: { literal: t('ui.idle_hint.title') },
        buttons: [
            { id: 'idle_hint.go', role: 'primary', text: { literal: t('ui.idle_hint.go') } },
            { id: 'idle_hint.later', role: 'secondary', text: { literal: t('ui.idle_hint.later') } },
        ],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close') popup.destroy();
        else if (event.type === 'press') {
            popup.destroy();
            if (event.id === 'idle_hint.go') go();
        }
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const label = uiLabel(body, 'Text');
        uiWrite(label, t(`ui.idle_hint.${feature}`), { x: 0, y: 0, w: width, h: height }, 18, true);
        uiInk(label, uiMaterial(popup.node), false);
    }
    const size = popup.contentSize();
    draw(size.width, size.height);
}

/** 同一局（同一個 session 物件）提過什麼 */
const shown = new WeakMap<object, { season: number; done: Set<IdleFeature> }>();

/** 條件到了就開一則並記下；回傳開了哪一個 */
export function offerIdleHint(game: object, host: Node, state: IdleHintState, go: (feature: IdleFeature) => void, lookup?: UxLookup): IdleFeature | null {
    const memory = shown.get(game) ?? { season: -1, done: new Set<IdleFeature>() };
    if (memory.season === state.season) return null;
    const feature = pickIdleFeature(state, memory.done);
    if (!feature) return null;
    memory.season = state.season;
    memory.done.add(feature);
    shown.set(game, memory);
    openIdleHint(host, feature, () => go(feature), lookup);
    return feature;
}
