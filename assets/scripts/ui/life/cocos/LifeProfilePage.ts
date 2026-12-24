/**
 * LifeProfilePage — 「人生檔案」整頁（生活模擬風、直式為準；橫式置中同一版）
 *
 * 由上而下：小場景（所在地背景＋全身 Q 版＋心聲）、今天作息、人生大事、最要好／最僵、去找他／送禮。
 * 資料全由呼叫端組好給（data()）；本頁只畫，不猜。顏色讀共用色票。
 */
import { Color, EventTouch, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import tokens from '../../../../resources/ui-spec/ui-design-tokens.json';
import venueSlotsJson from '../../../../resources/data/life-venue-slots.json';
import { services } from '../../../core/managers/ServiceLoader';
import { GIFT_TAGS, type GiftTag } from '../../../core/dialogue/GiftReactionService';
import { GiftPickPanel } from '../../components/character-ds3/GiftPickPanel';
import { workDisplayName } from '../../../core/life/LifeWorks';
import { sceneArtPath } from '../../../core/life/LifeSceneArt';
import { pickActorHeadPath } from '../LifeActorHead';
import { PROFILE_EVENT_ROWS, type Locked } from '../LifeProfilePageModel';
import { gridWindow } from '../LifeWorksListModel';
import type { VenueSlotsFile } from '../LifeVenueSlots';
import { LifePageBase } from './LifePageBase';
import { LIFE_EVENT_ZH, lifeEventLine } from '../../../shared/LifeProfileEventLine';
import { LifeVenueFigureLayer } from './LifeVenueFigureLayer';
import { LIFE_PROFILE_ZH } from './LifeProfileZh';
import type { Translate } from './LifePanelView';
import { hexToColor, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';

export const LIFE_PROFILE_PAGE = 'LifeProfilePage';

export interface ProfileSlotView { sceneId: string; sceneName: string; slot: number; current: boolean; past?: boolean }
export interface ProfileEventView { type: string; target: string; targetName: string }
export interface ProfileBondView { target: string; name: string; reasonKey: string }

export interface LifeProfileData {
    /** 正式名冊 id */
    realId: string;
    name: string;
    /** 沒資料給 null（不顯示） */
    moodKey: string | null;
    moodZh: string;
    /** 不知道他在哪（熟悉度不足）＝'locked'；不在街上給 null */
    place: { sceneId: string; sceneName: string } | Locked | null;
    /** 不在街上時的一行字（在哪、何時回來） */
    awayText: string;
    /** 全身 Q 版圖路徑（不含副檔名）；沒有就 null，不拿別人頂 */
    figure: string | null;
    timeline: ProfileSlotView[];
    events: ProfileEventView[] | Locked;
    best: ProfileBondView | Locked | null;
    worst: ProfileBondView | Locked | null;
}

export interface LifeProfileHost {
    t: Translate;
    data: () => LifeProfileData;
    /** 挑一句現有台詞當心聲；非同步讀到檔再回呼 */
    thought: (show: (line: string) => void) => void;
    /** 去那一處看他；不能去（沒接場景）就不給 */
    go?: (sceneId: string) => void;
    find?: () => void;
    openOther: (realId: string) => void;
    onClose: () => void;
}

const color = (name: keyof typeof tokens.colors, alpha = 255): Color => hexToColor(String(tokens.colors[name]), alpha);

export class LifeProfilePage extends LifePageBase {
    private figures: LifeVenueFigureLayer | null = null;
    private gift: GiftPickPanel | null = null;
    private picked = -1;
    private said = '';
    private sayLabel: Label | null = null;
    private me = '';
    private allEvents = false;
    private eventTop = 0;

    private constructor(parent: Node, w: number, h: number, private readonly host: LifeProfileHost) {
        super(parent, LIFE_PROFILE_PAGE, w, h, host.t);
        setBoxColor(this.root.getChildByName('Bg')!, color('lifeMist'));
        this.render();
        host.thought((line) => {
            this.said = line;
            if (this.sayLabel?.node.isValid) this.sayLabel.string = line;
        });
    }

    public static open(parent: Node, w: number, h: number, host: LifeProfileHost): LifeProfilePage {
        return new LifeProfilePage(parent, w, h, host);
    }

    public close(): void {
        this.gift?.hide();
        this.gift = null;
        this.figures?.hide();
        this.figures = null;
        this.destroyPage();
        this.host.onClose();
    }

    private zh(key: string, ...args: string[]): string {
        return this.tr(key, LIFE_PROFILE_ZH[key] ?? '', ...args);
    }

    /** 內容欄寬：直式吃滿，橫式置中一欄 */
    private get colW(): number { return Math.min(this.w, this.h * 0.56) * 0.94; }

    private card(name: string, top: number, height: number, fill: Color = color('lifeWhite')): number {
        const cw = this.colW;
        this.box(name, -cw / 2, top - height, cw, height, fill, color('lifeGray'));
        return top - height;
    }

    private line(name: string, value: string, x: number, y: number, w: number, h: number, size: number, c: Color = color('lifeInk'), align: 'center' | 'left' = 'center'): Label {
        return this.text(name, value, x, y, w, h, size, c, align);
    }

    private pill(name: string, title: string, x: number, y: number, w: number, h: number, primary: boolean, onTap: () => void): void {
        const btn = this.box(name, x, y, w, h, color(primary ? 'lifeTeal' : 'lifeWhite'), color('lifeTeal'));
        const lb = makeLabel(btn, 'Title', Math.round(Math.max(h * 0.4, this.minFont())), color(primary ? 'lifeWhite' : 'lifeTealDeep'));
        lb.string = title;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, 0, 0, w, h);
        btn.on(Node.EventType.TOUCH_END, onTap);
    }

    private tap(name: string, x: number, y: number, w: number, h: number, onTap: () => void): void {
        const n = newUiNode(name, this.content);
        placeBox(n, x, y, w, h);
        n.on(Node.EventType.TOUCH_START, () => undefined);
        n.on(Node.EventType.TOUCH_END, onTap);
    }

    private head(realId: string): string | null {
        return pickActorHeadPath(realId, (p) => resources.getInfoWithPath(p, Texture2D) !== null);
    }

    /** 上鎖：剪影（圓頭＋肩）與一句話 */
    private locked(name: string, x: number, y: number, w: number, h: number): void {
        const size = Math.min(w, h) * 0.5;
        const n = newUiNode(`${name}Shadow`, this.content);
        placeBox(n, x + (w - size) / 2, y + h - size, size, size);
        const g = n.addComponent(Graphics);
        g.fillColor = color('lifeGrayDeep', 150);
        g.circle(size / 2, size * 0.66, size * 0.24);
        g.fill();
        g.roundRect(size * 0.14, 0, size * 0.72, size * 0.38, size * 0.18);
        g.fill();
        this.line(`${name}Locked`, this.zh('life.file.locked'), x, y, w, h - size, h * 0.14, color('lifeGrayDeep'));
    }

    private render(): void {
        if (!this.root.isValid) return;
        this.content?.destroy();
        this.figures?.hide();
        this.content = newUiNode('Content', this.root);
        const d = this.host.data();
        this.me = d.realId;
        const { h } = this;
        const cw = this.colW;
        const left = -cw / 2;
        const gap = h * 0.012;
        let top = h / 2 - gap;

        // 頂列：標題左、返回右上
        const barH = h * 0.065;
        this.line('PageTitle', this.zh('life.file.title'), left, top - barH, cw * 0.6, barH, barH * 0.5, color('lifeInk'), 'left');
        this.pill('Back', '↩', cw / 2 - barH, top - barH, barH, barH, true,
            () => { if (this.allEvents) { this.allEvents = false; this.render(); } else this.close(); });
        top -= barH + gap;
        if (this.allEvents && d.events !== 'locked') { this.renderAllEvents(d, d.events, top); return; }

        top = this.renderScene(d, top, h * 0.25) - gap;
        top = this.renderToday(d, top, h * 0.14) - gap;
        top = this.renderEvents(d, top, h * 0.2) - gap;

        const bondH = h * 0.155;
        const bw = (cw - gap) / 2;
        this.renderBond('Best', 'life.file.best', d.best, left, top - bondH, bw, bondH, color('lifeTeal'), '♥');
        this.renderBond('Worst', 'life.file.worst', d.worst, left + bw + gap, top - bondH, bw, bondH, color('lifeCoral'), '⚡');

        // 底部大按鈕：常用的「去找他」放右下
        const btnH = h * 0.08;
        const by = -h / 2 + gap;
        const giftW = cw * 0.36;
        this.pill('Gift', this.zh('life.file.gift'), left, by, giftW, btnH, false, () => this.openGift(d.realId));
        const find = this.host.find;
        if (find) this.pill('Find', this.zh('life.file.find'), left + giftW + gap, by, cw - giftW - gap, btnH, true, () => { this.close(); find(); });
    }

    private renderScene(d: LifeProfileData, top: number, height: number): number {
        const cw = this.colW;
        const x = -cw / 2;
        const y = this.card('Scene', top, height);
        const place = d.place;
        if (place && place !== 'locked') this.sceneArt(place.sceneId, x + 4, y + 4, cw - 8, height - 8);

        // 名字列：小頭像、名字、心情
        const head = height * 0.24;
        const nameY = y + height - head - 8;
        this.box('NameBar', x + 8, nameY - 4, cw * 0.72, head + 8, color('lifeWhite', 235), color('lifeGray'));
        this.picture(this.head(d.realId), x + 12, nameY, head);
        this.line('Name', d.name, x + head + 18, nameY + head * 0.4, cw * 0.72 - head - 16, head * 0.6, head * 0.46, color('lifeInk'), 'left');
        const sub = [place && place !== 'locked' ? place.sceneName : d.awayText, d.moodKey ? this.tr(d.moodKey, d.moodZh) : ''].filter((s) => !!s).join('・');
        this.line('Sub', sub, x + head + 18, nameY, cw * 0.72 - head - 16, head * 0.4, head * 0.3, color('lifeTealDeep'), 'left');

        if (place === 'locked') {
            this.locked('Place', x, y + height * 0.06, cw, height * 0.62);
        } else if (place && d.figure) {
            const shown = this.showFigure(place.sceneId, d, x, y, cw, height);
            if (!shown) this.fullBody(d.figure, x + cw * 0.26, y + 8, height * 0.62);
        }
        // 心聲
        const sw = cw * 0.46;
        this.box('Say', x + cw - sw - 8, y + 8, sw, height * 0.34, color('lifeWhite', 235), color('lifeTeal'));
        this.sayLabel = this.line('SayText', this.said, x + cw - sw, y + 12, sw - 16, height * 0.34 - 8, height * 0.075);
        return y;
    }

    /** 店內全身小人元件；該場景沒站位回 false */
    private showFigure(sceneId: string, d: LifeProfileData, x: number, y: number, w: number, h: number): boolean {
        this.figures?.hide();
        this.figures = new LifeVenueFigureLayer(this.content!);
        const slots = { ...(venueSlotsJson as unknown as VenueSlotsFile), bodyHeightFrac: 0.6 };
        const shown = this.figures.show(sceneId, [{ id: d.realId, path: d.figure!, sortKey: d.realId }],
            { x, y, w, h }, false, slots, () => undefined, (key, zh) => this.tr(key, zh));
        return shown.length > 0;
    }

    /** 該場景沒站位：整張全身圖站在左下（不裁臉） */
    private fullBody(path: string, cx: number, y: number, h: number): void {
        const holder = newUiNode('FullBody', this.content);
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex || !holder.isValid) return;
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            const w = h * (tex.width / Math.max(1, tex.height));
            placeBox(holder, cx - w / 2, y, w, h);
        });
    }

    /** 場景底圖：置中裁成卡片比例 */
    private sceneArt(sceneId: string, x: number, y: number, w: number, h: number): void {
        const path = sceneArtPath(sceneId);
        if (!path) return;
        const holder = newUiNode('SceneArt', this.content);
        placeBox(holder, x, y, w, h);
        resources.load(path, SpriteFrame, (err, src) => {
            if (err || !src || !holder.isValid) return;
            const tex = src.texture as Texture2D;
            const r = src.rect;
            const k = Math.min(r.width / w, r.height / h);
            const frame = new SpriteFrame();
            frame.texture = tex;
            const crop = r.clone();
            crop.x = r.x + (r.width - w * k) / 2;
            crop.y = r.y + (r.height - h * k) / 2;
            crop.width = w * k;
            crop.height = h * k;
            frame.rect = crop;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            placeBox(holder, x, y, w, h);
        });
    }

    private renderToday(d: LifeProfileData, top: number, height: number): number {
        const cw = this.colW;
        const x = -cw / 2;
        const y = this.card('Today', top, height);
        this.line('TodayTitle', this.zh('life.file.today'), x + 14, y + height * 0.72, cw * 0.4, height * 0.26, height * 0.17, color('lifeTealDeep'), 'left');
        if (d.place === 'locked') { this.locked('Today', x, y + 4, cw, height * 0.7); return y; }
        const list = d.timeline;
        const go = this.host.go;
        const sel = list[this.picked];
        if (sel && !sel.past && go) {
            this.pill('See', this.zh('life.file.see'), x + cw * 0.55, y + height * 0.72, cw * 0.42, height * 0.26, true,
                () => { this.close(); go(sel.sceneId); });
        }
        // 一天最多七段：超過四段分兩排
        const perRow = Math.max(1, list.length > 4 ? Math.ceil(list.length / 2) : list.length);
        const rowH = height * 0.66 / Math.max(1, Math.ceil(list.length / perRow));
        const sw = (cw - 12) / perRow;
        list.forEach((s, i) => {
            const sx = x + 6 + sw * (i % perRow);
            const sy = y + 6 + height * 0.66 - rowH * (Math.floor(i / perRow) + 1);
            const on = !s.past && (i === this.picked || (this.picked < 0 && s.current));
            const edge = color(s.past ? 'lifeGray' : 'lifeTeal');
            this.box(`Slot${i}`, sx + 3, sy + 2, sw - 6, rowH - 4, color(s.past ? 'lifeGray' : on ? 'lifeTeal' : 'lifeMist', s.past ? 110 : 255), edge);
            const ink = color(s.past ? 'lifeGrayDeep' : on ? 'lifeWhite' : 'lifeInk');
            this.line(`SlotPlace${i}`, s.sceneName, sx + 6, sy + rowH * 0.45, sw - 12, rowH * 0.5, height * 0.13, ink);
            const when = s.current ? this.zh('life.file.now') : this.zh(`life.file.slot.${s.slot}`);
            this.line(`SlotWhen${i}`, when, sx + 6, sy + 3, sw - 12, rowH * 0.42, height * 0.11, ink);
            // 走過的時段只看不點
            if (!s.past) this.tap(`SlotHit${i}`, sx, sy, sw, rowH, () => { this.picked = i; this.render(); });
        });
        return y;
    }

    private renderEvents(d: LifeProfileData, top: number, height: number): number {
        const cw = this.colW;
        const x = -cw / 2;
        const y = this.card('Events', top, height);
        const titleH = height * 0.18;
        this.line('EventsTitle', this.zh('life.file.events'), x + 14, y + height - titleH - 4, cw * 0.6, titleH, titleH * 0.66, color('lifeTealDeep'), 'left');
        const body = height - titleH - 10;
        if (d.events === 'locked') { this.locked('Events', x, y + 4, cw, body); return y; }
        if (d.events.length === 0) {
            this.line('NoEvent', this.zh('life.file.events.none'), x, y + 4, cw, body, titleH * 0.66, color('lifeGrayDeep'));
            return y;
        }
        const rh = body / PROFILE_EVENT_ROWS;
        const more = d.events.length > PROFILE_EVENT_ROWS;
        d.events.slice(0, more ? 2 : PROFILE_EVENT_ROWS).forEach((e, i) => {
            const ry = y + 4 + body - rh * (i + 1);
            this.eventRow(d, e, i, x, ry, cw, rh);
            if (e.target) this.tap(`EventHit${i}`, x, ry, cw, rh, () => this.host.openOther(e.target));
        });
        if (more) {
            this.pill('AllEvents', this.zh('life.file.events.all', String(d.events.length)), x + 10, y + 6, cw - 20, rh * 1.8, true,
                () => { this.allEvents = true; this.eventTop = 0; this.render(); });
        }
        return y;
    }

    private eventRow(d: LifeProfileData, e: ProfileEventView, i: number, x: number, y: number, w: number, h: number): void {
        this.line(`Event${i}`, this.eventText(d, e), x + 14, y, w - h - 30, h, Math.min(h * 0.5, this.w * 0.042), color('lifeInk'), 'left');
        if (e.target) this.picture(this.head(e.target), x + w - h - 10, y + 2, h - 4);
    }

    /** 全部大事：上下滑看更多；點有對象的一列開對方 */
    private renderAllEvents(d: LifeProfileData, events: readonly ProfileEventView[], top: number): void {
        const { h } = this;
        const cw = this.colW;
        const x = -cw / 2;
        const gap = h * 0.012;
        const btnH = h * 0.08;
        const bottom = -h / 2 + gap + btnH + gap;
        const rh = h * 0.085;
        const rows = Math.max(1, Math.floor((top - bottom) / (rh + gap)));
        const win = gridWindow(events.length, 1, rows, this.eventTop);
        this.eventTop = win.topRow;
        events.slice(win.start, win.end).forEach((e, i) => {
            const y = top - rh - i * (rh + gap);
            this.box(`Row${i}`, x, y, cw, rh, color('lifeWhite'), color('lifeGray'));
            this.eventRow(d, e, i, x, y, cw, rh);
        });
        // 整塊清單收手勢：滑動捲一頁，沒滑動才算點那一列
        const area = newUiNode('ListHit', this.content);
        placeBox(area, x, bottom, cw, top - bottom);
        area.on(Node.EventType.TOUCH_START, () => undefined);
        area.on(Node.EventType.TOUCH_END, (ev: EventTouch) => {
            const at = ev.getUILocation();
            const from = ev.getUIStartLocation();
            const dy = at.y - from.y;
            if (Math.abs(dy) >= h * 0.06) {
                this.eventTop += (dy > 0 ? 1 : -1) * Math.max(1, rows - 1);
                this.render();
                return;
            }
            const local = area.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(at.x, at.y, 0));
            const ay = local.y + area.position.y;
            const hit = events[win.start + Math.floor((top - ay) / (rh + gap))];
            if (hit?.target) this.host.openOther(hit.target);
        });
        this.pill('Less', this.zh('life.file.events.back'), x, -h / 2 + gap, cw, btnH, true, () => { this.allEvents = false; this.render(); });
    }

    /** 打工、吵架、和好、得獎用資料層的句子；其餘用本頁固定句型 */
    private eventText(d: LifeProfileData, e: ProfileEventView): string {
        const line = lifeEventLine({ type: e.type as Parameters<typeof lifeEventLine>[0]['type'], season: 0, target: e.target },
            (id) => (id === d.realId ? d.name : e.targetName), d.realId);
        return line ? this.tr(line.key, LIFE_EVENT_ZH[line.key], ...line.args) : this.zh(`life.file.event.${e.type}`, e.targetName);
    }

    private renderBond(name: string, titleKey: string, bond: ProfileBondView | Locked | null, x: number, y: number, w: number, h: number, accent: Color, face: string): void {
        this.box(name, x, y, w, h, color('lifeWhite'), accent);
        this.line(`${name}Title`, this.zh(titleKey), x, y + h * 0.78, w, h * 0.2, h * 0.14, accent);
        if (bond === 'locked') { this.locked(name, x, y + 4, w, h * 0.72); return; }
        if (!bond) {
            this.line(`${name}None`, this.zh('life.file.none'), x, y + 4, w, h * 0.7, h * 0.13, color('lifeGrayDeep'));
            return;
        }
        const size = Math.min(w * 0.34, h * 0.42);
        const hy = y + h * 0.34;
        this.picture(this.head(this.me), x + w * 0.06, hy, size);
        this.line(`${name}Face`, face, x + w * 0.4, hy, w * 0.2, size, size * 0.5, accent);
        this.picture(this.head(bond.target), x + w * 0.94 - size, hy, size);
        this.line(`${name}Name`, bond.name, x + 4, y + h * 0.18, w - 8, h * 0.16, h * 0.12);
        this.line(`${name}Why`, this.zh(bond.reasonKey), x + 4, y + 4, w - 8, h * 0.15, h * 0.11, color('lifeGrayDeep'));
        this.tap(`${name}Hit`, x, y, w, h, () => this.host.openOther(bond.target));
    }

    /** 送禮：和圓形選單、說話頁同一支 GameSession.giftLifeWork */
    private openGift(realId: string): void {
        this.gift?.hide();
        this.gift = new GiftPickPanel(this.root, (uid) => { void this.give(realId, uid); }, () => this.gift?.hide());
        const rows = services().session.lifeWorks.allWorks()
            .filter((w) => !w.heirloom)
            .map((w) => ({ uid: w.uid, label: workDisplayName(w) }));
        this.gift.show(rows, { title: this.host.t('ui.gift.panel.title'), empty: this.host.t('ui.gift.panel.empty'), close: this.host.t('ui.gift.panel.close') });
    }

    private async give(realId: string, uid: string): Promise<void> {
        this.gift?.hide();
        const res = await services().session.giftLifeWork(realId, uid);
        let line = this.host.t('ui.gift.failed');
        if (res) {
            line = this.host.t('ui.gift.result', String(res.delta));
            if (res.reactionTag && (GIFT_TAGS as readonly string[]).includes(res.reactionTag)) {
                const tag = res.reactionTag as GiftTag;
                const source = services().dialogue.giftReactionSource(() => services().i18n.currentLocale);
                await source.ensureTag(tag);
                line = source.pick(realId, tag, res.level)?.text ?? line;
            }
        }
        this.said = line;
        if (this.sayLabel?.node.isValid) this.sayLabel.string = line;
    }
}
