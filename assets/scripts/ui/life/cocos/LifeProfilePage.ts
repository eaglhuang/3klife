/**
 * LifeProfilePage — 「人生檔案」整頁（生活模擬風、直式為準；橫式置中同一版）
 *
 * 由上而下：小場景（所在地背景＋全身 Q 版＋心聲）、今天作息、人生大事、最要好／最僵、去找他／送禮。
 * 資料全由呼叫端組好給（data()）；本頁只畫，不猜。顏色讀共用色票。
 */
import { Color, EventTouch, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, tween, Tween, UITransform, Vec3 } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../../core/systems/ResourceScope';
import { openLifeGiftWindow, type LifeGiftWindow } from './LifeGiftWindow';
import { sceneArtPath } from '../../../core/life/LifeSceneArt';
import { pickActorHeadPath } from '../LifeActorHead';
import { majorEventRow, PROFILE_EVENT_ROWS, type UnlockNeed } from '../LifeProfilePageModel';
import { assignVenueDoings, venueDoingIcon, type VenueDoing } from '../LifeVenueDoings';
import { gridWindow } from '../LifeWorksListModel';
import type { CityEmote } from '../LifeCityQHeadModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import { lifeColor, qHeadPath, type LifeColorName } from './LifeLayerUi';
import { C_INK, C_MAIN_BTN, C_MAIN_INK, engraveMainLabel, LifePageBase } from './LifePageBase';
import { MaterialPlate } from '../../components/MaterialPlate';
import { LOBBY_MATERIAL } from '../../core/LobbyMaterialSkin';
import { LIFE_EVENT_ZH, lifeEventLine } from '../../../shared/LifeProfileEventLine';
import { LIFE_PROFILE_ZH } from './LifeProfileZh';
import { LIFE_ROUTINE_ZH, routineWhyKey, whyArrowPoints } from './LifeRoutineText';
import type { Translate } from './LifePanelView';
import { cropFace, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export const LIFE_PROFILE_PAGE = 'LifeProfilePage';

export interface ProfileSlotView { sceneId: string; sceneName: string; slot: number; current: boolean; past?: boolean; activityKey?: string }
export interface ProfileEventView { type: string; target: string; targetName: string; locked?: boolean }
export interface ProfileBondView { target: string; name: string; reasonKey: string }

export interface LifeProfileData {
    /** 沒大事時的小日常一句（目前只有試行作息的武將） */
    daily?: { textKey: string; text: string } | null;
    /** 活動鍵缺翻譯時的原文備援 */
    activityZh?: Readonly<Record<string, string>>;
    /** 正式名冊 id */
    realId: string;
    name: string;
    /** 沒資料給 null（不顯示） */
    moodKey: string | null;
    moodZh: string;
    /** 此刻在哪（永遠看得到）；不在街上給 null */
    place: { sceneId: string; sceneName: string } | null;
    /** 不在街上時的一行字（在哪、何時回來） */
    awayText: string;
    /** 全身 Q 版圖路徑（不含副檔名）；沒有就 null，不拿別人頂 */
    figure: string | null;
    timeline: ProfileSlotView[];
    /** 過去與之後的時段還差什麼才看得到；null＝看得到 */
    timelineNeed: UnlockNeed | null;
    events: ProfileEventView[];
    eventsNeed: UnlockNeed | null;
    best: ProfileBondView | null;
    bestNeed: UnlockNeed | null;
    worst: ProfileBondView | null;
    worstNeed: UnlockNeed | null;
}

export interface LifeProfileHost {
    t: Translate;
    data: () => LifeProfileData;
    /** 挑一句現有台詞當心聲；非同步讀到檔再回呼 */
    thought: (show: (line: string) => void) => void;
    /** 去那一處看他；不能去（沒接場景）就不給 */
    go?: (sceneId: string) => void;
    find?: () => void;
    /** 首訪找人中為 true：不顯示送禮鈕（找人鈕佔滿整列）；非找人時不給或回 false */
    giftHidden?: () => boolean;
    openOther: (realId: string) => void;
    onClose: () => void;
}

const color = (name: LifeColorName, alpha = 255): Color => lifeColor(name, alpha);
/** 沒有所在場景（出征等）時的背景 */
const STREET_SCENE = 'mkt_street';
const EVENT_ICON: Readonly<Record<string, CityEmote>> = {
    sworn: 'heart', married: 'heart', reconcile: 'music', quarrel: 'anger', worked: 'coin', workGreat: 'coin',
    rewarded: 'starry', beautyFirst: 'starry', beautyPlace: 'starry', bigWin: 'exclaim', promoted: 'exclaim',
    defeat: 'sweat', captured: 'sweat', punished: 'sweat', betrayal: 'anger', kinDeath: 'tear', childBorn: 'music',
};

export class LifeProfilePage extends LifePageBase {
    private readonly breathing: Node[] = [];
    private gift: LifeGiftWindow | null = null;
    private picked = -1;
    private whyOpen = false;
    private said = '';
    private sayLabel: Label | null = null;
    private me = '';
    private allEvents = false;
    private eventTop = 0;
    /** 整頁借的圖（全身、場景底圖）都掛在這個範圍，關頁時一起還 */
    private readonly res: ResourceScope = services().resource.scope('LifeProfilePage');

    private constructor(parent: Node, w: number, h: number, private readonly host: LifeProfileHost) {
        super(parent, LIFE_PROFILE_PAGE, w, h, host.t);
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
        this.gift?.close();
        this.gift = null;
        this.stopBreath();
        this.destroyPage();
        this.res.dispose();
        this.host.onClose();
    }

    private zh(key: string, ...args: string[]): string {
        return this.tr(key, LIFE_PROFILE_ZH[key] ?? '', ...args);
    }

    /** 內容欄寬：直式吃滿，橫式置中一欄 */
    private get colW(): number { return Math.min(this.w, this.h * 0.56) * 0.94; }

    /** 圓角面板；shadow＝底下墊一層淡影 */
    private panel(name: string, x: number, y: number, w: number, h: number, fill: Color, edge: Color | null = null, radius?: number, shadow = false): Node {
        const n = newUiNode(name, this.content);
        placeBox(n, x, y, w, h);
        const g = n.addComponent(Graphics);
        const r = Math.min(radius ?? Math.min(this.w, this.h) * 0.04, w / 2, h / 2);
        if (shadow) {
            g.fillColor = color('lifeTealDeep', 28);
            g.roundRect(0, -Math.max(3, h * 0.025), w, h, r);
            g.fill();
        }
        g.fillColor = fill;
        g.roundRect(0, 0, w, h, r);
        g.fill();
        if (edge) {
            g.strokeColor = edge;
            g.lineWidth = Math.max(2, Math.min(this.w, this.h) * 0.006);
            g.roundRect(0, 0, w, h, r);
            g.stroke();
        }
        return n;
    }

    private card(name: string, top: number, height: number): number {
        const cw = this.colW;
        this.panel(name, -cw / 2, top - height, cw, height, color('lifeWhite'), null, undefined, true);
        return top - height;
    }

    /** 區塊標題：左側色條＋字 */
    private heading(name: string, value: string, x: number, y: number, w: number, h: number): void {
        this.panel(`${name}Bar`, x + 12, y + h * 0.15, Math.max(4, h * 0.22), h * 0.7, color('lifeTeal'));
        this.line(name, value, x + 12 + h * 0.45, y, w, h, h * 0.72, color('lifeInk'), 'left');
    }

    /** 現有表情圖示（圓底） */
    private badge(name: string, emote: CityEmote, cx: number, cy: number, r: number, fill: Color): void {
        this.panel(`${name}Disc`, cx - r, cy - r, r * 2, r * 2, fill, null, r);
        const n = newUiNode(`${name}Icon`, this.content);
        n.setPosition(cx, cy, 0);
        paintCityEmote(n.addComponent(Graphics), emote, r * 0.58);
    }

    private line(name: string, value: string, x: number, y: number, w: number, h: number, size: number, c: Color = color('lifeInk'), align: 'center' | 'left' = 'center'): Label {
        return this.text(name, value, x, y, w, h, size, c, align);
    }

    private pill(name: string, title: string, x: number, y: number, w: number, h: number, primary: boolean, onTap: () => void, emote?: CityEmote): void {
        // 主膠囊照搬大廳 main 鈕（同 LifePageBase.button）：C_MAIN_BTN 底＋porcelain 釉面，字 C_MAIN_INK 加描邊／陰影；次膠囊維持白底青綠邊
        const btn = this.panel(name, x, y, w, h, primary ? C_MAIN_BTN : color('lifeWhite'), primary ? null : color('lifeTeal'), h / 2, true);
        const lb = makeLabel(btn, 'Title', Math.round(Math.max(h * 0.38, this.minFont())), primary ? C_MAIN_INK : color('lifeTealDeep'));
        lb.string = title;
        lb.overflow = Label.Overflow.SHRINK;
        const inset = emote ? h * 0.8 : h * 0.2;
        placeBox(lb.node, inset, 0, w - inset - h * 0.2, h);
        if (primary) engraveMainLabel(lb);
        if (emote) this.badge(`${name}Emote`, emote, x + h * 0.6, y + h / 2, h * 0.3, color('lifeMist'));
        btn.on(Node.EventType.TOUCH_END, onTap);
        // 先掛觸控再換皮（同 LifePageBase.button）；缺圖時留著上面的純色 C_MAIN_BTN
        if (primary) MaterialPlate.attach(btn, { kind: 'main', material: LOBBY_MATERIAL });
    }

    private whyArrow(cx: number, cy: number, r: number): void {
        const n = newUiNode('TodayWhyArrow', this.content);
        n.setPosition(cx, cy, 0);
        const g = n.addComponent(Graphics);
        g.fillColor = color('lifeTealDeep');
        const [p0, p1, p2] = whyArrowPoints(this.whyOpen, r);
        g.moveTo(p0[0], p0[1]);
        g.lineTo(p1[0], p1[1]);
        g.lineTo(p2[0], p2[1]);
        g.close();
        g.fill();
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

    private needText(need: UnlockNeed): string {
        if (need.times > 0 && need.days > 0) return this.zh('life.file.unlock.both', String(need.times), String(need.days));
        return need.days > 0 ? this.zh('life.file.unlock.days', String(need.days)) : this.zh('life.file.unlock.times', String(need.times));
    }

    private stopBreath(): void {
        for (const n of this.breathing) Tween.stopAllByTarget(n);
        this.breathing.length = 0;
    }

    private render(): void {
        if (!this.root.isValid) return;
        this.stopBreath();
        this.content?.destroy();
        this.content = newUiNode('Content', this.root);
        const d = this.host.data();
        this.me = d.realId;
        const { w, h } = this;
        const cw = this.colW;
        const left = -cw / 2;
        const gap = h * 0.012;
        let top = h / 2 - gap;
        this.panel('Sky', -w / 2, h * 0.14, w, h * 0.36, color('lifeBlue', 45), null, 0);

        // 頂列：標題左、返回右上
        const barH = h * 0.065;
        this.line('PageTitle', this.zh('life.file.title'), left, top - barH, cw * 0.6, barH, barH * 0.55, color('lifeInk'), 'left');
        this.pill('Back', '↩', cw / 2 - barH, top - barH, barH, barH, true,
            () => { if (this.allEvents) { this.allEvents = false; this.render(); } else this.close(); });
        top -= barH + gap;
        if (this.allEvents) { this.renderAllEvents(d, d.events, top); return; }

        // 展開「為什麼去」時，今天卡片加高的部分由上段場景讓出
        const list = d.timeline;
        const shown = d.timelineNeed ? undefined : list[this.picked] ?? list.find((s) => s.current);
        const why = this.whyOpen ? routineWhyKey(shown?.activityKey) : null;
        const whyH = why ? h * 0.05 : 0;
        const dailyH = d.daily ? h * 0.042 : 0;
        top = this.renderScene(d, top, h * 0.28 - whyH - dailyH) - gap;
        top = this.renderToday(d, top, h * 0.14, why, whyH, dailyH) - gap;
        top = this.renderEvents(d, top, h * 0.195) - gap;

        const bondH = h * 0.14;
        const bw = (cw - gap) / 2;
        this.renderBond('Best', 'life.file.best', d.best, d.bestNeed, left, top - bondH, bw, bondH, 'lifeTeal', 'heart');
        this.renderBond('Worst', 'life.file.worst', d.worst, d.worstNeed, left + bw + gap, top - bondH, bw, bondH, 'lifeCoral', 'anger');

        // 底部大按鈕：常用的「去找他」放右下
        const btnH = h * 0.075;
        const by = -h / 2 + gap;
        // 首訪找人中不放送禮：送禮鈕不畫，找人鈕佔滿整列；非找人時版面與原來相同
        const giftOn = this.host.giftHidden?.() !== true;
        const giftW = giftOn ? cw * 0.36 : 0;
        const gapW = giftOn ? gap : 0;
        if (giftOn) this.pill('Gift', this.zh('life.file.gift'), left, by, giftW, btnH, false, () => this.openGift(d.realId), 'heart');
        const find = this.host.find;
        if (find) this.pill('Find', this.zh('life.file.find'), left + giftW + gapW, by, cw - giftW - gapW, btnH, true, () => { this.close(); find(); }, 'exclaim');
    }

    private doingOf(sceneId: string, realId: string): VenueDoing {
        return assignVenueDoings(sceneId, [realId], {})[realId];
    }

    /** 上段：背景＝所在店或大街；名條在上，左下全身小人、右下心裡話，三塊互不重疊 */
    private renderScene(d: LifeProfileData, top: number, height: number): number {
        const cw = this.colW;
        const x = -cw / 2;
        const y = this.card('Scene', top, height);
        const place = d.place;
        this.sceneArt(place?.sceneId ?? STREET_SCENE, x + 6, y + 6, cw - 12, height - 12);

        const m = Math.max(8, cw * 0.028);
        const barH = height * 0.24;
        const barY = y + height - m - barH;
        this.panel('NameBar', x + m, barY, cw - m * 2, barH, color('lifeWhite', 238), null, barH / 2);
        const head = barH * 0.86;
        this.picture(this.head(d.realId), x + m + barH * 0.25, barY + (barH - head) / 2, head);
        const tx = x + m + barH * 0.25 + head + m;
        const tw = x + cw - m - barH * 0.4 - tx;
        this.line('Name', d.name, tx, barY + barH * 0.44, tw, barH * 0.5, barH * 0.38, color('lifeInk'), 'left');
        const doing = place ? this.zh(`life.file.doing.${this.doingOf(place.sceneId, d.realId)}`) : '';
        const sub = [place ? place.sceneName : d.awayText, doing, d.moodKey ? this.tr(d.moodKey, d.moodZh) : ''].filter((s) => !!s).join('・');
        this.line('Sub', sub, tx, barY + barH * 0.06, tw, barH * 0.38, barH * 0.26, color('lifeTealDeep'), 'left');

        const zoneY = y + m;
        const zoneH = barY - m - zoneY;
        const split = x + cw * 0.48;
        if (d.figure) this.fullBody(d.figure, (x + m + split) / 2, zoneY, split - x - m * 2, zoneH);
        const bx = split + m;
        const bw = x + cw - m - bx;
        const bh = zoneH * 0.68;
        const by = zoneY + zoneH - bh;
        const tail = newUiNode('SayTail', this.content);
        tail.setPosition(bx, by + bh * 0.4, 0);
        const g = tail.addComponent(Graphics);
        g.fillColor = color('lifeWhite', 242);
        g.moveTo(2, m);
        g.lineTo(-m, -m * 0.4);
        g.lineTo(2, -m * 0.4);
        g.close();
        g.fill();
        this.panel('Say', bx, by, bw, bh, color('lifeWhite', 242));
        this.sayLabel = this.line('SayText', this.said, bx + m, by + m * 0.6, bw - m * 2, bh - m * 1.2, height * 0.065);
        if (place) {
            const icon = venueDoingIcon(place.sceneId, this.doingOf(place.sceneId, d.realId));
            const r = Math.min((by - zoneY) * 0.5, cw * 0.07);
            if (icon && r > 8) {
                this.panel('DoingDisc', bx, zoneY, r * 2, r * 2, color('lifeWhite', 242), color('lifeTeal'), r);
                this.picture(`${icon}/texture`, bx + r * 0.35, zoneY + r * 0.35, r * 1.3);
            }
        }
        return y;
    }

    /** 他的全身圖：等比放進框內、腳踩框底，輕微呼吸 */
    private fullBody(path: string, cx: number, y: number, maxW: number, maxH: number): void {
        const holder = newUiNode('FullBody', this.content);
        void this.res.load<Texture2D>(path, 'texture').then((lease: Lease<Texture2D> | null) => {
            if (!lease) return;
            const tex = lease.asset;
            if (!holder.isValid) { lease.release(); return; }
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            const k = Math.min(maxW / Math.max(1, tex.width), maxH / Math.max(1, tex.height) / 1.02);
            placeBox(holder, cx - (tex.width * k) / 2, y, tex.width * k, tex.height * k);
            this.breathing.push(holder);
            tween(holder).to(1.2, { scale: new Vec3(1, 1.018, 1) }, { easing: 'sineInOut' }).to(1.2, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' }).union().repeatForever().start();
        }, () => undefined);
    }

    /** 場景底圖：置中裁成卡片比例 */
    private sceneArt(sceneId: string, x: number, y: number, w: number, h: number): void {
        const path = sceneArtPath(sceneId);
        if (!path) return;
        const holder = newUiNode('SceneArt', this.content);
        placeBox(holder, x, y, w, h);
        void this.res.load<SpriteFrame>(path, 'sprite').then((lease: Lease<SpriteFrame> | null) => {
            if (!lease) return;
            const src = lease.asset;
            if (!holder.isValid) { lease.release(); return; }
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
        }, () => undefined);
    }

    /** 今天：一排圓點時間軸；現在這格永遠看得到，其餘依熟悉度 */
    private renderToday(d: LifeProfileData, top: number, height: number, why: string | null, whyH: number, dailyH = 0): number {
        const cw = this.colW;
        const x = -cw / 2;
        const y0 = this.card('Today', top, height + whyH + dailyH);
        const y = y0 + dailyH;
        if (d.daily) this.line('TodayDaily', this.tr(d.daily.textKey, d.daily.text), x + cw * 0.03, y0 + height * 0.02, cw * 0.94, dailyH, Math.min(dailyH * 0.55, cw * 0.032), color('lifeTealDeep'));
        const headY = y + whyH + height * 0.73;
        this.heading('TodayTitle', this.zh('life.file.today'), x, headY, cw * 0.3, height * 0.22);
        if (why) this.line('TodayWhy', this.tr(why, LIFE_ROUTINE_ZH[why]), x + cw * 0.03, y + height * 0.72, cw * 0.94, whyH, height * 0.11, color('lifeTealDeep'));
        const list = d.timeline;
        const go = this.host.go;
        const need = d.timelineNeed;
        const sel = need ? undefined : list[this.picked];
        if (need) {
            this.line('TodayNeed', this.needText(need), x + cw * 0.36, headY, cw * 0.61, height * 0.22, height * 0.13, C_INK);
        } else if (sel && !sel.past && go) {
            this.pill('See', this.zh('life.file.see'), x + cw * 0.68, y + whyH + height * 0.71, cw * 0.29, height * 0.26, true,
                () => { this.close(); go(sel.sceneId); });
        }
        // 作息活動：顯示點到的那段，沒點就顯示現在
        const shown = need ? undefined : sel ?? list.find((s) => s.current);
        if (shown?.activityKey) {
            const doingW = cw * (sel && !sel.past && go ? 0.39 : 0.69);
            const arrowW = routineWhyKey(shown.activityKey) ? height * 0.12 : 0;
            if (arrowW) this.whyArrow(x + cw * 0.28 + arrowW / 2, headY + height * 0.11, arrowW * 0.35);
            this.line('TodayDoing', this.tr(shown.activityKey, LIFE_ROUTINE_ZH[shown.activityKey] ?? d.activityZh?.[shown.activityKey] ?? ''),
                x + cw * 0.28 + arrowW, headY, doingW - arrowW, height * 0.22, height * 0.11, C_INK);
            // 整列可點（高度夠手指）：有原因的行才展開／收合
            if (routineWhyKey(shown.activityKey)) {
                this.tap('TodayDoingHit', x, y + whyH + height * 0.7, cw * 0.28 + doingW, height * 0.3, () => { this.whyOpen = !this.whyOpen; this.render(); });
            }
        }
        if (list.length === 0) return y;
        const sw = (cw - 12) / list.length;
        const dia = Math.min(sw * 0.8, height * 0.36);
        const cy = y + height * 0.52;
        this.panel('Track', x + 6 + sw / 2, cy - 2, sw * (list.length - 1), 4, color('lifeMist'), null, 2);
        list.forEach((s, i) => {
            const sx = x + 6 + sw * i;
            const hidden = !!need && !s.current;
            const on = !hidden && !s.past && (i === this.picked || (this.picked < 0 && s.current));
            const r = (on ? dia * 1.14 : dia) / 2;
            this.panel(`Slot${i}`, sx + sw / 2 - r, cy - r, r * 2, r * 2, color(hidden || s.past ? 'lifeGray' : on ? 'lifeTeal' : 'lifeMist'), on ? color('lifeWhite') : null, r);
            const icon = hidden ? null : venueDoingIcon(s.sceneId, this.doingOf(s.sceneId, d.realId));
            if (icon) this.picture(`${icon}/texture`, sx + sw / 2 - r * 0.68, cy - r * 0.68, r * 1.36);
            else this.line(`SlotHide${i}`, '?', sx, cy - r, sw, r * 2, r, C_INK);
            const ink = (hidden || s.past ? C_INK : color('lifeInk'));
            if (!hidden) this.line(`SlotPlace${i}`, s.sceneName, sx + 1, y + height * 0.17, sw - 2, height * 0.15, height * 0.11, ink);
            const when = s.current ? this.zh('life.file.now') : this.zh(`life.file.slot.${s.slot}`);
            this.line(`SlotWhen${i}`, when, sx + 1, y + height * 0.03, sw - 2, height * 0.13, height * 0.1, s.current ? color('lifeTealDeep') : C_INK);
            // 走過或看不到的時段不點
            if (!s.past && !hidden) this.tap(`SlotHit${i}`, sx, y, sw, height * 0.7, () => { this.picked = i; this.whyOpen = false; this.render(); });
        });
        return y0;
    }

    private renderEvents(d: LifeProfileData, top: number, height: number): number {
        const cw = this.colW;
        const x = -cw / 2;
        const y = this.card('Events', top, height);
        const titleH = height * 0.18;
        this.heading('EventsTitle', this.zh('life.file.events'), x, y + height - titleH - 6, cw * 0.45, titleH);
        const body = height - titleH - 14;
        if (d.events.length === 0) {
            this.line('NoEvent', this.zh('life.file.events.none'), x, y + 4, cw, body, titleH * 0.66, C_INK);
            return y;
        }
        const rh = body / PROFILE_EVENT_ROWS;
        if (d.events.length > PROFILE_EVENT_ROWS) {
            this.pill('AllEvents', this.zh('life.file.events.all', String(d.events.length)), x + cw * 0.56, y + height - titleH - 7, cw * 0.41, titleH, true,
                () => { this.allEvents = true; this.eventTop = 0; this.render(); });
        }
        d.events.slice(0, PROFILE_EVENT_ROWS).forEach((e, i) => {
            const ry = y + 6 + body - rh * (i + 1);
            this.eventRow(d, e, i, x, ry, cw, rh);
            if (e.target && !e.locked) this.tap(`EventHit${i}`, x, ry, cw, rh, () => this.host.openOther(e.target));
        });
        return y;
    }

    /** 一件大事：圖示＋句子＋對象頭像；上鎖的私事只給標題剪影與解鎖條件 */
    private eventRow(d: LifeProfileData, e: ProfileEventView, i: number, x: number, y: number, w: number, h: number): void {
        const r = h * 0.4;
        const tx = x + 14 + r * 2 + 8;
        if (e.locked && d.eventsNeed) {
            this.panel(`Event${i}Dot`, x + 14, y + h / 2 - r, r * 2, r * 2, color('lifeGray'), null, r);
            this.panel(`Event${i}Ghost`, tx, y + h * 0.3, w * 0.3, h * 0.4, color('lifeGray'), null, h * 0.2);
            this.line(`Event${i}Need`, this.needText(d.eventsNeed), x + w * 0.5, y, w * 0.47, h, h * 0.42, C_INK);
            return;
        }
        this.badge(`Event${i}`, EVENT_ICON[e.type] ?? 'question', x + 14 + r, y + h / 2, r, color('lifeMist'));
        this.line(`Event${i}`, this.eventText(d, e), tx, y, x + w - h - 14 - tx, h, Math.min(h * 0.5, this.w * 0.042), color('lifeInk'), 'left');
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
            this.panel(`Row${i}`, x, y, cw, rh, color('lifeWhite'), null, undefined, true);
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
            if (hit?.target && !hit.locked) this.host.openOther(hit.target);
        });
        this.pill('Less', this.zh('life.file.events.back'), x, -h / 2 + gap, cw, btnH, true, () => { this.allEvents = false; this.render(); });
    }

    /** 打工、吵架、和好、得獎用資料層的句子；其餘用本頁固定句型 */
    private eventText(d: LifeProfileData, e: ProfileEventView): string {
        const major = majorEventRow(e.type);
        if (major) return this.zh(major.titleKey);
        const line = lifeEventLine({ type: e.type as Parameters<typeof lifeEventLine>[0]['type'], season: 0, target: e.target },
            (id) => (id === d.realId ? d.name : e.targetName), d.realId);
        return line ? this.tr(line.key, LIFE_EVENT_ZH[line.key], ...line.args) : this.zh(`life.file.event.${e.type}`, e.targetName);
    }

    /** 最要好／最僵；熟悉度未到時給本人立繪的黑色剪影與解鎖條件 */
    private renderBond(name: string, titleKey: string, bond: ProfileBondView | null, need: UnlockNeed | null, x: number, y: number, w: number, h: number, accent: LifeColorName, icon: CityEmote): void {
        this.panel(name, x, y, w, h, color('lifeWhite'), color(accent), undefined, true);
        this.line(`${name}Title`, this.zh(titleKey), x, y + h * 0.76, w, h * 0.2, h * 0.14, C_INK);
        if (!bond) {
            this.line(`${name}None`, this.zh('life.file.none'), x, y + 4, w, h * 0.7, h * 0.13, C_INK);
            return;
        }
        if (need) {
            const d2 = h * 0.5;
            this.panel(`${name}Disc`, x + (w - d2) / 2, y + h * 0.24, d2, d2, color('lifeMist'), null, d2 / 2);
            this.shadowHead(bond.target, x + (w - d2 * 0.86) / 2, y + h * 0.24 + d2 * 0.07, d2 * 0.86);
            this.line(`${name}Need`, this.needText(need), x + 6, y + h * 0.04, w - 12, h * 0.17, h * 0.11, C_INK);
            return;
        }
        const size = Math.min(w * 0.34, h * 0.42);
        const hy = y + h * 0.33;
        this.picture(this.head(this.me), x + w * 0.06, hy, size);
        this.badge(`${name}Face`, icon, x + w / 2, hy + size / 2, Math.min(w * 0.11, size * 0.4), color('lifeMist'));
        this.picture(this.head(bond.target), x + w * 0.94 - size, hy, size);
        this.line(`${name}Name`, bond.name, x + 4, y + h * 0.17, w - 8, h * 0.16, h * 0.12);
        this.line(`${name}Why`, this.zh(bond.reasonKey), x + 4, y + 3, w - 8, h * 0.14, h * 0.11, C_INK);
        this.tap(`${name}Hit`, x, y, w, h, () => this.host.openOther(bond.target));
    }

    /** 本人立繪染黑當剪影（只用去背的 Q 版圖；沒有就畫問號，不拿別人頂） */
    private shadowHead(realId: string, x: number, y: number, size: number): void {
        const path = qHeadPath(realId, null);
        if (!path) {
            this.line('Unknown', '?', x, y, size, size, size * 0.6, C_INK);
            return;
        }
        const holder = newUiNode('Silhouette', this.content);
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !holder.isValid) return;
            const frame = new SpriteFrame();
            frame.texture = tex;
            const art = cropFace(frame, path, tex);
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            sprite.color = new Color(0, 0, 0, 200);
            const k = size / Math.max(1, art.width, art.height);
            placeBox(holder, x + (size - art.width * k) / 2, y + (size - art.height * k) / 2, art.width * k, art.height * k);
        });
    }

    /** 送禮：和圓形選單、說話頁同一個送禮窗 */
    private openGift(realId: string): void {
        this.gift?.close();
        const ui = this.root.getComponent(UITransform)!; // 窗子貼齊父節點，頁面根節點要是整頁大小
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(this.w, this.h);
        this.gift = openLifeGiftWindow(this.root, {
            generalId: realId,
            t: this.host.t,
            onResult: ({ line }) => {
                this.said = line;
                if (this.sayLabel?.node.isValid) this.sayLabel.string = line;
            },
        });
    }
}
