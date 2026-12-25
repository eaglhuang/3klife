// @spec-source → 生活圈美術方案-1220 方案 A 劇情模式；大街版（接在 FigureStoryLayout 上）
/**
 * LifeStreetStory — 大街上點武將後的劇情畫面（和店內劇情模式同一套版面）
 *
 * 大街當底（變暗）、方形大頭照欄、下方對話框加選項。外殼是 UxPage，對外的 setLine／setBond／close／root
 * 和 LifeTalkPage 相同，送禮面板可以直接掛在 root 底下。
 * 只負責畫面：字串、底圖路徑、交情字都由呼叫端給（這裡不碰 i18n）。
 */
import { Node } from 'cc';
import { figureStoryScreen, storyFreeRect, storyPanelRect, type FigureStoryPerson, type FigureStoryView } from '../../coreux/FigureStoryLayout';
import { UxPage } from '../../coreux/UxPage';

export interface StreetStoryOptions {
    /** 底圖路徑（UxPainter 格式，不含 /spriteFrame）；每次重畫都問一次，直橫切換時底圖跟著換 */
    bg: () => string;
    shopName: string;
    /** 大街上的人（說話的人一定要在裡面） */
    people: readonly FigureStoryPerson[];
    speakerId: string;
    line: string;
    /** 選項（不含離開），最多三個；點第 i 個送出 action:i */
    actions: readonly string[];
    leaveLabel: string;
    /** 交情 0～1 → 名牌旁的小字；沒給就不顯示 */
    noteOf?: (ratio: number) => string | undefined;
    bond: number;
    /** 點擊回報：'action:i'、'leave'、'who:<id>' */
    onAction: (action: string) => void;
}

/** 空處（畫面像素，原點在畫面中心、y 向上）：left＝左緣，top＝上緣 */
export interface StoryArea { left: number; top: number; w: number; h: number }

export class LifeStreetStory {
    public readonly root: Node;
    private readonly page: UxPage;
    private line: string;
    private bond: number;
    private note: string | undefined;
    private closed = false;

    public constructor(parent: Node, private readonly opts: StreetStoryOptions) {
        this.line = opts.line;
        this.bond = opts.bond;
        this.note = opts.noteOf?.(opts.bond);
        this.page = new UxPage(parent, 'LifeStreetStory', ({ width, height, insets }) => figureStoryScreen(width, height, this.view(), insets), (action) => this.opts.onAction(action));
        this.root = this.page.node;
        this.page.show();
        this.page.render();
    }

    public setLine(text: string): void {
        if (this.closed) return;
        this.line = text;
        this.page.render();
    }

    public setBond(ratio: number): void {
        if (this.closed) return;
        this.bond = Math.max(0, Math.min(1, ratio));
        this.note = this.opts.noteOf?.(this.bond);
        this.page.render();
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.page.hide();
        if (this.root.isValid) {
            this.root.removeFromParent();
            this.root.destroy();
        }
    }

    /** 需求條可放的空處（畫面像素）；劇情畫面關了或放不下時回 null */
    public needArea(): StoryArea | null {
        if (this.closed || !this.root.isValid) return null;
        const { width, height, insets } = this.page.size();
        const { frame, items } = figureStoryScreen(width, height, this.view(), insets);
        const r = storyFreeRect(items, frame);
        if (!r) return null;
        const k = frame.scale;
        return { left: r.x * k - width / 2, top: height / 2 - r.y * k, w: r.w * k, h: r.h * k };
    }

    /** 對話框（含選項鈕）佔的位置（畫面中心為原點、左下角座標）；關了回 null */
    public panelRect(): { x: number; y: number; w: number; h: number } | null {
        if (this.closed || !this.root.isValid) return null;
        const { width, height, insets } = this.page.size();
        const { frame, items } = figureStoryScreen(width, height, this.view(), insets);
        return storyPanelRect(items, frame.scale, width, height);
    }

    private view(): FigureStoryView {
        const o = this.opts;
        return {
            bg: o.bg(),
            shopName: o.shopName,
            people: o.people,
            speakerId: o.speakerId,
            line: this.line,
            actions: o.actions,
            leaveLabel: o.leaveLabel,
            note: this.note,
        };
    }
}
