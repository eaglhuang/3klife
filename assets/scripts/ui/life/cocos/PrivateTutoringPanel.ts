// @spec-source → 武將私塾補習班系統規格書 shard-c PS-7（私塾榜／報名面板）；PROG-2-10831
/**
 * PrivateTutoringPanel — 私塾「今日開班」報名面板（Cocos 節點，不寫死螢幕尺寸）
 *
 *  - 左側：今日開班列表（老師、班別、學費、名額），點一下班級即報名；
 *  - 右側：報名結果提示（成功／各種失敗原因）；
 *  - 下方：提示字與「離開」鍵。
 * 版面以畫面中心為原點、寬高 w×h 比例排布（812×375 橫式可放 4 班）。
 * 文字走 i18n key（t 由外部注入）；i18n 缺 key 時退回下方繁中 fallback。
 * 報名判定全在 ui/life/PrivateTutoringBoard.ts（純邏輯）。
 */
import { Color, Label, Node } from 'cc';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';
import type { StudentCandidate } from '../../../core/systems/PrivateTutoringModel';
import type { StudentWallet, TutorBoardData, TutorClassEntry } from '../PrivateTutoringBoard';
import { classTypeKey, failReasonKey, listOpenClasses, tryEnroll } from '../PrivateTutoringBoard';

/** i18n 缺 key 時的繁中 fallback（i18n 檔未接，key 清單見 PR 回報） */
const FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'life.tutor.title': '武將私塾・今日開班',
    'life.tutor.class.general': '一般班',
    'life.tutor.class.toddler': '幼幼班',
    'life.tutor.class.art_specialty': '專長班',
    'life.tutor.tuition': '學費 {0} 銀兩',
    'life.tutor.seats': '{0}/{1} 人',
    'life.tutor.pay_card': '持推薦卡，免學費',
    'life.tutor.hint': '點一下班級即可報名；有推薦卡先用推薦卡',
    'life.tutor.empty': '今天沒有開班。',
    'life.tutor.close': '離開',
    'life.tutor.result_idle': '點選班級，這裡會顯示報名結果。',
    'life.tutor.enroll_ok': '報名成功：{0}老師的{1}，{2}。',
    'life.tutor.paid_silver': '付了 {0} 銀兩',
    'life.tutor.paid_card': '用掉一張推薦卡',
    'life.tutor.already_joined': '這間班你已經報名過了。',
    'life.tutor.fail.full': '這間班已經額滿了。',
    'life.tutor.fail.duplicate': '這位學生已經報過這間班。',
    'life.tutor.fail.notRecruiting': '這間班目前不招生。',
    'life.tutor.fail.ageGate': '幼幼班要滿 5 歲，而且要完成開蒙禮。',
    'life.tutor.fail.noFunds': '銀兩不夠，也沒有推薦卡。',
    'life.tutor.fail.error': '報名沒有成功，請稍後再試。',
};

/** 面板最多同時顯示幾班（超過的班級本期先不列，待分頁） */
const MAX_VISIBLE_ROWS = 4;

export interface PrivateTutoringResult {
    readonly classId: string;
    readonly wallet: StudentWallet;
}

export class PrivateTutoringPanel {
    private readonly _root: Node;
    private readonly _title;
    private readonly _listBack: Node;
    private readonly _listRoot: Node;
    private readonly _result;
    private readonly _hint;
    private readonly _close: Node;
    private readonly _entries: TutorClassEntry[];
    private readonly _joined = new Set<string>();
    private _wallet: StudentWallet;
    private _rowsLayout: { listW: number; rowsH: number } | null = null;

    public constructor(
        parent: Node,
        data: TutorBoardData,
        private readonly _student: StudentCandidate,
        wallet: StudentWallet,
        private readonly _t: Translate,
        private readonly _onClose: () => void,
        private readonly _onEnrolled: (result: PrivateTutoringResult) => void = () => undefined,
    ) {
        this._entries = listOpenClasses(data).slice(0, MAX_VISIBLE_ROWS);
        this._wallet = { ...wallet };
        this._root = newUiNode('PrivateTutoringPanel', parent);
        this._title = makeLabel(this._root, 'Title', 30, new Color(255, 236, 180, 255), 'left');
        this._listBack = makeBox(this._root, 'ListBack', new Color(28, 22, 14, 215));
        this._listRoot = newUiNode('ListRoot', this._listBack);
        this._result = makeLabel(this._root, 'Result', 22, new Color(235, 225, 200, 255), 'left');
        this._hint = makeLabel(this._root, 'Hint', 18, new Color(200, 190, 170, 255), 'left');
        this._close = makeBox(this._root, 'CloseBtn', new Color(96, 60, 30, 240));
        const closeLabel = makeLabel(this._close, 'CloseLabel', 24, new Color(255, 240, 210, 255), 'center');
        closeLabel.string = this.text('life.tutor.close');
        this._close.on(Node.EventType.TOUCH_END, () => this._onClose());
        this._result.string = this.text('life.tutor.result_idle');
        this._hint.string = this.text('life.tutor.hint');
        this._title.string = this.text('life.tutor.title');
        this.render();
    }

    public get node(): Node {
        return this._root;
    }

