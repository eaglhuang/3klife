// @spec-source → 學府修業主畫面（巡檢-2218）；PROG-2-12520 把舊修業畫面的內容接進 coreux 新頁（舊宿主與版面檔已移除）
/**
 * AcademySessionExtra — 把舊修業畫面（sessionView 的結果）與舞台模型換成新修業頁要畫的內容。
 *
 * 新頁（coreux AcademySessionPage）原本只有四週格、台詞、休息／修習／暫離；疲勞字、課程卡（羈絆、友情訓練）、
 * 技能提示商店、結算確認、打斷事件當初只寫在舊畫面上。
 * 這裡純函式地讀同一份 sessionView 輸出，文字全部沿用舊畫面的語系鍵，不新增字串。
 * 純 TS、不依賴 cc。
 */
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowViewState } from './AcademyFlowView';
import { KNOWLEDGE_SHOP_ROW_SLOTS } from './AcademyKnowledgeShopView';
import type { StageModel } from './AcademyStageView';
import type {
    AcademySessionExtra, SessionCourseInput, SessionDelta, SessionEntryButton, SessionGoalLine, SessionMenuInput, SessionMenuRow,
    SessionMood, SessionPanelButton, SessionOutingResult, SessionPanelInput, SessionShopInput, SessionShopRow,
} from '../coreux/AcademySessionPageModel';
import type { AcademyMobileData } from '../coreux/AcademyMobileTypes';
import type { AcademyClinicExtra } from '../coreux/AcademyClinicModel';
import { ACADEMY_OUTING_MENU_SLOTS } from './AcademyOutingMenuView';
import { ACADEMY_SUMMER_CAMP_SELECT_SLOTS } from './AcademySummerCampSelectView';

/** 新頁一次最多顯示的清談手牌數（舊畫面是 5 張） */
const CARD_SLOTS = 5;
/** 課程卡第二行最多列幾位教官 */
const MENTOR_SHOWN = 2;

export interface AcademySessionExtraInput {
    view: AcademyFlowViewState;
    /** 舞台模型（課程卡的預估、羈絆、友情訓練）；沒有就不列課程 */
    stage: StageModel | null;
    mode: 'idle' | 'settling' | 'interrupt' | 'graduated';
    /** 剛訓練完（結算確認前）各維實際增加量；平常不給或空陣列 */
    trainDeltas?: readonly { stat: AcademyStatKey; amount: number }[];
    /** 外出結果小視窗（旗標開且剛外出完才給） */
    outingResult?: SessionOutingResult | null;
    /** 扭傷看診頁資料（controller 打開看診時才給） */
    clinic?: AcademyClinicExtra;
    /** 手機版選課資料（由控制器備好，這裡原樣帶入） */
    mobile?: AcademyMobileData;
}

function textOf(view: AcademyFlowViewState, id: string): string {
    return view.texts[id] ?? '';
}

function courseOf(stat: AcademyStatKey, input: AcademySessionExtraInput): SessionCourseInput {
    const { view, stage } = input;
    const c = stage?.courses.find((x) => x.stat === stat);
    const detail = c ? [c.gainText, c.failText, c.bonusText].filter(Boolean).join('　') : '';
    // 羈絆與彩圈不寫文字：頭像外圈表示級別（AcademyBondRing），列內只留教官名字
    const shown = c ? c.mentors.slice(0, MENTOR_SHOWN) : [];
    const mentors = shown.map((m) => m.name).join('、');
    const sub = [mentors || c?.emptyText || '', c?.moreText ?? ''].filter(Boolean).join('　');
    return {
        action: `course:${stat}`,
        label: textOf(view, `acStat_${stat}`),
        detail,
        // 圖示＋放大數字的排法用資料（數值、預估成長、失敗率、教官加成各自一欄），不從譯文切字
        stat,
        statShort: stage?.stats.find((x) => x.stat === stat)?.shortLabel ?? '',
        value: stage?.stats.find((x) => x.stat === stat)?.value ?? 0,
        gain: c?.gainText ?? '',
        fail: c?.failText ?? '',
        bonus: c?.bonusText ?? '',
        sub,
        mentors: shown.map((m) => ({ id: m.id, name: m.name, bond: m.bond })),
        rainbow: !!c?.rainbow,
        selected: !!c?.selected,
        enabled: view.enabled[`btnAcTrain_${stat}`] === true,
    };
}

