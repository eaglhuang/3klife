// @spec-source → 因子解鎖系統.md (doc_spec_0013) §A；PROG-2-11327
/**
 * FactorInheritFeedbackPopupController — 第二代「傳承因子回饋」彈窗（只負責開關與填文字）。
 *
 * 宿主（大廳）在子嗣及冠或入學時呼叫 open()，傳入子嗣的 genes 與因子字典。
 * 數字來自 FactorInheritFeedback（純邏輯），這裡只組裝畫面文字；文字走翻譯函式（四語系）。
 * 掛到大廳的接線點尚未做（LobbyScene.ts 由 PROG-2-11201 持有），見卡片說明。
 */
import type { GeneralGeneConfig } from '../../core/models/GeneralUnit';
import {
    buildFactorInheritFeedback,
    factorFeedbackCloseLabel,
    factorFeedbackHeading,
    factorInheritTexts,
    type FactorFeedbackTranslate,
} from '../../core/systems/FactorInheritFeedback';
import type { FactorDictionary } from '../../core/systems/FactorInheritance';

/** 一次最多列出幾個因子；超過的以一行說明收尾，避免文字區爆版 */
export const FACTOR_FEEDBACK_MAX_ROWS = 8;

export interface FactorInheritFeedbackHostLike {
    node: { active: boolean };
}

export interface FactorInheritFeedbackView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface FactorInheritFeedbackButtonBinding {
    buttonId: string;
    handler: () => void;
}

export interface FactorInheritFeedbackDeps<H extends FactorInheritFeedbackHostLike> {
    mountHost(bindings: FactorInheritFeedbackButtonBinding[]): Promise<H>;
    apply(host: H, view: FactorInheritFeedbackView): void;
    /** 四語系翻譯；缺省時用中文備用字 */
    translate?: FactorFeedbackTranslate;
}

/** 把回饋資料轉成彈窗文字（layout 的 id 對應：feedbackTitle／feedbackSummary／feedbackRows／feedbackNote／btnFeedbackCloseLabel） */
export function factorInheritFeedbackView(
    childName: string | undefined,
    genes: readonly GeneralGeneConfig[] | null | undefined,
    dictionary?: FactorDictionary,
    translate?: FactorFeedbackTranslate,
): FactorInheritFeedbackView {
    const feedback = buildFactorInheritFeedback(genes, dictionary);
    const texts = factorInheritTexts(feedback, translate, FACTOR_FEEDBACK_MAX_ROWS);
    const rowLines = texts.moreLine ? [...texts.rowLines, texts.moreLine] : texts.rowLines;
    return {
        texts: {
            feedbackTitle: factorFeedbackHeading(texts, childName, translate),
            feedbackSummary: texts.summary,
            feedbackRows: rowLines.join('\n'),
            feedbackNote: texts.note,
            btnFeedbackCloseLabel: factorFeedbackCloseLabel(translate),
        },
        actives: { btnFeedbackClose: true },
        enabled: { btnFeedbackClose: true },
    };
}

export class FactorInheritFeedbackPopupController<H extends FactorInheritFeedbackHostLike> {
    private _host: H | null = null;

    constructor(private readonly _deps: FactorInheritFeedbackDeps<H>) {}

    public async mount(): Promise<void> {
        this._host = await this._deps.mountHost([{ buttonId: 'btnFeedbackClose', handler: () => this.close() }]);
        if (this._host) this._host.node.active = false;
    }

    public get host(): H | null {
        return this._host;
    }

    /** 開窗；沒掛載時回傳 false */
    public open(childName: string | undefined, genes: readonly GeneralGeneConfig[] | null | undefined, dictionary?: FactorDictionary): boolean {
        if (!this._host) return false;
        this._deps.apply(this._host, factorInheritFeedbackView(childName, genes, dictionary, this._deps.translate));
        this._host.node.active = true;
        return true;
    }

    public close(): void {
        if (this._host) this._host.node.active = false;
    }
}
