// @spec-source → docs/ui-ux/spec-1227b.md 第二節（popup 外框）
/**
 * CityTributePage — 各城收益總表（?cityTribute=1）：季報「各城上繳」那一行點開。
 * 外框、關閉（右上）、捲動都用 kit；數字來自季末入帳快照，這裡只排版。
 */
import { Node } from 'cc';
import type { CityTributeSnapshot } from '../../core/systems/CityTribute';
import { cityZhFallback } from '../../core/world/CityZhNames';
import worldGeo from '../../../resources/data/world-geo.v1.json';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { currentScreenCssScale } from '../core/ReadableText';
import { mountUiButton } from '../kit/UiButton';
import type { UiButtonView } from '../kit/UiKitTypes';
import type { UiBox } from '../kit/UiKitLogic';
import { cityTributeBandWidth, cityTributeDiffText, cityTributeReasonText, cityTributeRowSlots, cityTributeTableLayout, cityTributeTableLayoutAt, cityTributeTableModel, cityTributeToggleRow, cityUpgradeConfirmPress, cityUpgradeConfirmText, cityUpgradeHint, cityUpgradePickOf, type CityTributeBox, type CityTributeRowSlot, type CityTributeTableLayout, type CityTributeTableModel, type CityTributeTableRow, type CityTributeTr, type CityUpgradeBlock } from './CityTributeTableModel';
import type { CityExpView, CityLargeType, CityUpgradeResult } from '../../core/systems/CityContract';
import { scaleNameOf } from '../../core/systems/CityDevelopment';

const NAME_KEYS = new Map<string, string>((worldGeo.cities as Array<{ id: string; nameKey: string }>).map((c) => [c.id, c.nameKey] as const));

/** 城名：和大地圖同一套（tr(nameKey, 中文預設)） */
/** 城名的翻譯鍵；沒有就用城 id */
export const cityTributeNameKey = (cityId: string): string => NAME_KEYS.get(cityId) ?? cityId;

export function cityTributeNameOf(tr: CityTributeTr): (cityId: string) => string {
    return (cityId) => tr(NAME_KEYS.get(cityId) ?? cityId, cityZhFallback(cityId));
}

/** 內容區左上角座標 → kit 的中心座標 */
function centered(w: number, h: number, box: CityTributeBox): UiBox {
    return { x: -w / 2 + box.left + box.w / 2, y: h / 2 - box.top - box.h / 2, w: box.w, h: box.h };
}

function label(host: Node, name: string, value: string, box: UiBox, font: number, bold: boolean, wrap = false): void {
    const l = uiLabel(host, name);
    uiWrite(l, value, box, font, wrap);
    uiInk(l, uiMaterial(host), bold);
}

/**
 * 總表底部的「全部自動任命」（?cityTribute=1 才給）：hold 壓住存檔、autoAppoint 回傳新任命格數、toast 顯示結果。
 * 按下後：壓住存檔 → 自動任命 → 放行存檔 → 重畫 → 吐司。
 */
export interface CityTributeTableActions {
    hold(): () => Promise<void>;
    autoAppoint(): number;
    /** 總表關掉時（大廳小卡的彈窗佇列等它） */
    closed?(): void;
    toast(message: string): void;
    /** 升級（?cityTribute=1 才給）：經驗頁只讀、升級走 applyCityUpgrade；save 在壓住期間呼叫，放行時寫一次 */
    upgrade?: {
        view(cityId: string): CityExpView | null;
        apply(cityId: string, largeType?: CityLargeType): CityUpgradeResult;
        save(): Promise<void>;
    };
}

const AUTO_APPOINT_W = 132;
const AUTO_APPOINT_H = 44;

/** 目前開著的升級確認框 */
let openConfirm: Node | null = null;

