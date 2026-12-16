// @spec-source → 第 5 批 UX「我的作品」22～25（core-ux4）；PROG-2-12427
/**
 * LifeWorksPanel — 生活圈「我的作品」整頁（蓋滿全螢幕）
 *
 * 圖格看作品 → 右側（直式在下面）看細節 → 拿去送人／拿去雜貨鋪賣；傳家寶兩顆都不放。
 * 「送給誰」是同一頁的第二個畫面。作品超過一屏時上下滑，一次移一列。
 * 版面全用畫面比例；作品資料只讀，送人與賣出由呼叫端的 host 接。
 */
import { Color, EventTouch, Label, Node, resources, Sprite, SpriteFrame, Texture2D } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { skillPopupArtTexturePath } from '../../../core/life/LifeSkillArtPaths';
import { seasonDisplayText } from '../../core/SeasonTexts';
import { pickActorHeadPath } from '../LifeActorHead';
import { buildWorkRows, gridWindow } from '../LifeWorksListModel';
import type { WorkListRow } from '../LifeWorksListModel';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { LifeStreetTopBar, STREET_TOP_BAR_REL } from './LifeStreetTopBar';
import type { Translate } from './LifePanelView';

export interface WorksPerson { id: string; name: string }

export interface WorksHost {
    t: Translate;
    nameOf: (generalId: string) => string;
    /** 可以收禮的人（遊戲武將 id） */
    people: () => WorksPerson[];
    gift: (generalId: string, workUid: string) => Promise<{ delta: number } | null>;
    onSell: () => void;
    onClose: () => void;
}

const C_BG = new Color(38, 28, 22, 255);
const C_EDGE = new Color(150, 115, 60, 255);
const C_CARD = new Color(62, 45, 32, 255);
const C_PICK_EDGE = new Color(255, 214, 120, 255);
const C_PICK = new Color(104, 72, 36, 255);
const C_GOLD_BTN = new Color(232, 188, 92, 255);
const C_DARK_BTN = new Color(78, 54, 38, 255);
const C_TEXT = new Color(255, 244, 214, 255);
const C_SUB = new Color(225, 205, 170, 255);
const C_TITLE = new Color(255, 222, 150, 255);
const C_INK = new Color(52, 32, 12, 255);
const SWIPE_REL = 0.06;

export class LifeWorksPanel {
    public readonly root: Node;
    private content: Node | null = null;
    private readonly textures = new Map<string, Texture2D | null>();
    private picked = '';
    private person = '';
    private topRow = 0;
    private giving = false;
    private note = '';

