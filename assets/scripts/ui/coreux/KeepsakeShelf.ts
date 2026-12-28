// @spec-source → 羈絆收藏懷念館總規格（1226）第二部收藏庫（規格檔不在本倉）；dc-44 信物收藏第一版（預覽）
/**
 * KeepsakeShelf — 信物收藏庫（7 件）的大廳入口與彈窗（預覽版 ?keepsake=1，預設關）。
 *
 * - 清單與名稱在 resources/data/keepsake-shelf.provisional.json（暫定），取得條件在 shared/collection/KeepsakeShelfData.ts。
 * - 收藏寫入既有 COL 框架（collectionState，不新增欄位）；拿過的件不收回；舊存檔第一次進大廳依現有紀錄補記。
 * - 只顯示：不發獎勵、不給加成、不進戰鬥。「擺一件到大廳」「點開看當時的事」需要存檔欄位，尚未做。
 */
import { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { isApiFail } from '../../shared/api/ApiProtocol';
import {
    KEEPSAKE_SHELF_ID, SHELF, keepsakeShelfEnabled, planShelfSync, shownIds,
    type KeepsakeFacts,
} from '../../shared/collection/KeepsakeShelfData';
import { mountUiPopup } from '../kit/UiPopup';
import { mountUiButton } from '../kit/UiButton';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPx, uiWrite } from '../kit/UiKitNodes';
import { showUiToast } from '../kit/UiStatus';
import { uxText, type UxLookup } from './UxText';
import { PLAYER_SELLER_ID } from '../../core/economy/PlayerMarketListing';
import type { GameSession } from '../../core/managers/GameSession';

export { keepsakeShelfEnabled, SHELF };
export type { KeepsakeFacts };

/** 從目前紀錄現算（大廳收藏庫與圖鑑信物頁共用） */
export function keepsakeFactsOf(session: GameSession): KeepsakeFacts {
    return {
        anyWin: session.roster.some((g) => ((g as { battleRecord?: { wins?: number } }).battleRecord?.wins ?? 0) > 0),
        sworn: session.swornState().pacts.length > 0,
        grade: session.lastAcademyGraduate?.grade ?? null,
        outing: session.hasOutingRecord,
        worked: Object.keys(session.lifeWorkQuota.counts).length > 0,
        traded: session.groceryMarket.log.length > 0
            || session.marketListings.some((l) => l.buyerId === PLAYER_SELLER_ID || (l.sellerId === PLAYER_SELLER_ID && l.settledAt !== null)),
    };
}

/** 介面用的繁中後備（清單的名稱與取得方式另由資料檔提供，見 shelfZh） */
const CHROME_ZH: Readonly<Record<string, string>> = {
    'ui.keepsake.title': '信物收藏（{0}／{1}）',
    'ui.keepsake.note': '只顯示；收藏不影響遊戲。',
    'ui.keepsake.ok': '收好了',
    'ui.keepsake.entry': '收藏 {0}/{1}',
    'ui.keepsake.owned': '已得 ◆ {0}',
    'ui.keepsake.locked': '未得 ◇ {0}：{1}',
    'ui.keepsake.unlocked_toast': '收錄信物：{0}',
};

const shelfZh = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const item of SHELF) {
        out[item.nameKey] = item.nameZh;
        out[item.howKey] = item.howZh;
        out[item.storyKey] = item.storyZh;
    }
    return out;
};

const TABLE: Readonly<Record<string, string>> = { ...CHROME_ZH, ...shelfZh() };

/** 收藏讀寫（大廳用）：查收藏、補記現有紀錄、新件跳提示；回傳目前收藏的件 */
export interface KeepsakeStore {
    sync(facts: KeepsakeFacts): Promise<{ collected: string[]; added: string[] }>;
}

