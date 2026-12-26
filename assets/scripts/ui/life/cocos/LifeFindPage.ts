// @spec-source → 第 5 批 UX「找人」18～21（core-ux4）；PROG-2-12428
/**
 * LifeFindPage — 「找人」整頁
 *
 * 地圖頁：點一位，地圖上圈出他在的那一區，下面一張卡寫知道多少、要不要過去。
 * 全部的人頁：可打字找（名字、勢力、官職），點一位回地圖。
 * 看得到多少由 FindPersonResolver 決定，這裡只照著畫，不多猜。
 */
import { Color, EditBox, EventTouch, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UIOpacity } from 'cc';
import { fitMap, zoneOfSpot } from '../../../core/life/citymap/LifeCityZones';
import areasJson from '../../../../resources/data/life-city-map-areas.json';
import { pickActorHeadPath } from '../LifeActorHead';
import type { FindResultView } from '../FindPersonResolver';
import { gridWindow } from '../LifeWorksListModel';
import { AvatarFrame } from '../../components/AvatarFrame';
import { isAvatarFramePickerEnabled, pickerCellFrameView } from '../../core/AvatarFrameModel';
import { pickerRarityTierOf } from '../../core/PickerRarity';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { findSentence } from './LifeFindSentence';
import { LIFE_PROFILE_ZH } from './LifeProfileZh';
import { makeBox, newUiNode, placeBox } from './LifeUiKit';
import { streetTopBarH } from '../LifePortraitLayout';
import { findCardButtonRect, findCardRect, findMapRect, findSideButtonH, findSideRect, findViewRect, type FindRect } from '../LifeFindPageLayout';
import { LifePageBase, C_CARD, C_EDGE, C_PICK, C_PICK_EDGE, C_PAPER, C_TEXT, C_SUB, C_TITLE, C_INK } from './LifePageBase';
import type { Translate } from './LifePanelView';

export interface FindHost {
    t: Translate;
    /** 依搜尋字回傳每個人「看得到的內容」；空字串＝全部 */
    search: (query: string) => FindResultView[];
    realIdOf: (id: string) => string;
    /** 武將設定（真實 id）；只有「頭像框」旗標開時用來算稀有度，沒給就用銅框 */
    generalOf?: (realId: string) => GeneralConfig | undefined;
    /** 武將等級只讀玩家存檔（與武將詳情頁同欄位 level）；讀不到回 undefined，角落不畫數字 */
    levelOf?: (realId: string) => number | undefined;
    /** 過去找人：帶去此人所在的場景（generalId 為生活層 id，給鏡頭對焦用） */
    go: (sceneId: string, generalId: string) => void;
    /** 去茶館打聽一個人；沒有接存檔（開發原型）就不給鈕 */
    inquire?: (generalId: string) => void;
    /** 開這個人的人生檔案（generalId 為生活層 id） */
    openFile?: (generalId: string) => void;
    onClose: () => void;
    /** 看戲：關掉找人頁後帶去有戲的地方；沒給就不放鈕 */
    watchShow?: () => void;
}

const SWIPE_REL = 0.06;

export class LifeFindPage extends LifePageBase {
    private picked = '';
    private all = false;
    private query = '';
    private topRow = 0;
    private list: Node | null = null;

    private constructor(parent: Node, w: number, h: number, private readonly host: FindHost) {
        super(parent, 'LifeFindPage', w, h, host.t);
        this.render();
    }

    public static open(parent: Node, w: number, h: number, host: FindHost): LifeFindPage {
        return new LifeFindPage(parent, w, h, host);
    }

    public close(): void {
        this.destroyPage();
        this.host.onClose();
    }

    private render(): void {
        if (!this.root.isValid) return;
        this.content?.destroy();
        this.list = null;
        this.content = newUiNode('Content', this.root);
        if (this.all) this.renderAll();
        else this.renderMap();
    }

    private head(id: string): string | null {
        return pickActorHeadPath(this.host.realIdOf(id), (p) => resources.getInfoWithPath(p, Texture2D) !== null);
    }