function button(view: AcademyFlowViewState, action: string, label: string, enabledId: string): SessionPanelButton {
    return { action, label, enabled: view.enabled[enabledId] !== false };
}

/** 蓋在課程區的面板：祈禱結果、結算確認、事件抉擇、清談／待收新牌、打斷繼續，依序取第一個成立的 */
function panelOf(view: AcademyFlowViewState): SessionPanelInput | null {
    const a = view.actives;
    if (a.acPrayerBox) {
        return {
            title: textOf(view, 'acPrayerTitle'), body: textOf(view, 'acPrayerBody'),
            buttons: [{ action: 'prayerOk', label: textOf(view, 'acPrayerOkLabel'), enabled: true }],
        };
    }
    if (a.btnAcConfirm) {
        return {
            title: '', body: textOf(view, 'acSessLog'),
            buttons: [{ action: 'confirm', label: textOf(view, 'acConfirmLabel'), enabled: true }],
        };
    }
    if (a.btnAcEventA) {
        return {
            title: textOf(view, 'acGimmickTitle'), body: textOf(view, 'acSessLog'),
            buttons: [
                button(view, 'eventA', textOf(view, 'acEventALabel'), 'btnAcEventA'),
                button(view, 'eventB', textOf(view, 'acEventBLabel'), 'btnAcEventB'),
                ...(a.btnAcEventC ? [button(view, 'eventC', textOf(view, 'acEventCLabel'), 'btnAcEventC')] : []),
            ],
        };
    }
    if (a.acInterruptBox) {
        return {
            title: '', body: textOf(view, 'acInterruptText'),
            buttons: [{ action: 'interrupt', label: textOf(view, 'acInterruptLabel'), enabled: true }],
        };
    }
    const cards: SessionPanelButton[] = [];
    for (let i = 0; i < CARD_SLOTS; i++) {
        if (a[`btnAcCard${i}`]) cards.push({ ...button(view, `card:${i}`, textOf(view, `acCardLabel${i}`), `btnAcCard${i}`), kind: view.pageTexts?.[`acCardKind${i}`] ?? '' });
    }
    const debate = a.btnAcDebate === true;
    const decline = a.btnAcDecline === true;
    // 手牌只在要選牌（清談）或有待收新牌時才開面板；平常手牌是唯讀的，不擋住課程卡
    if (a.acGimmickBox && (debate || decline)) {
        const buttons: SessionPanelButton[] = [];
        if (debate) {
            buttons.push(button(view, 'debate', textOf(view, 'acDebateLabel'), 'btnAcDebate'));
            buttons.push(button(view, 'skip', textOf(view, 'acSkipLabel'), 'btnAcSkip'));
        }
        if (decline) buttons.push({ ...button(view, 'decline', textOf(view, 'acDeclineLabel'), 'btnAcDecline'), ...(a.btnAcDeclineConfirm ? { confirming: true } : {}) });
        return { title: textOf(view, 'acGimmickTitle'), body: '', buttons, cards };
    }
    return null;
}

/** 技能提示商店：入口鈕常駐，開著時列出戰法與折扣價（原價、提示折扣、季折扣備註、買不起原因） */
function shopOf(view: AcademyFlowViewState): SessionShopInput | null {
    if (!view.actives.acShopRoot) return null;
    const rows: SessionShopRow[] = [];
    for (let i = 0; i < KNOWLEDGE_SHOP_ROW_SLOTS; i++) {
        if (!view.actives[`shopRow${i}`]) continue;
        rows.push({
            name: textOf(view, `shopRowName${i}`),
            price: textOf(view, `shopRowPrice${i}`),
            orig: view.actives[`shopRowOrig${i}`] ? textOf(view, `shopRowOrig${i}`) : '',
            note: textOf(view, `shopRowNote${i}`),
            reason: view.actives[`shopRowReason${i}`] ? textOf(view, `shopRowReason${i}`) : '',
            actionLabel: textOf(view, `shopRowActLabel${i}`),
            actionEnabled: view.enabled[`shopRowAct${i}`] === true,
        });
    }
    const tab = (id: string, label: string, on: boolean) => ({ action: `shop:${id}`, label, on });
    return {
        title: textOf(view, 'shopTitle'),
        balance: textOf(view, 'shopBalance'),
        seasonLine: textOf(view, 'shopSeasonDiscount'),
        tabs: [
            tab('shopTabTactic', textOf(view, 'shopTabTacticLabel'), view.actives.shopTabTacticOn === true),
            tab('shopTabFacility', textOf(view, 'shopTabFacilityLabel'), view.actives.shopTabFacilityOn === true),
            tab('shopTabSpend', textOf(view, 'shopTabSpendLabel'), view.actives.shopTabSpendOn === true),
        ],
        rows,
        empty: view.actives.shopEmpty ? textOf(view, 'shopEmpty') : '',
        pageInfo: textOf(view, 'shopPageInfo'),
        prev: { action: 'shop:shopPagePrev', label: textOf(view, 'shopPagePrevLabel'), enabled: view.enabled.shopPagePrev === true },
        next: { action: 'shop:shopPageNext', label: textOf(view, 'shopPageNextLabel'), enabled: view.enabled.shopPageNext === true },
        close: { action: 'shop:shopClose', label: textOf(view, 'shopCloseLabel'), enabled: true },
    };
}

