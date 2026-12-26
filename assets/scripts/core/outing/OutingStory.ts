/**
 * OutingStory — 出巡「這趟的故事」總結頁的純邏輯（不 import 'cc'）
 *
 * 路線只來自執行期 session（OutingSession.route），不進存檔；中斷後的自動撤退沒有路線，就不出總結頁。
 * 文字一律是「翻譯鍵＋中文後備＋{0}{1} 佔位」：句子用模板填空，不字串相加。
 * 翻譯由呼叫端的 resolve 決定（畫面傳 tr，測試傳原樣）。
 */
import type { OutingStageKind } from './OutingStageFlow';
import { resultToDelta } from './OutingWriteback';
import { retreatDelta } from './OutingRetreat';

/** 路線上的一站（執行期紀錄） */
export interface OutingRouteStop {
    stageIndex: number;
    kind: OutingStageKind;
    /** 出巡地名（抵達站用） */
    place: string;
    /** 事件標題（中文後備）與翻譯鍵 */
    title: string;
    titleKey?: string;
    success: boolean;
}

/** 最大收穫（只挑一項）：有盲盒先顯示盒子；否則民心；都沒有就說沒有 */
export type OutingHarvest =
    | { kind: 'box'; boxName: string }
    | { kind: 'morale'; amount: number }
    | { kind: 'none' };

export interface OutingStoryView {
    /** 路線節點（依序連線）；success 決定節點顏色 */
    nodes: Array<{ text: string; success: boolean }>;
    /** 每段一句話（與路線站數一致） */
    lines: string[];
    /** 最大收穫一句 */
    harvest: string;
    retreated: boolean;
}

/** 翻譯函式：key 沒有就直接回中文後備 */
export type OutingStoryResolve = (key: string | undefined, zh: string) => string;

/** 每段模板的中文後備；{0}＝出巡地名，{1}＝事件標題 */
const SEG_ZH: Record<OutingStageKind, { win: string; lose: string }> = {
    arrive: { win: '抵達{0}，一切順利。', lose: '抵達{0}，先吃了點小虧。' },
    progress: { win: '途中遇上「{1}」，應付得宜。', lose: '途中遇上「{1}」，沒能如願。' },
    closing: { win: '收尾的「{1}」，圓滿收場。', lose: '收尾的「{1}」，留下遺憾。' },
};

const HARVEST_ZH = {
    box: '最大收穫：{0}',
    morale: '最大收穫：民心 +{0}',
    none: '這趟沒有特別的收穫。',
};

/** 每段模板的翻譯鍵：ui.outing.story.seg.{arrive|progress|closing}.{win|lose} */
export function storyLineKey(kind: OutingStageKind, success: boolean): string {
    return `ui.outing.story.seg.${kind}.${success ? 'win' : 'lose'}`;
}

/** 佔位替換（只替換 {n}，不拼句子） */
export function fillTemplate(tpl: string, args: ReadonlyArray<string | number>): string {
    let s = tpl;
    args.forEach((a, i) => { s = s.split(`{${i}}`).join(String(a)); });
    return s;
}

/** 最大收穫：盲盒優先；沒盒子就看民心（撤退七成、跟寫回同一條規則） */
export function harvestOf(
    r: { wins: number; stages: number; rewardMult: number; perfect: boolean; retreated: boolean },
    boxName: string | null,
): OutingHarvest {
    if (boxName) return { kind: 'box', boxName };
    const full = resultToDelta(r.wins, r.stages, r.rewardMult, r.perfect);
    const delta = r.retreated ? retreatDelta(full) : full;
    const morale = delta.morale ?? 0;
    return morale > 0 ? { kind: 'morale', amount: morale } : { kind: 'none' };
}

/** 組總結頁文字；沒有路線（例如自動撤退的結算）回 null，呼叫端就跳過總結頁 */
export function buildOutingStory(
    stops: readonly OutingRouteStop[],
    harvest: OutingHarvest,
    retreated: boolean,
    resolve: OutingStoryResolve,
): OutingStoryView | null {
    if (stops.length === 0) return null;
    const nodes = stops.map((s) => ({
        text: s.kind === 'arrive' ? resolve(undefined, s.place) : resolve(s.titleKey, s.title),
        success: s.success,
    }));
    const lines = stops.map((s) => {
        const tpl = SEG_ZH[s.kind][s.success ? 'win' : 'lose'];
        const placeText = resolve(undefined, s.place);
        const titleText = resolve(s.titleKey, s.title);
        return fillTemplate(resolve(storyLineKey(s.kind, s.success), tpl), [placeText, titleText]);
    });
    const harvestText = harvest.kind === 'box'
        ? fillTemplate(resolve('ui.outing.story.harvest.box', HARVEST_ZH.box), [harvest.boxName])
        : harvest.kind === 'morale'
            ? fillTemplate(resolve('ui.outing.story.harvest.morale', HARVEST_ZH.morale), [harvest.amount])
            : resolve('ui.outing.story.harvest.none', HARVEST_ZH.none);
    return { nodes, lines, harvest: harvestText, retreated };
}
