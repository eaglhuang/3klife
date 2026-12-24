// @spec-source → 學府缺口稽核 A7（結業串接：典禮 → 成績單）；學府手機版（使用者裁定 2026-12-23）；派工 2026-12-24
/**
 * AcademyGradSeqPage — 直式時在原結業頁上面依序演結業典禮、成績單，演完或跳過就收起露出原結業頁。
 *
 * 只開串接器的 ceremony、reportCard 兩段：其餘段落（因子、覺醒、傳承）沒啟用；本頁不發獎、不寫存檔。
 * 橫屏、旗標關、或中途轉成橫屏時不顯示。
 *
 * Unity 對照：蓋在結算 Panel 上的過場 Panel，看完 Destroy。
 */
import { Node, view } from 'cc';
import type { AcademyGraduationWireResult } from '../../core/systems/nurture/AcademyGraduationWire';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import type { ISaveSlicePort } from '../../core/shared-base/SharedBasePorts';
import type { AcademyFlowTextLookup } from '../core/AcademyFlowView';
import { createGraduationSequenceFromResult, type AcademyGraduationSequence } from '../core/AcademyGraduationSequence';
import { academyGradSeqScreen } from './AcademyGradSeqLayout';
import { academyGradUseMobile } from './AcademyGradMobileLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';
import { UxPage, type UxPageSize } from './UxPage';

export interface AcademyGradSeqDeps {
    lookup: AcademyFlowTextLookup;
    /** 即 services().i18n.onLocaleChanged：回傳取消訂閱 */
    onLocaleChanged?(handler: () => void): () => void;
}

export type AcademyGradSeqPageLike = Pick<UxPage, 'node' | 'show' | 'hide' | 'render'>;
export type AcademyGradSeqPageFactory = (parent: Node, draw: (s: UxPageSize) => ReturnType<typeof academyGradSeqScreen>, onAction: (a: string) => void) => AcademyGradSeqPageLike;

/** 兩段都不讀寫存檔（只有傳承入口會用到，本頁不開） */
const NO_SAVE: ISaveSlicePort = {
    read: () => undefined,
    write: () => { throw new Error('結業演出不寫存檔'); },
};

const uxPage: AcademyGradSeqPageFactory = (parent, draw, onAction) => new UxPage(parent, 'AcademyGradSeqPage', draw, onAction);

export class AcademyGradSeqPage {
    private _page: AcademyGradSeqPageLike | null = null;
    private _off: (() => void) | null = null;

    constructor(private readonly _enabled: boolean = ACADEMY_MOBILE_UI_ON, private readonly _factory: AcademyGradSeqPageFactory = uxPage) {}

    public get open(): boolean {
        return this._page !== null;
    }

    private _portrait(): boolean {
        const size = view.getVisibleSize();
        return academyGradUseMobile(size.width, size.height, this._enabled);
    }

    /** 回傳是否開演；組不出來就不演，不擋結業結算 */
    public start(parent: Node, result: Readonly<AcademyGraduationWireResult>, before: Readonly<AcademyStateSnapshot>, deps: AcademyGradSeqDeps): boolean {
        this.close();
        if (!this._portrait()) return false;
        let sequence: AcademyGraduationSequence;
        try {
            sequence = createGraduationSequenceFromResult(result, before, { saveSlice: NO_SAVE, lookup: deps.lookup, only: ['ceremony', 'reportCard'] });
        } catch (err) {
            console.warn('[AcademyGradSeqPage] 結業典禮開不起來', err);
            return false;
        }
        if (sequence.finished) return false;
        const page = this._factory(parent, (s) => {
            const stage = sequence.stage === 'reportCard' ? 'reportCard' : 'ceremony';
            const flow = sequence.view()!;
            return academyGradSeqScreen(s.width, s.height, {
                stage, view: flow, heroId: result.general.id, heroName: result.general.name, grade: result.grade,
            }, deps.lookup, s.insets);
        }, (action) => {
            if (action === 'next') sequence.tap(sequence.stage === 'reportCard' ? 'reportNext' : 'ceremonyNext');
            if (action === 'skip' || sequence.finished) this.close();
            else page.render();
        });
        this._page = page;
        // 轉向：直式露出演出（進度保留）、橫屏收起露出原結業頁；不關掉、不重播，轉回直式會接著演
        page.node.on?.(Node.EventType.SIZE_CHANGED, () => { if (this._page === page) this._applyOrientation(page); });
        this._off = deps.onLocaleChanged?.(() => {
            if (page.node.isValid === false) this.close();
            else page.render();
        }) ?? null;
        page.show();
        page.render();
        this.raise();
        return true;
    }

    private _applyOrientation(page: AcademyGradSeqPageLike): void {
        if (page.node.isValid === false) return;
        if (this._portrait()) {
            page.show();
            page.render();
            this.raise();
        } else {
            page.hide();
        }
    }

    /** 原結業彈窗與手機版結業頁會把自己抬到最上層；之後呼叫本方法把演出放回上面 */
    public raise(): void {
        const node = this._page?.node;
        const parent = node?.parent;
        if (!node || !parent) return;
        node.setSiblingIndex(parent.children.length - 1);
        parent.getChildByName('ToastContainer')?.setSiblingIndex(parent.children.length - 1);
    }

    public close(): void {
        const page = this._page;
        this._page = null;
        this._off?.();
        this._off = null;
        if (!page || page.node.isValid === false) return;
        page.hide();
        page.node.destroy();
    }
}