/** 學識帳本：開著時列出餘額、入帳來源、最近各回合明細與下一級學堂需求（文字都由 AcademyFlowView.ledgerTexts 備好） */
function ledgerMenuOf(view: AcademyFlowViewState): SessionMenuInput {
    const lines = ['acLedgerBalance', 'acLedgerIncome', 'acLedgerRecent', 'acLedgerNext'].map((id) => textOf(view, id)).filter((t) => t !== '');
    return { title: textOf(view, 'acLedgerTitle'), lines, rows: [], close: { action: 'ledgerclose', label: textOf(view, 'acLedgerCloseLabel'), enabled: true } };
}

/** 外出與療養：五列（四去處＋療養），不能去的列顯示原因 */
function outingMenuOf(view: AcademyFlowViewState): SessionMenuInput {
    const rows: SessionMenuRow[] = [];
    for (let i = 0; i < ACADEMY_OUTING_MENU_SLOTS; i++) {
        if (!view.actives[`outingItem${i}`]) continue;
        rows.push({
            action: `outingpick:${i}`, title: textOf(view, `outingItemName${i}`), desc: textOf(view, `outingItemDesc${i}`),
            effect: textOf(view, `outingItemEffect${i}`), reason: view.actives[`outingItemReason${i}`] ? textOf(view, `outingItemReason${i}`) : '',
            enabled: view.enabled[`outingItem${i}`] === true,
        });
    }
    return { title: textOf(view, 'outingMenuTitle'), lines: [textOf(view, 'outingMenuSeasonLeft')], rows, close: { action: 'outingclose', label: textOf(view, 'outingMenuCloseLabel'), enabled: true } };
}

/** 夏訓方針：四列，每列主修倍率、其餘倍率、外出事件次數 */
function summerMenuOf(view: AcademyFlowViewState): SessionMenuInput {
    const rows: SessionMenuRow[] = [];
    for (let i = 0; i < ACADEMY_SUMMER_CAMP_SELECT_SLOTS; i++) {
        if (!view.actives[`summerCampItem${i}`]) continue;
        const effect = [textOf(view, `summerCampItemFocus${i}`), textOf(view, `summerCampItemOther${i}`), textOf(view, `summerCampItemOuting${i}`)].filter(Boolean).join('　');
        rows.push({
            action: `summerpick:${i}`, title: textOf(view, `summerCampItemName${i}`), desc: textOf(view, `summerCampItemDesc${i}`),
            effect, reason: view.actives[`summerCampItemReason${i}`] ? textOf(view, `summerCampItemReason${i}`) : '',
            enabled: view.enabled[`summerCampItemPick${i}`] === true,
        });
    }
    return {
        title: textOf(view, 'summerCampSelectTitle'),
        lines: [textOf(view, 'summerCampSelectSub'), textOf(view, 'summerCampSelectEnergy')].filter(Boolean),
        rows,
        close: { action: 'summerclose', label: textOf(view, 'summerCampSelectCloseLabel'), enabled: true },
    };
}

