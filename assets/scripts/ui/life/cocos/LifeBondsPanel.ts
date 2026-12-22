// @spec-source → PROG-2-12623 生活圈結親生子畫面接線（草稿，待使用者審）
/**
 * LifeBondsPanel — 街上兩位武將「結為知己／結親」的獨立小面板（Cocos 畫面端）
 *
 * 入口：openLifeBondsPanel(parent, opts)。之後由人際選單（StreetPairMenu）掛進來，本檔不碰選單。
 * 條件在 core/life/LifeBonds.ts（life-bonds.json）；寫入只走 GameSession 的 becomeLifeConfidants／marryLifeConfidants。
 * 以圖示為主：☆ 知己、♥ 結親；版面以父節點寬度算，直式手機不溢出。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { isFemale } from '../../../core/systems/BreedingSystem';
import { isMarriageBlocked } from '../../../core/life/LifeMarriage';
import { isLifeBondsEnabled, type LifeBond, type LifeBondPerson, type LifeBondReason } from '../../../core/life/LifeBonds';
import { BOND_LINE_VARIANTS, bondOffersFor, pickLineKey, type BondOffer } from '../LifeBondsUiModel';
import { fitLabel, makeBox, makeLabel, newUiNode, onTapButton, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';

/** 面板用到的 GameSession 介面（測試或其他宿主可替換） */
export interface LifeBondsHost {
    readonly lifeBonds: readonly LifeBond[];
    readonly roster: ReadonlyArray<{ id: string; age?: number; gender?: string; fatherId?: string; motherId?: string }>;
    pairAffinity(a: string, b: string): number;
    isSpouse(generalId: string): boolean;
    readonly gameTime: { readonly totalSeasonsElapsed: number };
    becomeLifeConfidants(a: string, b: string): { ok: boolean; reason?: LifeBondReason | 'notInRoster' };
    marryLifeConfidants(a: string, b: string): { ok: boolean; reason?: LifeBondReason | 'notInRoster' };
}

export interface LifeBondsPanelOpts {
    t: Translate;
    aId: string;
    bId: string;
    host: LifeBondsHost;
    nameOf: (generalId: string) => string;
    /** 成功後回呼（kind＝confidant／marry），宿主可冒泡泡、刷新頭上標記 */
    onDone?: (kind: BondOffer['kind'], aId: string, bId: string) => void;
}

