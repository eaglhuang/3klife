// @spec-source → PROG-2-12623 生活圈結親生子畫面接線（草稿，待使用者審）
/**
 * LifeBondsPanel — 街上兩位武將「結為知己／結親」的獨立小面板（Cocos 畫面端）
 *
 * 入口：openLifeBondsPanel(parent, opts)。之後由人際選單（StreetPairMenu）掛進來，本檔不碰選單。
 * 條件在 core/life/LifeBonds.ts（life-bonds.json）；寫入只走 GameSession 的 becomeLifeConfidants／marryLifeConfidants。
 * 版面由 ui/life/LifeBondsPanelLayout.ts 依畫面寬高換算；畫面尺寸變動（直橫轉）時整個重排。
 * 好感不足但達 50 時顯示灰鈕＋原因（灰鈕 enabled＝false，點了不會寫入）；成功後該鈕鎖住，成功訊息保留。
 */
import { Color, Label, Node, UITransform, view } from 'cc';
import { isFemale } from '../../../core/systems/BreedingSystem';
import { isMarriageBlocked } from '../../../core/life/LifeMarriage';
import { isLifeBondsEnabled, LIFE_BONDS_CONFIG, type LifeBond, type LifeBondPerson, type LifeBondReason } from '../../../core/life/LifeBonds';
import { BOND_LINE_VARIANTS, bondOffersFor, pickLineKey, type BondOffer } from '../LifeBondsUiModel';
import { computeBondsPanelLayout, type BondsRect } from '../LifeBondsPanelLayout';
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

/** 後備字（翻譯表沒有該 key 時用）；含 {n} 的句子由呼叫端代入數字 */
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
    'life.bond.reason.needFriendship': '好感要到 {n}',
    'life.bond.reason.underage': '年紀還不到',
    'life.bond.reason.sameGender': '無法結親',
    'life.bond.reason.kin': '是近親',
    'life.bond.reason.unavailable': '現在不能結親',
    'life.bond.reason.alreadyMarried': '已有姻緣',
    'life.bond.reason.mourning': '喪偶未滿四季',
};

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(170, 80, 110, 255);
const C_BTN_OFF = new Color(60, 64, 76, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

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

/**
 * 開面板；沒有任何項目（關旗標、好感低於顯示下限、已結親）時回 null，呼叫端就不用顯示入口。
 * 灰鈕（enabled＝false）算有項目，會開面板讓玩家看到原因。
 */
export function openLifeBondsPanel(parent: Node, opts: LifeBondsPanelOpts): Node | null {
    if (lifeBondOffersOf(opts.host, opts.aId, opts.bId).length === 0) return null;
    const tr = (key: string): string => {
        const s = opts.t(key);
        return s === key ? (FALLBACK_ZH[key] ?? key) : s;
    };
    const reasonText = (reason: LifeBondReason | undefined): string => {
        if (!reason) return tr('life.bond.none');
        if (reason === 'lowFriendship') {
            return tr('life.bond.reason.needFriendship').split('{n}').join(String(LIFE_BONDS_CONFIG.confidantMinFriendship));
        }
        return tr(`life.bond.reason.${reason}`);
    };

    const root = newUiNode('LifeBondsPanel', parent);
    /** 成功過的種類與成功訊息：重排時保留，成功鈕不能再按 */
    const doneKinds: string[] = [];
    let successMsg = '';

    const build = (): void => {
        root.children.slice().forEach((c) => c.destroy());
        const pt = parent.getComponent(UITransform);
        const viewW = pt?.width || 1080;
        const viewH = pt?.height || 1920;
        const offers = lifeBondOffersOf(opts.host, opts.aId, opts.bId);
        const L = computeBondsPanelLayout(viewW, viewH, offers.length);
        const ox = -L.panelW / 2;
        const oy = -L.panelH / 2;
        const at = (n: Node, r: BondsRect): void => placeBox(n, r.x + ox, r.y + oy, r.w, r.h);
        const padPx = Math.round(6 * L.u);

        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        scrim.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        placeBox(scrim, 0, 0, 4000, 4000);
        onTapButton(scrim, () => undefined);

        const panel = makeBox(root, 'Panel', C_PANEL);
        panel.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        placeBox(panel, 0, 0, L.panelW, L.panelH);

        const text = (name: string, r: BondsRect, size: number, color: Color): Label => {
            const lb = makeLabel(panel, name, size, color);
            at(lb.node, r);
            return lb;
        };
        text('Title', L.title, L.titleFont, C_GOLD).string = tr('life.bond.title');
        const first = offers.length > 0 ? offers[0].icon : '';
        text('Pair', L.pair, L.pairFont, C_TEXT).string = `${opts.nameOf(opts.aId)} ${first} ${opts.nameOf(opts.bId)}`;
        const hint = text('Hint', L.hint, L.hintFont, C_SUB);
        const blocked = offers.find((o) => !o.enabled && !!o.reason);
        hint.string = successMsg || (blocked ? reasonText(blocked.reason) : '');

        offers.forEach((offer, i) => {
            const r = L.buttons[i];
            const locked = doneKinds.indexOf(offer.kind) >= 0;
            const usable = offer.enabled && !locked;
            const btn = makeBox(panel, `Offer_${offer.kind}`, usable ? C_BTN : C_BTN_OFF);
            at(btn, r);
            const lb = makeLabel(btn, 'Text', L.btnFont, C_TEXT);
            fitLabel(lb, r.w, r.h, padPx);
            lb.string = `${offer.icon} ${tr(offer.kind === 'marry' ? 'life.bond.marry' : 'life.bond.confidant')}`;
            onTapButton(btn, () => {
                if (doneKinds.indexOf(offer.kind) >= 0) return; // 成功後鎖住，不再寫入也不再說婉拒句
                if (!offer.enabled) { hint.string = reasonText(offer.reason); return; }
                const seed = `${opts.aId}|${opts.bId}|${offer.kind}`;
                const r2 = offer.kind === 'marry' ? opts.host.marryLifeConfidants(opts.aId, opts.bId) : opts.host.becomeLifeConfidants(opts.aId, opts.bId);
                if (!r2.ok) { hint.string = tr(pickLineKey('life.bond.decline', BOND_LINE_VARIANTS, seed)); return; }
                doneKinds.push(offer.kind);
                successMsg = tr(pickLineKey(offer.kind === 'marry' ? 'life.bond.done.marry' : 'life.bond.done.confidant', BOND_LINE_VARIANTS, seed));
                hint.string = successMsg;
                setBoxColor(btn, C_BTN_OFF);
                opts.onDone?.(offer.kind, opts.aId, opts.bId);
            });
        });

        const closeBtn = makeBox(panel, 'Close', C_CLOSE);
        at(closeBtn, L.close);
        const closeLb = makeLabel(closeBtn, 'Text', L.closeFont, C_TEXT);
        fitLabel(closeLb, L.close.w, L.close.h, padPx);
        closeLb.string = tr('life.bond.close');
        onTapButton(closeBtn, () => { view.off('canvas-resize', relayout); root.destroy(); });
    };

    const relayout = (): void => {
        if (!root.isValid) { view.off('canvas-resize', relayout); return; }
        build();
    };
    build();
    view.on('canvas-resize', relayout);
    return root;
}
