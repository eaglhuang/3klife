// @spec-source → 諸侯外交新版型（PROG-2-12468），設計圖 ux-v5 diplomacy_*
/**
 * LordsDiplomacyLayout — 一次看四位諸侯、他說一句話、下面結盟／通商／贈禮三顆鈕；按了先問一次再做。純 TS。
 * 能不能做與原因全部問 DiplomacyModel。
 */
import { allianceTreatyTuning } from '../../core/systems/diplomacy/AllianceTreaty';
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { GIFT_GOLD_COST, GIFT_RELATION_GAIN, relationTier, type NationState } from '../../core/systems/RivalNations';
import { TRADES_PER_SEASON, tradesUsed } from '../../core/systems/RivalTrade';
import { allianceBlock, foodTradeCost, FOOD_TRADE_AMOUNT, giftBlock, relationAfterGift, tradeBlock, type RivalBlock } from './DiplomacyModel';
import type { LordsDiplomacyT } from './LordsDiplomacyText';
import { blockText, RIVAL_BG, rivalStock, signed, type RivalLeader } from './RivalBoard';
import type { RivalT } from './RivalText';
import { uxConfirm, uxStock, uxStockWidth } from './UxConfirm';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxPager, uxSay, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

/** 開關預設關：關著時外交頁維持現在的樣子 */
export const LORDS_DIPLOMACY_SWITCH = { enabled: false };
export const LORDS_PER_PAGE = 4;

export type LordsAsk = 'alliance' | 'trade' | 'gift';
export interface LordsDiplomacyState {
    nations: readonly NationState[];
    leader: (nationId: string) => RivalLeader;
    selected: string;
    page: number;
    gold: number;
    food: number;
    season: number;
    /** 剛做完的事；有的話取代諸侯說的話 */
    note: string;
    /** 正在確認的那件事 */
    ask: LordsAsk | null;
}

export const lordsPageOf = (nations: readonly NationState[], id: string): number => Math.max(0, Math.floor(nations.findIndex((n) => n.id === id) / LORDS_PER_PAGE));
export const lordsPages = (nations: readonly NationState[]): number => Math.ceil(nations.length / LORDS_PER_PAGE);

function lordCard(f: UxFrame, out: UxItem[], r: UxRect, nation: NationState, leader: RivalLeader, on: boolean, relation: string): void {
    const p = f.portrait;
    const pad = p ? 6 : 14;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const nameH = p ? 26 : 54;
    const tierH = p ? 20 : 44;
    const w = r.w - pad * 2;
    const head = Math.min(w, r.h - nameH - tierH - pad * 2);
    const y = r.y + (r.h - head - nameH - tierH) / 2;
    const fit = (text: string, size: number): number => Math.max(min, Math.min(size, Math.floor(w / uxTextWidth(text, 1))));
    out.push(
        { k: 'button', name: `BtnLord_${nation.id}`, action: `nation:${nation.id}`, style: on ? 'rowOn' : 'row', ...r },
        { k: 'head', id: leader.id, faded: !!nation.fallen, x: r.x + (r.w - head) / 2, y, w: head, h: head },
        { k: 'text', text: leader.name, size: fit(leader.name, p ? 18 : 40), bold: true, color: on ? 'hi' : 'cream', align: 'center', x: r.x + pad, y: y + head, w, h: nameH },
        { k: 'text', text: relation, size: fit(relation, p ? 14 : 31), color: 'dim', align: 'center', x: r.x + pad, y: y + head + nameH, w, h: tierH },
    );
}

