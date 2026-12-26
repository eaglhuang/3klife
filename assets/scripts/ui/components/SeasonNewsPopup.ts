// @spec-source → 每季小報規格書 (doc_spec_1345)；docs/ui-ux/spec-1227b.md 第四節
/**
 * SeasonNewsPopup — 季末《本季大事記》小報（View 層）。
 * 版面是共用閱讀頁：刊頭＋期號、天下大事、「◆」家內消息、吐槽者頭像；按「返回」收起，
 * show() 的 Promise 在收起時完成，呼叫端接著排下一個彈窗（換季彈窗佇列，見規格 §5）。
 */
import { Node, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { formatSeasonNewsHeadline, WORLD_NEWS_KIND, type SeasonNewsHeadline } from '../../core/systems/SeasonNews';
import { tr } from '../world/anim/WorldMapI18n';
import { mountReadingPage, type ReadingPageHandle } from '../reading/ReadingPage';
import type { ReadingData, ReadingRow } from '../reading/ReadingPageModel';

export interface SeasonNewsView {
    headlines: readonly SeasonNewsHeadline[];
    /** 第幾期（換季後的 totalSeasonsElapsed） */
    issueNo: number;
    /** 剛結束那一季的名稱，例如「第 1 年春」 */
    seasonLabel: string;
    /** 吐槽者；null 就不畫頭像與對話框 */
    roasterId: string | null;
    roastLine: string;
}

/** 小報內容整理成閱讀頁資料：天下大事在前，家內消息前加「◆」 */
export function seasonNewsReading(
    view: Readonly<SeasonNewsView>, t: (key: string, ...args: string[]) => string, worldTitle: string, back: string, nameOf: (id: string) => string,
): ReadingData {
    const rows: ReadingRow[] = [];
    const world = view.headlines.filter((h) => h.kind === WORLD_NEWS_KIND);
    if (world.length) {
        rows.push({ id: 'world', kind: 'heading', text: worldTitle });
        world.forEach((h, i) => rows.push({ id: `world${i}`, text: formatSeasonNewsHeadline(h, t) }));
    }
    view.headlines.filter((h) => h.kind !== WORLD_NEWS_KIND).forEach((h, i) => rows.push({ id: `home${i}`, text: `◆ ${formatSeasonNewsHeadline(h, t)}` }));
    if (view.roasterId) rows.push({ id: 'roast', head: view.roasterId, name: nameOf(view.roasterId) || undefined, text: view.roastLine });
    return {
        sub: t('ui.seasonNews.edition', String(view.issueNo), view.seasonLabel),
        columns: [{ id: 'news', label: '', rows }],
        back: { node: 'BtnClose', id: 'seasonNews.close', action: 'close', label: back },
        buttons: [],
    };
}

export class SeasonNewsPopup {
    private _root: Node | null = null;
    private _page: ReadingPageHandle | null = null;
    private _resolve: (() => void) | null = null;

    get active(): boolean { return !!this._root?.isValid && this._root.active; }

    /** 掛在 host（一般傳 Canvas 節點）最上層顯示；同時只會有一張，重複呼叫會先收起前一張 */
    show(host: Node, view: Readonly<SeasonNewsView>): Promise<void> {
        this.dismiss();
        const root = this._ensureRoot(host);
        const i18n = services().i18n;
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        this._page = mountReadingPage(root, {
            key: 'seasonNews',
            title: () => i18n.t('ui.seasonNews.title'),
            data: () => seasonNewsReading(view, (key, ...args) => i18n.t(key, ...args), tr('ui.seasonNews.worldTitle', '天下大事'), i18n.tr('ui.kit.back', '返回'),
                (id) => services().session.roster.find((g) => g.id === id)?.name ?? ''),
            onAction: () => this.dismiss(),
        });
        return new Promise<void>((resolve) => { this._resolve = resolve; });
    }

    /** 收起並完成 show() 的 Promise */
    dismiss(): void {
        this._page?.destroy();
        this._page = null;
        if (this._root?.isValid) this._root.active = false;
        const done = this._resolve;
        this._resolve = null;
        done?.();
    }

    /** 場景離開時真正銷毀 */
    dispose(): void {
        this.dismiss();
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
    }

    /** 外層節點固定叫 SeasonNewsPopup：彈窗判定與自動測試靠這個名字 */
    private _ensureRoot(host: Node): Node {
        if (this._root?.isValid && this._root.parent === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('SeasonNewsPopup');
        root.layer = host.layer;
        const size = host.getComponent(UITransform);
        root.addComponent(UITransform).setContentSize(size?.width ?? 0, size?.height ?? 0);
        const widget = root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;
        host.addChild(root);
        this._root = root;
        return root;
    }
}