    private renderMap(): void {
        const { w, h } = this;
        const portrait = h > w;
        const people = this.host.search('');
        const cur = people.find((p) => p.generalId === this.picked) ?? people.find((p) => p.jump) ?? people[0];
        this.picked = cur?.generalId ?? '';
        this.topBar(`‹ ${this.host.t('life.sign.mkt_street')}`, this.tr('life.find.page.title', '找人'),
            this.tr('life.find.page.subtitle', '點一位，地圖上會指給你看'), () => this.close());
        const top = h / 2 - streetTopBarH(w, h);
        const gap = Math.min(w, h) * 0.02;
        const side = findSideRect(w, h, top);
        const view = findViewRect(w, h, top, side);
        const cardR = findCardRect(view, w, h, gap);
        const mapR = findMapRect(view, cardR, gap, portrait);

        const art = portrait ? { w: 810, h: 1500, areas: areasJson.portrait.areas } : { w: 1600, h: 800, areas: areasJson.landscape.areas };
        const map = fitMap(art.w, art.h, mapR.w, mapR.h);
        const mx = mapR.x + (mapR.w - map.w) / 2;
        const my = mapR.y + (mapR.h - map.h) / 2;
        this.mapArt(portrait ? 'life/scenes/city_map_p/spriteFrame' : 'life/scenes/city_map_l/spriteFrame', mx, my, map.w, map.h);

        const zoneId = cur?.jump ? zoneOfSpot({ sceneId: cur.jump.sceneId } as Parameters<typeof zoneOfSpot>[0]) : '';
        const zone = art.areas.find((z) => z.id === zoneId);
        if (zone) {
            const size = Math.min(map.w, map.h) * 0.2;
            const cx = mx + (zone.x + zone.w / 2) * map.w;
            const cy = my + (zone.y + zone.h / 2) * map.h;
            this.box('Spot', cx - size / 2, cy - size / 2, size, size, C_PICK, C_PICK_EDGE);
            if (cur.showAvatar) this.picture(this.head(cur.generalId), cx - size * 0.45, cy - size * 0.45, size * 0.9);
        }
        if (cur) this.card(cur, cardR, gap);
        else this.text('NoOne', this.tr('life.find.page.no_one', '現在城裡沒有認識的人'), view.x, view.y + view.h / 2, view.w, h * 0.08, h * 0.035, C_TEXT);

        this.box('Side', side.x, side.y, side.w, side.h, C_CARD, C_EDGE);
        const cols = portrait ? 5 : 2;
        const rows = portrait ? 1 : 3;
        const win = gridWindow(people.length, cols, rows, this.topRow);
        this.topRow = win.topRow;
        const btnH = findSideButtonH(w, h, side);
        const more = people.length > cols * rows;
        const arrowW = portrait && more ? w * 0.08 : 0;
        const moreH = !portrait && more ? btnH * 0.9 : 0;
        const cw = (side.w - gap * 2 - arrowW) / cols;
        // 看戲鈕：直式和「看全部的人」並排，橫式疊在它上面
        const show = this.host.watchShow;
        const showH = show && !portrait ? btnH + gap : 0;
        const ch = (side.h - btnH - showH - moreH - gap * 3) / rows;
        const frameOn = isAvatarFramePickerEnabled();
        people.slice(win.start, win.end).forEach((p, i) => {
            const x = side.x + gap + (i % cols) * cw;
            const y = side.y + side.h - gap - ch * (Math.floor(i / cols) + 1);
            const size = Math.min(cw * 0.85, ch * 0.68);
            const on = p.generalId === this.picked;
            if (frameOn) this.frameCell(p, x + (cw - size) / 2, y + ch - size, size);
            else this.picture(this.head(p.generalId), x + (cw - size) / 2, y + ch - size, size);
            this.text(`N_${p.generalId}`, this.host.t(p.nameKey), x, y, cw, ch - size, Math.min(cw * 0.2, ch * 0.18), on ? C_TITLE : C_TEXT);
            this.hit(`H_${p.generalId}`, x, y, cw, ch, () => { this.picked = p.generalId; this.render(); });
        });
        if (more) {
            const next = (): void => { this.topRow = win.end >= people.length ? 0 : this.topRow + 1; this.render(); };
            if (portrait) this.button('More', '›', side.x + side.w - gap - arrowW, side.y + btnH + gap * 2, arrowW, ch, false, next);
            else this.button('More', this.tr('life.find.page.more', '下一排'), side.x + gap, side.y + btnH + showH + gap * 1.5, side.w - gap * 2, moreH * 0.75, false, next);
        }
        const allW = show && portrait ? (side.w - gap * 3) / 2 : side.w - gap * 2;
        this.button('All', this.tr('life.find.page.all', '看全部的人'), side.x + gap, side.y + gap, allW, btnH, false,
            () => { this.all = true; this.topRow = 0; this.query = ''; this.render(); });
        if (show) {
            const sx = portrait ? side.x + gap * 2 + allW : side.x + gap;
            const sy = portrait ? side.y + gap : side.y + gap * 2 + btnH;
            this.button('Show', this.tr('life.theater.watch', '看戲'), sx, sy, allW, btnH, true, () => { this.close(); show(); });
        }
    }

