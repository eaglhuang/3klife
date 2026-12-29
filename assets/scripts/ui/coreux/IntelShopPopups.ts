// @spec-source → 情報購買（PROG-2-11359）；外交頁入口
/** IntelShopPopups — 選檔位 → 確認花費 → 看下一季動向。彈窗與按鈕全用 ui/kit。 */
import type { Label, Node } from 'cc';
import { intelText, rumorEnemyFactorOf } from '../../core/systems/IntelService';
import type { NationState } from '../../core/systems/RivalNations';
import { uiConfirm, mountUiPopup } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiString, uiWrite } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { UI_KIT } from '../kit/UiKitLogic';
import { boughtLines, canPlant, intelOffers, resultActions, FALSE_INTEL_TUNING, plantRumor, purchaseIntel, type IntelOffer, type IntelResultAction, type IntelShopPort, type IntelShortcuts } from './IntelPurchaseModel';

export interface IntelShopTarget {
    readonly nationId: string;
    readonly leaderName: string;
    readonly nations: readonly NationState[];
    readonly names: Readonly<Record<string, string>>;
}

/** 開選檔位的彈窗；玩家選一檔就回該檔，關掉回 null */
function pickTier(parent: Node, port: IntelShopPort, target: IntelShopTarget, silver: number, offers: readonly IntelOffer[]): Promise<IntelOffer | null> {
    return new Promise((resolve) => {
        const owned = offers.some((o) => o.due <= 0);
        let picked: IntelOffer | null = null;
        const popup = mountUiPopup(parent, {
            key: `intel:${target.nationId}`, size: 'small', close: { corner: true, mask: true },
            title: { key: 'ui.intel.title', zhTW: '打聽{0}（持有銀兩 {1}）', args: [target.leaderName, String(silver)] },
            buttons: offers.map((o, i) => {
                const name = intelText(o.tier.nameKey, port.locale());
                const text: UiText = o.due <= 0 ? { key: 'ui.intel.tier_known', zhTW: '{0}（已知）', args: [name] }
                    : owned ? { key: 'ui.intel.tier_upgrade', zhTW: '{0} 補 {1}', args: [name, String(o.due)] }
                        : { key: 'ui.intel.tier_price', zhTW: '{0} {1}', args: [name, String(o.due)] };
                return { id: `intel.${o.tier.id}`, role: i === 0 ? 'primary' : 'secondary', text };
            }),
        }, (event) => {
            if (event.type === 'press') picked = offers.find((o) => `intel.${o.tier.id}` === event.id) ?? null;
            else if (event.type !== 'close') return;
            popup.destroy();
            resolve(picked);
        });
    });
}

export async function openIntelShop(parent: Node, port: IntelShopPort, target: IntelShopTarget, shortcuts?: IntelShortcuts): Promise<void> {
    const seen = boughtLines(port, target.nationId);
    const offers = intelOffers(port, target.nationId);
    const known = (): Promise<void> => showResult(parent, port, target, { literal: (seen ?? []).join('\n') }, shortcuts);
    // 已經買到頂：直接看
    if (seen && offers.every((o) => o.due <= 0)) return known();
    const offer = await pickTier(parent, port, target, await port.silver(), offers);
    if (!offer) return;
    if (offer.due <= 0) return known();
    const answer = await uiConfirm(parent, {
        key: 'intel.pay', title: { literal: intelText(offer.tier.nameKey, port.locale()) },
        body: { key: 'ui.intel.confirm_body', zhTW: '花 {0} 銀兩打聽{1}下一季的動向？', args: [String(offer.due), target.leaderName] },
        confirm: { key: 'ui.intel.confirm_yes', zhTW: '打聽' }, cancel: { key: 'ui.kit.back', zhTW: '返回' },
    });
    if (answer !== 'confirm') return;
    const bought = await purchaseIntel(port, target.nations, target.names, target.nationId, offer.tier.id);
    if (bought.ok) return showResult(parent, port, target, { literal: bought.lines.join('\n') }, shortcuts);
    await notice(parent, port, target, bought.reason === 'no_silver' ? NO_SILVER
        : bought.reason === 'nothing_new' ? { key: 'ui.intel.nothing_new', zhTW: '探子沒打聽到更多，這次不收錢。' }
            : { key: 'ui.intel.unavailable', zhTW: '這個門路現在打聽不了。' });
}

