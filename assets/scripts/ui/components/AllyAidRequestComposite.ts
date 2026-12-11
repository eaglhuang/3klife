/**
 * AllyAidRequestComposite — 盟軍求援面板（出征編制視窗右上的邀請入口內容）
 *
 * 功能：列出盟友（可求援／冷卻中／不可用）、點選勾選（可多選，先答應者來）、顯示答應機率、
 * 送出求援後顯示結果。冷卻與兵力只在戰鬥真正開始時寫入（commitAidStart），面板本身不改存檔。
 * 規格：doc_spec_1596 §4.3、§5.1、§5.5、§14.6-D；文字全走 services().i18n，畫面不出現「AI」「系統」。
 * 版面：列寬取父節點寬的比例、列高取父節點高的比例，不寫死像素（保留直式與手機橫式彈性）。
 * 本元件尚未接入 LobbyScene（被戰場鎖住），只提供 configure／refresh；接線由後續卡處理。
 */
import { _decorator, Color, Component, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import tuningJson from '../../../resources/data/world-stage/ally-aid-tuning.json';
import { loadAllyAidFlowTuning, type AllyTallyInfo } from '../../core/systems/diplomacy/AllyAidFlow';
import {
    allyAidReasonTextKey,
    buildAllyAidRequestRows,
    sendAllyAidRequest,
    type AllyAidRequestAlly,
    type AllyAidRequestContext,
    type AllyAidRequestRow,
    type AllyAidSendOutcome,
} from '../../core/systems/diplomacy/AllyAidRequestPanel';
import type { AidAcceptBonuses, AllyAidTuning } from '../../core/systems/AllyAidDecision';

const { ccclass } = _decorator;

const COLOR_READY = new Color(255, 236, 170, 255);
const COLOR_COOLING = new Color(170, 170, 185, 255);
const COLOR_UNAVAILABLE = new Color(120, 120, 130, 255);
const COLOR_SELECTED_BG = new Color(90, 70, 30, 230);
const COLOR_IDLE_BG = new Color(30, 30, 40, 220);
const COLOR_TEXT = new Color(245, 240, 225, 255);
const COLOR_SEND_ON = new Color(200, 150, 60, 255);
const COLOR_SEND_OFF = new Color(80, 80, 90, 255);

export interface AllyAidRequestConfig {
    readonly battleId: string;
    readonly allies: readonly AllyAidRequestAlly[];
    readonly season: number;
    readonly cooldowns: AllyAidRequestContext['cooldowns'];
    readonly bonusesOf?: (nationId: string) => AidAcceptBonuses | undefined;
    readonly tallyOf?: (generalId: string) => AllyTallyInfo | undefined;
    readonly troopAptitudeOf?: (generalId: string) => Readonly<Record<string, string>> | undefined;
    /** 送出後回呼（UI 外的世界層可據此記錄邀請；本元件不寫存檔）。 */
    readonly onSend?: (outcome: AllyAidSendOutcome) => void;
}

const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);

@ccclass('AllyAidRequestComposite')
export class AllyAidRequestComposite extends Component {
    private _cfg: AllyAidRequestConfig | null = null;
    private _rows: AllyAidRequestRow[] = [];
    private _selected = new Set<string>();
    private _listRoot: Node | null = null;
    private _resultLabel: Label | null = null;
    private _sendNode: Node | null = null;
    private _sendBg: Graphics | null = null;
    private _lastOutcome: AllyAidSendOutcome | null = null;

    /** 設定面板資料並重建畫面。 */
    configure(cfg: AllyAidRequestConfig): void {
        this._cfg = cfg;
        this._selected.clear();
        this._lastOutcome = null;
        this._ensureLayout();
        this.refresh();
    }

    /** 依目前資料重畫列與送出鈕（冷卻、機率會隨 configure 的資料變動）。 */
    refresh(): void {
        if (!this._cfg || !this._listRoot) return;
        const ctx = this._context();
        this._rows = buildAllyAidRequestRows(this._cfg.allies, ctx);
        this._listRoot.removeAllChildren();
        if (this._rows.length === 0) {
            this._setResult(t('worldstage.allyaid.panel.empty'));
            this._updateSendButton();
            return;
        }
        const size = this.node.getComponent(UITransform)?.contentSize;
        const width = (size?.width ?? 600) * 0.92;
        const rowH = Math.max(48, (size?.height ?? 400) * 0.1);
        this._rows.forEach((row, i) => this._listRoot!.addChild(this._buildRow(row, i, width, rowH)));
        this._setResult(this._lastOutcome ? this._resultTextOf(this._lastOutcome) : t('worldstage.allyaid.panel.hint'));
        this._updateSendButton();
    }

    /** 送出目前勾選的盟友；沒有勾選時不動作。 */
    sendSelected(): AllyAidSendOutcome | null {
        if (!this._cfg || this._selected.size === 0) return null;
        const allies = this._cfg.allies.filter((a) => this._selected.has(a.nationId));
        const outcome = sendAllyAidRequest({
            battleId: this._cfg.battleId,
            allies,
            ctx: this._context(),
            tallyOf: this._cfg.tallyOf,
            troopAptitudeOf: this._cfg.troopAptitudeOf,
        });
        this._lastOutcome = outcome;
        this._selected.clear();
        this._cfg.onSend?.(outcome);
        this.refresh();
        return outcome;
    }

