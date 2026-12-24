// @spec-source → PROG-2-12623 生活圈結親生子畫面接線（草稿，待使用者審）
/**
 * LineageDojoCandidates — 道場頁底部的「候補名單」唯讀列（生活圈知己結親所生的子嗣）。
 * 資料：session.lifeDojoCandidates()；子嗣不是武將、不可招募，這裡只顯示，沒有任何按鈕。
 * 直式寬度：一列最多 3 位，超出以「+N」收；文字用 SHRINK 不溢出。
 */
import { services } from '../../../core/managers/ServiceLoader';
import { dojoCandidateRows, type DojoCandidateRow } from '../../life/LifeBondsUiModel';
import { lifeColor } from '../../life/cocos/LifeLayerUi';
import { addLineageNode, lineageLabel, type LineageTextTranslator } from './LineageTreePageView';
import type { Node } from 'cc';

export const DOJO_CANDIDATES_NODE_NAME = 'DojoCandidates';
const MAX_SHOWN = 3;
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

/** 畫在 body 底部（高度比例 yFrac 由下往上）；沒有候補時隱藏節點 */
export function paintDojoCandidates(body: Node, rows: readonly DojoCandidateRow[], width: number, height: number, translate: LineageTextTranslator): void {
    const tr = (key: string): string => {
        const s = translate(key);
        return s === key ? (FALLBACK[key] ?? key) : s;
    };
    const lineH = Math.max(18, Math.round(height * 0.035));
    const node = addLineageNode(body, DOJO_CANDIDATES_NODE_NAME, 0, -height / 2 + lineH * (MAX_SHOWN + 2) / 2 + 4, width * 0.9, lineH * (MAX_SHOWN + 2));
    node.active = rows.length > 0;
    if (rows.length === 0) return;
    const lines = [`♪ ${tr('lineage.dojo.candidates.title')} (${rows.length})`];
    for (const r of rows.slice(0, MAX_SHOWN)) {
        lines.push(tr('lineage.dojo.candidates.row').replace('{a}', r.parentNames[0]).replace('{b}', r.parentNames[1]).replace('{n}', String(r.ageSeasons)));
    }
    if (rows.length > MAX_SHOWN) lines.push(`+${rows.length - MAX_SHOWN}`);
    const label = lineageLabel(node, 'Text', 0, 0, width * 0.9, lineH * (MAX_SHOWN + 2), lineH - 2, TEXT_COLOR);
    label.string = lines.join('\n');
}
