// @spec-source → 戰況下拉三段規格 1226（1227-b）
/**
 * BattlePhoneStatusPanel — 手機「戰況」下拉：①怎麼贏怎麼輸 ②獎勵目標 ③軍師一句；「更多」是第二頁。
 *
 * 直拿一欄（寬 320），橫拿兩欄（寬 560、讓開左邊兵種卡與右下結束回合）。座標單位是手機 px。
 * 建節點與畫字由 BattlePhoneHud 提供，這裡只排版。
 *
 * Unity 對照：一個面板 Prefab 的 Layout 腳本。
 */
import { Color, Label, Mask, Node, ScrollView, Sprite, UITransform } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import type { PhoneRect } from '../../core/systems/BattlePhoneLayout';
import { battleStatusWin, splitStatusGoals, type BattleStatusGoal, type BattleStatusRules } from '../../core/systems/BattleStatusModel';
import type { BattlePhoneFrame } from '../core/BattlePhoneFrame';
import { loadIcon } from '../mission/MissionScreenBase';
import { GeneralArtView } from './GeneralArtView';
import { MaterialPlate } from './MaterialPlate';

export interface BattleStatusView {
    header: string;
    rules: BattleStatusRules;
    city: { hp: number; max: number };
    foe: { generalId: string; percent: number } | null;
    goals: readonly BattleStatusGoal[];
    strategist: { generalId: string; name: string; int: number } | null;
    /** 軍師一句（不含名字） */
    line: string;
    /** 「更多」頁的長段落 */
    details: readonly string[];
    intel: number;
}

export interface BattleStatusKit {
    frame: BattlePhoneFrame;
    /** 直拿面板的左上角 */
    top: number;
    left: number;
    box(rect: PhoneRect): Node;
    child(parent: Node, name: string): Node;
    text(parent: Node, name: string, r: PhoneRect, within: PhoneRect, px: number, color: Color, align?: 'left' | 'center' | 'right'): Label;
    bar(node: Node, r: PhoneRect, color: Color): void;
    button(name: string, parent: Node, r: PhoneRect, caption: string, onTap: () => void): Node;
    turnPage(more: boolean): void;
}

const IVORY = new Color(244, 236, 218, 255);
const GOLD = new Color(244, 206, 96, 255);
const MUTED = new Color(180, 170, 155, 255);
const GREEN = new Color(150, 230, 150, 255);
const RED = new Color(140, 36, 48, 245);

/** 橫拿：左緣讓開兩欄兵種卡，下緣讓開結束回合 */
export const STATUS_WIDE = { left: 200, width: 560, bottom: 242 } as const;
const PAD = 12;
const GOAL_ROW = 26;
/** 橫拿高度緊，列矮一點才放得下三項 */
const GOAL_ROW_WIDE = 22;
const WIN_H = 140;
const ADVISOR_H = 46;
const MORE_H = 44;

