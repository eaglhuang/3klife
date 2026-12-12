// @spec-source → 結業後傳承入口畫面稿 76-legacy-entry；12/09 裁決 1（因子 3 星以上才可傳承）；學府缺口稽核 A7；PROG-2-11605
/**
 * AcademyLineageEntryScreen — 結業後傳承入口畫面元件：開蒙、結業因子、家學奧義三塊摘要與進入傳承頁。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-lineageentry-main.json。
 * 三塊狀態與按鈕可否點全部來自 buildAcademyLineageEntryViewModel；因子列的牌面文字走 buildFactorDrawView，
 * 傳承資格走 factorInheritability（讀 academy-factor-inheritance.json），本檔不另寫規則。
 * 按鈕只回呼 handlers，實際寫入（開蒙、因子寫回、家學奧義啟用）由呼叫端透過既有函式執行。
 */
import { readFactorGeneration } from '../../core/systems/nurture/AcademyFactorGeneration';
import type { AcademyLineageEntryViewModel } from '../../core/systems/nurture/AcademyLineageEntryView';
import { buildFactorDrawView } from '../../core/systems/nurture/AcademyFactorDrawView';
import type { AcademyFactorRecord } from '../../core/systems/nurture/AcademyGraduationFactors';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import { factorInheritText } from './AcademyFactorDrawScreen';
import { gradKey, gradTextOf } from './AcademyGradScreenText';

export const LINEAGE_ENTRY_FACTOR_SLOTS = 3;

export interface LineageEntryScreenInput {
    readonly vm: AcademyLineageEntryViewModel;
    readonly generalName?: string;
    /** 戰法 id → 顯示名（綠因子牌面用） */
    readonly tacticName?: (tacticId: string) => string | undefined;
    /** 傳承因子世代表（`顏色:鍵` → 世代數）；第 2 代起在因子列後加「第N代」，缺值或第 1 代不顯示 */
    readonly generations?: Readonly<Record<string, number>>;
}

export interface LineageEntryScreenHandlers {
    readonly onEnter: () => void;
    readonly onKaimeng: () => void;
    readonly onWriteFactors: () => void;
    readonly onActivateFamilyArt: () => void;
    readonly onClose: () => void;
}

/** 世代標籤：語系表有就用，沒有顯示繁中原文（翻譯走 i18n-requests 申請，key 見 PROG 卡） */
const GENERATION_KEY = 'academy.lineage.factor_generation';
function generationText(lookup: AcademyFlowTextLookup, gen: number): string {
    const localized = lookup(GENERATION_KEY);
    return (localized === GENERATION_KEY ? '第{0}代' : localized).replace('{0}', String(gen));
}

export function academyLineageEntryScreenView(input: Readonly<LineageEntryScreenInput>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => gradTextOf(lookup, key, ...args);
    const { vm } = input;
    const title = t(vm.titleKey);
    const draw = buildFactorDrawView({
        generalName: input.generalName ?? '',
        grade: 'C',
        // 入口模型的星數是一般數字；buildFactorDrawView 會過濾壞資料並把星數夾到 1～5
        factors: vm.factors.items as readonly AcademyFactorRecord[],
        tacticName: input.tacticName,
    }, t);
    const texts: Record<string, string> = {
        lineageTitle: input.generalName ? `${title}　${input.generalName}` : title,
        lineageKaimeng: t(vm.kaimeng.labelKey),
        lineageFactorSummary: t(vm.factors.labelKey),
        lineageFamilyArt: t(vm.familyArt.labelKey),
        lineageKaimengBtnLabel: t(gradKey('lineage.kaimeng_btn')),
        lineageFactorBtnLabel: t(gradKey('lineage.factor_btn')),
        lineageFamilyArtBtnLabel: t(gradKey('lineage.family_btn')),
        lineageEnterLabel: t(vm.enterLabelKey),
        lineageCloseLabel: t(gradKey('lineage.close')),
    };
    const actives: Record<string, boolean> = {};
    for (let i = 0; i < LINEAGE_ENTRY_FACTOR_SLOTS; i++) {
        const card = draw.cards[i];
        const gen = card ? readFactorGeneration(input.generations, `${card.color}:${card.targetId}`) : 1;
        const genText = gen >= 2 ? ` ${generationText(lookup, gen)}` : '';
        texts[`lineageFactorLine${i}`] = card
            ? t(gradKey('lineage.factor_line'), card.colorText, card.targetText, card.starText, factorInheritText(card.color, card.stars, lookup)) + genText
            : '';
        actives[`lineageFactorLine${i}`] = card !== undefined;
    }
    return {
        texts,
        actives,
        enabled: {
            lineageEnter: vm.enterEnabled,
            lineageKaimengBtn: vm.kaimeng.enabled,
            lineageFactorBtn: vm.factors.enabled,
            lineageFamilyArtBtn: vm.familyArt.enabled,
            lineageClose: true,
        },
    };
}

/** 處理一次點選：按鈕不可點時回 false、不回呼。 */
export function dispatchLineageEntryTap(nodeId: string, input: Readonly<LineageEntryScreenInput>, handlers: LineageEntryScreenHandlers): boolean {
    const { vm } = input;
    switch (nodeId) {
        case 'lineageEnter':
            if (!vm.enterEnabled) return false;
            handlers.onEnter();
            return true;
        case 'lineageKaimengBtn':
            if (!vm.kaimeng.enabled) return false;
            handlers.onKaimeng();
            return true;
        case 'lineageFactorBtn':
            if (!vm.factors.enabled) return false;
            handlers.onWriteFactors();
            return true;
        case 'lineageFamilyArtBtn':
            if (!vm.familyArt.enabled) return false;
            handlers.onActivateFamilyArt();
            return true;
        case 'lineageClose':
            handlers.onClose();
            return true;
        default:
            return false;
    }
}
