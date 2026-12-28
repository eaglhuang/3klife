// @spec-source docs/cross-reference-index.md
/**
 * SeasonReportComposite — 季結戰報彈窗（PROG-2-0963）
 *
 * 版面是共用閱讀頁（spec-1227b 第四節）；列資料由 SeasonReportReading 整理，這裡只開關與接返回。
 *
 * Unity 對照：像一個 Popup Prefab 的 Controller，資料由 Presenter 算好，這裡只 label.text = ... 並綁按鈕。
 */
import { _decorator, Component, UITransform, Widget } from 'cc';
import { bindPopupEscape } from '../core/PopupEscape';
import { ensureTopmostPopupGuard } from './TopmostPopupGuard';
import { services } from '../../core/managers/ServiceLoader';
import { cityTributeFlagged } from '../../core/systems/CityTribute';
import type { CityLargeType } from '../../core/systems/CityContract';
import { mountReadingPage, type ReadingPageHandle } from '../reading/ReadingPage';
import { CITY_TRIBUTE_ACTION, seasonReportReading } from '../reading/SeasonReportReading';
import { openCityTributeTable } from '../city-tribute/CityTributePage';
import type { SeasonReportSection } from '../../core/systems/SeasonReportSections';
import type { QuarterlyBattleReportRow } from '../../core/systems/RetireReviewCopy';

const { ccclass } = _decorator;

export interface SeasonReportOpenPayload {
    /** 季結後的季節字串，例如「第 2 年 春季」；由呼叫端用 seasonText 算好 */
    seasonLabel: string;
    /** 季結 payload 的 quarterlyReports */
    reports: readonly QuarterlyBattleReportRow[];
    /** 本季大廳任務結算的逐筆文字（payload.hallMissionReport.lines）；沒有時不顯示該區塊 */
    hallMissionLines?: readonly string[];
    /** 下一官職會開什麼的預告一行（PROG-2-9151）；沒有時不顯示 */
    rankPreviewLine?: string;
    /** 本季行動／人口與民心／武將心聲區段（SeasonReportSections 組好；沒內容的區段不在陣列內） */
    sections?: readonly SeasonReportSection[];
    /** 結緣名單最多列幾位（首年前幾季精簡，PROG-2-10068）；沒給用預設 */
    bondRowLimit?: number;
    /** 「各城上繳」那一行的原文；點了開各城收益總表（?cityTribute=1 才有） */
    cityTributeLine?: string;
    onRequestClose?: () => void;
}

@ccclass('SeasonReportComposite')
export class SeasonReportComposite extends Component {
    public onRequestClose: (() => void) | null = null;

    private _payload: SeasonReportOpenPayload = { seasonLabel: '', reports: [] };
    private _page: ReadingPageHandle | null = null;
    private _unbindEscape: (() => void) | null = null;

    public async show(payload?: SeasonReportOpenPayload): Promise<void> {
        ensureTopmostPopupGuard(this.node);
        this._payload = payload ?? { seasonLabel: '', reports: [] };
        this.onRequestClose = payload?.onRequestClose ?? null;
        this._fill();
        this.node.active = true;
        this.node.setSiblingIndex(this.node.parent ? this.node.parent.children.length - 1 : 0);
        // Esc 逃生（PROG-2-12495）：開著才關
        this._unbindEscape ??= bindPopupEscape(() => this.node.active, () => this._close());
        this._page?.destroy();
        const i18n = services().i18n;
        const session = services().session;
        this._page = mountReadingPage(this.node, {
            key: 'seasonReport',
            title: () => i18n.tr('ui.season_report.title', '季度戰報'),
            data: () => seasonReportReading(this._payload, {
                back: i18n.tr('ui.kit.back', '返回'), hall: i18n.tr('ui.season_report.hall', '大廳任務'), bond: i18n.tr('ui.season_report.bond', '結緣名單'),
            }, (name) => session.roster.find((g) => g.name === name)?.id, (key, ...args) => i18n.t(key, ...args)),
            onAction: (action) => (action === CITY_TRIBUTE_ACTION ? this._openCityTribute() : this._close()),
        });
    }

    public hide(): void {
        this._page?.destroy();
        this._page = null;
        this.node.active = false;
    }

    protected onDestroy(): void {
        this._unbindEscape?.();
        this._unbindEscape = null;
        this._page?.destroy();
        this._page = null;
    }

    /** 節點撐滿父層，閱讀頁才量得到畫面大小 */
    private _fill(): void {
        const size = this.node.parent?.getComponent(UITransform);
        const own = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        if (size) own.setContentSize(size.width, size.height);
        const widget = this.node.getComponent(Widget) ?? this.node.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;
    }

    /** 季報的各城上繳行：開總表（快照沒有就不動作）；總表蓋在季報上面，關掉回到季報 */
    private _openCityTribute(): void {
        const snapshot = services().session.cityTributeSnapshot;
        const host = this.node.parent;
        if (!snapshot || !host) return;
        const i18n = services().i18n;
        const session = services().session;
        // 全部自動任命只在 ?cityTribute=1 出現；存檔走季報同一個壓存檔入口
        const actions = cityTributeFlagged() ? {
            hold: () => session.holdActionSaves(),
            autoAppoint: () => session.autoAppointOfficersRealm(),
            toast: (message: string) => services().event.emit('SHOW_TOAST', { message, duration: 3 }),
            // 升級：經驗頁只讀、升級走 cityScreen.applyCityUpgrade；存檔同大廳升級的寫法（沒有存檔服務就不存）
            upgrade: {
                view: (cityId: string) => session.cityScreen.cityExpView(cityId),
                apply: (cityId: string, largeType?: CityLargeType) => session.cityScreen.applyCityUpgrade(cityId, largeType),
                save: async () => { if (session.hasSaveService) await session.save(); },
            },
        } : undefined;
        openCityTributeTable(host, snapshot, (key, zhTW, ...args) => i18n.tr(key, zhTW, ...args), actions);
    }

    private _close(): void {
        if (this.onRequestClose) {
            this.onRequestClose();
            return;
        }
        this.hide();
    }
}