/** 升級前的確認框（kit 彈窗＋確認／取消）：確認才回 true；取消或關掉都是 false，不呼叫 apply。已有一張開著時直接回 false：一次確認只算一次、只算那座城 */
export function askCityUpgradeConfirm(parent: Node, view: CityExpView, largeType: CityLargeType | undefined, tr: CityTributeTr): Promise<boolean> {
    if (openConfirm?.isValid) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
        let settled = false;
        let confirmPopup: UiPopupHandle | null = null;
        const message = cityUpgradeConfirmText(view, largeType, tr);
        let textHost: Node | null = null;
        const drawConfirmText = (cw: number, ch: number): void => {
            if (!textHost) return;
            textHost.destroyAllChildren();
            label(textHost, 'UpgradeConfirmText', message, centered(cw, ch, { left: 0, top: 0, w: cw, h: ch }), cityTributeTableLayout(cw, ch).font.sub, false, true);
        };
        const settle = (ok: boolean): void => {
            if (settled) return;
            settled = true;
            openConfirm = null;
            resolve(ok);
            confirmPopup?.destroy();
        };
        confirmPopup = mountUiPopup(parent, {
            key: 'cityTribute.upgradeConfirm', size: 'medium', title: { key: 'ui.city_upgrade.confirm_title', zhTW: '確認升級' },
            buttons: [
                { id: 'city_tribute.upgrade_confirm', role: 'primary', text: { key: 'ui.confirm', zhTW: '確認' } },
                { id: 'city_tribute.upgrade_cancel', role: 'secondary', text: { key: 'ui.cancel', zhTW: '取消' } },
            ],
            close: { corner: false, mask: false }, back: false,
        }, (event) => {
            if (event.type === 'press') settle(event.id === 'city_tribute.upgrade_confirm');
            else if (event.type === 'close') settle(false);
            else if (event.type === 'relayout') drawConfirmText(event.width, event.height);
        });
        openConfirm = confirmPopup.node;
        textHost = uiNode(confirmPopup.content, 'UpgradeConfirmBody');
        const size = confirmPopup.contentSize();
        drawConfirmText(size.width, size.height);

    });
}

/** 開總表；同鍵已開著時 kit 回傳原本那個。關閉時 destroy，列與捲動一起釋放 */
/** 目前開著的總表；同鍵重開時直接回傳這張，不再多畫一份內容 */
let openTable: UiPopupHandle | null = null;

