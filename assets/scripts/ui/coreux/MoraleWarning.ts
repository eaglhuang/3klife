/** 民心預警的文字與警告彈窗（ui/kit）。沒有減稅入口、巡察只是隨機任務，所以彈窗只放「知道了」。 */
import { Node } from 'cc';
import type { MoraleUnrestView } from '../../core/systems/MoraleUnrestWarning';
import { mountUiPopup } from '../kit/UiPopup';
import { uiLabel, uiNode, uiWrite } from '../kit/UiKitNodes';
import { uxText, type UxLookup } from './UxText';

export const MORALE_WARN_ZH = {
    'ui.morale_warn.low': '低於 {0}，小心民變（暫定）',
    'ui.morale_warn.left': '偏低，再 {0} 季出事（暫定）',
    'ui.morale_warn.due': '已達民變條件（暫定）',
    'ui.morale_warn.title': '民心不穩',
    'ui.morale_warn.body': '民心 {0}，已經連續 {1} 季低於 {2}。再 {3} 季不回升，就會民變。',
    'ui.morale_warn.note': '（規則暫定，還沒有實際效果）',
    'ui.morale_warn.demo': '（試看畫面，數字是假的）',
    'ui.morale_warn.ok': '知道了',
} as const;

/** 太守府民心格下面那一行 */
export function moraleWarnLine(v: MoraleUnrestView, lookup?: UxLookup): string {
    const t = uxText(MORALE_WARN_ZH, lookup);
    if (v.level === 'due') return t('ui.morale_warn.due');
    return v.seasonsLeft === null ? t('ui.morale_warn.low', String(v.threshold)) : t('ui.morale_warn.left', String(v.seasonsLeft));
}

export function moraleWarnBody(v: MoraleUnrestView, lookup?: UxLookup): string {
    const t = uxText(MORALE_WARN_ZH, lookup);
    const body = t('ui.morale_warn.body', String(v.morale), String(v.streak ?? 0), String(v.threshold), String(v.seasonsLeft ?? 0));
    return `${body}\n${t(v.demo ? 'ui.morale_warn.demo' : 'ui.morale_warn.note')}`;
}

/** 第 2 季的警告彈窗 */
export function openMoraleWarning(host: Node, v: MoraleUnrestView, lookup?: UxLookup): void {
    const t = uxText(MORALE_WARN_ZH, lookup);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'morale_warning', size: 'small', title: { literal: t('ui.morale_warn.title') },
        buttons: [{ id: 'morale_warn.ok', role: 'primary', text: { literal: t('ui.morale_warn.ok') } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'morale_warn.ok')) popup.destroy();
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        uiWrite(uiLabel(body, 'Text'), moraleWarnBody(v, lookup), { x: 0, y: 0, w: width, h: height }, 18, true);
    }
    const size = popup.contentSize();
    draw(size.width, size.height);
}
