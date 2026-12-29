// @spec-source → 外交新畫面（PROG-2-12424），設計圖 橫式／直式 05～08
/** DiplomacyLayout — 外交四頁的內容（純 TS）：選諸侯送禮或結盟、結盟成功、使者來訪。版面在 RivalBoard。 */
import { allianceTreatyTuning } from '../../core/systems/diplomacy/AllianceTreaty';
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { GIFT_GOLD_COST, GIFT_RELATION_GAIN, nationDef } from '../../core/systems/RivalNations';
import { activePick, allianceBlock, giftBlock, relationAfterGift, type AllianceFormed, type DiplomacyPick, type EnvoyView, type LetterOffer } from './DiplomacyModel';
import type { UiPopupView } from '../kit/UiKitTypes';
import { drawRivalActions, rivalBoard, rivalScene, rivalStock, signed, type RivalBoard, type RivalBoardState, type RivalLeader, type RivalMain } from './RivalBoard';
import { RIVAL_TEXT, type RivalKey, type RivalT } from './RivalText';
import { UX_MIN, uxButtonInnerW, uxTextWidth, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface DiplomacyBoardState extends RivalBoardState {
    season: number;
    wanted: DiplomacyPick | null;
    /** 剛做完的事，顯示在主按鈕上方 */
    note: string;
    /** 打聽消息開著時給按鈕字，多一顆按鈕 */
    intel?: string;
    /** 勢力 id → 它正在圍的玩家城名；沒有圍城不給 */
    besieged?: Readonly<Record<string, readonly string[]>>;
}

/** 打開外交頁時的那一句：推薦到正在圍你的那家要講明；選著圍城者時留給圍城那一行 */
export function openingNote(hint: string | null, selected: string, besieged: DiplomacyBoardState['besieged'], leaderName: (id: string) => string, t: RivalT): string {
    if (hint && besieged?.[hint]) return t('ui.rival.ux.ally_hint_besieger', leaderName(hint));
    return hint && !besieged?.[selected] ? t('ui.rival.ux.ally_hint', leaderName(hint)) : '';
}

export function diplomacyBoard(width: number, height: number, s: DiplomacyBoardState, t: RivalT, insets?: UxInsets): RivalBoard {
    // 圍城標記蓋過打聽來的小標
    const marks = s.besieged ? { ...s.marks, ...Object.fromEntries(Object.keys(s.besieged).map((id) => [id, t('ui.rival.ux.besieging_mark')])) } : s.marks;
    const board = rivalBoard(width, height, 'diplomacy', 'ui.rival.ux.diplomacy_sub', { ...s, marks }, t, insets);
    const nation = s.nations.find((n) => n.id === s.selected) ?? s.nations[0];
    const { name } = s.leader(nation.id);
    const gift = giftBlock(nation, s.gold);
    const alliance = allianceBlock({ nations: s.nations }, nation.id, s.season);
    const pick = activePick(s.wanted, gift, alliance);
    let main: RivalMain | null = null;
    if (pick === 'gift') main = { action: 'main:gift', label: t('ui.rival.ux.gift_main', name), sub: t('ui.rival.ux.gift_main_sub', num(GIFT_GOLD_COST), signed(relationAfterGift(nation))) };
    if (pick === 'alliance') main = { action: 'main:alliance', label: t('ui.rival.ux.alliance_main', name), sub: t('ui.rival.ux.alliance_main_sub', String(allianceTreatyTuning().refuseBlockSeasons)) };
    drawRivalActions(board.frame, board.items, board.body, [
        { name: 'BtnPickGift', action: 'pick:gift', label: t('ui.rival.ux.gift'), sub: t('ui.rival.ux.gift_sub', num(GIFT_GOLD_COST), String(GIFT_RELATION_GAIN)), block: gift, on: pick === 'gift' },
        { name: 'BtnPickAlliance', action: 'pick:alliance', label: t('ui.rival.ux.alliance'), sub: t('ui.rival.ux.alliance_sub'), block: alliance, on: pick === 'alliance' },
    ], s.note || besiegeLine(s.besieged?.[nation.id], t), main, t);
    fitSub(board.items, 'BtnPickGift', board.frame.portrait);
    fitSub(board.items, 'BtnPickAlliance', board.frame.portrait);
    if (s.intel && !nation.fallen) {
        const { safe, portrait } = board.frame;
        const box = portrait ? { x: safe.x + safe.w - 148, y: safe.y + safe.h - 408 - 56, w: 136, h: 48 }
            : { x: safe.x + safe.w - 28 - 800 - 316, y: safe.y + safe.h - 28 - 108, w: 300, h: 108 };
        board.items.push({ k: 'button', name: 'BtnIntel', action: 'intel', style: 'dark', label: s.intel, size: portrait ? 16 : 36, ...box });
    }
    return board;
}

/** 送禮／結盟鈕副字（不縮到下限以下）：先縮到 UX_MIN 下限內放得下；都放不下才換行（UxPainter 讀 subWrap，標籤與副字合起來置中） */
function fitSub(items: UxItem[], name: string, portrait: boolean): void {
    const btn = items.find((i): i is Extract<UxItem, { k: 'button' }> => i.k === 'button' && i.name === name);
    if (!btn?.sub) return;
    const inner = uxButtonInnerW(btn.w, portrait);
    const size = btn.subSize ?? (portrait ? 13 : 29);
    const floor = UX_MIN[portrait ? 'portrait' : 'landscape'].font;
    for (let s = size; s >= floor; s--) {
        if (uxTextWidth(btn.sub, s) <= inner) { btn.subSize = s; return; }
    }
    btn.subSize = floor;
    Object.assign(btn, { subWrap: true });
}

/** 一行放得下：超過三座只列前三座 */
const besiegeLine = (cities: readonly string[] | undefined, t: RivalT): string =>
    cities?.length ? t('ui.rival.ux.besieging', cities.slice(0, 3).join('、') + (cities.length > 3 ? '…' : '')) : '';

/** 送禮確認窗：只送禮或附上拜帖錦囊；附不了時那顆鈕寫原因 */
export function letterPopup(name: string, offer: LetterOffer, t: RivalT): { view: UiPopupView; body: string } {
    const { block } = offer;
    const yes = !block ? t('ui.rival.ux.letter_yes')
        : block.kind === 'gold' ? t('ui.rival.ux.letter_no_gold', num(block.n ?? 0)) : t('ui.rival.ux.letter_used', String(block.n ?? 0));
    return {
        view: {
            key: 'diplomacy.letter', size: 'small', title: { literal: t('ui.rival.ux.gift_main', name) }, close: { corner: true, mask: false },
            buttons: [
                { id: 'letter.plain', role: 'secondary', text: { literal: t('ui.rival.ux.letter_plain') } },
                { id: 'letter.attach', role: 'primary', text: { literal: yes }, ...(block ? { state: { kind: 'disabled', reason: { literal: yes } } } : {}) },
            ],
        },
        body: t('ui.rival.ux.letter_body', num(offer.cost), String(offer.count), String(offer.gain), String(offer.gainWithLetter)),
    };
}

/** 結盟時說的話；換過君主就用通用句，免得別人講出原本那位的話 */
export function allianceLine(nationId: string, leaderId: string, t: RivalT): string {
    const key = `ui.rival.ux.line.${nationId}`;
    return t(key in RIVAL_TEXT && nationDef(nationId)?.leaderId === leaderId ? key as RivalKey : 'ui.rival.ux.line.any');
}

export function alliedScene(width: number, height: number, v: AllianceFormed, leader: RivalLeader, t: RivalT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    return rivalScene(width, height, {
        title: t('ui.rival.ux.allied_title'), sub: t('ui.rival.ux.allied_sub', leader.name), back: t('ui.rival.ux.back_diplomacy'), stock: [],
        leaderId: leader.id, speaker: leader.name, say: allianceLine(v.nationId, leader.id, t), rows: [],
        note: t('ui.rival.ux.allied_note', signed(v.before), signed(v.after), String(allianceTreatyTuning().maxAllies), String(v.allies)),
        buttons: [{ name: 'BtnRivalOthers', action: 'back', label: t('ui.rival.ux.others'), gold: true }],
        ...(v.lifted?.length ? { notice: t('ui.rival.ux.siege_lifted', leader.name, v.lifted.join('、')) } : {}),
    }, insets);
}

export function envoyScene(width: number, height: number, v: EnvoyView, leader: RivalLeader, stock: { gold: number; food: number }, t: RivalT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const { trade } = v;
    const delta = (to: number): string => t('ui.rival.ux.relation_delta', to >= v.relation ? `+${to - v.relation}` : signed(to - v.relation));
    const common = {
        title: t('ui.rival.ux.envoy_title'), back: t('ui.rival.ux.back_diplomacy'), stock: rivalStock(stock.gold, t, stock.food),
        leaderId: leader.id, speaker: t('ui.rival.ux.envoy_name', leader.name), note: '',
    };
    if (!trade) {
        const max = allianceTreatyTuning().maxAllies;
        const full = v.allies >= max;
        return rivalScene(width, height, {
            ...common, sub: t('ui.rival.ux.envoy_ally_sub', leader.name), say: t('ui.rival.ux.envoy_ally'),
            rows: [
                { label: t('ui.rival.ux.relation'), value: t('ui.rival.ux.change', signed(v.relation), signed(v.accepted)) },
                { label: t('ui.rival.ux.allies'), value: t('ui.rival.ux.allies_value', String(v.allies), String(full ? v.allies : v.allies + 1)) },
            ],
            buttons: [
                { name: 'BtnEnvoyNo', action: 'no', label: t('ui.rival.ux.ally_no'), gold: false },
                { name: 'BtnEnvoyYes', action: 'yes', label: t('ui.rival.ux.ally_yes'), sub: full ? t('ui.rival.ux.block.full', String(max)) : undefined, gold: true, disabled: full },
            ],
        }, insets);
    }
    const short = trade.shortFood > 0;
    return rivalScene(width, height, {
        ...common, sub: t('ui.rival.ux.envoy_trade_sub', leader.name), say: t('ui.rival.ux.envoy_trade', num(trade.askFood), num(trade.giveGold)),
        rows: [
            { label: t('ui.rival.ux.give'), value: t('ui.rival.ux.amount', t('ui.domestic.res.food'), num(trade.askFood)) },
            { label: t('ui.rival.ux.get'), value: t('ui.rival.ux.amount', t('ui.domestic.res.gold'), num(trade.giveGold)) },
        ],
        buttons: [
            { name: 'BtnEnvoyNo', action: 'no', label: t('ui.rival.ux.trade_no'), sub: delta(v.refused), gold: false },
            { name: 'BtnEnvoyYes', action: 'yes', label: t('ui.rival.ux.trade_yes'), sub: short ? t('ui.rival.ux.food_short', num(trade.shortFood)) : delta(v.accepted), gold: true, disabled: short },
        ],
    }, insets);
}