export function openCityTributeTable(parent: Node, snapshot: CityTributeSnapshot, tr: CityTributeTr, actions?: CityTributeTableActions): UiPopupHandle {
    if (openTable?.node.isValid) return openTable;
    const model: CityTributeTableModel = cityTributeTableModel(snapshot.outlook, cityTributeNameOf(tr), tr);
    const flat = tr('ui.city_tribute_table.flat', '持平');
    const words = {
        city: tr('ui.city_tribute_table.col_city', '城'),
        gold: tr('ui.city_tribute_table.col_gold', '黃金'),
        grain: tr('ui.city_tribute_table.col_grain', '軍糧'),
        soldiers: tr('ui.city_tribute_table.col_soldiers', '可招兵（僅供參考）'),
        total: tr('ui.city_tribute_table.total', '合計'),
        empty: tr('ui.city_tribute_table.empty', '本季沒有城上繳'),
    };
    let body: Node | null = null;
    let w = 0;
    let h = 0;
    /** 目前展開的那一列（同一時間只一列）；重畫、轉向都保留 */
    let expandedId: string | null = null;
    let open = true;
    /** 大城步驟玩家點的類型（每城一個；沒點就用第一個可選的） */
    const picks: Record<string, CityLargeType> = {};
    const chosenOf = (cityId: string): CityLargeType | null => picks[cityId] ?? null;
    const viewOf = (cityId: string): CityExpView | null => actions?.upgrade?.view(cityId) ?? null;
    /** 升級提示區（只有自己的城有經驗頁；沒有就沒有提示） */
    const hintOf = (cityId: string, L: CityTributeTableLayout) => {
        const view = viewOf(cityId);
        return view ? cityUpgradeHint(view, chosenOf(cityId), cityTributeBandWidth(L), L.font.sub, tr) : null;
    };
    /** 升級鈕：先確認 → 壓存檔 → 升級 → 成功才存一次 → 放行；成功吐司「城 升為 規模」，失敗吐司原因 */
    const press = (cityId: string, largeType?: CityLargeType): void => {
        const upgrade = actions?.upgrade;
        if (!actions || !upgrade) return;
        const view = upgrade.view(cityId);
        if (!view) return;
        void cityUpgradeConfirmPress({
            hold: () => actions.hold(),
            apply: (id, t) => upgrade.apply(id, t),
            save: () => upgrade.save(),
            confirm: () => askCityUpgradeConfirm(parent, view, largeType, tr),
        }, cityId, largeType).then((r) => {
            if (!open || r === null) return;
            if (r.ok) {
                draw();
                const posts = view.gains.find((g) => g.id === 'officers')?.to ?? '';
                actions.toast(tr('ui.city_upgrade.done_posts', '{0}升為{1}，官職格開到 {2} 格', cityTributeNameOf(tr)(cityId), scaleNameOf(r.scale), posts));
            } else if ('reason' in r) {
                actions.toast(r.reason);
            }
        });
    };

    const drawRow = (host: Node, row: CityTributeTableRow, slot: CityTributeRowSlot, L: CityTributeTableLayout, rw: number): void => {
        const at = (b: CityTributeBox): UiBox => centered(rw, slot.h, b);
        const C = L.cells;
        label(host, 'Name', row.name, at(C.name), L.font.name, true);
        label(host, 'Gold', String(row.gold), at(C.gold.number), L.font.num, true);
        label(host, 'Grain', String(row.grain), at(C.grain.number), L.font.num, true);
        label(host, 'Soldiers', String(row.soldiers), at(C.soldiers), L.font.num, false);
        label(host, 'GoldDiff', cityTributeDiffText(row.goldArrow, row.goldDiff, flat), at(C.gold.diff), L.font.sub, false);
        label(host, 'GrainDiff', cityTributeDiffText(row.grainArrow, row.grainDiff, flat), at(C.grain.diff), L.font.sub, false);
        // 展開：全文接在列的下半（整列寬，換行）；折疊：原因欄，截了就可點開
        if (slot.expanded && slot.band) label(host, 'ReasonFull', cityTributeReasonText(row), at(slot.band), L.font.sub, false, true);
        else if (slot.collapsedText) label(host, 'Reason', slot.collapsedText, at(C.reason), L.font.sub, false, !L.inline);
    };

    /** 展開列底下的升級區：差距行、類型按鈕（不可選的灰掉＋列條件差）、升級鈕；排版來自 cityUpgradeHint */
    const drawHint = (host: Node, cityId: string, slot: CityTributeRowSlot, box: CityTributeBox, L: CityTributeTableLayout, rw: number): void => {
        const view = viewOf(cityId);
        if (!view) return;
        const hint = cityUpgradeHint(view, chosenOf(cityId), box.w, L.font.sub, tr);
        const pick = cityUpgradePickOf(view, chosenOf(cityId));
        const at = (b: CityTributeBox): UiBox => centered(rw, slot.h, b);
        hint.blocks.forEach((b: CityUpgradeBlock, i: number) => {
            const bb: CityTributeBox = { left: box.left, top: box.top + b.y, w: box.w, h: b.h };
            if (b.kind === 'text') {
                label(host, `UpgradeText_${i}`, b.text, at(bb), L.font.sub, b.greyed, true);
                return;
            }
            if (b.kind === 'type') {
                const typeView: UiButtonView = b.selectable
                    ? { id: 'city_tribute.upgrade_type', role: 'secondary', selected: b.selected, text: { literal: b.label } }
                    : { id: 'city_tribute.upgrade_type', role: 'secondary', selected: false, state: { kind: 'disabled' }, text: { literal: b.label } };
                const tap = mountUiButton(host, typeView, (event) => {
                    if (event.type !== 'press' || !b.selectable) return;
                    picks[cityId] = b.id;
                    draw();
                });
                const c = at(bb);
                tap.place(c.x, c.y, c.w, c.h);
                return;
            }
            // 沒選定類型時灰掉、寫「先選類型」；按下的確認在 press 裡
            const upgradeView: UiButtonView = b.enabled
                ? { id: 'city_tribute.upgrade', role: 'primary', text: { key: 'ui.governor.ux.yes', zhTW: '升級' } }
                : { id: 'city_tribute.upgrade', role: 'primary', state: { kind: 'disabled' }, text: { literal: b.label } };
            const btn = mountUiButton(host, upgradeView, (event) => {
                if (event.type !== 'press' || !b.enabled) return;
                press(cityId, pick ?? undefined);
            });
            const c = at(bb);
            btn.place(c.x, c.y, c.w, c.h);
        });
    };

    const draw = (): void => {
        if (!body || w <= 0) return;
        body.destroyAllChildren();
        const L = cityTributeTableLayoutAt(w, h, currentScreenCssScale());
        const rw = L.list.w;
        // 欄位座標是相對內距（左右各 margin）的左邊；頂端是內容區的頂端
        const inner = (left: number, top: number, bw: number, bh: number): UiBox => centered(w, h, { left: left + L.margin, top, w: bw, h: bh });
        const head = uiNode(body, 'ColumnHead');
        label(head, 'HeadCity', words.city, inner(L.cols.name.left, 0, L.cols.name.w, L.columnHead.h), L.font.head, true);
        label(head, 'HeadGold', words.gold, inner(L.cols.gold.left, 0, L.cols.gold.w, L.columnHead.h), L.font.head, true);
        label(head, 'HeadGrain', words.grain, inner(L.cols.grain.left, 0, L.cols.grain.w, L.columnHead.h), L.font.head, true);
        label(head, 'HeadSoldiers', words.soldiers, inner(L.cols.soldiers.left, 0, L.cols.soldiers.w, L.columnHead.h), L.font.head, false, true);

        const list = uiScroll(body, 'Rows');
        // 列高可能不同（展開的那列變高）：內容高 = 各列加總，列從內容頂端往下排（內容中心在原點）
        const { slots, contentH: rowsH } = cityTributeRowSlots(model.rows, L, expandedId, (id) => hintOf(id, L)?.h ?? 0);
        const contentH = Math.max(L.list.h, rowsH);
        uiScrollSize(list, centered(w, h, L.list), rowsH);
        if (model.rows.length === 0) label(list.content, 'Empty', words.empty, centered(rw, L.list.h, { left: 0, top: 0, w: rw, h: 24 }), L.font.name, false);
        model.rows.forEach((row, i) => {
            const slot = slots[i];
            const node = uiNode(list.content, `Row_${row.cityId}`);
            uiPlace(node, { x: 0, y: contentH / 2 - slot.top - slot.h / 2, w: rw, h: slot.h });
            if (slot.expandable) {
                // 整列是一顆按鈕（先掛，文字疊在上面）；點一下展開，再點收回
                const tap = mountUiButton(node, { id: 'city_tribute.row', role: 'tertiary', selected: slot.expanded, text: { literal: '' } }, (event) => {
                    if (event.type !== 'press') return;
                    expandedId = cityTributeToggleRow(expandedId, row.cityId, model.rows, L, viewOf(row.cityId) !== null);
                    draw();
                });
                tap.node.name = 'RowTap';
                tap.place(0, 0, rw, slot.h);
            }
            drawRow(node, row, slot, L, rw);
            if (slot.hint) drawHint(node, row.cityId, slot, slot.hint, L, rw);
        });

        const total = uiNode(body, 'Total');
        const t = model.total;
        const top = L.total.top + 4;
        label(total, 'TotalLabel', words.total, inner(L.cols.name.left, top, L.cols.name.w, 20), L.font.name, true);
        label(total, 'TotalGold', String(t.gold), inner(L.cols.gold.left, top, L.cols.gold.w, 20), L.font.num, true);
        label(total, 'TotalGrain', String(t.grain), inner(L.cols.grain.left, top, L.cols.grain.w, 20), L.font.num, true);
        label(total, 'TotalSoldiers', String(t.soldiers), inner(L.cols.soldiers.left, top, L.cols.soldiers.w, 20), L.font.num, false);
        label(total, 'TotalGoldDiff', cityTributeDiffText(t.goldArrow, t.goldDiff, flat), inner(L.cols.gold.left, top + 20, L.cols.gold.w, 16), L.font.sub, false);
        label(total, 'TotalGrainDiff', cityTributeDiffText(t.grainArrow, t.grainDiff, flat), inner(L.cols.grain.left, top + 20, L.cols.grain.w, 16), L.font.sub, false);

        const footer = uiNode(body, 'Footer');
        // 有按鈕時，文字欄讓出右邊的按鈕位
        const textW = actions ? L.footer.w - AUTO_APPOINT_W - 8 : L.footer.w;
        const fb = (top: number, fh: number): UiBox => centered(w, h, { left: L.margin, top, w: textW, h: fh });
        label(footer, 'Forecast', model.forecastLine, fb(L.footer.top, 30), L.font.sub, false, true);
        if (model.lostLine) label(footer, 'Lost', model.lostLine, fb(L.footer.top + 32, 16), L.font.sub, false, true);
        if (actions) {
            const bb = centered(w, h, { left: L.margin + L.footer.w - AUTO_APPOINT_W, top: L.footer.top + (L.footer.h - AUTO_APPOINT_H) / 2, w: AUTO_APPOINT_W, h: AUTO_APPOINT_H });
            const btn = mountUiButton(footer, { id: 'city_tribute.auto_appoint', role: 'secondary', text: { key: 'ui.city_tribute_table.auto_appoint', zhTW: '全部自動任命' } }, (event) => {
                if (event.type !== 'press') return;
                const release = actions.hold();
                const n = actions.autoAppoint();
                void release().then(() => {
                    if (!open) return;
                    draw();
                    actions.toast(n > 0
                        ? tr('ui.city_tribute_table.auto_appoint.done', '全部自動任命完成：新任命 {0} 個官職', String(n))
                        : tr('ui.city_tribute_table.auto_appoint.none', '沒有可以任命的空缺官職'));
                });
            });
            btn.place(bb.x, bb.y, bb.w, bb.h);
        }
    };

    const popup = mountUiPopup(parent, {
        key: 'cityTributeTable', size: 'full', title: { key: 'ui.city_tribute_table.title', zhTW: '各城收益總表' },
        close: { corner: true, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'close') { open = false; openTable = null; popup.destroy(); actions?.closed?.(); return; }
        if (event.type === 'relayout') { w = event.width; h = event.height; draw(); }
    });
    openTable = popup;
    body = uiNode(popup.content, 'CityTributeBody');
    ({ width: w, height: h } = popup.contentSize());
    draw();
    return popup;
}
