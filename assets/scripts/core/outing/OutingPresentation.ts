/**
 * OutingPresentation — 出巡畫面的純資料（不 import 'cc'）。
 *
 * 屬性圖示、流派配圖、路程點數、判定屬性都在這裡，畫面只讀。
 * 判定屬性與 OutingStageFlow.successRate 同一條規則：H 看武／統取高，M 看魅／智取高。
 */
import type { OutingFamily } from './OutingCardPool';
import type { OutingDistance } from './OutingStageFlow';
import { stageCount } from './OutingStageFlow';
import { STAT_ICONS } from '../../shared/StatIconConfig';

export type OutingAttrKey = 'str' | 'lea' | 'int' | 'pol' | 'cha';

/** 屬性圖示：讀 StatIconConfig 唯一來源（resources 相對路徑，載入時加 /spriteFrame） */
const statIconOf = (id: OutingAttrKey): string => STAT_ICONS.find(s => s.id === id)?.icon ?? '';
export const OUTING_ATTR_ICON: Readonly<Record<OutingAttrKey, string>> = {
    str: statIconOf('str'),
    lea: statIconOf('lea'),
    int: statIconOf('int'),
    pol: statIconOf('pol'),
    cha: statIconOf('cha'),
};

/** 屬性翻譯鍵與中文後備 */
export const OUTING_ATTR_TEXT: Readonly<Record<OutingAttrKey, { key: string; zh: string }>> = {
    str: { key: 'ui.outing.attr.str', zh: '武' },
    lea: { key: 'ui.outing.attr.lea', zh: '統' },
    int: { key: 'ui.outing.attr.int', zh: '智' },
    pol: { key: 'ui.outing.attr.pol', zh: '政' },
    cha: { key: 'ui.outing.attr.cha', zh: '魅' },
};

/** 流派配圖：目前沒有地區個別美術，先用既有場景圖依流派分（H 軍城、M 大街） */
export const OUTING_FAMILY_ART: Readonly<Record<OutingFamily, string>> = {
    H: 'life/scenes/mil_city',
    M: 'life/scenes/mkt_street',
};

export interface OutingAttrStats { str: number; lea: number; int: number; cha: number; pol?: number }

/** 本流派的判定屬性：H 取武與統較高者（同分取武），M 取魅與智較高者（同分取魅） */
export function powerAttrOf(family: OutingFamily, stats: OutingAttrStats): OutingAttrKey {
    if (family === 'H') return stats.lea > stats.str ? 'lea' : 'str';
    return stats.int > stats.cha ? 'int' : 'cha';
}

/** 路程點數（段數）：近 2、中 3、遠 4 */
export function routePoints(distance: OutingDistance): number {
    return stageCount(distance);
}

/** 五屬性依固定順序列出（武、統、智、政、魅） */
export const OUTING_ATTR_ORDER: readonly OutingAttrKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

/** 推薦理由用的最高屬性（同分依固定順序取先者） */
export function topAttrOf(stats: OutingAttrStats): { key: OutingAttrKey; value: number } {
    const val = (k: OutingAttrKey): number => stats[k] ?? 0;
    let best: OutingAttrKey = OUTING_ATTR_ORDER[0];
    OUTING_ATTR_ORDER.forEach((k) => { if (val(k) > val(best)) best = k; });
    return { key: best, value: val(best) };
}