    /** 目前的列資料（測試與外部檢視用）。 */
    get rows(): readonly AllyAidRequestRow[] {
        return this._rows;
    }

    private _context(): AllyAidRequestContext {
        const cfg = this._cfg!;
        return {
            season: cfg.season,
            cooldowns: cfg.cooldowns,
            aidTuning: tuningJson as AllyAidTuning,
            flowTuning: loadAllyAidFlowTuning(),
            bonusesOf: cfg.bonusesOf,
        };
    }

    private _ensureLayout(): void {
        if (this._listRoot) return;
        this._listRoot = new Node('AllyAidList');
        this.node.addChild(this._listRoot);
        this._listRoot.addComponent(UITransform);

        this._resultLabel = this._makeLabel('AllyAidResult', 22, COLOR_TEXT);
        this._resultLabel.node.setPosition(0, 0, 0);
        this.node.addChild(this._resultLabel.node);

        this._sendNode = new Node('AllyAidSend');
        this.node.addChild(this._sendNode);
        this._sendBg = this._sendNode.addComponent(Graphics);
        const sendTransform = this._sendNode.addComponent(UITransform);
        sendTransform.setContentSize(220, 56);
        const sendLabel = this._makeLabel('SendLabel', 26, COLOR_TEXT);
        sendLabel.string = t('worldstage.allyaid.panel.send');
        this._sendNode.addChild(sendLabel.node);
        this._sendNode.on(Node.EventType.TOUCH_END, () => this.sendSelected());
    }

    private _buildRow(row: AllyAidRequestRow, index: number, width: number, rowH: number): Node {
        const node = new Node(`AllyAidRow_${row.nationId}`);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, rowH - 6);
        const bg = node.addComponent(Graphics);
        const selected = this._selected.has(row.nationId);
        bg.fillColor = selected ? COLOR_SELECTED_BG : COLOR_IDLE_BG;
        bg.roundRect(-width / 2, -(rowH - 6) / 2, width, rowH - 6, 10);
        bg.fill();
        node.setPosition(0, -index * rowH, 0);

        const nameLabel = this._makeLabel('Name', 24, COLOR_TEXT);
        nameLabel.string = row.name;
        nameLabel.node.setPosition(-width / 2 + 16, 8, 0);
        node.addChild(nameLabel.node);

        const statusLabel = this._makeLabel('Status', 20, this._colorOf(row.status));
        statusLabel.string = this._statusText(row);
        statusLabel.node.setPosition(-width / 2 + 16, -12, 0);
        node.addChild(statusLabel.node);

        if (row.chancePct !== null) {
            const chance = this._makeLabel('Chance', 22, COLOR_READY);
            chance.string = t('worldstage.allyaid.panel.chance', String(row.chancePct));
            chance.node.setPosition(width / 2 - 110, 0, 0);
            node.addChild(chance.node);
        }

        if (row.status === 'ready') {
            node.on(Node.EventType.TOUCH_END, () => {
                if (this._selected.has(row.nationId)) this._selected.delete(row.nationId);
                else this._selected.add(row.nationId);
                this.refresh();
            });
        }
        return node;
    }

    private _statusText(row: AllyAidRequestRow): string {
        if (row.status === 'ready') return this._selected.has(row.nationId) ? t('worldstage.allyaid.panel.selected') : t('worldstage.allyaid.panel.status.ready');
        if (row.status === 'cooling') return t('worldstage.allyaid.panel.status.cooling', String(row.seasonsLeft));
        return t(allyAidReasonTextKey(row.blockKey ?? 'just_not_now'));
    }

    private _colorOf(status: AllyAidRequestRow['status']): Color {
        if (status === 'ready') return COLOR_READY;
        if (status === 'cooling') return COLOR_COOLING;
        return COLOR_UNAVAILABLE;
    }

    private _resultTextOf(outcome: AllyAidSendOutcome): string {
        if (outcome.winner) {
            const name = this._cfg?.allies.find((a) => a.nationId === outcome.winner!.nationId)?.name ?? outcome.winner.nationId;
            return t('worldstage.allyaid.panel.result.accepted', name);
        }
        if (outcome.invites.some((i) => i.state === 'refused')) return t('worldstage.allyaid.panel.result.none');
        return t('worldstage.allyaid.panel.hint');
    }

    private _setResult(text: string): void {
        if (this._resultLabel) this._resultLabel.string = text;
    }

    private _updateSendButton(): void {
        if (!this._sendBg) return;
        const enabled = this._selected.size > 0;
        this._sendBg.clear();
        this._sendBg.fillColor = enabled ? COLOR_SEND_ON : COLOR_SEND_OFF;
        this._sendBg.roundRect(-110, -28, 220, 56, 12);
        this._sendBg.fill();
    }

    private _makeLabel(name: string, fontSize: number, color: Color): Label {
        const node = new Node(name);
        node.addComponent(UITransform);
        const label = node.addComponent(Label);
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 4;
        label.color = color;
        return label;
    }
}
