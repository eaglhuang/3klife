// @spec-source → Q版武將作息表與喜好查看規格書（QSCHED-01）；市井大街 Q 頭走路目標
/**
 * LifeScheduleModel — 市井大街的「時段 → 去哪」純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 規則：
 *  1. 時段（1～7）→ 時段區（morning／noon／evening／night）；
 *  2. 時段區的錨點場景權重固定為 1（規格：早上市場、中午茶館、晚上回家）；
 *  3. 候選場景依武將的 affinityScene（life-profile.json）加權：權重 = 分數／100 × affinityK，沒分數就不會被選；
 *  4. 抽籤用 武將＋季＋時段 當種子，同一時段同一人結果固定，不會每次重抽。
 */
import { createLifeRngFor } from '../../core/life/LifeClock';
import type { LifeRng } from '../../core/life/LifeClock';

/** 時段區（與 life-schedule-config.json 的 buckets 陣列一致；id、nameKey 等其他欄位此處不用） */
export interface LifeScheduleBucket {
    id: string;
    slots: number[];
    anchor: string;
    candidates: string[];
}

export interface LifeScheduleFile {
    schema: string;
    affinityK: number;
    buckets: LifeScheduleBucket[];
}

function bucketById(file: LifeScheduleFile, bucketId: string): LifeScheduleBucket | undefined {
    return file.buckets.find((b) => b.id === bucketId);
}

export interface ScheduleWeight { scene: string; weight: number }

/** 時段（1～7）→ 時段區 id；沒有對應的時段回傳 null。 */
export function bucketOfSlot(file: LifeScheduleFile, slot: number): string | null {
    for (const b of file.buckets) {
        if (b.slots.indexOf(slot) >= 0) return b.id;
    }
    return null;
}

/** 時段區內所有可去的場景與權重（錨點在最前；權重 0 的候選不列出）。 */
export function scheduleWeights(
    file: LifeScheduleFile,
    bucketId: string,
    affinityScene: Readonly<Record<string, number>>,
): ScheduleWeight[] {
    const b = bucketById(file, bucketId);
    if (!b) return [];
    const out: ScheduleWeight[] = [{ scene: b.anchor, weight: 1 }];
    for (const c of b.candidates) {
        if (c === b.anchor) continue;
        const score = Math.max(0, affinityScene[c] ?? 0);
        const w = (score / 100) * file.affinityK;
        if (w > 0) out.push({ scene: c, weight: w });
    }
    return out;
}

/** 依權重抽一個場景；rng 回傳 [0,1)。 */
export function pickWeighted(weights: readonly ScheduleWeight[], rng: LifeRng): string | null {
    let total = 0;
    for (const w of weights) total += w.weight;
    if (total <= 0) return null;
    let r = rng() * total;
    for (const w of weights) {
        r -= w.weight;
        if (r < 0) return w.scene;
    }
    return weights[weights.length - 1].scene;
}

export interface ScheduledSceneInput {
    generalId: string;
    quarter: number;
    slotSeq: number;
    slot: number;
    affinityScene: Readonly<Record<string, number>>;
}

/** 某武將在某時段該去的場景；時段不在作息表內回傳 null（畫面端保持原行為）。 */
export function scheduledSceneFor(file: LifeScheduleFile, input: ScheduledSceneInput): string | null {
    const bucketId = bucketOfSlot(file, input.slot);
    if (!bucketId) return null;
    const weights = scheduleWeights(file, bucketId, input.affinityScene);
    const rng = createLifeRngFor(input.generalId, input.quarter, input.slotSeq, 'schedule');
    return pickWeighted(weights, rng);
}
