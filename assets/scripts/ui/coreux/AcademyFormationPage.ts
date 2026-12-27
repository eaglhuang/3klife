// @spec-source → 學府手機版（使用者裁定 2026-12-23）；入學前支援編組直式遊戲畫面，派工 2026-12-24
/**
 * AcademyFormationPage — 把 AcademyFormationMobileLayout 畫到支援編組宿主上：
 * 版面用 UxPage，教官頭像用共用頭像框 AvatarFrame 疊在指定位置。只在直屏顯示。
 *
 * Unity 對照：一個掛在舊面板上的全螢幕子 Panel，資料由外面餵入。
 */
import { Node, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { AvatarFrame } from '../components/AvatarFrame';
import { resolveGachaArtId, borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto } from '../core/AvatarBorrows';
import { academyFormationMobileScreen, type FormationAvatar, type FormationPageData } from './AcademyFormationMobileLayout';
import type { UxFrame, UxItem } from './UxDraw';
import { UxPage } from './UxPage';
import { UxPainter } from './UxPainter';

let _mentorGenerals: Promise<Map<string, string>> | null = null;

/** 借用候選的 id 是支援卡代號（SUP_…_01）：查教官卡表換成本人武將 id；查不到走轉蛋卡的通用換法 */
async function artIdOf(id: string): Promise<string> {
    _mentorGenerals ??= services().resource.loadJson('data/instructor-cards')
        .then((raw) => new Map(((raw as { cards?: { legacy?: { mentorSupportId?: string; mentorGeneralId?: string } }[] }).cards ?? [])
            .map((c) => [c.legacy?.mentorSupportId ?? '', c.legacy?.mentorGeneralId ?? ''] as [string, string])
            .filter(([support, general]) => !!support && !!general)))
        .catch(() => new Map<string, string>());
    return (await _mentorGenerals).get(id) ?? resolveGachaArtId(id);
}

export class AcademyFormationPage {
    private _page: UxPage | null = null;
    private _data: FormationPageData | null = null;
    private _press: (action: string) => void = () => undefined;
    private _pages = { own: 0, borrow: 0 };
    private _avatars: FormationAvatar[] = [];
    private _scale = 1;
    private _frameW = 0;
    private _frameH = 0;
    private readonly _frames: AvatarFrame[] = [];
    /** 畫在頭像框上面的小標 */
    private _badgePainter: UxPainter | null = null;
    private _badges: UxItem[] = [];
    private _frame: UxFrame | null = null;
    private _seq = 0;

    /** data 為 null 或橫屏時收起；回傳目前是否顯示 */
    public sync(host: Node, data: FormationPageData | null, press: (action: string) => void): boolean {
        const size = view.getVisibleSize();
        if (!data || size.height <= size.width) {
            if (this._page?.node.isValid) this._page.hide();
            this._releaseFrames();
            this._pages = { own: 0, borrow: 0 };
            return false;
        }
        if (!this._page || !this._page.node.isValid || this._page.node.parent !== host) {
            if (this._page?.node.isValid) this._page.node.destroy();
            this._releaseFrames();
            this._badgePainter = null;
            this._page = new UxPage(host, 'AcademyFormationPage', (s) => {
                const screen = academyFormationMobileScreen(s.width, s.height, this._data!, this._pages, s.insets);
                this._pages = { own: screen.ownPage, borrow: screen.borrowPage };
                this._avatars = screen.avatars;
                this._badges = screen.badges;
                this._frame = screen.frame;
                this._scale = screen.frame.scale;
                this._frameW = screen.frame.w;
                this._frameH = screen.frame.h;
                return screen;
            }, (action) => this._onAction(action));
            // 轉向或改尺寸時版面重畫，頭像框也要跟著重排
            this._page.node.on(Node.EventType.SIZE_CHANGED, () => this._draw());
        }
        this._data = data;
        this._press = press;
        this._page.node.setSiblingIndex(host.children.length - 1);
        this._page.show();
        this._draw();
        return true;
    }

    private _onAction(action: string): void {
        const turn = /^(own|borrow)Page:(-?1)$/.exec(action);
        if (!turn) { this._press(action); return; }
        const kind = turn[1] as 'own' | 'borrow';
        this._pages = { ...this._pages, [kind]: this._pages[kind] + Number(turn[2]) };
        this._draw();
    }

    /** 歸還所有頭像框持有的頭像並清空（換頁、收起時用，與載入成對）。 */
    private _releaseFrames(): void {
        for (const frame of this._frames) frame.clear();
        this._frames.length = 0;
    }

    private _draw(): void {
        const page = this._page;
        if (!page || !page.node.active || !this._data) return;
        page.render();
        const seq = ++this._seq;
        const k = this._scale;
        this._avatars.forEach((a, i) => {
            let frame = this._frames[i];
            if (!frame) frame = this._frames[i] = new AvatarFrame(page.node, a.size);
            // 圖確定載得到才顯示；缺圖整個不畫（不放問號剪影或空框）
            frame.node.active = false;
            frame.resize(a.size);
            // 頭像框疊在版面之上；節點沒掛點擊，觸控照樣落到底下的卡片
            frame.node.setSiblingIndex(page.node.children.length - 1);
            frame.node.setScale(k, k, 1);
            frame.node.setPosition((a.x + a.size / 2 - this._frameW / 2) * k, (this._frameH / 2 - a.y - a.size / 2) * k, 0);
            void artIdOf(a.info.generalId).then(async (artId) => {
                // 借著探一下有沒有圖；綁在框節點上，換人或銷毀時還
                if (!await borrowInto(frame.node, () => borrowGeneralAvatar(artId, false), 'probe') || seq !== this._seq || !frame.node.isValid) return;
                frame.node.active = true;
                frame.render({ generalId: artId, rarityTier: a.info.rarityTier, level: a.info.stars, gender: a.info.gender, name: null, nameOverlay: false, dim: a.dim });
            }).catch(() => undefined);
        });
        this._frames.slice(this._avatars.length).forEach((frame) => { frame.node.active = false; frame.clear(); });
        const badges = this._badgePainter ??= new UxPainter(page.node, () => undefined);
        badges.render(this._frame!, this._badges);
        badges.node.setSiblingIndex(page.node.children.length - 1);
    }
}