const FALLBACK_ZH: Readonly<Record<string, string>> = {
    'life.bond.title': '知己與姻緣',
    'life.bond.confidant': '結為知己',
    'life.bond.marry': '結親',
    'life.bond.close': '關閉',
    'life.bond.none': '此刻沒有可做的事',
    // 結為知己／結親成功、對方婉拒的初版短句（key 為 <base>.1～3）
    'life.bond.done.confidant.1': '今後就是知己了。',
    'life.bond.done.confidant.2': '能遇到你，真好。',
    'life.bond.done.confidant.3': '心意相通，一言為定。',
    'life.bond.done.marry.1': '今日起，我們是一家人了。',
    'life.bond.done.marry.2': '願與你白頭偕老。',
    'life.bond.done.marry.3': '良緣天定，此生不負。',
    'life.bond.decline.1': '這件事……容我再想想。',
    'life.bond.decline.2': '你的心意我收下了，只是現在還不行。',
    'life.bond.decline.3': '時候未到，莫要心急。',
    'life.bond.reason.lowFriendship': '好感還不夠',
    'life.bond.reason.underage': '年紀還不到',
    'life.bond.reason.sameGender': '無法結親',
    'life.bond.reason.kin': '是近親',
    'life.bond.reason.unavailable': '現在不能結親',
    'life.bond.reason.alreadyMarried': '已有姻緣',
};

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(170, 80, 110, 255);
const C_BTN_OFF = new Color(60, 64, 76, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const MAX_PANEL_W = 640;
const PANEL_H = 360;

/** 由名冊組判定用人物（性別、年齡、近親、是否為玩家家眷） */
export function lifeBondPersonOf(host: LifeBondsHost, id: string): LifeBondPerson | null {
    const g = host.roster.find((x) => x.id === id);
    if (!g) return null;
    return {
        id: g.id,
        age: g.age,
        female: isFemale(g as never),
        fatherId: g.fatherId,
        motherId: g.motherId,
        unavailable: isMarriageBlocked(id) || host.isSpouse(id),
    };
}

/** 這一對現在的可做項目（面板與測試共用） */
export function lifeBondOffersOf(host: LifeBondsHost, aId: string, bId: string): BondOffer[] {
    // 功能旗標關閉（伺服器白名單部署前）時不給任何項目，選單不出現鈕
    if (!isLifeBondsEnabled()) return [];
    const a = lifeBondPersonOf(host, aId);
    const b = lifeBondPersonOf(host, bId);
    if (!a || !b) return [];
    return bondOffersFor({ bonds: host.lifeBonds, a, b, friendship: host.pairAffinity(aId, bId), seasonIndex: host.gameTime.totalSeasonsElapsed });
}

/** 開面板；沒有可做項目時回 null（呼叫端就不用顯示入口） */
export function openLifeBondsPanel(parent: Node, opts: LifeBondsPanelOpts): Node | null {
    const offers = lifeBondOffersOf(opts.host, opts.aId, opts.bId);
    if (offers.length === 0) return null;
    const tr = (key: string): string => {
        const s = opts.t(key);
        return s === key ? (FALLBACK_ZH[key] ?? key) : s;
    };
    const parentW = parent.getComponent(UITransform)?.width || MAX_PANEL_W;
    const panelW = Math.min(MAX_PANEL_W, Math.floor(parentW * 0.92));

    const root = newUiNode('LifeBondsPanel', parent);
    const scrim = makeBox(root, 'Scrim', C_SCRIM);
    placeBox(scrim, 0, 0, 4000, 4000);
    onTapButton(scrim, () => undefined);
    const panel = makeBox(root, 'Panel', C_PANEL);
    placeBox(panel, 0, 0, panelW, PANEL_H);

    const text = (name: string, y: number, h: number, size: number, color: Color): Label => {
        const lb = makeLabel(panel, name, size, color);
        lb.node.setPosition(0, y, 0);
        lb.node.getComponent(UITransform)!.setContentSize(panelW - 40, h);
        return lb;
    };
    text('Title', PANEL_H / 2 - 36, 40, 26, C_GOLD).string = tr('life.bond.title');
    text('Pair', PANEL_H / 2 - 90, 44, 28, C_TEXT).string = `${opts.nameOf(opts.aId)} ${offers[0].icon} ${opts.nameOf(opts.bId)}`;
    const hint = text('Hint', -40, 36, 22, C_SUB);

    const btnW = Math.min(220, Math.floor((panelW - 60) / Math.max(1, offers.length)) - 10);
    offers.forEach((offer, i) => {
        const x = (i - (offers.length - 1) / 2) * (btnW + 20);
        const btn = makeBox(panel, `Offer_${offer.kind}`, offer.enabled ? C_BTN : C_BTN_OFF);
        placeBox(btn, x, 20, btnW, 72);
        const lb = makeLabel(btn, 'Text', 26, C_TEXT);
        fitLabel(lb, btnW, 72, 8);
        lb.string = `${offer.icon} ${tr(offer.kind === 'marry' ? 'life.bond.marry' : 'life.bond.confidant')}`;
        onTapButton(btn, () => {
            const seed = `${opts.aId}|${opts.bId}|${offer.kind}`;
            const decline = (): void => { hint.string = tr(pickLineKey('life.bond.decline', BOND_LINE_VARIANTS, seed)); };
            if (!offer.enabled) { decline(); return; }
            const r = offer.kind === 'marry' ? opts.host.marryLifeConfidants(opts.aId, opts.bId) : opts.host.becomeLifeConfidants(opts.aId, opts.bId);
            if (!r.ok) { decline(); return; }
            hint.string = tr(pickLineKey(offer.kind === 'marry' ? 'life.bond.done.marry' : 'life.bond.done.confidant', BOND_LINE_VARIANTS, seed));
            setBoxColor(btn, C_BTN_OFF);
            opts.onDone?.(offer.kind, opts.aId, opts.bId);
        });
    });
    // 不能按的項目先把原因顯示出來
    const blocked = offers.find((o) => !o.enabled && o.reason);
    if (blocked?.reason) hint.string = tr(`life.bond.reason.${blocked.reason}`);

    const closeBtn = makeBox(panel, 'Close', C_CLOSE);
    placeBox(closeBtn, 0, -PANEL_H / 2 + 36, 180, 48);
    const closeLb = makeLabel(closeBtn, 'Text', 24, C_TEXT);
    fitLabel(closeLb, 180, 48, 8);
    closeLb.string = tr('life.bond.close');
    onTapButton(closeBtn, () => root.destroy());
    return root;
}
