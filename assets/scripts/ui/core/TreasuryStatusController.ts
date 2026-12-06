/**
 * TreasuryStatusController — 大廳府庫常駐小條的連線層（PROG-2-10838）。
 *
 * 把 GameSession 的府庫黃金與名冊欠薪，交給 core/economy/PayrollStatusView 算數字，再交給 TreasuryStatusWidget 顯示。
 * 名冊欠薪徽章（SalaryArrearsBadge）掛在府庫條正下方；沒有人欠薪時整顆徽章隱藏。
 * 門檻與發薪參數只讀 JSON（data/payroll-status-ui、data/season-payroll）；讀取失敗就不掛小條，不靜默補值。
 */
import { Node, Widget } from 'cc';
import { buildTreasurySummary, parsePayrollStatusUiParams, rosterArrearsBadgeView, type PayrollStatusUiParams } from '../../core/economy/PayrollStatusView';
import { formatSeasonPayrollNotices, parseSeasonPayrollConfig, type SeasonPayrollConfig, type SeasonPayrollReport } from '../../core/economy/SeasonPayrollRule';
import { services } from '../../core/managers/ServiceLoader';
import { SalaryArrearsBadge } from '../components/SalaryArrearsBadge';
import { TreasuryStatusWidget } from '../components/TreasuryStatusWidget';

/** 欠薪徽章與府庫條同為右上角錨點；徽章放在府庫摘要列（高 34）下方一點。 */
const ARREARS_BADGE_TOP = 48;

export class TreasuryStatusController {
    private widget: TreasuryStatusWidget | null = null;
    private arrearsBadge: SalaryArrearsBadge | null = null;
    private config: SeasonPayrollConfig | null = null;
    private params: PayrollStatusUiParams | null = null;
    private lastPayrollLines: string[] = [];

    constructor(private readonly host: Node) {}

    public async mount(): Promise<void> {
        const config = parseSeasonPayrollConfig(await services().resource.loadJson<unknown>('data/season-payroll.provisional'));
        const params = parsePayrollStatusUiParams(await services().resource.loadJson<unknown>('data/payroll-status-ui.provisional'));
        if (!config || !params) return;
        this.config = config;
        this.params = params;
        this.widget = TreasuryStatusWidget.mount(this.host);
        this.arrearsBadge = this.mountArrearsBadge();
        this.refresh();
    }

    private mountArrearsBadge(): SalaryArrearsBadge {
        const badge = SalaryArrearsBadge.create(this.host);
        const widget = badge.node.getComponent(Widget) ?? badge.node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.top = ARREARS_BADGE_TOP;
        widget.isAlignRight = true;
        widget.right = 8;
        return badge;
    }

    /** 季末發薪後呼叫：保存本季明細行（稅入、發薪、欠薪名單），供展開時顯示。 */
    public setLastReport(report: SeasonPayrollReport | null): void {
        this.lastPayrollLines = report && this.config
            ? formatSeasonPayrollNotices(report, this.config.unpaidLoyaltyPenalty, (key, ...args) => services().i18n.t(key, ...args))
            : [];
        this.refresh();
    }

    public refresh(): void {
        if (!this.widget || !this.config || !this.params) return;
        const session = services().session;
        const view = buildTreasurySummary({
            treasuryGold: session.treasuryGold,
            payees: session.payrollPayees,
            config: this.config,
            params: this.params,
        });
        this.widget.setData(view, this.lastPayrollLines);
        this.arrearsBadge?.setView(rosterArrearsBadgeView(session.payrollPayees, this.config, this.params));
    }
}