export function drawBattleStatusPanel(kit: BattleStatusKit, view: BattleStatusView, more: boolean): void {
    const u = kit.frame.unitsPerPx;
    const screenW = kit.frame.width / u;
    const screenH = kit.frame.height / u;
    const wide = kit.frame.layout.orientation === 'landscape';
    const x = wide ? STATUS_WIDE.left : kit.left;
    const y = kit.top;
    const goalRow = wide ? GOAL_ROW_WIDE : GOAL_ROW;
    const w = wide ? Math.min(STATUS_WIDE.width, screenW - x - 8) : Math.min(320, screenW - kit.left * 2);
    const maxH = (wide ? STATUS_WIDE.bottom : screenH - 12) - y;
    const colW = wide ? (w - PAD * 3) / 2 : w - PAD * 2;

    // 主頁的高度：直拿三段相加；橫拿取兩欄較高者
    const advisor = view.strategist && view.line ? view.strategist : null;
    const under = advisor ? ADVISOR_H : MORE_H;
    const spare = maxH - PAD * 2 - (wide ? 0 : WIN_H + 8) - under - 30;
    const { shown, rest } = splitStatusGoals(view.goals, Math.min(3, Math.floor(spare / goalRow)));
    const goalsH = shown.length > 0 ? 24 + shown.length * goalRow + 6 : 0;
    const rightH = goalsH + under;
    const mainH = PAD * 2 + (wide ? Math.max(WIN_H, rightH) : WIN_H + 8 + rightH);
    const h = Math.min(maxH, more ? Math.max(mainH, 240) : mainH);

    const rect: PhoneRect = { x, y, w, h };
    const panel: PhoneRect = { x: 0, y: 0, w, h };
    const box = kit.box(rect);
    /** 在父節點裡擺一塊（r 以父左上角為原點） */
    const place = (parent: Node, name: string, r: PhoneRect, within: PhoneRect): Node => {
        const node = kit.child(parent, name);
        node.getComponent(UITransform)!.setContentSize(r.w * u, r.h * u);
        node.setPosition((r.x + r.w / 2 - within.w / 2) * u, (within.h / 2 - r.y - r.h / 2) * u, 0);
        return node;
    };
    const button = (name: string, r: PhoneRect, caption: string, onTap: () => void): void => {
        const node = kit.button(name, box, { x: x + r.x, y: y + r.y, w: r.w, h: r.h }, caption, onTap);
        node.setPosition((r.x + r.w / 2 - w / 2) * u, (h / 2 - r.y - r.h / 2) * u, 0);
    };
    const text = (name: string, r: PhoneRect, value: string, px: number, color: Color, align: 'left' | 'center' | 'right' = 'left'): Label => {
        const label = kit.text(box, name, r, panel, px, color, align);
        label.string = value;
        return label;
    };
    const win = battleStatusWin(view.rules, battleTr);
    const note = battleTr('ui.feat.note', '打勝才發賞，每季限領一次');
    const goalLine = (g: BattleStatusGoal): string => (g.state === 'met' ? '✔' : g.state === 'failed' ? '✘' : '□')
        + ` ${g.aim ? battleTr('ui.feat.aimKey', '第二目標') + '：' : ''}${g.name}`;
    const reward = (g: BattleStatusGoal): string => g.aim ? '' : g.claimed ? battleTr('battle.status.claimed', '已領') : String(g.silver);

    if (more) {
        const lines = [
            view.header,
            battleTr('battle.status.lose_base', '主將倒下或我城被破就輸'),
            ...rest.map((g) => `${goalLine(g)}　${reward(g)}`),
            view.goals.length > 0 ? note : '',
            view.strategist ? `${view.strategist.name}　${battleTr('battle.status.int', '智力 {0}', view.strategist.int)}` : '',
            battleTr('battle.status.intel', '情報 {0}', Math.max(0, Math.floor(view.intel))),
            ...view.details,
        ].filter((line) => line.trim() !== '').join('\n');
        // 只捲中段，返回固定在左下
        const area: PhoneRect = { x: PAD, y: PAD, w: w - PAD * 2, h: h - PAD * 2 - MORE_H - 6 };
        const clip = place(box, 'Clip', area, panel);
        if (!clip.getComponent(Mask)) clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        const content = kit.child(clip, 'Content');
        const inner: PhoneRect = { x: 0, y: 0, w: area.w, h: area.h };
        const label = kit.text(content, 'Body', inner, inner, 14, IVORY, 'left');
        label.enableWrapText = true;
        label.verticalAlign = Label.VerticalAlign.TOP;
        label.lineHeight = Math.round(20 * u);
        label.overflow = Label.Overflow.RESIZE_HEIGHT;
        label.string = lines;
        label.updateRenderData(true);
        const textH = Math.max(area.h * u, label.node.getComponent(UITransform)!.height);
        const size = content.getComponent(UITransform)!;
        size.setAnchorPoint(0.5, 1);
        size.setContentSize(area.w * u, textH);
        content.setPosition(0, (area.h * u) / 2, 0);
        label.node.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        label.node.setPosition(0, 0, 0);
        const scroll = clip.getComponent(ScrollView) ?? clip.addComponent(ScrollView);
        scroll.content = content;
        scroll.horizontal = false;
        scroll.vertical = true;
        button('Back', { x: PAD, y: h - PAD - MORE_H, w: 76, h: MORE_H }, battleTr('battle.status.back', '‹ 返回'), () => kit.turnPage(false));
        return;
    }

    // ① 怎麼贏、怎麼輸
    let cy = PAD;
    text('Header', { x: PAD, y: cy, w: colW, h: 17 }, view.header, 13, MUTED);
    cy += 19;
    text('Title', { x: PAD, y: cy, w: colW, h: 28 }, win.title, 22, GOLD);
    cy += 32;
    const cellW = view.foe ? (colW - 8) / 2 : colW;
    const cell = (name: string, cx: number, keep?: string[]): { node: Node; r: PhoneRect } => {
        const r: PhoneRect = { x: cx, y: cy, w: cellW, h: 44 };
        const node = place(box, name, r, panel);
        MaterialPlate.attach(node, { kind: 'info', material: 'titan', ...(keep ? { keep } : {}) });
        return { node, r: { x: 0, y: 0, w: r.w, h: r.h } };
    };
    const city = cell('City', PAD);
    kit.text(city.node, 'Name', { x: 6, y: 3, w: cellW - 12, h: 17 }, city.r, 12, MUTED).string = battleTr('battle.timelimit.foe_city', '敵城');
    kit.text(city.node, 'Value', { x: 6, y: 21, w: cellW - 12, h: 20 }, city.r, 15, IVORY).string = `${view.city.hp} / ${view.city.max}`;
    if (view.foe) {
        const foe = cell('Foe', PAD + cellW + 8, ['Face']);
        const face = place(foe.node, 'Face', { x: 5, y: 5, w: 34, h: 34 }, foe.r);
        void (face.getComponent(GeneralArtView) ?? face.addComponent(GeneralArtView))?.show(view.foe.generalId, 'avatar').catch(() => undefined);
        kit.text(foe.node, 'Name', { x: 42, y: 3, w: cellW - 46, h: 17 }, foe.r, 12, MUTED).string = battleTr('battle.timelimit.foe_general', '敵將');
        kit.text(foe.node, 'Value', { x: 42, y: 21, w: cellW - 46, h: 20 }, foe.r, 15, IVORY).string = `${view.foe.percent}%`;
    }
    cy += 48;
    text('Note', { x: PAD, y: cy, w: colW, h: 16 }, win.note, 12, GREEN);
    cy += 18;
    const strip: PhoneRect = { x: PAD, y: cy, w: colW, h: 26 };
    if (win.deadline.urgent) kit.bar(place(box, 'Deadline', strip, panel), strip, RED);
    text('DeadlineText', strip, win.deadline.text, win.deadline.urgent ? 15 : 13, win.deadline.urgent ? IVORY : MUTED, 'center');

    // ② 獎勵目標
    const rx = wide ? PAD * 2 + colW : PAD;
    cy = wide ? PAD : PAD + WIN_H + 8;
    if (shown.length > 0) {
        text('GoalsTitle', { x: rx, y: cy, w: colW * 0.45, h: 20 }, battleTr('battle.status.goals', '獎勵目標'), 15, GOLD);
        text('GoalsNote', { x: rx + colW * 0.45, y: cy, w: colW * 0.55, h: 20 }, note, 12, MUTED, 'right');
        cy += 24;
        shown.forEach((g, i) => {
            const color = g.state === 'met' ? GREEN : g.state === 'failed' ? MUTED : IVORY;
            text(`Goal${i}`, { x: rx, y: cy, w: colW - 56, h: goalRow }, goalLine(g), 16, color);
            text(`Silver${i}`, { x: rx + colW - 56, y: cy, w: 36, h: goalRow }, reward(g), 15, GOLD, 'right');
            if (!g.aim && !g.claimed) {
                const coin = place(box, `Coin${i}`, { x: rx + colW - 17, y: cy + (goalRow - 16) / 2, w: 16, h: 16 }, panel);
                const sprite = coin.getComponent(Sprite) ?? coin.addComponent(Sprite);
                if (sprite) {
                    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                    void loadIcon('silver').then((frame) => { if (sprite.isValid) sprite.spriteFrame = frame; }).catch(() => undefined);
                }
            }
            cy += goalRow;
        });
        cy += 6;
    }

    // ③ 軍師一句＋「更多」
    if (advisor) {
        const face = place(box, 'Advisor', { x: rx, y: cy + 2, w: 42, h: 42 }, panel);
        void (face.getComponent(GeneralArtView) ?? face.addComponent(GeneralArtView))?.show(advisor.generalId, 'avatar').catch(() => undefined);
        const lineW = colW - 42 - 8 - 66;
        text('AdvisorName', { x: rx + 48, y: cy, w: lineW, h: 16 }, advisor.name, 12, MUTED);
        // 窄橫機只剩不到十個字寬：字縮到 13、放兩行，路數才不會被切掉
        const line = text('AdvisorLine', { x: rx + 48, y: cy + 15, w: lineW, h: 32 }, view.line, lineW < 150 ? 13 : 16, IVORY);
        line.enableWrapText = true;
        line.overflow = Label.Overflow.SHRINK;
        line.verticalAlign = Label.VerticalAlign.TOP;
    }
    button('More', { x: rx + colW - 64, y: cy, w: 64, h: MORE_H }, battleTr('battle.status.more', '更多 ›'), () => kit.turnPage(true));
}
