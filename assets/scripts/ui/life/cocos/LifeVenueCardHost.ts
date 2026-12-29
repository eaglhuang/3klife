/**
 * LifeVenueCardHost — 第三層（建築內）：點人跳圓形選單＋下方人物狀態卡；第四層台詞挑選（LifeLinePicker）。
 *
 *  - 點武將才開選單；選「聊天」才進劇情畫面（deps.openStory）。
 *  - 台詞只用 affinity-lines 既有句；挑不到就空字串（不露 key、不畫空泡泡）。同一人避免連續重複。
 *  - 參數來源：性格、心情、和主公好感、和在場人物關係、時段、季節、地點、正在做的事、最近大事；天氣沒有資料，不給。
 *  - 切語言：卡片重畫；台詞庫丟掉重載後，開著的劇情頁換新語言的句子。
 */
import { Color, EventTouch, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import tokens from '../../../../resources/ui-spec/ui-design-tokens.json';
import rulesJson from '../../../../resources/data/life-line-pick-rules.json';
import stagesJson from '../../../../resources/data/affinity-line-stages.json';
import { affinityStageOf, AFFINITY_STAGED_KINDS, AFFINITY_MISSION_KINDS, type AffinityStageTable } from '../../../core/dialogue/AffinityLineService';
import { FriendshipService } from '../../../core/services/FriendshipService';
import { services } from '../../../core/managers/ServiceLoader';
import { pickLifeLine, type LinePickContext, type LinePickRules, type PickedLine } from '../../../core/life/LifeLinePicker';
import { recentBig } from '../../../core/life/LifeStorySave';
import type { VenueDoing } from '../LifeVenueDoings';
import type { Rect } from '../LifeFindButtonLayout';
import { venueCardLayout, type VenueCardLayout } from '../LifeVenueCardLayout';
import { LifeRadialMenuHost, RADIAL_ZH } from './LifeRadialMenuHost';
import { cropFace, fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { isLineBlockedFor } from '../../../core/systems/AdultGate';

export const VENUE_CARD_ZH: Readonly<Record<string, string>> = {
    'life.card.doing.drink': '喝酒中',
    'life.card.doing.chat': '聊天中',
    'life.card.doing.eat': '吃東西',
    'life.card.doing.chess': '下棋中',
    'life.card.doing.drill': '練武中',
    'life.card.doing.buy': '挑東西',
    'life.card.doing.smith': '打鐵中',
    'life.card.doing.serve': '幫忙中',
    'life.card.doing.idle': '閒坐中',
    'life.need.hunger': '飽食',
    'life.need.sleep': '精力',
    'life.need.fun': '志向',
    'life.need.social': '名望',
};

/** 心情（−50～50）分三段 */
const MOOD_LOW = -10;
const MOOD_HIGH = 10;
const HEARTS = 5;
/** 需求低於此值改警示色 */
const NEED_LOW = 30;
const NEED_FILL = new Color(110, 190, 120, 255);
const NEED_FILL_LOW = new Color(220, 90, 80, 255);

export interface LifeVenueCardDeps {
    parent: Node;
    size: () => { w: number; h: number };
    /** 翻譯（缺譯回中文後備） */
    tr: (key: string, fallback: string, ...args: string[]) => string;
    realIdOf: (id: string) => string;
    nameOf: (id: string) => string;
    /** 本人或借用規則的頭像路徑（可含 /texture）；沒有回 null */
    headPath: (id: string) => string | null;
    personality: (id: string) => string | undefined;
    mood: (id: string) => number;
    needs: (id: string) => { hunger: number; sleep: number; fun: number; social: number } | null;
    /** 目前店裡的人 */
    presentIds: () => string[];
    venueId: () => string;
    slot: () => number;
    season: () => string;
    doingOf: (id: string) => VenueDoing | undefined;
    /** 畫面上的鈕（中心為原點、左下角座標），卡與互動鈕要讓開 */
    obstacles: () => readonly Rect[];
    /** 橫拿時卡的左緣（讓開左側頭像欄）；不用就回 null */
    cardX: () => number | null;
    /** 開卡傳版面（人物鏡頭上移讓位），收卡傳 null */
    onCard: (layout: VenueCardLayout | null) => void;
    say: (id: string, text: string) => void;
    /** 首訪找人中不放送禮（見 LifeRadialMenuDeps.giftHidden） */
    giftHidden?: () => boolean;
    openFile?: (id: string) => void;
    /** 選單開著時點到選單以外（見 LifeRadialMenuDeps.onOutside） */
    onOutside?: (e: EventTouch) => boolean;
    /** 一起吃飯／切磋的動作演出 */
    perform: (id: string, act: 'eat' | 'spar') => void;
    /** 進第四層劇情畫面 */
    openStory: (id: string, line: string) => void;
    storyOpen: () => boolean;
}

const color = (name: keyof typeof tokens.colors, alpha = 255): Color => hexToColor(String(tokens.colors[name]), alpha);

export class LifeVenueCardHost {
    private readonly radial: LifeRadialMenuHost;
    private card: Node | null = null;
    private texture: Texture2D | null = null;
    private selected: string | null = null;
    private storyId: string | null = null;
    private readonly last: Record<string, PickedLine> = {};
    private unsubLocale: (() => void) | null = null;
    private token = 0;

    public constructor(private readonly o: LifeVenueCardDeps) {
        this.radial = new LifeRadialMenuHost({
            parent: o.parent,
            t: (key, ...args) => o.tr(key, RADIAL_ZH[key] ?? '', ...args),
            realIdOf: o.realIdOf,
            onChat: (id) => this.story(id),
            perform: o.perform,
            onFile: o.openFile,
            say: o.say,
            onOutside: o.onOutside,
            giftHidden: o.giftHidden,
        });
    }

    /** 狀態卡正在看的人 */
    public get selectedId(): string | null {
        return this.selected;
    }

    public get cardShown(): boolean {
        return !!this.card?.isValid;
    }

    /** 要冒泡說話前先收卡（一次一焦點） */
    public hideCard(): void {
        this.selected = null;
        this.clearCard();
        this.o.onCard(null);
    }

    /** 點店裡的人：狀態卡＋互動鈕 */
    public open(id: string): void {
        this.selected = id;
        this.drawCard();
        this.watchLocale();
        void this.ensureLines();
        const { w, h } = this.o.size();
        const at = venueCardLayout(w, h, this.o.obstacles(), this.o.cardX());
        this.radial.open(id, { w, h, headX: 0, headY: 0, headR: 0, bottom: 0, top: 0 }, at.radial);
        this.o.onCard(at);
    }

    /** 先把挑句用的台詞庫載好（進場景、打招呼前用）；載好後 lineFor 才有句 */
    public prepare(): Promise<unknown> {
        return this.ensureLines();
    }

    /** 進劇情畫面（或在劇情畫面換人、再聊一句）：台詞庫載好才開 */
    public story(id: string): void {
        this.watchLocale();
        const token = ++this.token;
        void this.ensureLines().then(() => {
            if (token !== this.token) return;
            this.storyId = id;
            this.o.openStory(id, this.lineFor(id));
        });
    }

    /** 依參數表挑一句；沒有就空字串 */
    public lineFor(id: string): string {
        const realId = this.o.realIdOf(id);
        const friendship = FriendshipService.getInstance().get(realId);
        const source = this.lines();
        const picked = pickLifeLine(rulesJson as unknown as LinePickRules, this.contextOf(id, realId, friendship),
            (kind, lastId) => source.pick(realId, kind, friendship, lastId), this.last[realId] ?? null);
        if (!picked) return '';
        // 未成年抽到喝酒句就當沒抽到，呼叫端退回一般句
        if (isLineBlockedFor(realId, picked.text)) return '';
        this.last[realId] = picked;
        return picked.text;
    }

    private contextOf(id: string, realId: string, friendship: number): LinePickContext {
        const mood = this.o.mood(id);
        const others = this.o.presentIds().filter((x) => x !== id);
        let relation: string | undefined;
        if (others.length > 0) {
            const values = others.map((x) => services().session.pairAffinity(realId, this.o.realIdOf(x)));
            relation = Math.min(...values) < 0 ? 'bad' : Math.max(...values) >= 40 ? 'good' : undefined;
        }
        const story = services().session.lifeStory;
        const recent = story && Array.isArray(story.big) ? recentBig(story, 5).filter((ev) => ev.actorId === realId).map((ev) => String(ev.kind)) : [];
        return {
            personality: this.o.personality(id),
            mood: mood <= MOOD_LOW ? 'low' : mood >= MOOD_HIGH ? 'high' : 'normal',
            lordStage: affinityStageOf(friendship, (stagesJson as unknown as { stages: AffinityStageTable }).stages),
            presentRelation: relation,
            slot: String(this.o.slot()),
            season: this.o.season(),
            place: this.o.venueId(),
            doing: this.o.doingOf(id),
            recent,
        };
    }

    private lines() {
        return services().dialogue.affinityLineSource(() => services().i18n.currentLocale);
    }

    private ensureLines(): Promise<unknown> {
        const source = this.lines();
        return Promise.all([...AFFINITY_STAGED_KINDS, ...AFFINITY_MISSION_KINDS].map((k) => source.ensure(k)));
    }

    private watchLocale(): void {
        if (this.unsubLocale) return;
        this.unsubLocale = services().i18n.onLocaleChanged(() => {
            this.lines().releaseAll();
            if (this.selected !== null) this.drawCard();
            if (this.o.storyOpen() && this.storyId !== null) this.story(this.storyId);
        });
    }

    public tick(dt: number, blocked: boolean): void {
        const { w, h } = this.o.size();
        if (this.radial.isOpen) this.radial.tick(dt, blocked, w, h);
    }

    private drawCard(): void {
        const id = this.selected;
        this.clearCard();
        if (id === null) return;
        const { w, h } = this.o.size();
        const box = venueCardLayout(w, h, this.o.obstacles(), this.o.cardX()).card;
        const cw = Math.round(box.w);
        const ch = Math.round(box.h);
        const card = this.card = newUiNode('LifeVenueCard', this.o.parent);
        placeBox(card, box.x, box.y, cw, ch);
        const g = card.addComponent(Graphics);
        g.fillColor = color('surfaceControl', 240);
        g.strokeColor = color('textMidGray');
        g.lineWidth = 2;
        g.roundRect(0, 0, cw, ch, ch * 0.2);
        g.fill();
        g.stroke();
        // 點卡片不穿到底下的人
        card.on(Node.EventType.TOUCH_START, () => undefined);
        card.on(Node.EventType.TOUCH_END, () => undefined);
        const pad = Math.round(ch * 0.1);
        const face = ch - pad * 2;
        this.addFace(card, id, pad, pad, face);
        const x = face + pad * 2;
        const rest = cw - x - pad;
        const row = (ch - pad * 2) / 3;
        this.text(card, 'Name', this.o.nameOf(id), x, pad + row * 2, rest * 0.4, row);
        const doing = `life.card.doing.${this.o.doingOf(id) ?? 'idle'}`;
        this.text(card, 'Doing', this.o.tr(doing, VENUE_CARD_ZH[doing]), x + rest * 0.4, pad + row * 2, rest * 0.3, row);
        const realId = this.o.realIdOf(id);
        const full = Math.round((services().session.bondAffinityOf(realId) / 100) * HEARTS);
        const hearts = '♥'.repeat(Math.max(0, Math.min(HEARTS, full))) + '♡'.repeat(HEARTS - Math.max(0, Math.min(HEARTS, full)));
        this.text(card, 'Hearts', hearts, x + rest * 0.7, pad + row * 2, rest * 0.3, row);
        const needs = this.o.needs(id);
        if (!needs) return;
        // 沒資料的那條整條不畫
        const keys = (['hunger', 'sleep', 'fun', 'social'] as const).filter((k) => Number.isFinite(needs[k]));
        const slotW = rest / Math.max(1, keys.length);
        const barH = row * 0.4;
        keys.forEach((k, i) => {
            const bx = x + slotW * i;
            const key = `life.need.${k}`;
            const value = Math.round(Math.max(0, Math.min(100, needs[k])));
            this.text(card, `NeedName_${k}`, `${this.o.tr(key, VENUE_CARD_ZH[key])} ${value}`, bx, pad + row * 0.7, slotW * 0.95, row);
            const bar = makeBox(card, `NeedBg_${k}`, color('textMidGray', 90));
            placeBox(bar, bx + slotW * 0.05, pad + row * 0.15, slotW * 0.85, barH);
            const fill = makeBox(card, `NeedFill_${k}`, value < NEED_LOW ? NEED_FILL_LOW : NEED_FILL);
            placeBox(fill, bx + slotW * 0.05, pad + row * 0.15, Math.max(3, slotW * 0.85 * value / 100), barH);
        });
    }

    private text(parent: Node, name: string, value: string, x: number, y: number, w: number, h: number): Label {
        const lb = makeLabel(parent, name, Math.round(h * 0.7), color('textOffWhite'));
        lb.string = value;
        fitLabel(lb, w, h, 2);
        lb.node.getComponent(UITransform)!.setAnchorPoint(0, 0);
        lb.node.setPosition(x, y, 0);
        return lb;
    }

    private addFace(card: Node, id: string, x: number, y: number, side: number): void {
        const path = this.o.headPath(id)?.replace(/\/(texture|spriteFrame)$/, '');
        if (!path) return;
        const n = makeBox(card, 'Face', new Color(255, 255, 255, 255));
        placeBox(n, x, y, side, side);
        n.getComponent(Sprite)!.enabled = false;
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex || !n.isValid) return;
            tex.addRef();
            this.texture = tex;
            const f = new SpriteFrame();
            f.texture = tex;
            cropFace(f, path, tex);
            const sp = n.getComponent(Sprite)!;
            sp.spriteFrame = f;
            sp.enabled = true;
        });
    }

    private clearCard(): void {
        if (this.card?.isValid) this.card.destroy();
        this.card = null;
        this.texture?.decRef();
        this.texture = null;
    }

    /** 換店、離開：收選單與卡片（劇情頁由場景自己管） */
    public close(): void {
        this.token++;
        this.radial.close();
        this.selected = null;
        this.clearCard();
        this.o.onCard(null);
    }

    public destroy(): void {
        this.close();
        this.unsubLocale?.();
        this.unsubLocale = null;
    }
}