export function liveKeepsakeStore(): KeepsakeStore {
    return {
        async sync(facts) {
            const api = services().api;
            const res = await api.query<{ entries: { entryId: string; unlocked: boolean }[] }>('collection.get', { collectionId: KEEPSAKE_SHELF_ID });
            const collected = isApiFail(res) ? [] : res.result.entries.filter((e) => e.unlocked).map((e) => e.entryId);
            const added: string[] = [];
            for (const write of planShelfSync(facts, collected)) {
                try {
                    const r = await api.cmd('collection.unlock', { ...write });
                    if (!isApiFail(r) && (r.result as { added?: boolean }).added) added.push(write.entryId);
                } catch (err) {
                    console.warn('[KeepsakeShelf] 收錄失敗', err);
                }
            }
            const t = uxText(TABLE);
            // 舊存檔第一次會一口氣補好幾件：合成一則提示
            const names = SHELF.filter((s) => added.includes(s.id)).map((s) => t(s.nameKey));
            if (names.length > 0) showUiToast({ text: { literal: t('ui.keepsake.unlocked_toast', names.join('、')) }, tone: 'success', keepIfCovered: true });
            return { collected: [...collected, ...added], added };
        },
    };
}

/** 文字：收藏的件（含拿過的）＝已得，其餘未得；已得的件附來歷句 */
export function keepsakeShelfText(facts: KeepsakeFacts, lookup?: UxLookup, collectedIds: readonly string[] = []): { title: string; body: string } {
    const t = uxText(TABLE, lookup);
    const shown = shownIds(facts, collectedIds);
    const lines: string[] = [];
    for (const item of SHELF) {
        const name = t(item.nameKey);
        if (shown.has(item.id)) lines.push(t('ui.keepsake.owned', name), '　' + t(item.storyKey));
        else lines.push(t('ui.keepsake.locked', name, t(item.howKey)));
    }
    lines.push(t('ui.keepsake.note'));
    return { title: t('ui.keepsake.title', String(shown.size), String(SHELF.length)), body: lines.join('\n') };
}

/** 大廳左緣的入口鈕（排在「天下大勢」鈕下面）；件數照收藏＋現有紀錄；有 store 時開的同時補記 */
export function mountKeepsakeEntry(hall: Node, popupParent: Node, facts: () => KeepsakeFacts, lookup?: UxLookup, store?: KeepsakeStore): void {
    if (hall.getChildByName('KeepsakeEntry')) return;
    const t = uxText(TABLE, lookup);
    const root = uiNode(hall, 'KeepsakeEntry');
    let collected: string[] = [];
    const label = (): string => t('ui.keepsake.entry', String(shownIds(facts(), collected).size), String(SHELF.length));
    const button = mountUiButton(root, { id: 'lobby.keepsake', role: 'secondary', text: { literal: label() } },
        (event) => {
            if (event.type !== 'press') return;
            if (!store) { openKeepsakeShelf(popupParent, facts(), lookup, collected); return; }
            void pull().then(() => { if (root.isValid && popupParent.isValid) openKeepsakeShelf(popupParent, facts(), lookup, collected); });
        });
    // 等回應時大廳可能已關；讀不到收藏就照現有紀錄顯示
    const pull = async (): Promise<void> => {
        try {
            collected = (await store!.sync(facts())).collected;
        } catch (err) {
            console.warn('[KeepsakeShelf] 讀取收藏失敗', err);
        }
        if (root.isValid) button.update({ id: 'lobby.keepsake', role: 'secondary', text: { literal: label() } });
    };
    if (store) void pull();
    const draw = (): void => {
        const size = uiHostSize(hall);
        if (size.width <= 0) return;
        const w = uiPx(96);
        button.place(-size.width / 2 + uiHostInsets(hall).left + uiPx(8) + w / 2, size.height * 0.12 - uiPx(52), w, uiPx(44));
    };
    uiLifetime(hall, root, draw, () => button.destroy());
    draw();
}

export function openKeepsakeShelf(host: Node, facts: KeepsakeFacts, lookup?: UxLookup, collectedIds: readonly string[] = []): void {
    const t = uxText(TABLE, lookup);
    const view = keepsakeShelfText(facts, lookup, collectedIds);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'keepsake_shelf', size: 'full', title: { literal: view.title },
        buttons: [{ id: 'keepsake.ok', role: 'primary', text: { literal: t('ui.keepsake.ok') } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'keepsake.ok')) popup.destroy();
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const label = uiLabel(body, 'Text');
        uiWrite(label, view.body, { x: 0, y: 0, w: width, h: height }, 17, true);
        uiInk(label, uiMaterial(popup.node), false);
    }
    // 同鍵已開著時拿到原本那個，內容不重掛
    if (popup.content.getChildByName('Body')) return;
    const size = popup.contentSize();
    draw(size.width, size.height);
}
