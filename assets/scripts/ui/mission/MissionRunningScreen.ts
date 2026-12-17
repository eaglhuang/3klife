// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §7.3；任務新畫面（PROG-2-12393）
/**
 * MissionRunningScreen — 已派出的任務：武將說一句話、走到哪一步、回來可得什麼。
 *
 * 只管畫和回報點擊；內容由 MissionBoardModel 算好。
 *
 * Unity 對照：一個全螢幕 Panel 的 View 腳本。
 */
import { Graphics, Label, Node, Tween, tween, Vec3 } from 'cc';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import { missionRunningLayout, type MissionRunningLayout } from './MissionBoardLayout';
import { buildMissionRunningScreen, type MissionRunningView } from './MissionBoardModel';
import { missionCellRects, MISSION_ROW_LABEL_W } from './MissionDetailLayout';
import type { MissionDetailContext } from './MissionDetailModel';
import { C, hex, MissionSceneArt, MissionScreenBase, type Cell } from './MissionScreenBase';

export interface MissionRunningScreenHandlers { onBack(): void; onClose(): void }

const DONE = '#3f8f4e';
const DONE_EDGE = '#a5eeb0';
const DOT = 34;

export class MissionRunningScreen extends MissionScreenBase<MissionRunningLayout> {
    private readonly _scene: MissionSceneArt;
    private readonly _glow: Graphics;
    private readonly _over: Graphics;
    private readonly _avatar: GeneralRingAvatar;
    private readonly _cells: Cell[] = [];
    private _handlers: MissionRunningScreenHandlers | null = null;
    private _view: MissionRunningView | null = null;

    constructor(parent: Node) {
        super(parent, 'MissionRunningScreen');
        this._scene = new MissionSceneArt(this._root);
        this._over = this._child('Over', this._root).addComponent(Graphics);
        this._glow = this._child('Glow', this._root).addComponent(Graphics);
        this._avatar = new GeneralRingAvatar(this._root, 168, 'Who');
    }

    /** 任務不存在或還沒派出回 false */
    public show(missionId: string, context: MissionDetailContext, handlers: MissionRunningScreenHandlers): boolean {
        const view = buildMissionRunningScreen(missionId, context);
        if (!view) return false;
        this._view = view;
        this._handlers = handlers;
        this._bringUp();
        this._render(view);
        this._fadeIn();
        // Graphics 不吃 UIOpacity，用大小變化做出呼吸感
        const glow = this._glow.node;
        Tween.stopAllByTarget(glow);
        glow.setScale(1, 1, 1);
        tween(glow).to(0.8, { scale: new Vec3(0.85, 0.85, 1) }).to(0.8, { scale: new Vec3(1, 1, 1) }).union().repeatForever().start();
        return true;
    }

    public close(): void {
        if (!this.node.active) return;
        Tween.stopAllByTarget(this._glow.node);
        this._avatar.clear();
        this._scene.release();
        this._handlers = null;
        this._view = null;
        this._hide();
    }

    protected _onResize(): void {
        if (this._view) this._render(this._view);
    }

    private _render(v: MissionRunningView): void {
        const L = this._beginPage(missionRunningLayout);
        this._header(L, v, () => this._handlers?.onBack(), () => this._handlers?.onClose());
        const s = L.scene;
        this._place(this._scene.node, s);
        this._scene.render(v.scene, s.w, s.h, 22, L.boxed ? 290 : s.h * 0.86);
        const g = this._ink = this._over;
        g.clear();
        g.strokeColor = hex(C.darkEdge);
        g.lineWidth = 5;
        g.roundRect(s.x - L.w / 2, L.h / 2 - s.y - s.h, s.w, s.h, 22);
        g.stroke();
        const diff = { x: s.x + 18, y: s.y + 16, w: 110, h: 50 };
        const left = { x: s.x + s.w - 168, y: s.y + 16, w: 150, h: 50 };
        this._panel(diff, 20, C.cell, C.darkEdge);
        this._panel(left, 20, C.cell, C.darkEdge);
        this._text('difficulty', v.difficulty, diff, 27, C.title, 'center', true);
        this._text('left', v.left, left, 27, C.title, 'center', true);
        this._text('name', v.name, L.name, 54, C.title, 'left', true);
        this._text('note', v.note, L.note, 30, C.title, 'left');
        if (L.boxed) {
            this._panel(L.who, 22, C.panel, C.edge);
            this._panel(L.steps, 22, C.panel, C.edge);
        }
        this._renderWho(v, L);
        this._renderSteps(v, L);
        this._text('gainLabel', v.gainLabel, { x: L.gains.x, y: L.gains.y, w: MISSION_ROW_LABEL_W - 12, h: L.gains.h }, 30, C.accent, 'left', true);
        const rects = missionCellRects(L.gains, v.gains.length);
        while (this._cells.length < rects.length) this._cells.push(this._makeCell());
        this._cells.forEach((cell, i) => {
            cell.node.active = i < rects.length;
            if (i < rects.length) this._renderCell(cell, v.gains[i], rects[i], L.portrait);
        });
        this._button('go', L.go, { label: v.back, size: 46, kind: 'gold', press: () => this._handlers?.onBack() });
        this._ink = this._bg;
    }

