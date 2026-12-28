// @spec-source → 征伐新畫面（PROG-2-12424），設計圖 橫式／直式 09～11
/** CampaignLayout — 征伐三頁的內容（純 TS）：選要打誰、出發前確認、打完的結果。選諸侯的版面在 RivalBoard。 */
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { enemyEffectiveTroops } from '../../core/systems/RivalNations';
import { activeCampaign, relationAfterSortie, sortieBlock, WAR_RELATION, warBlock, type CampaignChange, type CampaignGeneral, type CampaignPick, type CampaignResult } from './CampaignModel';
import { drawRivalActions, rivalBoard, rivalHeader, signed, type RivalBoard, type RivalBoardState, type RivalLeader, type RivalMain } from './RivalBoard';
import type { RivalT } from './RivalText';
import { uxConfirm } from './UxConfirm';
import { uxBackdrop, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const CAMPAIGN_RESULT_BG = 'life/scenes/mil_city';

export interface CampaignBoardState extends RivalBoardState {
    squad: readonly CampaignGeneral[];
    /** 這一季還能打幾次；null 不顯示 */
    left: number | null;
    wanted: CampaignPick | null;
    confirming: boolean;
    note: string;
    /** 征伐畫面的提醒（打聽到的情報、假消息下場）；有的話取代剩餘次數那行 */
    briefing?: readonly string[];
    /** 出征時敵方戰力倍率（與結算同一個來源）；沒給就不寫敵方有效兵力 */
    enemyFactor?: number;
    /** 這一家可以親自指揮（?personalSortie=1）；沒給就只有原本兩顆鈕 */
    command?: boolean;
}

/** 一排頭像置中，最多三位；names 為 false 時只畫頭像 */
function drawSquad(p: boolean, out: UxItem[], r: UxRect, squad: readonly CampaignGeneral[], names: boolean): void {
    const nameH = names ? (p ? 24 : 48) : 0;
    const cell = Math.min(r.w / 3, (r.h - nameH) * 1.35);
    const head = Math.min(r.h - nameH, cell);
    const left = r.x + (r.w - cell * squad.length) / 2;
    squad.forEach((g, i) => {
        const x = left + i * cell;
        out.push({ k: 'head', id: g.id, x: x + (cell - head) / 2, y: r.y, w: head, h: head });
        if (names) out.push({ k: 'text', text: g.name, size: p ? 14 : 32, color: 'cream', align: 'center', x, y: r.y + head, w: cell, h: nameH });
    });
}

export function campaignBoard(width: number, height: number, s: CampaignBoardState, t: RivalT, insets?: UxInsets): RivalBoard {
    const board = rivalBoard(width, height, 'campaign', 'ui.rival.ux.campaign_sub', s, t, insets);
    const nation = s.nations.find((n) => n.id === s.selected) ?? s.nations[0];
    const { name } = s.leader(nation.id);
    const fight = sortieBlock(nation, s.squad.length, s.left);
    const war = warBlock(nation);
    const pick = activeCampaign(s.wanted, fight, war);
    const land = nation.territories > 0;
    let main: RivalMain | null = null;
    if (pick === 'sortie') main = { action: 'main', label: t('ui.rival.ux.sortie_main', name), sub: t('ui.rival.ux.sortie_main_sub') };
    if (pick === 'war') main = { action: 'main', label: t('ui.rival.ux.war_main', name), sub: t('ui.rival.ux.war_main_sub') };
    drawRivalActions(board.frame, board.items, board.body, [
        { name: 'BtnPickSortie', action: 'pick:sortie', label: t('ui.rival.ux.sortie'), sub: t(land ? 'ui.rival.ux.sortie_sub' : 'ui.rival.ux.sortie_sub_gold'), block: fight, on: pick === 'sortie' },
        { name: 'BtnPickWar', action: 'pick:war', label: t('ui.rival.ux.war'), sub: t('ui.rival.ux.war_sub', signed(WAR_RELATION)), block: war, on: pick === 'war' },
    ], s.note || (s.briefing?.length ? s.briefing[0] : '') || (s.left !== null && s.left > 0 ? t('ui.rival.ux.sortie_left', String(s.left)) : ''), main, t);
    if (!s.confirming || !pick) return board;

    const ally = nation.allied ? [t('ui.rival.ux.lose_ally')] : [];
    const { frame: f, items } = board;
    const mainButton = items.find((i) => i.k === 'button' && i.name === 'BtnRivalMain') as UxRect | undefined;
    if (pick === 'war') {
        uxConfirm(f, items, { title: t('ui.rival.ux.war_ask', name), lines: [t('ui.rival.ux.war_cost', signed(WAR_RELATION)), ...ally], no: t('ui.rival.ux.think'), yes: t('ui.rival.ux.war_yes') }, 0, mainButton);
        return board;
    }
    const factor = s.enemyFactor;
    const troops = factor === undefined ? '' : num(Math.round(enemyEffectiveTroops(nation.troops, factor)));
    const estimate = factor === undefined ? []
        : [factor === 1 ? t('ui.rival.ux.sortie_enemy', troops) : t('ui.rival.ux.sortie_enemy_rumor', troops, String(factor))];
    const heads = uxConfirm(f, items, {
        title: t('ui.rival.ux.sortie_ask', name, String(s.squad.length)),
        lines: [...estimate, t(land ? 'ui.rival.ux.sortie_win_repel' : 'ui.rival.ux.sortie_win_gold'), t(nation.atWar ? 'ui.rival.ux.sortie_cost_war' : 'ui.rival.ux.sortie_cost', signed(relationAfterSortie(nation))), ...ally,
            ...(s.command ? [t('ui.rival.ux.sortie_command_win_chance'), t('ui.rival.ux.sortie_command_lose')] : [])],
        no: t('ui.rival.ux.think'), yes: t(s.command ? 'ui.rival.ux.sortie_delegate' : 'ui.rival.ux.sortie_yes'),
        ...(s.command ? { alt: t('ui.rival.ux.sortie_command') } : {}),
    }, f.portrait ? 116 : 200, mainButton);
    // 多了親自指揮的說明、矮畫面放不下頭像時就不畫（標題已寫幾位）
    if (!s.command || heads.h >= (f.portrait ? 80 : 130)) drawSquad(f.portrait, items, heads, s.squad, true);
    return board;
}

export function campaignResultScreen(width: number, height: number, v: CampaignResult, leader: RivalLeader, t: RivalT, insets?: UxInsets, hideLand = false): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const out = uxBackdrop(f, CAMPAIGN_RESULT_BG, 0.8);
    rivalHeader(f, out, { back: t('ui.rival.ux.back_campaign'), title: t(v.win ? 'ui.rival.ux.won' : 'ui.rival.ux.lost'), sub: t(v.win ? 'ui.rival.ux.won_sub' : 'ui.rival.ux.lost_sub', leader.name), stock: [] });
    // 已經到底就只寫一個數字，不寫「−100 變 −100」
    const change = (c: CampaignChange): string => c.before === c.after ? signed(c.after) : t('ui.rival.ux.change', signed(c.before), signed(c.after));
    const rows = [
        ...(v.gold > 0 ? [{ label: t('ui.domestic.res.gold'), value: `+${num(v.gold)}` }] : []),
        { label: t('ui.rival.ux.their_troops', leader.name), value: t('ui.rival.ux.change', num(v.troops.before), num(v.troops.after)) },
        ...(v.land && !hideLand ? [{ label: t('ui.rival.ux.their_land', leader.name), value: t('ui.rival.ux.land_value', String(v.territories.before), String(v.territories.after)) }] : []),
        { label: t('ui.rival.ux.their_relation', leader.name), value: change(v.relation) },
    ];
    const pad = p ? 18 : 48;
    const gap = p ? 14 : 18;
    const headH = p ? 92 : 112;
    const titleH = p ? 44 : 72;
    const rowH = p ? 44 : 64;
    const buttonH = p ? 60 : 116;
    const top = safe.y + (p ? 72 : 138);
    const room = safe.y + safe.h - (p ? 14 : 16) - top;
    const h = Math.min(room, pad * (p ? 2 : 1) + headH + titleH + rows.length * rowH + buttonH + gap * 3);
    const w = p ? safe.w - 28 : Math.min(1060, safe.w - 80);
    const box = { x: safe.x + (safe.w - w) / 2, y: p ? top + room - h : top + (room - h) / 2, w, h };
    out.push({ k: 'box', style: 'panel', ...box });
    const x = box.x + pad;
    const inner = w - pad * 2;
    let y = box.y + pad / (p ? 1 : 2);
    drawSquad(p, out, { x, y, w: inner, h: headH }, v.squad, false);
    y += headH + gap;
    const head = v.win ? (v.land ? 'ui.rival.ux.won_repel' : 'ui.rival.ux.won_gold') : 'ui.rival.ux.lost_head';
    out.push({ k: 'text', text: v.retaken ? t('ui.rival.ux.won_retake', v.retaken) : t(head), size: p ? 24 : 52, color: 'hi', bold: true, align: 'center', x, y, w: inner, h: titleH });
    y += titleH + gap / 2;
    rows.forEach((row) => {
        const line = { y, h: rowH - 2 };
        out.push(
            { k: 'text', text: row.label, size: p ? 15 : 33, color: 'dim', x, w: inner * 0.42, ...line },
            { k: 'text', text: row.value, size: p ? 16 : 35, color: 'hi', bold: true, align: 'right', x: x + inner * 0.42, w: inner * 0.58, ...line },
            { k: 'box', style: 'line', x, y: y + rowH - 2, w: inner, h: p ? 1 : 2 },
        );
        y += rowH;
    });
    out.push({ k: 'button', name: 'BtnCampaignOthers', action: 'back', style: 'gold', label: t('ui.rival.ux.others'), size: p ? 19 : 42, x, y: box.y + h - pad / (p ? 1 : 2) - buttonH, w: inner, h: buttonH });
    return { frame: f, items: out };
}