export function lordsDiplomacyScreen(width: number, height: number, s: LordsDiplomacyState, t: LordsDiplomacyT, rt: RivalT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const out = uxBackdrop(f, RIVAL_BG, 0.45);
    const nation = s.nations.find((n) => n.id === s.selected) ?? s.nations[0];
    const leader = s.leader(nation.id);
    const stock = rivalStock(s.gold, rt, s.food);
    const top = uxHeader({ ...f, safe: { ...safe, w: safe.w - uxStockWidth(f, stock) } }, out, {
        back: rt('life.panel.backToLobby'), backName: 'BtnLordsBack', title: t('ui.lordsDiplo.title'), sub: t('ui.lordsDiplo.sub'),
        button: { name: 'BtnLordsCampaign', action: 'tab:campaign', label: rt('ui.rival.ux.campaign') },
    });
    uxStock(f, out, stock);

    const side = p ? 12 : 28;
    const gap = p ? 10 : 18;
    const x = safe.x + side;
    const w = safe.w - side * 2;
    const bottom = safe.y + safe.h - (p ? 12 : 26);
    const btnH = p ? 58 : 124;
    const btnGap = p ? 8 : gap;
    const btnTop = p ? bottom - btnH * 3 - btnGap * 2 : bottom - btnH;
    const sayH = p ? 84 : 140;
    const sayY = btnTop - gap - sayH;
    const pages = lordsPages(s.nations);
    const page = Math.max(0, Math.min(pages - 1, s.page));

    const tier = (n: NationState): ReturnType<typeof relationTier> | 'fallen' | 'war' => (n.fallen ? 'fallen' : n.atWar ? 'war' : relationTier(n));
    const tierText = (n: NationState): string => {
        const k = tier(n);
        return k === 'fallen' || k === 'war' ? rt(`ui.rival.ux.block.${k}`) : t('ui.lordsDiplo.relation', rt(`ui.rival.ux.tier.${k}`));
    };
    let grid: UxRect;
    if (p) {
        const pagerH = UX_MIN.portrait.tap;
        uxPager(f, out, { x, y: sayY - gap - pagerH, w, h: pagerH }, page, pages, 'BtnLords');
        grid = { x, y: top, w, h: sayY - gap * 2 - pagerH - top };
    } else {
        const aw = 110;
        const h = sayY - gap - top;
        out.push({ k: 'button', name: 'BtnLordsPrev', action: 'page:-1', style: 'dark', icon: 'left', disabled: page <= 0, x, y: top, w: aw, h });
        out.push({ k: 'button', name: 'BtnLordsNext', action: 'page:1', style: 'dark', icon: 'right', disabled: page >= pages - 1, x: x + w - aw, y: top, w: aw, h });
        grid = { x: x + aw + gap, y: top, w: w - (aw + gap) * 2, h };
    }
    const cols = p ? 2 : LORDS_PER_PAGE;
    const rows = LORDS_PER_PAGE / cols;
    const cw = (grid.w - gap * (cols - 1)) / cols;
    const ch = (grid.h - gap * (rows - 1)) / rows;
    s.nations.slice(page * LORDS_PER_PAGE, (page + 1) * LORDS_PER_PAGE).forEach((n, i) => {
        lordCard(f, out, { x: grid.x + (i % cols) * (cw + gap), y: grid.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }, n, s.leader(n.id), n.id === nation.id, tierText(n));
    });

    const say: UxRect = { x, y: sayY, w, h: sayH };
    if (s.note) {
        const pad = p ? 14 : 30;
        const fit = uxFitText(s.note, w - pad * 2, sayH - pad, p ? 16 : 36, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
        out.push({ k: 'box', style: 'paper', ...say });
        out.push({ k: 'text', text: s.note, size: fit.size, color: 'ink', bold: true, wrap: true, valign: 'top', x: x + pad, y: sayY + (sayH - fit.height) / 2, w: w - pad * 2, h: fit.height });
    } else {
        uxSay(f, out, say, leader.name, `「${t(`ui.lordsDiplo.say.${tier(nation)}`)}」`);
    }

    const cost = foodTradeCost(nation);
    const trade = tradeBlock(nation, s.gold, s.season);
    const reason = (b: RivalBlock): string => blockText(b, rt);
    const actions: { ask: LordsAsk; label: string; block: RivalBlock | null; sub: string; why?: string }[] = [
        { ask: 'alliance', label: rt('ui.rival.ux.alliance'), block: allianceBlock({ nations: [...s.nations] }, nation.id, s.season), sub: rt('ui.rival.ux.alliance_sub') },
        { ask: 'trade', label: t('ui.lordsDiplo.trade'), block: trade, sub: t('ui.lordsDiplo.trade_sub', num(cost), num(FOOD_TRADE_AMOUNT)), why: trade?.kind === 'limit' ? t('ui.lordsDiplo.trade_limit', String(trade.n)) : undefined },
        { ask: 'gift', label: t('ui.lordsDiplo.gift'), block: giftBlock(nation, s.gold), sub: rt('ui.rival.ux.gift_sub', num(GIFT_GOLD_COST), String(GIFT_RELATION_GAIN)) },
    ];
    const bw = p ? w : (w - btnGap * 2) / 3;
    actions.forEach((a, i) => out.push({
        k: 'button', name: `BtnLords_${a.ask}`, action: `ask:${a.ask}`, style: 'dark', disabled: !!a.block, label: a.label, size: p ? 18 : 40,
        sub: a.block ? a.why ?? reason(a.block) : a.sub, x: p ? x : x + i * (bw + btnGap), y: p ? btnTop + i * (btnH + btnGap) : btnTop, w: bw, h: btnH,
    }));
    // 確認小窗疊在最上面，後面的按鈕由頁面擋掉
    if (s.ask) {
        const lines = {
            alliance: [t('ui.lordsDiplo.ask_alliance_line', String(allianceTreatyTuning().refuseBlockSeasons))],
            trade: [t('ui.lordsDiplo.ask_trade_line', num(cost), num(FOOD_TRADE_AMOUNT)), t('ui.lordsDiplo.ask_trade_left', String(TRADES_PER_SEASON - tradesUsed(nation, s.season)))],
            gift: [t('ui.lordsDiplo.ask_gift_line', num(GIFT_GOLD_COST), signed(relationAfterGift(nation)))],
        }[s.ask];
        uxConfirm(f, out, { title: t(`ui.lordsDiplo.ask_${s.ask}`, leader.name), lines, no: rt('ui.rival.ux.think'), yes: t(`ui.lordsDiplo.yes_${s.ask}`) });
    }
    return { frame: f, items: out };
}
