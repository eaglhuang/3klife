// @spec-source → PROG-2-12623 生活圈結親生子畫面接線（草稿，待使用者審）
/**
 * LineageDojoCandidates — 道場頁底部的「候補名單」唯讀列（生活圈知己結親所生的子嗣）。
 * 資料：session.lifeDojoCandidates()；子嗣不是武將、不可招募，這裡只顯示，沒有任何按鈕。
 * 直式寬度：一列最多 3 位，超出以「+N」收；文字用 SHRINK 不溢出。
 */
import { services } from '../../../core/managers/ServiceLoader';
import { dojoCandidateRows, type DojoCandidateRow } from '../../life/LifeBondsUiModel';
import { lifeColor } from '../../life/cocos/LifeLayerUi';
import { addLineageNode, lineageLabel, LINEAGE_TITAN_TEXT, type LineageTextTranslator } from './LineageTreePageView';
import { resolveMaterialScope } from '../../core/MaterialPlateLogic';
import type { Node } from 'cc';

export const DOJO_CANDIDATES_NODE_NAME = 'DojoCandidates';
const TEXT_COLOR = lifeColor('lifeTealDeep');
const FALLBACK: Readonly<Record<string, string>> = {
    'lineage.dojo.candidates.title': '候補名單',
    'lineage.dojo.candidates.row': '{a}與{b}之子　{n}季',
};

/** 取目前存檔的候補名單列；沒有工作階段或沒有子嗣回空陣列 */
export function dojoCandidateRowsFromSession(): DojoCandidateRow[] {
    try {
        const s = services().session;
        const nameOf = (id: string): string => s.roster.find((g) => g.id === id)?.name ?? id;
        return dojoCandidateRows(s.lifeDojoCandidates(), nameOf, s.gameTime.totalSeasonsElapsed);
    } catch {
        return [];
    }
}

/** 名單放哪、幾列、多大字，由呼叫端排版時決定（要避開子女排） */
export interface DojoCandidatesBox {
    x: number;
    y: number;
    width: number;
    height: number;
    font: number;
    maxShown: number;
}

/** 名單行數：標題（含總數）＋最多 maxShown 列 */
export function dojoCandidateLines(count: number, maxShown: number): number {
    return count > 0 ? 1 + Math.min(count, maxShown) : 0;
}

export function paintDojoCandidates(body: Node, rows: readonly DojoCandidateRow[], box: DojoCandidatesBox, translate: LineageTextTranslator): void {
    const tr = (key: string): string => {
        const s = translate(key);
        return s === key ? (FALLBACK[key] ?? key) : s;
    };
    const node = addLineageNode(body, DOJO_CANDIDATES_NODE_NAME, box.x, box.y, box.width, box.height);
    node.active = rows.length > 0;
    if (rows.length === 0) return;
    const lines = [`♪ ${tr('lineage.dojo.candidates.title')} (${rows.length})`];
    for (const r of rows.slice(0, box.maxShown)) {
        lines.push(tr('lineage.dojo.candidates.row').replace('{a}', r.parentNames[0]).replace('{b}', r.parentNames[1]).replace('{n}', String(r.ageSeasons)));
    }
    const ink = resolveMaterialScope(body) === 'titan' ? LINEAGE_TITAN_TEXT : TEXT_COLOR;
    const label = lineageLabel(node, 'Text', 0, 0, box.width, box.height, box.font, ink);
    label.string = lines.join('\n');
}