const NO_SILVER: UiText = { key: 'ui.intel.no_silver', zhTW: '銀兩不足，打聽不到消息。' };

async function notice(parent: Node, port: IntelShopPort, target: IntelShopTarget, body: UiText): Promise<void> {
    await uiConfirm(parent, { key: 'intel.notice', title: titleOf(port, target), body, confirm: DONE });
}

const DONE: UiText = { key: 'ui.intel.done', zhTW: '知道了' };

function titleOf(port: IntelShopPort, target: IntelShopTarget): UiText {
    return { literal: intelText('intel.title', port.locale()).replace('{nation}', target.leaderName) };
}

const ACTION_TEXT: Record<IntelResultAction, UiText> = {
    'intel.defend': { key: 'ui.intel.go_defend', zhTW: '準備防守' },
    'intel.diplomacy': { key: 'ui.intel.go_diplomacy', zhTW: '去外交' },
    'intel.rumor_false': { key: 'ui.intel.false_open', zhTW: '放假消息' },
};

/** 情報內容＋下一步按鈕；回玩家按的那顆，直接關掉回 null */
function pickNext(parent: Node, title: UiText, body: UiText, actions: readonly IntelResultAction[]): Promise<IntelResultAction | null> {
    return new Promise((resolve) => {
        let label: Label | null = null;
        let picked: IntelResultAction | null = null;
        const write = (width: number, height: number): void => {
            if (!label) return;
            uiWrite(label, uiString(body), { x: 0, y: 0, w: width, h: height }, UI_KIT.bodyFont, true);
            uiInk(label, uiMaterial(label.node), false);
        };
        const popup = mountUiPopup(parent, {
            key: 'intel.result', size: 'medium', title, close: { corner: true, mask: true },
            buttons: actions.map((id, i) => ({ id, role: i === 0 ? 'primary' : 'secondary', text: ACTION_TEXT[id] })),
        }, (event) => {
            if (event.type === 'relayout') { write(event.width, event.height); return; }
            if (event.type === 'press') picked = actions.find((id) => id === event.id) ?? null;
            else if (event.type !== 'close') return;
            popup.destroy();
            resolve(picked);
        });
        label = uiLabel(popup.content, 'Body');
        write(popup.contentSize().width, popup.contentSize().height);
    });
}

/** 放假消息前的說明：花費與兩種下場的倍率都從資料檔帶入 */
export function falseIntelBody(leaderName: string): UiText {
    return {
        key: 'ui.intel.false_body_command',
        zhTW: '花 {0} 銀兩放消息給{1}。信了，下一季衝著你的壞事落空，你下次打他時敵方戰力 ×{2}；被識破則 ×{3}。親自指揮時敵方戰力不受影響。',
        args: [String(FALSE_INTEL_TUNING.cost), leaderName, String(rumorEnemyFactorOf(true)), String(rumorEnemyFactorOf(false))],
    };
}

/** 情報內容；可以直接去備戰、外交，或放假消息 */
async function showResult(parent: Node, port: IntelShopPort, target: IntelShopTarget, body: UiText, shortcuts?: IntelShortcuts): Promise<void> {
    const actions = resultActions(shortcuts, canPlant(port, target.nations, target.nationId));
    const next = await pickNext(parent, titleOf(port, target), body, actions);
    if (next === 'intel.defend') shortcuts?.defend?.();
    if (next === 'intel.diplomacy') shortcuts?.diplomacy();
    if (next !== 'intel.rumor_false') return;
    const sure = await uiConfirm(parent, {
        key: 'intel.false', title: { key: 'ui.intel.false_open', zhTW: '放假消息' },
        body: falseIntelBody(target.leaderName),
        confirm: { key: 'ui.intel.false_yes', zhTW: '放出去' }, cancel: { key: 'ui.kit.back', zhTW: '返回' },
    });
    if (sure !== 'confirm') return;
    const done = await plantRumor(port, target.nations, target.nationId);
    await notice(parent, port, target, done === 'ok' ? { key: 'ui.intel.false_done', zhTW: '消息放出去了，信不信下一季見。' }
        : done === 'no_silver' ? { key: 'ui.intel.false_poor', zhTW: '銀兩不足，消息放不出去。' }
            : { key: 'ui.intel.false_unavailable', zhTW: '現在放不了假消息。' });
}