    /**
     * 名單格子改用共用頭像框（旗標 ?avatarFramePicker=1 才走這裡，預設不走）。
     * 頭像框不收點擊：點擊仍由格子上的 hit 處理（renderMap 內 this.hit）。
     * 找人頁沒有變暗狀態，所以 dim 固定為假；稀有度用 pickerRarityTierOf。
     */
    private frameCell(p: FindResultView, x: number, y: number, size: number): void {
        const realId = this.host.realIdOf(p.generalId);
        const row = pickerCellFrameView({
            id: realId,
            tier: 0,
            rarityTier: pickerRarityTierOf(realId, this.host.generalOf),
            dim: false,
        });
        const frame = new AvatarFrame(this.content!, size, `Frame_${p.generalId}`);
        frame.node.setPosition(x + size / 2, y + size / 2, 0);
        frame.render({
            generalId: row.generalId,
            rarityTier: row.rarityTier,
            level: this.host.levelOf?.(realId),
            name: row.name,
            nameOverlay: row.nameOverlay,
            dim: row.dim,
        });
    }

    private card(cur: FindResultView, cardR: FindRect, gap: number): void {
        const { x, y, w: cw, h: ch } = cardR;
        this.box('Card', x, y, cw, ch, C_PAPER, C_EDGE);
        const size = ch * 0.76;
        this.picture(this.head(cur.generalId), x + gap, y + (ch - size) / 2, size); // 臉和名字一樣是公開的
        const say = findSentence(cur, (k, ...a) => this.host.t(k, ...a), (k, f, ...a) => this.tr(k, f, ...a));
        // 不在街上的人不能去茶館打聽（人不在城裡），只寫在哪與何時回來
        const inquire = !cur.jump && !cur.away ? this.host.inquire : undefined;
        const btn = findCardButtonRect(cardR, gap);
        const file = this.host.openFile;
        const bw = cur.jump || inquire || file ? btn.w : 0;
        // 有第二顆鈕時，人生檔案在上半、原本的鈕在下半
        const second = !!file && !!(cur.jump || inquire);
        const mainH = second ? btn.h * 0.47 : btn.h;
        if (file) {
            this.button('File', this.tr('life.file.open', LIFE_PROFILE_ZH['life.file.open']), btn.x, second ? btn.y + btn.h - mainH : btn.y, btn.w, mainH, false,
                () => { this.close(); file(cur.generalId); });
        }
        const tx = x + gap * 2 + size;
        const tw = x + cw - bw - gap * 2 - tx;
        this.text('Where', say.title, tx, y + ch * 0.48, tw, ch * 0.34, ch * 0.22, C_INK, 'left');
        this.text('Doing', say.sub, tx, y + ch * 0.16, tw, ch * 0.3, ch * 0.17, C_INK, 'left');
        const jump = cur.jump;
        if (inquire) {
            this.button('Ask', this.tr('life.find.page.inquire', '去茶館打聽'), btn.x, btn.y, btn.w, mainH, true,
                () => { inquire(cur.generalId); this.render(); });
        }
        if (!jump) return;
        const go = cur.level === 1 ? this.tr('life.find.page.go_area', '去這區看看') : this.tr('life.find.page.go', '過去找人');
        this.button('Go', go, btn.x, btn.y, btn.w, mainH, true, () => { this.close(); this.host.go(jump.sceneId, cur.generalId); });
    }

    private renderAll(): void {
        const { w, h } = this;
        const back = (): void => { this.all = false; this.topRow = 0; this.render(); };
        this.topBar(`‹ ${this.tr('life.find.page.title', '找人')}`, this.tr('life.find.page.all_title', '全部的人'),
            this.tr('life.find.page.count', '{0} 位在城裡', String(this.host.search('').length)), back);
        const top = h / 2 - streetTopBarH(w, h);
        const gap = Math.min(w, h) * 0.02;
        const bh = h * 0.075;
        const bx = -w / 2 + gap;
        const by = top - bh - gap;
        const holder = this.box('Search', bx, by, w - gap * 2, bh, C_CARD, C_EDGE);
        const label = this.text('Typed', this.query, bx + gap, by, w - gap * 4, bh, bh * 0.4, C_TEXT, 'left');
        const hint = this.text('Hint', this.tr('life.find.page.search_hint', '輸入名字、勢力或官職'), bx + gap, by, w - gap * 4, bh, bh * 0.4, C_SUB, 'left');
        // EditBox 照自己的座標擺文字，兩個文字節點要掛在它底下
        for (const lb of [label, hint]) {
            lb.node.parent = holder;
            placeBox(lb.node, gap, 0, w - gap * 4, bh);
        }
        const edit = holder.addComponent(EditBox);
        // EditBox 會自建兩個文字節點（預設字 "Label"）；改用自己的
        holder.getChildByName('TEXT_LABEL')?.destroy();
        holder.getChildByName('PLACEHOLDER_LABEL')?.destroy();
        edit.textLabel = label;
        edit.placeholderLabel = hint;
        edit.maxLength = 12;
        edit.string = this.query;
        hint.node.active = !this.query;
        holder.on(EditBox.EventType.TEXT_CHANGED, (eb: EditBox) => {
            this.query = eb.string;
            this.topRow = 0;
            this.renderRows(by - gap);
        });
        this.renderRows(by - gap);
    }

