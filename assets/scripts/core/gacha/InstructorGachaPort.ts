// @spec-source → docs/academy-instructor-card-spec.md §7 §10；PROG-2-12643
/**
 * InstructorGachaPort — 把 InstructorGachaSession 包成轉蛋流程認得的「抽卡埠」（純邏輯，不依賴 cc）。
 * 轉蛋流程（GachaFlowCoordinator）原本就有「某池改走別的埠」的掛鉤（rewardPull），這裡只實作那個形狀：
 * handles(poolId) 只認教官池；pull 跑確認 → 抽 → 回傳既有結果畫面吃的 LocalGachaResultEntry。
 */
import type { GeneralConfig, GeneralDetailRarityTier } from '../models/GeneralUnit';
import type { LocalGachaResultEntry } from '../services/LocalGachaService';
import type { InstructorCardEntry } from './InstructorCardCatalog';
import type { InstructorPullReceipt } from './InstructorGachaService';
import {
    INSTRUCTOR_GACHA_RESULT_POOL_ID, InstructorPullCancelled, describePulledCard, screenText,
    type InstructorGachaSession, type InstructorGachaUi, type ScreenTextOf,
} from './InstructorGachaScreen';

const TIER: Record<string, GeneralDetailRarityTier> = { SSR: 'legendary', SR: 'epic', R: 'rare' };

/** 一次抽卡回執 → 結果畫面要的資料。id 用卡號（ICARD_*，不會撞武將 id）；名稱帶標記（新／升星／碎片／天井） */
export function receiptToResults(receipt: InstructorPullReceipt, pool: readonly InstructorCardEntry[], textOf?: ScreenTextOf): LocalGachaResultEntry[] {
    const byId = new Map(pool.map((c) => [c.cardId, c]));
    return receipt.cards.map((c, i) => {
        const card = byId.get(c.cardId);
        const tier = TIER[c.rarity] ?? 'rare';
        const mark = describePulledCard(c, textOf);
        const name = `${card?.name ?? c.cardId}（${mark}）`;
        const general = { id: c.cardId, name, rarityTier: tier, description: `${c.rarity} · ${mark}` } as unknown as GeneralConfig;
        return {
            general, rarityTier: tier, drawIndex: i + 1, displayText: `#${i + 1} [${tier}] ${name}`,
            poolId: INSTRUCTOR_GACHA_RESULT_POOL_ID, actionType: 'LOCAL_GACHA_PULL', currencyKey: 'gems',
        } as LocalGachaResultEntry;
    });
}

export interface InstructorPullPortArgs { poolId: string; count: number }

export class InstructorPullPort {
    constructor(
        private readonly deps: {
            session: InstructorGachaSession;
            pool: readonly InstructorCardEntry[];
            ui: InstructorGachaUi;
            /** 教官池的轉蛋流程 poolId（mentor-pool） */
            poolId: string;
            textOf?: ScreenTextOf;
            /** 再抽鈕第二行：下一次會扣什麼 */
            costText?: (count: number) => string;
            /** 抽完（結果畫面出來前）通知：給結果頁告知列用 */
            onDone?: (receipt: InstructorPullReceipt) => void;
        },
    ) {}

    handles(poolId: string): boolean { return poolId === this.deps.poolId; }

    costText(count: number): string { return this.deps.costText?.(count) ?? ''; }

    async pull(args: InstructorPullPortArgs): Promise<{
        results: LocalGachaResultEntry[]; currency: 'gems'; spent: number;
        added: never[]; duplicates: never[]; supportDraws: never[]; converted: never[]; pities: never[];
    }> {
        const r = await this.deps.session.run(args.count, this.deps.ui);
        if (r.status === 'failed') throw new Error(screenText(this.deps.textOf, 'instructor.gacha.result.fail'));
        if (r.status !== 'done') throw new InstructorPullCancelled();
        this.deps.onDone?.(r.receipt);
        return {
            results: receiptToResults(r.receipt, this.deps.pool, this.deps.textOf),
            currency: 'gems', spent: r.receipt.cost.jadeUsed, added: [], duplicates: [], supportDraws: [], converted: [], pities: [],
        };
    }
}
