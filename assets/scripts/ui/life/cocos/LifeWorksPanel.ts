/**
 * LifeWorksPanel — 生活圈「我的作品」清單面板（Cocos 畫面端）
 *
 * 作品資料來自 services().session.lifeWorks（只讀）；同步狀態來自 services().cloudSave。
 * 排序與列文字的整理在 ui/life/LifeWorksListModel.ts（純邏輯）；這裡只負責節點與按鈕：
 *  - 清單最多列 MAX_ROWS 筆（節點一次建好，重新整理只改文字）；
 *  - 「立即同步」＝ 存檔一次，有同步伺服器時由 CloudSaveSync 送出 delta；單機時只存本機；
 *  - 版面以父節點比例（0～1）定位，文字全走 i18n（t 由外部注入）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { seasonDisplayText } from '../../core/SeasonTexts';
import { buildWorkRows, formatSyncClock } from '../LifeWorksListModel';
import type { WorkListRow } from '../LifeWorksListModel';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const MAX_ROWS = 8;
const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(90, 96, 110, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

interface RowSlot { box: Node; name: Label; meta: Label }

const { ccclass } = _decorator;

@ccclass('LifeWorksPanel')
export class LifeWorksPanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private countLb!: Label;
    private emptyLb!: Label;
    private rows: RowSlot[] = [];
    private syncLb!: Label;

    /** 開啟面板（比照 LifeSkillPracticePanel.open）：覆蓋父節點，關閉時銷毀並回呼 */
    public static open(parent: Node, t: Translate, onClose: () => void): LifeWorksPanel {
        const root = newUiNode('LifeWorksPanel', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeWorksPanel);
        panel.init(t, () => { if (root.isValid) root.destroy(); onClose(); });
        return panel;
    }

    public init(t: Translate, onClose: () => void): void {
        this.t = t;
        this.onClose = onClose;
        this.build();
        this.refresh();
    }

    private place(n: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = n.parent!.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
    }

    private text(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, size: number, color: Color, align: 'center' | 'left' | 'right' = 'center'): Label {
        const box = newUiNode(name, parent);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', size, color, align);
        fitLabel(lb, fw * parent.getComponent(UITransform)!.width, fh * parent.getComponent(UITransform)!.height, 8);
        return lb;
    }

    private button(name: string, fx: number, fy: number, fw: number, fh: number, color: Color, label: string, onTap: () => void): void {
        const btn = makeBox(this.node, name, color);
        this.place(btn, fx, fy, fw, fh);
        const lb = makeLabel(btn, 'Text', 26, C_TEXT);
        fitLabel(lb, fw * this.node.getComponent(UITransform)!.width, fh * this.node.getComponent(UITransform)!.height, 6);
        lb.string = label;
        btn.on(Node.EventType.TOUCH_END, onTap);
    }

    private build(): void {
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        this.place(scrim, 0, 0, 1, 1);
        // 吃掉點擊，避免點到底下的生活圈
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        const panel = makeBox(this.node, 'Panel', C_PANEL);
        this.place(panel, 0.1, 0.04, 0.8, 0.92);

        const title = this.text(this.node, 'Title', 0.12, 0.88, 0.76, 0.06, 36, C_TEXT);
        title.string = this.t('life.works.title');
        this.countLb = this.text(this.node, 'Count', 0.12, 0.83, 0.76, 0.04, 22, C_SUB, 'left');

        for (let i = 0; i < MAX_ROWS; i++) {
            const top = 0.78 - i * 0.07;
            const box = makeBox(this.node, `Row${i}`, C_ROW);
            this.place(box, 0.12, top - 0.06, 0.76, 0.06);
            const name = this.text(box, 'Name', 0, 0, 0.62, 1, 26, C_TEXT, 'left');
            const meta = this.text(box, 'Meta', 0.62, 0, 0.38, 1, 22, C_GOLD, 'right');
            this.rows.push({ box, name, meta });
        }
        this.emptyLb = this.text(this.node, 'Empty', 0.12, 0.5, 0.76, 0.08, 26, C_SUB);
        this.emptyLb.string = this.t('life.works.empty');

        this.syncLb = this.text(this.node, 'SyncStatus', 0.12, 0.15, 0.76, 0.06, 22, C_SUB);
        this.button('SyncNow', 0.12, 0.07, 0.36, 0.07, C_BTN, this.t('life.works.sync'), () => this.onSyncTap());
        this.button('Close', 0.52, 0.07, 0.36, 0.07, C_CLOSE, this.t('life.works.close'), () => this.onClose());
    }

    /** 重新讀作品與同步狀態；每次開啟與同步後呼叫 */
    private refresh(): void {
        const session = services().session;
        const rows: WorkListRow[] = buildWorkRows(session.lifeWorks.allWorks());
        this.countLb.string = this.t('life.works.count', String(rows.length));
        this.emptyLb.node.active = rows.length === 0;
        this.rows.forEach((slot, i) => {
            const row = rows[i];
            slot.box.active = !!row;
            if (!row) return;
            slot.name.string = row.name;
            slot.meta.string = `${this.t(row.qualityKey)}  ${seasonDisplayText(this.t, { currentYear: row.year, currentSeason: row.season })}`;
        });

        const cloud = services().cloudSave;
        const online = !!cloud && cloud.isOnline;
        const clock = formatSyncClock(cloud?.lastSyncedAt ?? null);
        this.syncLb.string = !online
            ? this.t('life.works.sync.offline')
            : clock === null ? this.t('life.works.sync.never') : this.t('life.works.sync.at', clock);
    }

    /** 立即同步：存檔一次；同步結果回來後（約 2 秒）重新讀上次同步時間 */
    private onSyncTap(): void {
        const cloud = services().cloudSave;
        if (!cloud || !cloud.isOnline) {
            this.refresh();
            return;
        }
        this.syncLb.string = this.t('life.works.sync.busy');
        void services().session.save().then(() => this.scheduleOnce(() => this.refresh(), 2));
    }
}
