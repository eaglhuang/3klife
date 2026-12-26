// @spec-source → 學府缺口稽核 A7（結業串接：典禮 → 成績單 → 因子抽取 → 天賦覺醒 → 傳承入口）；12/09 裁決 1；PROG-2-11605
/**
 * AcademyGraduationSequence — 結業後畫面群的串接器（純邏輯，不依賴 cc）。
 *
 * 依序推進五個獨立畫面元件：典禮（祈禱、評級、師恩）→ 成績單 → 因子抽取（三步）→ 天賦覺醒 → 傳承入口。
 * - 沒有任何有效因子就略過因子抽取；沒有天賦覺醒就略過天賦覺醒；未結業的快照不開場（直接視為結束）。
 * - 每段的資料只讀既有引擎與傳承模組的整理結果（結算結果、快照、傳承存檔），串接器不算規則、不寫存檔；
 *   收下成績單、因子寫回、開蒙、啟用家學奧義、進入傳承頁都只回呼 handlers，由宿主用既有函式執行。
 * - view() 回目前這一段的 FlowView、screenId 對應 ui-spec 的 screen，宿主掛哪個畫面、套哪份 view 一看便知。
 */
import type { AcademyGraduationSettleResult } from '../../core/systems/nurture/AcademyGraduationSettle';
import { buildGraduationSettleInput, type AcademyGraduationWireResult } from '../../core/systems/nurture/AcademyGraduationWire';
import { settleAcademyGraduation } from '../../core/systems/nurture/AcademyGraduationSettle';
import {
    buildAcademyCeremonyViewModel,
    buildGraduationCeremonyModel,
    type AcademyCeremonyViewModel,
    type GraduationCeremonyModel,
} from '../../core/systems/nurture/AcademyCeremonyViewModel';
import { buildAcademyLineageEntryViewModel } from '../../core/systems/nurture/AcademyLineageEntryView';
import { readTalentAwakenState, readTalentAwakenEffect } from '../../core/systems/nurture/AcademyTalentAwaken';
import type { AcademyFactorRecord } from '../../core/systems/nurture/AcademyGraduationFactors';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import type { ISaveSlicePort } from '../../core/shared-base/SharedBasePorts';
import type { AcademyReportCard } from '../../core/systems/nurture/AcademyReportCards';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import { academyCeremonyScreenView, ceremonyStepsOf, dispatchCeremonyTap } from './AcademyCeremonyScreen';
import { academyReportCardScreenView, dispatchReportCardTap } from './AcademyReportCardScreen';
import { academyFactorDrawScreenView, dispatchFactorDrawTap, type FactorDrawStep } from './AcademyFactorDrawScreen';
import { academyTalentAwakenScreenView, dispatchTalentAwakenTap } from './AcademyTalentAwakenScreen';
import { academyLineageEntryScreenView, dispatchLineageEntryTap } from './AcademyLineageEntryScreen';

export type GraduationStageId = 'ceremony' | 'reportCard' | 'factorDraw' | 'talentAwaken' | 'lineageEntry';

/** 串接順序（固定） */
export const GRADUATION_STAGE_ORDER: readonly GraduationStageId[] = ['ceremony', 'reportCard', 'factorDraw', 'talentAwaken', 'lineageEntry'];

/** 每段對應的 ui-spec screen id */
export const GRADUATION_STAGE_SCREEN_IDS: Readonly<Record<GraduationStageId, string>> = {
    ceremony: 'academy-ceremony-screen',
    reportCard: 'academy-reportcard-screen',
    factorDraw: 'academy-factordraw-screen',
    talentAwaken: 'academy-talentawaken-screen',
    lineageEntry: 'academy-lineageentry-screen',
};

