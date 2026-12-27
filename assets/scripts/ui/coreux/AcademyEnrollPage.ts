// @spec-source → 學府手機版「生活模擬風」（使用者定案 2026-12-24）；直式入學頁重做
/**
 * AcademyEnrollPage — 把 AcademyEnrollMobileLayout 畫到入學宿主上：版面用 UxPage，
 * 教官頭像用共用頭像框 AvatarFrame 疊在指定位置。直屏、橫屏各一套版面；切語言當場重畫。
 *
 * Unity 對照：一個掛在舊面板上的全螢幕子 Panel，資料由外面餵入。
 */
import { Node } from 'cc';
import { AvatarFrame } from '../components/AvatarFrame';
import { resolveGachaArtId, borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { academyEnrollWideScreen } from './AcademyEnrollWideLayout';
import { academyEnrollMobileScreen, type AcademyEnrollPageData, type EnrollAvatar } from './AcademyEnrollMobileLayout';
import type { UxFrame, UxItem } from './UxDraw';
import { UxPage } from './UxPage';
import { UxPainter } from './UxPainter';

export interface AcademyEnrollPageDeps {
    lookup(key: string): string;
    /** 即 services().i18n.onLocaleChanged */
    onLocaleChanged?(handler: () => void): unknown;
}

export class AcademyEnrollPage {
    private _page: UxPage | null = null;
    private _host: Node | null = null;
    /** 每次重畫重新取資料，語系換了文字才會跟著換 */
    private _data: (() => AcademyEnrollPageData) | null = null;
    private _press: (buttonId: string) => void = () => undefined;
    private _helpOpen = false;
    /** 學院清單（「更換」開）：只改畫面，不進存檔 */
    private _listOpen = false;
    private _avatars: EnrollAvatar[] = [];
    private _badges: UxItem[] = [];
    private _frame: UxFrame | null = null;
    private readonly _frames: AvatarFrame[] = [];
    private _badgePainter: UxPainter | null = null;
    private _seq = 0;

    constructor(private readonly _deps: AcademyEnrollPageDeps) {
        _deps.onLocaleChanged?.(() => this._draw());
    }

    /** 回傳目前是否顯示 */
    public sync(host: Node, data: () => AcademyEnrollPageData, press: (buttonId: string) => void): boolean {
        this._data = data;
        this._press = press;
        if (this._host !== host) {
            this._host = host;
            // 轉向時宿主尺寸會變：換版面重畫
            host.on?.(Node.EventType.SIZE_CHANGED, () => { if (this._host === host && host.active) this._show(); });
        }
        return this._show();
    }

    /** 收起入學頁：頁面藏起，頭像與小標的大圖一併歸還（節點留著，下次 sync 重畫）。 */
    public hide(): void {
        if (this._page?.node.isValid) this._page.hide();
        this._releaseFrames();
        this._badgePainter?.clear();
    }

    private _show(): boolean {
        const host = this._host;
        if (!host) return false;
        if (!this._page || !this._page.node.isValid || this._page.node.parent !== host) {
            if (this._page?.node.isValid) this._page.node.destroy();
            this._releaseFrames();
            this._badgePainter = null;
            this._page = new UxPage(host, 'AcademyEnrollPage', (s) => {
                const screen = s.width > s.height
                    ? academyEnrollWideScreen(s.width, s.height, this._data!(), (k) => this._deps.lookup(k), this._helpOpen, s.insets)
                    : academyEnrollMobileScreen(s.width, s.height, this._data!(), (k) => this._deps.lookup(k), this._helpOpen, s.insets, this._listOpen);
                this._avatars = screen.avatars;
                this._badges = screen.badges;
                this._frame = screen.frame;
                return screen;
            }, (action) => this._onAction(action));
            this._page.node.on(Node.EventType.SIZE_CHANGED, () => this._draw());
        }
        this._page.node.setSiblingIndex(host.children.length - 1);
        this._page.show();
        this._draw();
        return true;
    }

    private _onAction(action: string): void {
        if (action === 'help' || action === 'helpClose') {
            this._helpOpen = action === 'help';
            this._draw();
            return;
        }
        if (action === 'academyList' || action === 'academyListClose') {
            this._listOpen = action === 'academyList';
            this._draw();
            return;
        }
        // 選了書院就收起清單，動作照原本的按鈕 id 送出
        if (this._listOpen && action.startsWith('btnAcAcademy')) this._listOpen = false;
        this._press(action);
    }

    /** 歸還所有頭像框持有的頭像並清空（換頁、收起時用，與載入成對）。 */
    private _releaseFrames(): void {
        for (const frame of this._frames) frame.clear();
        this._frames.length = 0;
    }

    private _draw(): void {
        const page = this._page;
        if (!page || !page.node.isValid || !page.node.active || !this._data) return;
        page.render();
        const frameInfo = this._frame!;
        const k = frameInfo.scale;
        const seq = ++this._seq;
        this._avatars.forEach((a, i) => {
            const frame = this._frames[i] ?? (this._frames[i] = new AvatarFrame(page.node, a.size));
            // 圖確定載得到才顯示；缺圖就露出底下的名字首字
            frame.node.active = false;
            frame.resize(a.size);
            frame.node.setSiblingIndex(page.node.children.length - 1);
            frame.node.setScale(k, k, 1);
            frame.node.setPosition((a.x + a.size / 2 - frameInfo.w / 2) * k, (frameInfo.h / 2 - a.y - a.size / 2) * k, 0);
            void resolveGachaArtId(a.info.generalId).then(async (artId) => {
                // 借著探一下有沒有圖；綁在框節點上，換人或銷毀時還
                const found = await borrowInto(frame.node, () => borrowGeneralAvatar(artId, false), 'probe');
                if (seq !== this._seq || !frame.node.isValid) return;
                // 這一格換成沒有圖的人：上一位的圖也要還
                if (!found) { dropBorrow(frame.node, 'probe'); frame.clear(); return; }
                frame.node.active = true;
                frame.render({ generalId: artId, rarityTier: a.info.rarityTier, level: a.info.stars, gender: a.info.gender, name: null, nameOverlay: false });
            }).catch(() => undefined);
        });
        this._frames.slice(this._avatars.length).forEach((frame) => { frame.node.active = false; frame.clear(); });
        const badges = this._badgePainter ??= new UxPainter(page.node, () => undefined);
        badges.render(frameInfo, this._badges);
        badges.node.setSiblingIndex(page.node.children.length - 1);
    }
}
