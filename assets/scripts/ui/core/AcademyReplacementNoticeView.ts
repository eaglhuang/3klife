/**
 * AcademyReplacementNoticeView — 學府先生空位告示的 Cocos 元件（只做顯示與點擊轉發）。
 *
 * 版面（已核准草圖）：宣紙木框；上方一句話；中間人選卡最多 3 張；下方「先請代課」、「晚點再說」。
 * 人選卡上有「請這位來」鈕。沒有人選時只給「先請代課」，並顯示代課提示。
 * 業務判斷全在 AcademyReplacementNoticeModel／AcademyReplacementRound；本元件不決定狀態。
 * 關閉（X 或點背景）一律當「晚點再說」處理，不會把告示吃掉。
 *
 * 子節點命名（由預製體提供；找不到就略過該欄，不報錯）：
 *   Card0..Card2：每張人選卡；卡內 Caption、Age、Specialty、NearOld（Label）、PickButton（Node）
 * 預製體尚未製作前，本元件只提供 render／hide 介面，不會自行出現在畫面上。
 */
import { _decorator, Component, Label, Node } from 'cc';
import type { AcademyReplacementNoticeView as NoticeViewData, NoticeButton, NoticeText } from './AcademyReplacementNoticeModel';

const { ccclass, property } = _decorator;

const CARD_SLOTS = 3;

export type NoticeTranslate = (key: string, fallback: string, params?: Readonly<Record<string, string | number>>) => string;

@ccclass('AcademyReplacementNoticeView')
export class AcademyReplacementNoticeView extends Component {
    @property(Label) titleLabel: Label | null = null;
    @property(Label) hintLabel: Label | null = null;
    @property(Node) substituteButton: Node | null = null;
    @property(Node) deferButton: Node | null = null;
    @property(Node) closeButton: Node | null = null;

    private _press: ((button: NoticeButton) => void) | null = null;
    private _data: NoticeViewData | null = null;
    private _translate: NoticeTranslate | null = null;
    private _bound = false;

    /** 文字翻譯（沒接就用繁中預設文字） */
    public setTranslator(translate: NoticeTranslate | null): void {
        this._translate = translate;
    }

    /** 顯示告示；press 收到被點的按鈕（PICK／SUBSTITUTE／DEFER） */
    public render(view: NoticeViewData, press: (button: NoticeButton) => void): void {
        if (!this._bound) this._bind();
        this._data = view;
        this._press = press;
        this._setLabel(this.titleLabel, view.title);
        this._setLabel(this.hintLabel, view.hint);
        this._setVisible(this.hintLabel?.node ?? null, view.hint !== null);

        for (let i = 0; i < CARD_SLOTS; i++) {
            const slot = this.node.getChildByName(`Card${i}`);
            const card = view.cards[i];
            if (!slot) continue;
            slot.active = card !== undefined;
            if (!card) continue;
            this._setLabel(slot.getChildByName('Caption')?.getComponent(Label) ?? null, card.caption);
            this._setLabel(slot.getChildByName('Age')?.getComponent(Label) ?? null, card.age.text);
            const specialty = slot.getChildByName('Specialty')?.getComponent(Label) ?? null;
            if (specialty) specialty.string = card.specialty ?? '';
            this._setLabel(slot.getChildByName('NearOld')?.getComponent(Label) ?? null, card.nearOldBadge);
            this._setVisible(slot.getChildByName('NearOld'), card.nearOldBadge !== null);
        }

        const hasSubstitute = view.bottomButtons.some((b) => b.action === 'SUBSTITUTE');
        const hasDefer = view.bottomButtons.some((b) => b.action === 'DEFER');
        this._setVisible(this.substituteButton, hasSubstitute);
        this._setVisible(this.deferButton, hasDefer);
        this._setLabelOfButton(this.substituteButton, view.bottomButtons.find((b) => b.action === 'SUBSTITUTE')?.label ?? null);
        this._setLabelOfButton(this.deferButton, view.bottomButtons.find((b) => b.action === 'DEFER')?.label ?? null);

        this.node.active = true;
    }

    /** 收起告示（不發出任何選擇） */
    public hide(): void {
        this._data = null;
        this._press = null;
        this.node.active = false;
    }

    /** 人選卡的「請這位來」鈕（依卡片順序對應 view.cards[i].pickButton） */
    private _onPickSlot(index: number): void {
        const card = this._data?.cards[index];
        if (card) this._forward(card.pickButton);
    }

    private _forward(button: NoticeButton): void {
        this._press?.(button);
    }

    private _bind(): void {
        this._bound = true;
        const onSubstitute = () => { const b = this._data?.bottomButtons.find((x) => x.action === 'SUBSTITUTE'); if (b) this._forward(b); };
        const onDefer = () => { const b = this._data?.bottomButtons.find((x) => x.action === 'DEFER'); if (b) this._forward(b); };
        // 關閉鈕與點背景都當「晚點再說」：不吃掉告示
        this.substituteButton?.on(Node.EventType.TOUCH_END, onSubstitute);
        this.deferButton?.on(Node.EventType.TOUCH_END, onDefer);
        this.closeButton?.on(Node.EventType.TOUCH_END, onDefer);
        for (let i = 0; i < CARD_SLOTS; i++) {
            const pick = this.node.getChildByName(`Card${i}`)?.getChildByName('PickButton');
            pick?.on(Node.EventType.TOUCH_END, () => this._onPickSlot(i));
        }
    }

    private _text(text: NoticeText | null): string {
        if (!text) return '';
        return this._translate ? this._translate(text.key, text.fallback, text.params) : text.fallback;
    }

    private _setLabel(label: Label | null, text: NoticeText | null): void {
        if (!label) return;
        label.string = this._text(text);
    }

    private _setLabelOfButton(button: Node | null, text: NoticeText | null): void {
        const label = button?.getComponentInChildren(Label) ?? null;
        this._setLabel(label, text);
    }

    private _setVisible(node: Node | null, visible: boolean): void {
        if (node) node.active = visible;
    }
}
