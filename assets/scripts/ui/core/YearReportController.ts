// @spec-source → 見 docs/cross-reference-index.md
/**
 * YearReportController — 年報整頁（PROG-2-1633 自 LobbyScene 拆出；原 UI_YEAR_REPORT，TIME-07）
 *
 * 年末 YearEnded 時由宿主呼叫 open；有別的窗擋著就先排隊，宿主定期呼叫 flush 補開。
 */
import { buildYearReportRows, type YearReport, type YearReportRow } from '../../core/systems/YearReport';

export interface YearReportPageModel {
    title: string;
    rows: Array<{ personId?: string; icon?: YearReportRow['icon']; text: string; value?: number }>;
    calmText: string;
    confirmText: string;
}

export interface YearReportHostLike { node: { active: boolean } }

export interface YearReportDeps<H extends YearReportHostLike> {
    mountHost(): Promise<H>;
    /** i18n.tr：缺翻譯時用 zhTW */
    translate(key: string, zhTW: string, ...args: string[]): string;
    nameOf(generalId: string): string;
    render(host: H, model: YearReportPageModel, onConfirm: () => void): void;
    bringToFront(host: H): void;
    /** 季事件、領獎等窗還開著：先不蓋上去 */
    isBlocked?(): boolean;
}

export class YearReportController<H extends YearReportHostLike> {
    private _host: H | null = null;
    private _pending: YearReport | null = null;

    constructor(private readonly _deps: YearReportDeps<H>) {}

    public get isPending(): boolean {
        return this._pending !== null;
    }

    public async mount(): Promise<void> {
        this._host = await this._deps.mountHost();
    }

    public open(report: YearReport | undefined): void {
        if (!this._host || !report) return;
        this._pending = report;
        this.flush();
    }

    public flush(): void {
        const host = this._host;
        const report = this._pending;
        if (!host || !report || this._deps.isBlocked?.()) return;
        this._pending = null;
        const tr = this._deps.translate;
        host.node.active = true;
        this._deps.render(host, {
            title: tr('ui.year_report.title', '第 {0} 年總結', String(report.year)),
            rows: buildYearReportRows(report, (id) => this._deps.nameOf(id))
                .map((row) => ({ personId: row.personId, icon: row.icon, value: row.value, text: tr(row.key, row.zhTW, ...row.args) })),
            calmText: tr('ui.year_report.calm', '這一年風平浪靜'),
            confirmText: tr('ui.year_report.confirm', '確認'),
        }, () => this.close());
        this._deps.bringToFront(host);
    }

    public close(): void {
        if (this._host) this._host.node.active = false;
    }
}