export interface GraduationSequenceInput {
    readonly generalName?: string;
    /** 結算後快照（結業因子、天賦覺醒、評級都從這裡來）；未結業不開場 */
    readonly snapshot: Readonly<AcademyStateSnapshot>;
    /** 結算結果；舊存檔直接結業沒有時為 null，典禮只顯示總覽 */
    readonly settle: Readonly<AcademyGraduationSettleResult> | null;
    readonly saveSlice: ISaveSlicePort;
    readonly lookup: AcademyFlowTextLookup;
    readonly careerClass?: string;
    readonly startSeason?: number;
    readonly tacticName?: (tacticId: string) => string | undefined;
    /** 因子是否已寫回傳承名冊（傳承系統沒有公開查詢，由宿主依寫回結果傳入） */
    readonly factorsWritten?: boolean;
    /** 只演這幾段（順序仍照固定順序）；沒給＝全部 */
    readonly only?: readonly GraduationStageId[];
}

export interface GraduationSequenceHandlers {
    readonly onKeepReportCard?: (card: AcademyReportCard) => void;
    readonly onWriteFactors?: () => void;
    readonly onKaimeng?: () => void;
    readonly onActivateFamilyArt?: () => void;
    readonly onEnterLineage?: () => void;
    /** 傳承入口關閉，整串結束 */
    readonly onFinish?: () => void;
}

export class AcademyGraduationSequence {
    public readonly stages: readonly GraduationStageId[];
    private readonly _ceremony: AcademyCeremonyViewModel | null;
    private readonly _settleModel: GraduationCeremonyModel | null;
    private _index = 0;
    private _ceremonyStep = 0;
    private _factorStep: FactorDrawStep = 1;
    private _kept = false;
    private _finished = false;

    constructor(private readonly _input: GraduationSequenceInput, private readonly _handlers: GraduationSequenceHandlers = {}) {
        this._ceremony = this._input.snapshot.graduated === true
            ? buildAcademyCeremonyViewModel(this._input.snapshot, { careerClass: _input.careerClass, startSeason: _input.startSeason })
            : null;
        this._settleModel = _input.settle ? buildGraduationCeremonyModel(_input.settle) : null;
        this.stages = this._ceremony ? GRADUATION_STAGE_ORDER.filter((s) => (_input.only?.includes(s) ?? true) && this._hasStage(s)) : [];
        this._finished = this.stages.length === 0;
    }

    private get _factors(): readonly AcademyFactorRecord[] {
        return this._input.snapshot.graduatedFactors ?? [];
    }

    private _hasStage(stage: GraduationStageId): boolean {
        if (stage === 'factorDraw') return this._factors.length > 0;
        if (stage === 'talentAwaken') return readTalentAwakenState(this._input.snapshot.talentAwaken).awakened;
        return true;
    }

    public get finished(): boolean {
        return this._finished;
    }

    public get stage(): GraduationStageId | null {
        return this._finished ? null : (this.stages[this._index] ?? null);
    }

    public get screenId(): string | null {
        const stage = this.stage;
        return stage ? GRADUATION_STAGE_SCREEN_IDS[stage] : null;
    }

    private _advance(): void {
        if (this._index + 1 < this.stages.length) this._index += 1;
        else this._finished = true;
    }

    private get _talentInput() {
        const snap = this._input.snapshot;
        return {
            state: readTalentAwakenState(snap.talentAwaken),
            effect: readTalentAwakenEffect(snap.talentAwakenEffect),
            generalName: this._input.generalName,
        };
    }

    private get _lineageInput() {
        const vm = buildAcademyLineageEntryViewModel(this._input.snapshot, this._input.saveSlice, { factorsWritten: this._input.factorsWritten });
        return { vm, generalName: this._input.generalName, tacticName: this._input.tacticName, generations: this._input.snapshot.factorGenerations };
    }

    /** 目前這一段的畫面狀態；已結束為 null */
    public view(): AcademyFlowViewState | null {
        const stage = this.stage;
        if (!stage || !this._ceremony) return null;
        const lookup = this._input.lookup;
        switch (stage) {
            case 'ceremony':
                return academyCeremonyScreenView({ ceremony: this._ceremony, settle: this._settleModel, step: this._ceremonyStep, generalName: this._input.generalName }, lookup);
            case 'reportCard':
                return academyReportCardScreenView({ card: this._ceremony.reportCard, generalName: this._input.generalName, kept: this._kept }, lookup);
            case 'factorDraw':
                return academyFactorDrawScreenView({ draw: this._factorDrawInput(), step: this._factorStep }, lookup);
            case 'talentAwaken':
                return academyTalentAwakenScreenView(this._talentInput, lookup);
            default:
                return academyLineageEntryScreenView(this._lineageInput, lookup);
        }
    }