    /** 版面變動時呼叫（畫面中心為原點，寬高 w×h）：列表在左、結果在右、提示與離開鍵在下 */
    public layout(w: number, h: number): void {
        placeBox(this._title.node, -w * 0.46, h / 2 - h * 0.17, w * 0.6, h * 0.1);
        fitLabel(this._title, w * 0.6, h * 0.1, 4);

        const top = h / 2 - h * 0.2;
        const bottom = -h / 2 + h * 0.14;
        const listW = w * 0.6;
        placeBox(this._listBack, -w * 0.47, bottom, listW, top - bottom);

        const rowsH = top - bottom;
        placeBox(this._listRoot, 0, 0, listW, rowsH);

        const resultW = w * 0.28;
        placeBox(this._result.node, w * 0.12, bottom, resultW, rowsH);
        fitLabel(this._result, resultW, rowsH, 8);

        placeBox(this._hint.node, -w * 0.46, -h / 2 + h * 0.03, w * 0.7, h * 0.08);
        fitLabel(this._hint, w * 0.7, h * 0.08, 4);

        const btnW = w * 0.14;
        placeBox(this._close, w * 0.46 - btnW, -h / 2 + h * 0.03, btnW, h * 0.08);
        const closeLabel = this._close.getChildByName('CloseLabel');
        if (closeLabel) placeBox(closeLabel, 0, 0, btnW, h * 0.08);

        this._rowsLayout = { listW, rowsH };
        this._layoutRows(listW, rowsH);
    }

    /** 把班級列表重畫一次（報名後呼叫，名額與按鈕狀態會更新） */
    public render(): void {
        for (const child of this._listRoot.children.slice()) {
            child.removeFromParent();
            child.destroy();
        }
        if (this._entries.length === 0) {
            const empty = makeLabel(this._listRoot, 'Empty', 24, new Color(235, 225, 200, 255), 'center');
            empty.string = this.text('life.tutor.empty');
            return;
        }
        for (const entry of this._entries) {
            this.buildRow(entry);
        }
        if (this._rowsLayout) this._layoutRows(this._rowsLayout.listW, this._rowsLayout.rowsH);
    }

    /** 測試與呼叫端用：目前錢包 */
    public get wallet(): StudentWallet {
        return this._wallet;
    }

    /** 模擬點選某班級（面板內按鈕與測試共用）；回傳結果文字 */
    public tap(classId: string): string {
        const entry = this._entries.find((e) => e.classId === classId);
        if (!entry) return '';
        if (this._joined.has(classId)) {
            this._result.string = this.text('life.tutor.already_joined');
            return this._result.string;
        }
        const outcome = tryEnroll(entry, this._student, this._wallet);
        if (!outcome.ok) {
            this._result.string = this.text(failReasonKey(outcome.reason));
            return this._result.string;
        }
        const payText =
            outcome.payMethod === 'recommendation_card'
                ? this.text('life.tutor.paid_card')
                : this.text('life.tutor.paid_silver', String(outcome.paidSilver));
        this._joined.add(classId);
        this._wallet = {
            silver: this._wallet.silver - outcome.paidSilver,
            referralCards: this._wallet.referralCards - (outcome.payMethod === 'recommendation_card' ? 1 : 0),
        };
        this._entries.splice(this._entries.indexOf(entry), 1, {
            ...entry,
            enrolledCount: entry.enrolledCount + 1,
        });
        this._result.string = this.text(
            'life.tutor.enroll_ok',
            entry.teacherName,
            this.text(classTypeKey(entry.classType)),
            payText,
        );
        this._onEnrolled({ classId, wallet: this._wallet });
        this.render();
        return this._result.string;
    }

    private buildRow(entry: TutorClassEntry): void {
        const row = makeBox(this._listRoot, `Row_${entry.classId}`, new Color(64, 48, 30, 235));
        row.on(Node.EventType.TOUCH_END, () => {
            this.tap(entry.classId);
        });
        const nameLabel = makeLabel(row, 'Name', 22, new Color(255, 240, 210, 255), 'left');
        nameLabel.string = `${entry.teacherName}・${this.text(classTypeKey(entry.classType))}`;
        const tuitionLabel = makeLabel(row, 'Tuition', 18, new Color(255, 214, 140, 255), 'center');
        tuitionLabel.string = this.text('life.tutor.tuition', String(entry.tuitionSilver));
        const seatsLabel = makeLabel(row, 'Seats', 18, new Color(200, 230, 200, 255), 'right');
        seatsLabel.string = this.text('life.tutor.seats', String(entry.enrolledCount), String(entry.maxStudents));
        if (this._joined.has(entry.classId)) {
            nameLabel.string += ' ✓';
        }
    }

    /** 列表列高依班數平分（上限一班 52px 左右）；每列三欄：名稱、學費、名額 */
    private _layoutRows(listW: number, rowsH: number): void {
        const n = Math.max(1, this._entries.length);
        const gap = rowsH * 0.02;
        const rowH = Math.min(rowsH * 0.2, (rowsH - gap * (n + 1)) / n);
        this._listRoot.children.forEach((row, i) => {
            const y = rowsH - gap - (i + 1) * rowH - i * gap;
            placeBox(row, listW * 0.02, y, listW * 0.96, rowH);
            const nameNode = row.getChildByName('Name');
            const tuitionNode = row.getChildByName('Tuition');
            const seatsNode = row.getChildByName('Seats');
            if (nameNode) { placeBox(nameNode, 10, 0, listW * 0.5, rowH); fitLabel(nameNode.getComponent(Label)!, listW * 0.5, rowH, 4); }
            if (tuitionNode) { placeBox(tuitionNode, listW * 0.5, 0, listW * 0.22, rowH); fitLabel(tuitionNode.getComponent(Label)!, listW * 0.22, rowH, 4); }
            if (seatsNode) { placeBox(seatsNode, listW * 0.72, 0, listW * 0.2, rowH); fitLabel(seatsNode.getComponent(Label)!, listW * 0.2, rowH, 4); }
        });
    }

    private text(key: string, ...args: string[]): string {
        const s = this._t(key, ...args);
        if (s !== key) return s;
        const fb = FALLBACK_ZH_TW[key] ?? key;
        return fb.replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? '');
    }
}