/**
 * 食堂入口鈕：第一行只寫「食堂」，第二行放菜名與效果（欄位各自一份資料，由 AcademyFlowView 備好）。
 * 舊畫面資料沒有分段欄位時退回整句（acCanteenLabel）。
 */
function canteenEntryOf(view: AcademyFlowViewState): SessionEntryButton {
    const page = view.pageTexts ?? {};
    const short = page.acCanteenShort ?? '';
    const name = page.acCanteenName ?? '';
    const effect = page.acCanteenEffect ?? '';
    const base = { action: 'canteen', enabled: view.enabled.btnAcCanteen === true, visible: view.actives.btnAcCanteen === true };
    if (short === '' || name === '') return { ...base, label: textOf(view, 'acCanteenLabel'), sub: '' };
    return { ...base, label: short, sub: [name, effect].filter(Boolean).join('　'), subName: name, subEffect: effect };
}

/** 入口鈕：外出、食堂、夏訓（窗口內或進行中才有）、學識帳本 */
function entriesOf(view: AcademyFlowViewState): SessionEntryButton[] {
    const a = view.actives;
    const e = view.enabled;
    const summerOn = a.btnAcSummerCamp === true;
    const summerStatus = textOf(view, 'acSummerStatus');
    return [
        { action: 'outing', label: textOf(view, 'acOutingLabel'), sub: '', enabled: e.btnAcOuting === true, visible: a.btnAcOuting === true },
        canteenEntryOf(view),
        {
            action: 'summer', label: summerOn ? textOf(view, 'acSummerLabel') : summerStatus, sub: '',
            enabled: e.btnAcSummerCamp === true, visible: summerOn || summerStatus !== '',
        },
        { action: 'ledger', label: textOf(view, 'acLedgerLabel'), sub: '', enabled: e.btnAcLedger === true, visible: a.btnAcLedger === true },
    ];
}

/** 目前心情：心情檔代號與缺圖時的文字（版面只有四檔，極低歸入低落） */
function moodOf(view: AcademyFlowViewState, stage: StageModel | null): SessionMood | null {
    if (!stage) return null;
    const id = stage.moodId === 'VERY_LOW' ? 'LOW' : stage.moodId;
    return { id, label: textOf(view, `acMoodChip_${id}`) };
}

/** 目標與倒數各自一行；沒有資料（已過期的倒數、沒有夏訓）就不產生，不佔位 */
function goalLinesOf(stage: StageModel | null): SessionGoalLine[] {
    if (!stage) return [];
    const lines: SessionGoalLine[] = [];
    const goal = [stage.goal.title, stage.goal.left].filter(Boolean).join('　');
    if (goal) lines.push({ kind: 'goal', text: goal });
    if (stage.summerLeft) lines.push({ kind: 'summer', text: stage.summerLeft });
    return lines;
}

function deltasOf(deltas: readonly { stat: AcademyStatKey; amount: number }[]): SessionDelta[] {
    return deltas.filter((d) => d.amount > 0).map((d) => ({ stat: d.stat, text: `+${d.amount}` }));
}

export function academySessionExtraOf(input: AcademySessionExtraInput): AcademySessionExtra {
    const { view, stage } = input;
    return {
        energyLine: textOf(view, 'acSessEnergy'),
        hintLine: textOf(view, 'acSessHints'),
        notice: textOf(view, 'acSessNotice'),
        guide: stage?.hint ?? '',
        courses: ACADEMY_STAT_KEYS.map((stat) => courseOf(stat, input)),
        panel: panelOf(view),
        shop: shopOf(view),
        shopEntry: {
            label: textOf(view, 'acShopLabel'),
            enabled: view.enabled.btnAcShop === true,
            visible: view.actives.btnAcShop === true,
        },
        entries: entriesOf(view),
        mood: moodOf(view, stage),
        goalLines: goalLinesOf(stage),
        portraitId: stage?.childId ?? '',
        trainDeltas: deltasOf(input.trainDeltas ?? []),
        outingResult: input.outingResult ?? null,
        ...(input.clinic ? { clinic: input.clinic } : {}),
        ...(input.mobile ? { mobile: input.mobile } : {}),
        menu: view.actives.acLedgerBox ? ledgerMenuOf(view)
            : view.actives.acOutingMenuRoot ? outingMenuOf(view)
                : view.actives.acSummerSelectRoot ? summerMenuOf(view) : null,
    };
}
