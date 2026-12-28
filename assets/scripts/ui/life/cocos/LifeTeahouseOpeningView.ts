// @spec-source → 新手開場規格書 §19（茶館開場）；PROG-2-11948
/**
 * LifeTeahouseOpeningView — 生活圈茶館開場的對話（只負責畫面）
 *
 * 阿米、店家、茶客各一句，點對話框下一句，最後一句後（或點「略過」）收起並存檔標記已看過，
 * 寫入同一個 life.first_visit_hint.v1，所以接著不會再跳 4 步首訪提示。
 * 對話框用 ui/kit 的 mountUiSpeech，略過鈕用 mountUiButton；翻譯鍵都附繁中後備字（UiText.zhTW）。
 * 台詞組裝與規則在 ui/life/LifeTeahouseOpeningModel.ts（純邏輯）。
 */
import { Node } from 'cc';
import linesJson from '../../../../resources/data/dialogue/lines-1210-teahouse.json';
import { loadFirstVisitHint, saveFirstVisitHint } from '../LifeFirstVisitHint';
import type { HintStorage } from '../LifeFirstVisitHint';
import { buildTeahouseOpening, finishTeahouseOpening, shouldPlayTeahouseOpening } from '../LifeTeahouseOpeningModel';
import type { OpeningLine, OpeningSpeaker, TeahouseLinesFile } from '../LifeTeahouseOpeningModel';
import { mountUiButton } from '../../kit/UiButton';
import type { UiButtonHandle } from '../../kit/UiButton';
import { mountUiSpeech } from '../../kit/UiSpeech';
import type { UiSpeechHandle } from '../../kit/UiSpeech';
import type { UiText } from '../../kit/UiKitTypes';
import { newUiNode, placeBox } from './LifeUiKit';

/** 說話者名字：鍵未入庫時用繁中後備字 */
const SPEAKER_NAME: Readonly<Record<OpeningSpeaker, UiText>> = {
    amei: { key: 'life.teahouse_opening.speaker.amei', zhTW: '阿米' },
    shopkeeper: { key: 'life.teahouse_opening.speaker.shopkeeper', zhTW: '店家' },
    patron: { key: 'life.teahouse_opening.speaker.patron', zhTW: '茶客' },
};

const SKIP_TEXT: UiText = { key: 'life.teahouse_opening.skip', zhTW: '略過' };

export class LifeTeahouseOpeningView {
    private readonly root: Node;
    private readonly skip: UiButtonHandle;
    private speech: UiSpeechHandle | null = null;
    private script: OpeningLine[] = [];
    private index = 0;
    private w = 0;
    private h = 0;

    public constructor(
        parent: Node,
        private readonly storage: HintStorage | null,
        private readonly locale: string,
        private readonly onFinished: () => void = () => undefined,
    ) {
        this.root = newUiNode('LifeTeahouseOpening', parent);
        this.skip = mountUiButton(this.root, {
            id: 'life.teahouse_opening.skip', role: 'tertiary', text: SKIP_TEXT,
        }, (event) => {
            if (event.type === 'press') this.finish();
        });
        this.root.active = false;
    }

    public layout(w: number, h: number): void {
        this.w = w;
        this.h = h;
        placeBox(this.root, 0, 0, w, h);
        this.placeChrome();
    }

    /** 已看過就不演並回傳 false；否則開演回傳 true */
    public play(): boolean {
        if (!shouldPlayTeahouseOpening(loadFirstVisitHint(this.storage))) return false;
        this.script = buildTeahouseOpening(linesJson as unknown as TeahouseLinesFile, this.locale, Math.random);
        if (this.script.length === 0) return false;
        this.index = 0;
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
        this.speech?.destroy();
        const line = this.script[this.index];
        this.speech = mountUiSpeech(this.root, { name: SPEAKER_NAME[line.speaker], text: { literal: line.text } }, null, () => {
            this.speech = null;
            this.next();
        });
        this.placeChrome();
    }

    /** 對話框貼在畫面下方（高度依內文），略過鈕貼在對話框上緣右側 */
    private placeChrome(): void {
        if (!this.w || !this.h) return;
        const bw = this.w * 0.7;
        const bx = (this.w - bw) / 2;
        const by = this.h * 0.06;
        let top = by;
        if (this.speech) {
            const first = this.speech.place(bx, 0, bw);
            top = by + this.speech.place(bx, by + first, bw);
        }
        const sh = Math.max(44, this.h * 0.22 * 0.28);
        const sw = Math.max(90, bw * 0.12);
        this.skip.place(bx + bw - sw / 2, top + 6 + sh / 2, sw, sh);
    }

    private finish(): void {
        this.speech?.destroy();
        this.speech = null;
        saveFirstVisitHint(this.storage, finishTeahouseOpening(loadFirstVisitHint(this.storage)));
        this.root.active = false;
        this.onFinished();
    }
}
