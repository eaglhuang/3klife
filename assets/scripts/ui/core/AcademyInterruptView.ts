// @spec-source → 學府修業畫面與接線設計 (doc_spec_1179) §4.3 C 打斷宿主與四種彈窗；PROG-2-9190
/**
 * AcademyInterruptView — 學府打斷彈窗（期中方針／弱冠戰法／季事件二選一／重大共鳴見證／結業確認共用一組節點）
 *
 * 純邏輯（不依賴 cc）：輸入打斷種類、候選與已選項，輸出 FlowView（texts / actives / enabled）。
 * key 對應 academy-interrupt-main.json 的節點 id，由 applyFlowView 套到同一組節點上（setTexts／setActives）。
 * 不可取消：沒有關閉鈕，只有選項鈕與確認鈕；選擇型先點選項再按確認，單鍵型只亮確認鈕。
 * 文案：標題與內文讀劇情資料（academyInterruptTextKeys）；方針、戰法、按鈕、提示走 i18n，不外露內部 id。
 * 季事件沒有劇本檔：標題是類別名、內文是事件名、選項鈕是該事件的 A／B（語系鍵 ui.academy.flow.season.*）。
 */
import { findSummerGradEvent } from '../../core/systems/nurture/AcademySummerGradEvents';
import { ACADEMY_TUNING } from '../../core/systems/nurture/AcademyTrainingEngine';
import { academyInterruptTextKeys } from '../../core/systems/nurture/AcademyStoryTexts';
import type { AcademyInterruptKind } from '../../core/systems/nurture/AcademyTypes';
import { academyTacticNameText, academyTextOf, type AcademyFlowTextLookup, type AcademyFlowViewState } from './AcademyFlowView';

/** 選擇型彈窗最多顯示的選項鈕數（方針 3、戰法 3） */
export const ACADEMY_INTERRUPT_OPTION_SLOTS = 3;

const K = 'ui.academy.int.';
const FLOW_K = 'ui.academy.flow.';

export interface InterruptViewModel {
    kind: AcademyInterruptKind;
    /** snapshot.interruptOptions：MIDTERM 為方針 id，COMING_OF_AGE 為戰法或門風特質 id，SEASON_EVENT 為 A／B，單鍵型為唯一選項 */
    options: readonly string[];
    /** 玩家點選的選項（選擇型才有；單鍵型固定為 null） */
    picked: string | null;
    /** 先祖門風特質種子（弱冠候選中以「先祖門風」呈現，不顯示特質內部 id） */
    traitSeeds?: readonly string[];
    /** 戰法 id → 顯示名（tactic-library）；查無回 undefined */
    tacticName?: (id: string) => string | undefined;
    /** snapshot.seasonEventPending：SEASON_EVENT 才有 */
    seasonEventId?: string | null;
    /** 期中打斷才有：打斷點出現時已結算的達標／未達標獎懲一行（來自紀事），玩家選方針前就看得到 */
    midtermResult?: string | null;
}

/** 期中、弱冠、季事件是選擇型（要點選項再確認）；共鳴與結業是單鍵型 */
export function isChoiceInterrupt(kind: AcademyInterruptKind): boolean {
    return kind === 'MIDTERM' || kind === 'COMING_OF_AGE' || kind === 'SEASON_EVENT';
}

/** 單一選項鈕的文字：名稱＋（可選）說明；已選的前面加 ▶ */
function optionLabel(lookup: AcademyFlowTextLookup, vm: Readonly<InterruptViewModel>, id: string): string {
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    let name: string;
    let desc = '';
    if (vm.kind === 'SEASON_EVENT') {
        const sg = findSummerGradEvent(vm.seasonEventId);
        name = sg ? academyTextOf(lookup, sg.options.find((o) => o.id === id)?.labelKey ?? '') : academyTextOf(lookup, `${FLOW_K}season.${vm.seasonEventId}.${id.toLowerCase()}`);
    } else if (vm.kind === 'MIDTERM') {
        if (id === 'STRENGTH') {
            name = t('midterm.STRENGTH.name');
            desc = t('midterm.STRENGTH.desc', ACADEMY_TUNING.midtermStrengthPrimaryPct, ACADEMY_TUNING.midtermStrengthOtherPct);
        } else if (id === 'BALANCE') {
            name = t('midterm.BALANCE.name');
            desc = t('midterm.BALANCE.desc', ACADEMY_TUNING.midtermBalanceLowestPct, ACADEMY_TUNING.midtermBalanceExtraEnergy);
        } else {
            name = t('midterm.NOURISH.name');
            desc = t('midterm.NOURISH.desc', ACADEMY_TUNING.midtermNourishEnergyPerTurn);
        }
    } else if ((vm.traitSeeds ?? []).indexOf(id) >= 0) {
        name = t('trait_seed');
    } else {
        name = academyTacticNameText(lookup, id, vm.tacticName);
    }
    const body = desc ? `${name}\n${desc}` : name;
    return vm.picked === id ? t('picked', body) : body;
}

/** 打斷彈窗的 FlowView：節點 id 見 academy-interrupt-main.json */
export function academyInterruptView(vm: Readonly<InterruptViewModel>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    const choice = isChoiceInterrupt(vm.kind);
    const season = vm.kind === 'SEASON_EVENT';
    const keys = season ? null : academyInterruptTextKeys(vm.kind);
    let title = keys?.titleKey ? academyTextOf(lookup, keys.titleKey) : '';
    let body = keys?.textKey ? academyTextOf(lookup, keys.textKey, title) : '';
    // 共鳴只有單一「見證」鈕，不能沿用「選定後不可取消，請作答」（該句只適用選擇型）
    if (vm.kind === 'RESONANCE') body = t('resonance.body');
    if (season) {
        title = academyTextOf(lookup, `${FLOW_K}int.kind.SEASON_EVENT`);
        const sgBody = findSummerGradEvent(vm.seasonEventId);
        body = sgBody ? academyTextOf(lookup, sgBody.titleKey) : academyTextOf(lookup, `${FLOW_K}season.${vm.seasonEventId}.title`);
    }

    if (vm.kind === 'MIDTERM' && vm.midtermResult) body = body ? `${body}\n\n${vm.midtermResult}` : vm.midtermResult;

    const texts: Record<string, string> = {
        interruptTitle: title,
        interruptBody: body,
        interruptHint: t(choice ? 'hint.choice' : 'hint.single'),
    };
    const actives: Record<string, boolean> = { interruptConfirm: true, interruptHint: true };
    const enabled: Record<string, boolean> = {};

    const slots = choice ? Math.min(vm.options.length, ACADEMY_INTERRUPT_OPTION_SLOTS) : 0;
    for (let i = 0; i < ACADEMY_INTERRUPT_OPTION_SLOTS; i++) {
        const id = i < slots ? vm.options[i] : undefined;
        actives[`interruptOption${i}`] = id !== undefined;
        enabled[`interruptOption${i}`] = id !== undefined;
        texts[`interruptOptionLabel${i}`] = id !== undefined ? optionLabel(lookup, vm, id) : '';
    }

    if (choice) texts.interruptConfirmLabel = t('btn.choose');
    else if (vm.kind === 'RESONANCE') texts.interruptConfirmLabel = t('btn.witness');
    else texts.interruptConfirmLabel = t('btn.graduate');
    enabled.interruptConfirm = !choice || vm.picked !== null;

    return { texts, actives, enabled, fills: {} };
}
