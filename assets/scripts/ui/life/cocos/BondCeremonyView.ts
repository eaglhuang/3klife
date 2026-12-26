/**
 * BondCeremonyView — 羈絆儀式演出（資料在 ui/life/BondCeremonyModel.ts）。
 * 一鏡一個焦點、可隨時略過；末鏡藏品走共用領獎畫面。只演出：不寫存檔、不發任何東西。
 * QA 預覽：網址帶 ?bondCeremonyQa=1（武將）或 =2（男女剪影）；
 * 另加 &bondCeremonyShot=1~4 停在指定鏡（4＝藏品）、&bondCeremonySeen=1 看短版（結義第 5 階重播一律完整版）。
 */
import { _decorator, BlockInputEvents, Color, Component, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { rewardNotice } from '../../../core/reward/RewardScreenLogic';
import { GeneralRingAvatar } from '../../components/GeneralRingAvatar';
import { RewardScreen } from '../../core/RewardScreen';
import { CEREMONY_LEAVE_HOLD_SEC, ceremonyLayout, ceremonyQaCast, ceremonyQaOptions, ceremonyShots, SWORN5_CEREMONY } from '../BondCeremonyModel';
import type { CeremonyCast, CeremonyFocus, CeremonyLayout, CeremonyPlayOptions, CeremonyRect, CeremonyScript, CeremonyShot } from '../BondCeremonyModel';
import { BOND_CEREMONY_ZH } from './BondCeremonyZh';
import { makeBox, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

const { ccclass } = _decorator;

const ROOT_NAME = 'BondCeremony';
const C_BACK = new Color(16, 12, 14, 255);
const C_PANEL = new Color(44, 30, 22, 235);
const C_TEXT = new Color(245, 232, 205, 255);
const C_SUB = new Color(190, 175, 145, 255);
const C_SHADOW = new Color(120, 104, 90, 255);
const C_GLOW = new Color(255, 170, 70, 255);

function tr(key: string, zhTW = BOND_CEREMONY_ZH[key] ?? key, ...args: string[]): string {
    return services().i18n.tr(key, zhTW, ...args);
}

let qaPlayed = false;
/** 這次開遊戲看過的儀式（不寫存檔，重開就再演完整版） */
const seenScripts = new Set<string>();

/** 大廳出現後開一次 QA 預覽；正式玩家沒有網址旗標就什麼都不做 */
export function openBondCeremonyQaOnce(canvas: Node): void {
    if (qaPlayed) return;
    const search = typeof location !== 'undefined' ? location.search : undefined;
    const cast = ceremonyQaCast(search);
    if (!cast) return;
    qaPlayed = true;
    BondCeremonyView.play(canvas, SWORN5_CEREMONY, cast, undefined, ceremonyQaOptions(search));
}

@ccclass('BondCeremonyView')
export class BondCeremonyView extends Component {
    private script!: CeremonyScript;
    private shots: readonly CeremonyShot[] = [];
    private held = false;
    private cast: readonly CeremonyCast[] = [];
    private onDone: (() => void) | null = null;
    private index = 0;
    private content: Node | null = null;
    private faces: GeneralRingAvatar[] = [];
    private readonly res = services().resource.scope('BondCeremony');
    private drawnW = 0;
    private drawnH = 0;
    private reward: RewardScreen | null = null;
    private ended = false;

    /** onDone：藏品收下後呼叫（喜宴收尾接在這裡） */
    public static play(parent: Node, script: CeremonyScript, cast: readonly CeremonyCast[], onDone?: () => void, options?: CeremonyPlayOptions): BondCeremonyView {
        const node = newUiNode(ROOT_NAME, parent);
        node.addComponent(BlockInputEvents);
        const view = node.addComponent(BondCeremonyView);
        view.script = script;
        view.cast = cast;
        view.onDone = onDone ?? null;
        view.shots = ceremonyShots(script, !!options?.seen || seenScripts.has(script.id));
        seenScripts.add(script.id);
        const hold = options?.holdShot ?? null;
        view.held = hold !== null;
        if (hold !== null && hold > view.shots.length) { view.showKeepsake(); return view; }
        view.index = hold !== null ? hold - 1 : 0;
        view.render();
        if (!view.held) view.scheduleOnce(view.next, view.shots[0].sec);
        return view;
    }

    private next = (): void => {
        this.index += 1;
        if (this.index >= this.shots.length) { this.showKeepsake(); return; }
        this.render();
        // 引擎對「同一函式還在執行中」的再排只改間隔，先取消才排得上下一鏡（仍可用 unschedule(this.next) 取消）
        this.unschedule(this.next);
        this.scheduleOnce(this.next, this.shots[this.index].sec);
    };

    public update(): void {
        const size = this.node.parent!.getComponent(UITransform)!.contentSize;
        if (size.width !== this.drawnW || size.height !== this.drawnH) this.render();
        // 別的彈窗蓋上來時拉回最上層（領獎畫面開著時由它自己管）
        if (!this.ended && this.node.getSiblingIndex() !== this.node.parent!.children.length - 1) this.node.setSiblingIndex(this.node.parent!.children.length - 1);
    }

    public onDestroy(): void {
        this.clearContent();
        this.res.dispose();
        this.reward?.destroy();
        this.reward = null;
    }

    private clearContent(): void {
        this.faces.forEach((f) => f.clear());
        this.faces = [];
        this.content?.destroy();
        this.content = null;
    }

    private render(): void {
        const { width: w, height: h } = this.node.parent!.getComponent(UITransform)!.contentSize;
        this.drawnW = w;
        this.drawnH = h;
        placeBox(this.node, -w / 2, -h / 2, w, h);
        this.clearContent();
        const root = this.content = newUiNode('Content', this.node);
        placeBox(makeBox(root, 'Back', C_BACK), 0, 0, w, h);
        if (this.ended) return;
        const shot = this.shots[this.index];
        const L = ceremonyLayout(w, h);
        this.renderFocus(root, shot.focus, L);
        const panel = makeBox(root, 'CaptionPanel', C_PANEL);
        placeBox(panel, L.caption.x, L.caption.y, L.caption.w, L.caption.h);
        this.text(panel, tr(shot.captionKey), L.fontPx, C_TEXT, { x: 8, y: 0, w: L.caption.w - 16, h: L.caption.h });
        const skip = makeBox(root, 'Skip', C_PANEL);
        placeBox(skip, L.skip.x, L.skip.y, L.skip.w, L.skip.h);
        this.text(skip, tr('life.bond.ceremony.skip'), L.fontPx, C_TEXT, { x: 0, y: 0, w: L.skip.w, h: L.skip.h });
        onTapButton(skip, () => this.showKeepsake());
    }

    private text(parent: Node, value: string, size: number, color: Color, r: CeremonyRect): void {
        const lb = makeLabel(parent, 'Text', size, color);
        lb.enableWrapText = true;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, r.x, r.y, r.w, r.h);
        lb.string = value;
    }

    private renderFocus(root: Node, focus: CeremonyFocus, L: CeremonyLayout): void {
        const f = L.focus;
        if (focus.kind === 'cast') { this.renderCast(root, f, L.fontPx); return; }
        const tagH = L.fontPx * 1.8;
        const art: CeremonyRect = { x: f.x + tagH / 2, y: f.y + tagH, w: f.w - tagH, h: f.h - tagH };
        if (focus.kind === 'image') {
            const box = newUiNode('Art', root);
            const sprite = box.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            placeBox(box, art.x, art.y, art.w, art.h);
            void this.res.load<SpriteFrame>(focus.path, 'sprite').then((lease) => {
                if (lease && box.isValid) sprite.spriteFrame = lease.asset;
            }).catch((): void => {});
        } else {
            const g = newUiNode('Incense', root).addComponent(Graphics);
            const cx = art.x + art.w / 2;
            g.fillColor = C_SHADOW;
            g.roundRect(cx - art.w * 0.18, art.y, art.w * 0.36, art.h * 0.2, art.w * 0.04);
            g.rect(cx - art.w * 0.008, art.y + art.h * 0.2, art.w * 0.016, art.h * 0.55);
            g.fill();
            g.fillColor = C_GLOW;
            g.circle(cx, art.y + art.h * 0.76, art.w * 0.022);
            g.fill();
        }
        this.text(root, tr(focus.tagKey), L.fontPx, C_SUB, { x: f.x, y: f.y, w: f.w, h: tagH });
    }

    private renderCast(root: Node, f: CeremonyRect, fontPx: number): void {
        const cell = f.w / Math.max(this.cast.length, 1);
        const size = Math.min(cell * 0.72, f.h * 0.5);
        const cy = f.y + f.h / 2;
        this.cast.forEach((who, i) => {
            const cx = f.x + cell * (i + 0.5);
            if ('generalId' in who) {
                const face = new GeneralRingAvatar(root, size, `Face${i}`);
                face.node.setPosition(cx, cy, 0);
                face.render({ generalId: who.generalId, tier: 1, gain: 0, gainText: '' });
                this.faces.push(face);
            } else {
                this.silhouette(root, who.silhouette, cx, cy, size);
                // 剪影沒有臉，一定掛名字
                this.text(root, who.name ?? tr(`life.bond.ceremony.name.${who.silhouette}`), fontPx, C_TEXT,
                    { x: cx - cell / 2, y: cy + size * 0.5, w: cell, h: fontPx * 1.8 });
            }
            // 舉碗（示意）
            const bowl = newUiNode('Bowl', root).addComponent(Graphics);
            bowl.fillColor = C_GLOW;
            bowl.arc(cx, cy - size * 0.72, Math.max(size * 0.22, fontPx), Math.PI, 0, true);
            bowl.fill();
        });
    }

    /** 通用剪影：男束髻、女雙鬟 */
    private silhouette(root: Node, kind: 'male' | 'female', cx: number, cy: number, size: number): void {
        const g = newUiNode(`Silhouette-${kind}`, root).addComponent(Graphics);
        g.fillColor = C_SHADOW;
        const r = size * 0.2;
        g.circle(cx, cy + size * 0.14, r);
        if (kind === 'male') {
            g.circle(cx, cy + size * 0.14 + r, r * 0.45);
            g.roundRect(cx - size * 0.36, cy - size * 0.45, size * 0.72, size * 0.42, size * 0.1);
        } else {
            g.circle(cx - r, cy + size * 0.14 + r * 0.7, r * 0.45);
            g.circle(cx + r, cy + size * 0.14 + r * 0.7, r * 0.45);
            g.moveTo(cx - size * 0.38, cy - size * 0.45);
            g.lineTo(cx + size * 0.38, cy - size * 0.45);
            g.lineTo(cx, cy);
            g.close();
        }
        g.fill();
    }

    /** 略過或演完都走這裡：藏品交給共用領獎畫面（只顯示） */
    private showKeepsake(): void {
        if (this.ended) return;
        this.ended = true;
        this.unschedule(this.next);
        this.render();
        const notice = rewardNotice('festival', {}, [], 'town', [], undefined,
            [{ kind: 'product', nameKey: this.script.keepsakeKey, nameZh: BOND_CEREMONY_ZH[this.script.keepsakeKey] }]);
        if (!notice) { this.finish(); return; }
        const i18n = services().i18n;
        // 共用領獎畫面沒有藏品來源，標題與來源兩句改用藏品的鍵
        const swap: Record<string, string> = { 'ui.reward.title.festival': 'life.bond.keepsake.title', 'ui.reward.source.festival': 'life.bond.keepsake.source' };
        const screen = this.reward = new RewardScreen(this.node.parent!, {
            tr: (key, zhTW, ...args) => (swap[key] ? tr(swap[key]) : i18n.tr(key, zhTW, ...args)),
            onLocaleChanged: (handler) => i18n.onLocaleChanged(handler),
        });
        // 藏品還沒有圖：用寫名字的暫代圖，不用街景
        const artName = tr('life.bond.keepsake.placeholder', undefined, tr(this.script.keepsakeKey));
        void screen.show({ ...notice, artName }).then(() => this.finish());
        // 防誤觸：先停一下才收點擊
        screen.node.pauseSystemEvents(true);
        this.scheduleOnce(() => { if (screen.node.isValid) screen.node.resumeSystemEvents(true); }, CEREMONY_LEAVE_HOLD_SEC);
    }

    private finish(): void {
        if (!this.node.isValid) return;
        const done = this.onDone;
        this.node.destroy();
        done?.();
    }
}