    private _renderWho(v: MissionRunningView, L: MissionRunningLayout): void {
        const r = L.who;
        const pad = L.boxed ? 32 : 6;
        this._place(this._avatar.node, { x: r.x + pad, y: r.y + (r.h - L.avatar) / 2, w: L.avatar, h: L.avatar });
        this._avatar.resize(L.avatar);
        this._avatar.render({ generalId: v.who?.id ?? null, tier: v.who?.tier ?? 0, gain: 0, gainText: '' });
        const bx = r.x + pad + L.avatar + 40;
        const box = v.speech && { x: bx, y: r.y + r.h / 2 - 88, w: r.x + r.w - (L.boxed ? 24 : 0) - bx, h: 176 };
        if (box) this._bubble(box, 'left', box.h / 2);
        const line = box && { x: box.x + 24, y: box.y + 14, w: box.w - 48, h: 44 };
        const name = this._text('whoName', v.who?.name ?? '', line, 33, C.ink, 'left', true, Label.Overflow.NONE);
        this._text('whoRank', v.speech?.rank ?? '', line && { ...line, x: line.x + this._widthOf(name) + 14 }, 27, C.rank, 'left', false, Label.Overflow.NONE);
        this._text('whoChance', v.speech?.side ?? '', line && { ...line, x: line.x + line.w / 2, w: line.w / 2 }, 28, C.chance, 'right', true);
        this._text('whoLine', v.speech?.line ?? '', box && { x: box.x + 24, y: box.y + 62, w: box.w - 48, h: 98 }, 31, C.ink, 'left', true).enableWrapText = true;
    }

    /** 出發 → 辦事中 → 回來；中間那顆的光會慢慢一大一小 */
    private _renderSteps(v: MissionRunningView, L: MissionRunningLayout): void {
        const r = L.steps;
        const cx = [0.12, 0.5, 0.88].map((k) => r.x + r.w * k);
        const y = r.y + r.h / 2 - 44;
        const bar = (i: number, color: string): void => this._panel({ x: cx[i] + DOT + 22, y: y - 5, w: cx[i + 1] - cx[i] - DOT * 2 - 44, h: 10 }, 5, color);
        const dot = (i: number, fill: string, edge: string): void => this._panel({ x: cx[i] - DOT, y: y - DOT, w: DOT * 2, h: DOT * 2 }, DOT, fill, edge);
        bar(0, DONE);
        bar(1, C.dim);
        dot(0, DONE, DONE_EDGE);
        dot(1, C.gold, C.goldEdge);
        dot(2, C.cell, C.edge);
        const g = this._over;
        const tx = cx[0] - L.w / 2;
        const ty = L.h / 2 - y;
        g.strokeColor = hex(C.title);
        g.lineWidth = 6;
        g.moveTo(tx - 13, ty + 1);
        g.lineTo(tx - 4, ty - 9);
        g.lineTo(tx + 14, ty + 11);
        g.stroke();
        this._glow.clear();
        this._glow.node.setPosition(cx[1] - L.w / 2, ty, 0);
        this._glow.fillColor = hex(C.gold, 60);
        for (const k of [1.25, 1.5]) {
            this._glow.circle(0, 0, DOT * k);
            this._glow.fill();
        }
        v.steps.forEach((step, i) => {
            this._text(`step${i}`, step.label, { x: cx[i] - 110, y: y + DOT + 8, w: 220, h: 42 }, 31, C.title, 'center', true);
            this._text(`stepSub${i}`, step.sub, { x: cx[i] - 110, y: y + DOT + 50, w: 220, h: 36 }, 27, C.sub, 'center');
        });
    }
}
