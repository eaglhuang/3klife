// @spec-source → 家族子嗣與血統總規格書 (doc_spec_1241) 3.1、3.2；PROG-2-9613
/**
 * MatchmakerDialog — 按「立即相看」後的說親彈窗。流程與扣款全走 MatchmakerDialogPresenter，這裡只畫。
 */
import { Node } from 'cc';
import { isAdultAge } from '../../shared/rules/AgeGate';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiWrite } from '../kit/UiKitNodes';
import type { UiButtonView } from '../kit/UiKitTypes';
import { uxText, type UxLookup } from '../coreux/UxText';
import type { MatchmakerDialogPresenter } from './MatchmakerDialogPresenter';

export const MATCHMAKER_ZH: Readonly<Record<string, string>> = {
    MATCHMAKER_FIRST_VISIT_TITLE: '紅娘叩門・喜結良緣',
    MATCHMAKER_SPRING_VISIT_TITLE: '新春說親・良緣締結',
    'ui.matchmaker.info': '聘禮 {0} 銀兩　現有 {1}　今年還能說 {2} 次',
    MATCHMAKER_SILVER_LOW_WARNING: '家族銀兩不足，媒婆說她不賒帳',
    'ui.matchmaker.used': '今年的說親名額已用完，明年請早',
    'ui.matchmaker.full': '家中眷屬已滿，這回沒能成親',
    'ui.matchmaker.confirm': '迎娶這位',
    MATCHMAKER_ACTION_DECLINE: '稍後再議',
    MATCHMAKER_GOTO_COMMERCE: '前往籌措銀兩',
};

/** 沒有符合年齡的人選時不開窗，回 null */
export function openMatchmakerDialog(host: Node, presenter: MatchmakerDialogPresenter, lookup?: UxLookup): UiPopupHandle | null {
    const t = uxText(MATCHMAKER_ZH, lookup);
    // 年齡不明一律不列
    const rows = presenter.candidates.map((c, index) => ({ c, index })).filter((r) => isAdultAge(r.c.age));
    if (!rows.length) return null;
    presenter.selectCandidate(rows[0].index);

    const titleKey = presenter.promptType === 'first-visit' ? 'MATCHMAKER_FIRST_VISIT_TITLE' : 'MATCHMAKER_SPRING_VISIT_TITLE';
    let body: Node | null = null;
    let picks: UiButtonHandle[] = [];
    let size = { width: 0, height: 0 };
    let busy = false;

    const footer = (): UiButtonView[] => {
        const blocked = !presenter.canAfford ? 'MATCHMAKER_SILVER_LOW_WARNING' : presenter.remainingOffers <= 0 ? 'ui.matchmaker.used' : null;
        const state: UiButtonView['state'] = busy ? { kind: 'busy' } : blocked ? { kind: 'disabled', reason: { literal: t(blocked) } } : { kind: 'normal' };
        const list: UiButtonView[] = [
            { id: 'matchmaker.confirm', role: 'primary', text: { literal: t('ui.matchmaker.confirm') }, state },
            { id: 'matchmaker.later', role: 'secondary', text: { literal: t('MATCHMAKER_ACTION_DECLINE') } },
        ];
        if (!presenter.canAfford) list.push({ id: 'matchmaker.commerce', role: 'tertiary', text: { literal: t('MATCHMAKER_GOTO_COMMERCE') } });
        return list;
    };
    const view = () => ({
        key: 'matchmaker_offer', size: 'full' as const, title: { literal: t(titleKey) },
        buttons: footer(), close: { corner: true, mask: false },
    });

    const close = (): void => {
        for (const p of picks) p.destroy();
        picks = [];
        popup.destroy();
        presenter.close();
    };
    const popup: UiPopupHandle = mountUiPopup(host, view(), (event) => {
        if (event.type === 'relayout') { size = { width: event.width, height: event.height }; draw(); return; }
        if (event.type === 'close') { close(); return; }
        if (event.type !== 'press') return;
        if (event.id === 'matchmaker.later') close();
        else if (event.id === 'matchmaker.commerce') { close(); presenter.gotoCommerceTask(); }
        else if (event.id === 'matchmaker.confirm' && !busy) {
            busy = true;
            popup.update(view());
            // 成不成都關窗：結果由呼叫端提示，避免同一扇窗扣第二次
            void presenter.confirmEnroll().then(close, close);
        }
    });

    function draw(): void {
        body?.destroy();
        for (const p of picks) p.destroy();
        body = uiNode(popup.content, 'Body');
        const { width, height } = size;
        const rowH = Math.min(uiPx(56), height / (rows.length + 2));
        const gap = uiPx(8);
        const info = uiLabel(body, 'Text');
        const notice = !presenter.canAfford ? t('MATCHMAKER_SILVER_LOW_WARNING') : presenter.remainingOffers <= 0 ? t('ui.matchmaker.used') : '';
        const line = t('ui.matchmaker.info', String(presenter.price), String(presenter.silverBalance), String(presenter.remainingOffers));
        uiWrite(info, notice ? `${line}\n${notice}` : line, { x: 0, y: height / 2 - rowH, w: width, h: rowH * 2 }, 16, true);
        uiInk(info, uiMaterial(popup.node), false);
        picks = rows.map(({ c, index }, i) => {
            const button = mountUiButton(body!, {
                id: `matchmaker.pick${index}`, role: 'secondary', selected: presenter.selectedPick === index,
                text: { literal: `${c.name}　${c.hint}` },
            }, (event) => {
                if (event.type !== 'press' || busy) return;
                presenter.selectCandidate(index);
                draw();
            });
            button.place(0, height / 2 - rowH * 2 - gap - rowH / 2 - i * (rowH + gap), width, rowH);
            return button;
        });
    }
    if (!popup.content.getChildByName('Body')) { size = popup.contentSize(); draw(); }
    return popup;
}