    private constructor(parent: Node, private readonly w: number, private readonly h: number, private readonly host: WorksHost) {
        this.root = newUiNode('LifeWorksPanel', parent);
        const bg = makeBox(this.root, 'Bg', C_BG);
        placeBox(bg, -w / 2, -h / 2, w, h);
        // 吃掉點擊（不點到底下的大街），順便認上下滑
        for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_MOVE]) bg.on(type, () => undefined);
        bg.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.onSwipe(e));
        this.render();
    }

    public static open(parent: Node, w: number, h: number, host: WorksHost): LifeWorksPanel {
        return new LifeWorksPanel(parent, w, h, host);
    }

    public close(): void {
        for (const tex of this.textures.values()) tex?.decRef();
        this.textures.clear();
        if (this.root.isValid) {
            this.root.removeFromParent();
            this.root.destroy();
        }
        this.host.onClose();
    }

    private tr(key: string, fallback: string, ...args: string[]): string {
        const text = this.host.t(key, ...args);
        return text && text !== key ? text : args.reduce((s, v, i) => s.replace(`{${i}}`, v), fallback);
    }

    private rows(): WorkListRow[] {
        return buildWorkRows(services().session.lifeWorks.allWorks());
    }

    private grid(): { cols: number; rows: number } {
        return this.h > this.w ? { cols: 2, rows: 3 } : { cols: 4, rows: 2 };
    }

    private onSwipe(e: EventTouch): void {
        const dy = e.getUILocation().y - e.getUIStartLocation().y;
        if (Math.abs(dy) < this.h * SWIPE_REL) return;
        this.topRow += dy > 0 ? 1 : -1;
        this.render();
    }

    private render(): void {
        if (!this.root.isValid) return;
        this.content?.destroy();
        this.content = newUiNode('Content', this.root);
        const rows = this.rows();
        const work = rows.find((r) => r.uid === this.picked) ?? rows[0];
        this.picked = work?.uid ?? '';
        if (this.giving && work) this.renderPeople(work);
        else this.renderWorks(rows, work);
    }

    private topBar(back: string, title: string, subtitle: string, onBack: () => void): void {
        const bar = new LifeStreetTopBar(this.content!, onBack);
        bar.layout(this.w, this.h);
        bar.refresh({ back, title, subtitle, money: '' });
    }

    private renderWorks(rows: WorkListRow[], work: WorkListRow | undefined): void {
        const { w, h } = this;
        const portrait = h > w;
        this.topBar(
            `‹ ${this.host.t('life.sign.mkt_street')}`,
            this.tr('life.works.title', '我的作品'),
            rows.length ? this.tr('life.works.page.count', '共 {0} 件，新的在前面', String(rows.length)) : this.tr('life.works.page.count_zero', '共 0 件'),
            () => this.close(),
        );
        const top = h / 2 - h * STREET_TOP_BAR_REL;
        if (!work) {
            const bw = portrait ? w * 0.86 : w * 0.46;
            const bh = h * 0.46;
            this.box('Empty', -bw / 2, -bh / 2, bw, bh, C_CARD, C_EDGE);
            this.text('EmptyTitle', this.tr('life.works.page.empty_title', '還沒做出作品'), -bw / 2, bh * 0.22, bw, bh * 0.18, bh * 0.11, C_TITLE);
            this.text('EmptyHint', this.tr('life.works.page.empty_hint', '去練練手藝，做好了就會出現在這裡。'), -bw * 0.45, -bh * 0.05, bw * 0.9, bh * 0.2, bh * 0.065, C_TEXT);
            this.button('EmptyBack', this.tr('life.works.page.go_practice', '回大街練手藝'), -bw * 0.45, -bh * 0.4, bw * 0.9, bh * 0.24, true, () => this.close());
            return;
        }

        const gap = Math.min(w, h) * 0.02;
        const area = portrait
            ? { x: -w / 2 + gap, y: top - h * 0.54, w: w - gap * 2, h: h * 0.54 - gap }
            : { x: -w / 2 + gap, y: -h / 2 + gap, w: w * 0.66, h: top + h / 2 - gap * 2 };
        this.cards(rows.map((r) => ({
            id: r.uid, name: r.name, sub: this.host.t(r.qualityKey), art: skillPopupArtTexturePath(r.skillId), picked: r.uid === work.uid,
        })), area, gap, (uid) => { this.picked = uid; this.note = ''; this.render(); });

        const d = portrait
            ? { x: -w / 2 + gap, y: -h / 2 + gap, w: w - gap * 2, h: h / 2 + area.y - gap * 2 }
            : { x: area.x + area.w + gap, y: area.y, w: w / 2 - gap * 2 - (area.x + area.w), h: area.h };
        this.box('Detail', d.x, d.y, d.w, d.h, C_CARD, C_EDGE);
        const art = Math.min(d.w * 0.3, d.h * (portrait ? 0.26 : 0.28));
        this.picture(skillPopupArtTexturePath(work.skillId), d.x + (portrait ? gap : (d.w - art) / 2), d.y + d.h - art - gap, art);
        const tx = d.x + (portrait ? art + gap * 2 : gap);
        const tw = d.x + d.w - tx - gap;
        const line = d.h * (portrait ? 0.11 : 0.075);
        const nameY = d.y + d.h - (portrait ? line + gap : art + gap * 2 + line);
        this.text('Name', work.name, tx, nameY, tw, line, line * 0.75, C_TITLE, 'left');
        const when = seasonDisplayText(this.host.t, { currentYear: work.year, currentSeason: work.season } as Parameters<typeof seasonDisplayText>[1]);
        const by = work.makerId ? `${this.tr('life.works.page.made_by', '{0}做的', this.host.nameOf(work.makerId))}　${when}` : when;
        this.text('By', by, tx, nameY - line * 0.8, tw, line * 0.7, line * 0.45, C_SUB, 'left');
        const descKey = `life.work.${work.recipeId}.desc`;
        const desc = this.host.t(descKey);
        const textTop = portrait ? d.y + d.h - art - gap * 2 : nameY - line;
        const bh = d.h * (portrait ? 0.24 : 0.16);
        const buttonsTop = d.y + gap + (portrait ? bh : bh * 2 + gap);
        const body = this.note || (desc !== descKey ? desc : '');
        this.text('Desc', body, d.x + gap, buttonsTop + gap, d.w - gap * 2, Math.max(0, textTop - buttonsTop - gap * 2), line * 0.48, C_TEXT, 'left');
        if (work.heirloom) {
            this.text('Heirloom', this.tr('life.works.page.heirloom_hint', '傳家寶要留給後代，不能送、不能賣。'), d.x + gap, d.y + gap, d.w - gap * 2, bh, line * 0.45, C_SUB);
            return;
        }
        const sell = this.tr('life.works.page.sell', '拿去雜貨鋪賣');
        const give = this.tr('life.works.page.give', '拿去送人');
        const goSell = (): void => { this.close(); this.host.onSell(); };
        const goGive = (): void => { this.giving = true; this.person = ''; this.topRow = 0; this.note = ''; this.render(); };
        if (portrait) {
            const half = (d.w - gap * 3) / 2;
            this.button('Sell', sell, d.x + gap, d.y + gap, half, bh, false, goSell);
            this.button('Give', give, d.x + gap * 2 + half, d.y + gap, half, bh, true, goGive);
        } else {
            this.button('Sell', sell, d.x + gap, d.y + gap * 2 + bh, d.w - gap * 2, bh, false, goSell);
            this.button('Give', give, d.x + gap, d.y + gap, d.w - gap * 2, bh, true, goGive);
        }
    }

    private renderPeople(work: WorkListRow): void {
        const { w, h } = this;
        const portrait = h > w;
        const backToWorks = (): void => { this.giving = false; this.topRow = 0; this.render(); };
        this.topBar(`‹ ${this.tr('life.works.title', '我的作品')}`, this.tr('life.works.page.to_who', '送給誰？'), `${work.name}　${this.host.t(work.qualityKey)}`, backToWorks);
        const people = this.host.people();
        const top = h / 2 - h * STREET_TOP_BAR_REL;
        const gap = Math.min(w, h) * 0.02;
        const bh = h * (portrait ? 0.09 : 0.14);
        const area = { x: -w / 2 + gap, y: -h / 2 + bh + gap * 2, w: w - gap * 2, h: top + h / 2 - bh - gap * 3 };
        if (!people.length) {
            this.text('NoOne', this.tr('life.works.page.no_one', '現在沒有可以送的人'), area.x, 0, area.w, h * 0.08, h * 0.035, C_TEXT);
            return;
        }
        this.cards(people.map((p) => ({
            id: p.id, name: p.name, sub: '',
            art: pickActorHeadPath(p.id, (path) => resources.getInfoWithPath(path, Texture2D) !== null), picked: p.id === this.person,
        })), area, gap, (id) => { this.person = id; this.render(); });
        const chosen = people.find((p) => p.id === this.person);
        if (!chosen) return;
        const bw = portrait ? w - gap * 2 : w * 0.52;
        this.button('Confirm', `${this.tr('life.works.page.give_to', '送給{0}', chosen.name)}\n${this.tr('life.works.page.no_return', '送出去就拿不回來')}`,
            -bw / 2, -h / 2 + gap, bw, bh, true, () => void this.sendGift(chosen, work));
    }

    private async sendGift(who: WorksPerson, work: WorkListRow): Promise<void> {
        if (!this.giving) return;
        this.giving = false; // 先關掉送禮畫面的狀態，連點不會送兩次
        const res = await this.host.gift(who.id, work.uid);
        this.note = res
            ? this.tr('life.works.page.sent', '{0}收下了「{1}」，交情 +{2}', who.name, work.name, String(res.delta))
            : this.host.t('ui.gift.failed');
        this.topRow = 0;
        this.picked = '';
        this.render();
    }

    private cards(
        items: ReadonlyArray<{ id: string; name: string; sub: string; art: string | null; picked: boolean }>,
        area: { x: number; y: number; w: number; h: number }, gap: number, onPick: (id: string) => void,
    ): void {
        const { cols, rows } = this.grid();
        const win = gridWindow(items.length, cols, rows, this.topRow);
        this.topRow = win.topRow;
        const more = items.length > cols * rows;
        const hintH = more ? area.h * 0.07 : 0;
        const cw = (area.w - gap * (cols - 1)) / cols;
        const ch = (area.h - hintH - gap * (rows - 1)) / rows;
        items.slice(win.start, win.end).forEach((item, i) => {
            const x = area.x + (i % cols) * (cw + gap);
            const y = area.y + area.h - ch - Math.floor(i / cols) * (ch + gap);
            const card = this.box(`Card_${item.id}`, x, y, cw, ch, item.picked ? C_PICK : C_CARD, item.picked ? C_PICK_EDGE : C_EDGE);
            const art = Math.min(cw * 0.7, ch * 0.52);
            this.picture(item.art, x + (cw - art) / 2, y + ch - art - ch * 0.07, art);
            const size = Math.min(ch * 0.11, cw * 0.11);
            this.text(`Name_${item.id}`, item.name, x, y + ch * (item.sub ? 0.2 : 0.1), cw, ch * 0.18, size, C_TEXT);
            if (item.sub) this.text(`Sub_${item.id}`, item.sub, x, y + ch * 0.05, cw, ch * 0.14, size * 0.82, C_SUB);
            card.on(Node.EventType.TOUCH_START, () => undefined);
            card.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                if (Math.abs(e.getUILocation().y - e.getUIStartLocation().y) >= this.h * SWIPE_REL) this.onSwipe(e);
                else onPick(item.id);
            });
        });
        if (more) this.text('More', this.tr('life.works.page.swipe', '上下滑看更多'), area.x, area.y, area.w, hintH, hintH * 0.6, C_SUB);
    }

    private box(name: string, x: number, y: number, w: number, h: number, fill: Color, edge: Color): Node {
        const border = makeBox(this.content!, `${name}Edge`, edge);
        placeBox(border, x, y, w, h);
        const inner = makeBox(this.content!, name, fill);
        const t = Math.max(2, Math.min(this.w, this.h) * 0.004);
        placeBox(inner, x + t, y + t, w - t * 2, h - t * 2);
        return inner;
    }

    private text(name: string, value: string, x: number, y: number, w: number, h: number, size: number, color: Color, align: 'center' | 'left' = 'center'): Label {
        const lb = makeLabel(this.content!, name, Math.round(size), color, align);
        lb.string = value;
        lb.enableWrapText = true;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, x, y, w, h);
        return lb;
    }

    private button(name: string, title: string, x: number, y: number, w: number, h: number, primary: boolean, onTap: () => void): void {
        const btn = makeBox(this.content!, name, primary ? C_GOLD_BTN : C_DARK_BTN);
        placeBox(btn, x, y, w, h);
        const lb = makeLabel(btn, 'Title', Math.round(h * 0.3), primary ? C_INK : C_TEXT);
        lb.string = title;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, 0, 0, w, h);
        btn.on(Node.EventType.TOUCH_END, onTap);
    }

    /** 插圖／頭像：貼圖只載一次，整頁關掉才放掉；沒圖就留空 */
    private picture(path: string | null, x: number, y: number, size: number): void {
        if (!path) return;
        const holder = newUiNode('Picture', this.content);
        const apply = (tex: Texture2D): void => {
            if (!holder.isValid) return;
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            const k = size / Math.max(tex.width, tex.height);
            placeBox(holder, x + (size - tex.width * k) / 2, y + (size - tex.height * k) / 2, tex.width * k, tex.height * k);
        };
        const cached = this.textures.get(path);
        if (cached) { apply(cached); return; }
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !this.root.isValid) return;
            if (!this.textures.get(path)) { tex.addRef(); this.textures.set(path, tex); }
            apply(tex);
        });
    }
}