    /** 只重畫清單，打字中的輸入框不動 */
    private renderRows(areaTop: number): void {
        const { w, h } = this;
        const portrait = h > w;
        const page = this.content!;
        this.list?.destroy();
        const list = newUiNode('List', page);
        this.list = list;
        this.content = list; // 框、字、鈕先畫進清單層
        const gap = Math.min(w, h) * 0.02;
        const found = this.host.search(this.query);
        if (!found.length) {
            const eh = areaTop + h / 2 - h * 0.15;
            this.box('None', -w / 2 + gap, areaTop - eh, w - gap * 2, eh, C_CARD, C_EDGE);
            this.text('NoneTitle', this.host.t('life.panel.find.noResult'), -w / 2, areaTop - eh * 0.5, w, h * 0.06, h * 0.035, C_TITLE);
            this.text('NoneHint', this.tr('life.find.page.try_again', '換個名字試試，或清掉看全部'), -w / 2, areaTop - eh * 0.62, w, h * 0.05, h * 0.022, C_SUB);
            this.button('Reset', this.tr('life.find.page.all', '看全部的人'), -w / 2 + gap, -h / 2 + gap, w - gap * 2, h * 0.1, true,
                () => { this.query = ''; this.render(); });
        } else {
            const cols = portrait ? 1 : 2;
            const rows = portrait ? 7 : 4;
            const win = gridWindow(found.length, cols, rows, this.topRow);
            this.topRow = win.topRow;
            const foot = h * 0.06;
            const cw = (w - gap * (cols + 1)) / cols;
            const ch = (areaTop + h / 2 - foot - gap * rows) / rows;
            found.slice(win.start, win.end).forEach((p, i) => {
                const x = -w / 2 + gap + (i % cols) * (cw + gap);
                const y = areaTop - ch - Math.floor(i / cols) * (ch + gap);
                this.box(`Row_${p.generalId}`, x, y, cw, ch, C_CARD, C_EDGE);
                const size = ch * 0.8;
                this.picture(this.head(p.generalId), x + gap, y + ch * 0.1, size);
                const tx = x + gap * 2 + size;
                const say = findSentence(p, (k, ...a) => this.host.t(k, ...a), (k, f, ...a) => this.tr(k, f, ...a));
                this.text('Name', this.host.t(p.nameKey), tx, y + ch * 0.48, cw - size - gap * 3, ch * 0.4, ch * 0.26, C_TEXT, 'left');
                this.text('Where', say.short, tx, y + ch * 0.12, cw - size - gap * 3, ch * 0.34, ch * 0.2, C_SUB, 'left');
                const hit = this.hit(`Hit_${p.generalId}`, x, y, cw, ch);
                hit.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                    const dy = e.getUILocation().y - e.getUIStartLocation().y;
                    if (Math.abs(dy) >= h * SWIPE_REL) {
                        this.topRow += dy > 0 ? 1 : -1;
                        this.renderRows(areaTop);
                        return;
                    }
                    this.picked = p.generalId;
                    this.all = false;
                    this.topRow = 0;
                    this.render();
                });
            });
            const note = found.length > cols * rows
                ? this.tr('life.works.page.swipe', '上下滑看更多')
                : this.tr('life.find.page.tap_hint', '點一位，回地圖指給你看。');
            this.text('Foot', note, -w / 2, -h / 2, w, foot, foot * 0.4, C_SUB);
        }
        this.content = page;
    }

    private hit(name: string, x: number, y: number, w: number, h: number, onTap?: () => void): Node {
        const n = newUiNode(name, this.content);
        placeBox(n, x, y, w, h);
        n.on(Node.EventType.TOUCH_START, () => undefined);
        if (onTap) n.on(Node.EventType.TOUCH_END, onTap);
        return n;
    }

    /** 地圖底圖壓暗一點，圈起來的地方才看得出來 */
    private mapArt(path: string, x: number, y: number, w: number, h: number): void {
        const holder = makeBox(this.content!, 'Map', C_CARD);
        placeBox(holder, x, y, w, h);
        holder.addComponent(UIOpacity).opacity = 150;
        resources.load(path, SpriteFrame, (err, frame) => {
            if (err || !frame || !holder.isValid) return;
            const sp = holder.getComponent(Sprite)!;
            sp.color = new Color(255, 255, 255, 255);
            sp.spriteFrame = frame;
        });
    }
}
