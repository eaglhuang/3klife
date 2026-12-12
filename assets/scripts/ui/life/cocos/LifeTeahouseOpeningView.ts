// @spec-source → 新手開場規格書 §19（茶館開場）；PROG-2-11948
/**
 * LifeTeahouseOpeningView — 生活圈茶館開場的對話氣泡（只負責畫面）
 *
 * 阿米、店家、茶客各一句，點氣泡下一句，最後一句後（或點「略過」）收起並存檔標記已看過，
 * 寫入同一個 life.first_visit_hint.v1，所以接著不會再跳 4 步首訪提示。
 * 台詞組裝與規則在 ui/life/LifeTeahouseOpeningModel.ts（純邏輯）。
 */
import { Color, Label, Node } from 'cc';
import linesJson from '../../../../resources/data/dialogue/lines-1210-teahouse.json';
import { loadFirstVisitHint, saveFirstVisitHint } from '../LifeFirstVisitHint';
import type { HintStorage } from '../LifeFirstVisitHint';
import { buildTeahouseOpening, finishTeahouseOpening, shouldPlayTeahouseOpening } from '../LifeTeahouseOpeningModel';
import type { OpeningLine, TeahouseLinesFile } from '../LifeTeahouseOpeningModel';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

export class LifeTeahouseOpeningView {
    private readonly root: Node;
    private readonly bubble: Node;
    private readonly speakerLb: Label;
    private readonly textLb: Label;
    private readonly skipNode: Node;
    private readonly skipLb: Label;
    private script: OpeningLine[] = [];
    private index = 0;

    public constructor(
        parent: Node,
        private readonly t: Translate,
        private readonly storage: HintStorage | null,
        private readonly locale: string,
        private readonly onFinished: () => void = () => undefined,
    ) {
        this.root = newUiNode('LifeTeahouseOpening', parent);
        this.bubble = makeBox(this.root, 'Bubble', hexToColor('FFF6E0', 240));
        this.bubble.on(Node.EventType.TOUCH_END, () => this.next());
        this.speakerLb = makeLabel(this.bubble, 'Speaker', 22, new Color(150, 80, 30, 255), 'left');
        this.textLb = makeLabel(this.bubble, 'Text', 24, new Color(60, 40, 20, 255), 'left');
        this.textLb.enableWrapText = true;
        this.skipNode = makeBox(this.root, 'SkipBtn', hexToColor('EADBC0', 255));
        this.skipNode.on(Node.EventType.TOUCH_END, () => this.finish());
        this.skipLb = makeLabel(this.skipNode, 'SkipText', 20, new Color(110, 80, 50, 255), 'center');
        this.root.active = false;
    }

    public layout(w: number, h: number): void {
        placeBox(this.root, 0, 0, w, h);
        const bw = w * 0.7;
        const bh = h * 0.22;
        const bx = (w - bw) / 2;
        const by = h * 0.06;
        placeBox(this.bubble, bx, by, bw, bh);
        placeBox(this.speakerLb.node, bw * 0.03, bh * 0.68, bw * 0.5, bh * 0.28);
        placeBox(this.textLb.node, bw * 0.03, bh * 0.05, bw * 0.94, bh * 0.62);
        fitLabel(this.speakerLb, bw * 0.5, bh * 0.28);
        fitLabel(this.textLb, bw * 0.94, bh * 0.62, 10);
        const sw = Math.max(90, bw * 0.12);
        const sh = Math.max(44, bh * 0.28);
        placeBox(this.skipNode, bx + bw - sw, by + bh + 6, sw, sh);
        fitLabel(this.skipLb, sw, sh);
    }

    /** 已看過就不演並回傳 false；否則開演回傳 true */
    public play(): boolean {
        if (!shouldPlayTeahouseOpening(loadFirstVisitHint(this.storage))) return false;
        this.script = buildTeahouseOpening(linesJson as unknown as TeahouseLinesFile, this.locale, Math.random);
        if (this.script.length === 0) return false;
        this.index = 0;
        this.skipLb.string = this.t('life.teahouse_opening.skip');
        this.root.active = true;
        this.refresh();
        return true;
    }

    private next(): void {
        this.index++;
        if (this.index >= this.script.length) this.finish();
        else this.refresh();
    }

    private refresh(): void {
        const line = this.script[this.index];
        this.speakerLb.string = this.t(`life.teahouse_opening.speaker.${line.speaker}`);
        this.textLb.string = line.text;
    }

    private finish(): void {
        saveFirstVisitHint(this.storage, finishTeahouseOpening(loadFirstVisitHint(this.storage)));
        this.root.active = false;
        this.onFinished();
    }
}
