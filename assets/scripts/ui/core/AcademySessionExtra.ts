// @spec-source → 學府修業主畫面（巡檢-2218）；PROG-2-12520 把舊修業畫面的內容接進 coreux 新頁
/**
 * AcademySessionExtra — 把舊修業畫面（sessionView 的結果）與舞台模型換成新修業頁要畫的內容。
 *
 * 新頁（coreux AcademySessionPage）原本只有四週格、台詞、休息／修習／暫離；疲勞字、課程卡（羈絆、友情訓練）、
 * 技能提示商店、結算確認、打斷事件都只寫在被隱藏的舊 sessionHost 上，玩家看不到。
 * 這裡純函式地讀同一份 sessionView 輸出，文字全部沿用舊畫面的語系鍵，不新增字串。
 * 純 TS、不依賴 cc。
 */
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowViewState } from './AcademyFlowView';
import { KNOWLEDGE_SHOP_ROW_SLOTS } from './AcademyKnowledgeShopView';
import type { StageModel } from './AcademyStageView';
import type {
    AcademySessionExtra, SessionCourseInput, SessionPanelButton, SessionPanelInput, SessionShopInput, SessionShopRow,
} from '../coreux/AcademySessionPageModel';

/** 新頁一次最多顯示的清談手牌數（舊畫面是 5 張） */
const CARD_SLOTS = 5;
/** 課程卡第二行最多列幾位教官 */
const MENTOR_SHOWN = 2;

export interface AcademySessionExtraInput {
    view: AcademyFlowViewState;
    /** 舞台模型（課程卡的預估、羈絆、友情訓練）；沒有就不列課程 */
    stage: StageModel | null;
    mode: 'idle' | 'settling' | 'interrupt' | 'graduated';
}

function textOf(view: AcademyFlowViewState, id: string): string {
    return view.texts[id] ?? '';
}

function courseOf(stat: AcademyStatKey, input: AcademySessionExtraInput): SessionCourseInput {
    const { view, stage } = input;
    const c = stage?.courses.find((x) => x.stat === stat);
    const detail = c ? [c.gainText, c.failText, c.bonusText].filter(Boolean).join('　') : '';
    const mark = c ? (c.rainbowText || '') : '';
    const mentors = c ? c.mentors.slice(0, MENTOR_SHOWN).map((m) => `${m.name} ${m.bondText}`).join('、') : '';
    const sub = [mark, mentors || c?.emptyText || '', c?.moreText ?? ''].filter(Boolean).join('　');
    return {
        action: `course:${stat}`,
        label: textOf(view, `acStat_${stat}`),
        detail,
        sub,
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
        if (a[`btnAcCard${i}`]) cards.push({ ...button(view, `card:${i}`, textOf(view, `acCardLabel${i}`), `btnAcCard${i}`) });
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
        if (decline) buttons.push(button(view, 'decline', textOf(view, 'acDeclineLabel'), 'btnAcDecline'));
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
        seasonLine: `${textOf(view, 'shopSeasonDiscount')}　${textOf(view, 'shopSeasonSpent')}`,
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
    };
}