    private _factorDrawInput() {
        const snap = this._input.snapshot;
        const talent = readTalentAwakenState(snap.talentAwaken);
        return {
            generalName: this._input.generalName ?? '',
            grade: this._ceremony?.grade ?? 'C',
            factors: this._factors,
            talentAwaken: talent.awakened ? { level: talent.level ?? talent.awakenings } : null,
            talentEffect: readTalentAwakenEffect(snap.talentAwakenEffect),
            tacticName: this._input.tacticName,
        } as const;
    }

    /** 處理一次點選；不屬於目前這一段的按鈕與結束後的點選回 false */
    public tap(nodeId: string): boolean {
        const stage = this.stage;
        if (!stage || !this._ceremony) return false;
        switch (stage) {
            case 'ceremony':
                return dispatchCeremonyTap(nodeId, { ceremony: this._ceremony, settle: this._settleModel, step: this._ceremonyStep }, {
                    onStep: (step) => { this._ceremonyStep = Math.min(step, Math.max(0, ceremonyStepsOf(this._settleModel).length - 1)); },
                    onDone: () => this._advance(),
                });
            case 'reportCard':
                return dispatchReportCardTap(nodeId, { card: this._ceremony.reportCard, kept: this._kept }, {
                    onKeep: (card) => { this._kept = true; this._handlers.onKeepReportCard?.(card); },
                    onNext: () => this._advance(),
                });
            case 'factorDraw':
                return dispatchFactorDrawTap(nodeId, { draw: this._factorDrawInput(), step: this._factorStep }, {
                    onStep: (step) => { this._factorStep = step; },
                    onDone: () => this._advance(),
                });
            case 'talentAwaken':
                return dispatchTalentAwakenTap(nodeId, this._talentInput, { onDone: () => this._advance() });
            default:
                return dispatchLineageEntryTap(nodeId, this._lineageInput, {
                    onEnter: () => this._handlers.onEnterLineage?.(),
                    onKaimeng: () => this._handlers.onKaimeng?.(),
                    onWriteFactors: () => this._handlers.onWriteFactors?.(),
                    onActivateFamilyArt: () => this._handlers.onActivateFamilyArt?.(),
                    onClose: () => { this._finished = true; this._handlers.onFinish?.(); },
                });
        }
    }
}

export function createGraduationSequence(input: GraduationSequenceInput, handlers: GraduationSequenceHandlers = {}): AcademyGraduationSequence {
    return new AcademyGraduationSequence(input, handlers);
}

/** 宿主環境（語系、傳承存檔、名稱查表）；不含單次結業的資料 */
export type GraduationSequenceEnv = Pick<GraduationSequenceInput, 'saveSlice' | 'lookup' | 'generalName' | 'careerClass' | 'startSeason' | 'tacticName' | 'factorsWritten' | 'only'>;

/**
 * 由結業結果組出串接器。結業有走結算入口（帶結算後快照）時，用同一份輸入重算結算結果給典禮用
 * （結算可重入，結果與第一次相同）；舊存檔沒有結算快照就以結業前快照直接顯示總覽。
 */
export function createGraduationSequenceFromResult(
    result: Readonly<AcademyGraduationWireResult>,
    snapshotBefore: Readonly<AcademyStateSnapshot>,
    env: GraduationSequenceEnv,
    handlers: GraduationSequenceHandlers = {},
): AcademyGraduationSequence {
    let settle: AcademyGraduationSettleResult | null = null;
    if (result.snapshot && result.steps) {
        try {
            settle = settleAcademyGraduation(result.general, result.snapshot, buildGraduationSettleInput(snapshotBefore));
        } catch {
            settle = null;
        }
    }
    return createGraduationSequence({ ...env, snapshot: result.snapshot ?? snapshotBefore, settle, generalName: env.generalName ?? result.general.name }, handlers);
}
