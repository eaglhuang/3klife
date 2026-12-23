// @spec-source → docs/academy-instructor-card-spec.md §7 §10；PROG-2-12643
/**
 * InstructorGachaController（依賴 cc）— 教官池新抽卡路徑的接線層。大廳只需建一個、呼叫少數幾個方法：
 *   enabled()  旗標是否開啟（預設關，網址 ?instructorGachaTest=1 才開）
 *   ensure()   載入規則與卡表、建立記憶體版工作階段與抽卡埠（失敗回 false，大廳就走原本路徑）
 *   port       交給轉蛋流程的抽卡埠（旗標關或尚未 ensure 時為 null）
 *   poolView   把卡池頁的保底、價格、機率換成新規則的數字
 * 存檔：不碰。星等、碎片、回執只在記憶體；餘額從玩家現有錢包「讀」一次當起始值（讀取集中在 readInstructorWallet）。
 */
import type { Node } from 'cc';
import { cardsInPool, type InstructorCardsFile } from '../../core/gacha/InstructorCardCatalog';
import type { InstructorGachaRules } from '../../core/gacha/InstructorGachaRules';
import {
    InstructorGachaSession, instructorGachaTestEnabled, parseInstructorTestParams, resultNoticeText,
    type InstructorWalletSource, type ScreenTextOf,
} from '../../core/gacha/InstructorGachaScreen';
import { InstructorPullPort } from '../../core/gacha/InstructorGachaPort';
import { createInstructorGachaUi } from './InstructorGachaWidgets';
import { instructorCostLine, instructorPoolView, type InstructorPoolViewState } from './InstructorGachaPoolView';
import type { GachaApiView } from './GachaApiTexts';

export interface InstructorGachaControllerDeps {
    loadJson: <T>(path: string) => Promise<T | null>;
    /** 玩家現有錢包（教官券 mentorTickets、靈玉 gems）；只讀 */
    getWallet: () => InstructorWalletSource;
    getUiParent: () => Node | null;
    /** 抽完後請大廳重畫卡池頁的數字 */
    refreshPool: () => void;
    textOf: ScreenTextOf;
    /** 教官池在轉蛋流程裡的 poolId */
    poolId: string;
    getSearch: () => string | undefined;
    getStored?: () => string | null;
}

export class InstructorGachaController {
    session: InstructorGachaSession | null = null;
    port: InstructorPullPort | null = null;
    private rules: InstructorGachaRules | null = null;
    private loading: Promise<boolean> | null = null;
    private seq = 0;
    private lastNotice = '';

    constructor(private readonly deps: InstructorGachaControllerDeps) {}

    enabled(): boolean {
        return instructorGachaTestEnabled(this.deps.getSearch(), this.deps.getStored?.() ?? null);
    }

    ensure(): Promise<boolean> {
        if (!this.enabled()) return Promise.resolve(false);
        if (this.session) return Promise.resolve(true);
        this.loading ??= this.build().catch(() => false).finally(() => { this.loading = null; });
        return this.loading;
    }

    private async build(): Promise<boolean> {
        const [rules, cards] = await Promise.all([
            this.deps.loadJson<InstructorGachaRules>('data/instructor-gacha-rules'),
            this.deps.loadJson<InstructorCardsFile>('data/instructor-cards'),
        ]);
        if (!rules || !cards) return false;
        const pool = cardsInPool(rules.pool, cards);
        if (pool.length === 0) return false;
        this.rules = rules;
        const session = new InstructorGachaSession({
            rules, pool, wallet: this.deps.getWallet(), test: parseInstructorTestParams(this.deps.getSearch(), rules), rng: Math.random,
            newRequestId: () => `igr-${Date.now().toString(36)}-${(this.seq++).toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`,
        });
        this.session = session;
        this.port = new InstructorPullPort({
            session, pool, poolId: this.deps.poolId, textOf: this.deps.textOf,
            ui: createInstructorGachaUi(this.deps.getUiParent, this.deps.textOf),
            onDone: (receipt) => { this.lastNotice = resultNoticeText(receipt, this.deps.textOf); this.deps.refreshPool(); },
            costText: (count) => { const s = this.state(); return s ? instructorCostLine(count, s, this.deps.textOf) : ''; },
        });
        return true;
    }

    /** 抽完後結果頁告知列的文字（測試標示＋碎片合計） */
    takeNotice(): string { const n = this.lastNotice; return n; }

    /** 天井狀態（機率說明頁「還差幾抽」讀這裡）；服務未啟用回 null（該行不顯示） */
    pullsSinceTop(): number | null {
        return this.enabled() && this.session ? this.session.pity.pullsSinceTop : null;
    }

    private state(): InstructorPoolViewState | null {
        if (!this.session || !this.rules) return null;
        return { rules: this.rules, pity: this.session.pity, balances: this.session.balances() };
    }

    /** 旗標關或尚未載入時原樣回傳（線上行為不變） */
    poolView(base: GachaApiView, pool: { guarantee: string; eventChip: string }, guaranteeLine: (current: number, max: number) => string, series: string): GachaApiView {
        const state = this.enabled() ? this.state() : null;
        return state ? instructorPoolView(base, pool, state, guaranteeLine, series, this.deps.textOf) : base;
    }
}
