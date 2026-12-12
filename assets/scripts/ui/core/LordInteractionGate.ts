// 諸侯來訪面板與其他強制彈窗的排隊閘門（PROG-2-11641）：純邏輯，不碰 cc，可單元測試。
// 問題：來訪面板看不見卻疊在季節事件按鈕上吃掉點擊，新手卡在首年第一戰。
// 規則：季節事件彈窗或內政結果彈窗開著時，來訪面板不顯示、也不擋點擊；彈窗關掉後再顯示。
// 重新顯示由常駐啟用的宿主（LordInteractionHost）每幀呼叫 tick() 負責；不可把排程掛在被隱藏的面板節點上
// （Cocos 會暫停非啟用節點的 schedule，掛在那裡會永遠不再出現）。

/** 開著時來訪面板必須讓位的彈窗節點名稱（大廳 Canvas 底下）。 */
export const LORD_PANEL_YIELD_TO_POPUPS: readonly string[] = [
    'SeasonEventHost',
    'DomesticOutcomeView',
    // PROG-2-11844：季末小報、季報、季報紀事與任務回報疊開著時也要讓位，否則面板蓋住它們的關閉鈕
    'SeasonNewsPopup',
    'SeasonChronicleHost',
    'SeasonReportComposite',
    'HallMissionReportStack',
];

export interface NamedActiveNode {
    readonly name: string;
    readonly active: boolean;
}

/** 任一容器底下有「要讓位的彈窗」正開著，就回 true。 */
export function hasBlockingPopup(containers: ReadonlyArray<ReadonlyArray<NamedActiveNode>>, names: readonly string[] = LORD_PANEL_YIELD_TO_POPUPS): boolean {
    const set = new Set(names);
    return containers.some((children) => children.some((c) => c.active && set.has(c.name)));
}

/**
 * 來訪面板的顯示閘門。
 * - request(true)：流程想顯示面板；request(false)：流程收起。
 * - 實際可見 = 想顯示 且 沒有彈窗擋著。可見狀態改變時呼叫 apply(visible)。
 * - tick()：宿主每幀呼叫，彈窗開關後自動跟上（關掉後重新顯示）。
 */
export class LordInteractionGate {
    private _wanted = false;
    private _visible = false;

    constructor(
        private readonly _isBlocked: () => boolean,
        private readonly _apply: (visible: boolean) => void,
    ) {}

    public get wanted(): boolean {
        return this._wanted;
    }

    public get visible(): boolean {
        return this._visible;
    }

    public request(show: boolean): void {
        this._wanted = show;
        this.tick();
    }

    /** 重新判斷可見狀態；只在狀態改變時呼叫 apply。回傳目前是否可見。 */
    public tick(): boolean {
        const next = this._wanted && !this._isBlocked();
        if (next !== this._visible) {
            this._visible = next;
            this._apply(next);
        }
        return next;
    }
}

/** 面板以畫面中心為原點的範圍（寬高）是否碰到某個按鈕矩形（中心座標＋寬高）。用來保證首年「前往」與「出征」不被蓋住。 */
export function panelOverlapsRect(
    panel: { width: number; height: number },
    rect: { x: number; y: number; width: number; height: number },
): boolean {
    const halfW = panel.width / 2;
    const halfH = panel.height / 2;
    return Math.abs(rect.x) < halfW + rect.width / 2 && Math.abs(rect.y) < halfH + rect.height / 2;
}
