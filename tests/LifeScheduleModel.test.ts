/**
 * LifeScheduleModel.test.ts — 市井大街作息（時段 → 去哪）的純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    bucketOfSlot, pickWeighted, scheduleWeights, scheduledSceneFor,
} from '../assets/scripts/ui/life/LifeScheduleModel';
import type { LifeScheduleFile } from '../assets/scripts/ui/life/LifeScheduleModel';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
const sched = read('life-schedule-config.json') as LifeScheduleFile;
const bucket = (id: string) => sched.buckets.find((b) => b.id === id)!;
const street = read('life-proto-street.json') as { venues: string[] };
const profiles = read('life-profile.json') as { generals: Record<string, { affinityScene?: Record<string, number> }> };

export function createLifeScheduleModelSuite(): TestSuite {
    const suite = new TestSuite('LifeScheduleModel (QSCHED-01 市井作息)');

    suite.test('資料：七個時段都恰好落在一個時段區', () => {
        for (let slot = 1; slot <= 7; slot++) {
            assert.isTrue(bucketOfSlot(sched, slot) !== null, `時段 ${slot} 沒有時段區`);
        }
        assert.isTrue(bucketOfSlot(sched, 8) === null);
    });

    suite.test('資料：錨點與候選都是市井大街場景（或 home_general 回家）', () => {
        const ok = new Set([...street.venues, 'home_general']);
        for (const b of sched.buckets) {
            const id = b.id;
            assert.isTrue(ok.has(b.anchor), `${id} 錨點 ${b.anchor} 不在街上`);
            for (const c of b.candidates) assert.isTrue(ok.has(c), `${id} 候選 ${c} 不在街上`);
        }
    });

    suite.test('時段區：早上市場、中午茶館、晚上回家（規格指定錨點）', () => {
        assert.equals(bucketOfSlot(sched, 1), 'morning');
        assert.equals(bucketOfSlot(sched, 2), 'morning');
        assert.equals(bucketOfSlot(sched, 3), 'noon');
        assert.equals(bucketOfSlot(sched, 4), 'noon');
        assert.equals(bucketOfSlot(sched, 5), 'evening');
        assert.equals(bucket('morning').anchor, 'mkt_grocery');
        assert.equals(bucket('noon').anchor, 'mkt_teahouse');
        assert.equals(bucket('evening').anchor, 'home_general');
    });

    suite.test('權重：錨點權重 1；沒有喜好分數的候選不列出；有分數的按比例', () => {
        const w = scheduleWeights(sched, 'noon', { mkt_tavern: 100, mkt_street: 40 });
        assert.equals(w[0].scene, 'mkt_teahouse');
        assert.equals(w[0].weight, 1);
        const tavern = w.find((x) => x.scene === 'mkt_tavern');
        const street2 = w.find((x) => x.scene === 'mkt_street');
        const book = w.find((x) => x.scene === 'mkt_bookshop');
        assert.isTrue(!!tavern && Math.abs(tavern.weight - 0.5) < 1e-9);
        assert.isTrue(!!street2 && Math.abs(street2.weight - 0.2) < 1e-9);
        assert.isTrue(!book, '沒有分數的 mkt_bookshop 不該被列入');
    });

    suite.test('pickWeighted：依 rng 落在對應區段', () => {
        const ws = [{ scene: 'a', weight: 1 }, { scene: 'b', weight: 3 }];
        assert.equals(pickWeighted(ws, () => 0), 'a');
        assert.equals(pickWeighted(ws, () => 0.3), 'b');
        assert.equals(pickWeighted(ws, () => 0.99), 'b');
        assert.equals(pickWeighted([{ scene: 'x', weight: 0 }], () => 0.5), null);
    });

    suite.test('無喜好的武將：早上一定去市場（抽籤不會飄到別處）', () => {
        for (let seq = 0; seq < 70; seq += 7) {
            const s = scheduledSceneFor(sched, { generalId: 'nobody', quarter: 1, slotSeq: seq, slot: 1, affinityScene: {} });
            assert.equals(s, 'mkt_grocery');
        }
    });

    suite.test('同一武將同一時段結果固定（確定性）', () => {
        const aff = profiles.generals.zhang_fei.affinityScene ?? {};
        const a = scheduledSceneFor(sched, { generalId: 'zhang_fei', quarter: 2, slotSeq: 12, slot: 5, affinityScene: aff });
        const b = scheduledSceneFor(sched, { generalId: 'zhang_fei', quarter: 2, slotSeq: 12, slot: 5, affinityScene: aff });
        assert.equals(a, b);
    });

    suite.test('喜好調整：張飛（酒館 100 分）中午會去酒館，且結果都在候選內', () => {
        const aff = profiles.generals.zhang_fei.affinityScene ?? {};
        const allowed = new Set([bucket('noon').anchor, ...bucket('noon').candidates]);
        let tavern = 0;
        let total = 0;
        for (let q = 1; q <= 20; q++) {
            for (let seq = 0; seq < 7 * 6; seq++) {
                if (seq % 7 !== 2 && seq % 7 !== 3) continue; // 只看中午（3、4 時段）
                const s = scheduledSceneFor(sched, { generalId: 'zhang_fei', quarter: q, slotSeq: seq, slot: (seq % 7) + 1, affinityScene: aff });
                assert.isTrue(!!s && allowed.has(s), `結果 ${s} 不在中午候選內`);
                total++;
                if (s === 'mkt_tavern') tavern++;
            }
        }
        assert.isTrue(total > 0);
        assert.isTrue(tavern > 0, '張飛中午應該偶爾去酒館');
        assert.isTrue(tavern < total, '錨點茶館仍應佔多數（權重 1 對 0.5）');
    });

    suite.test('時段不在作息表內：回傳 null（畫面端保持原行為）', () => {
        const s = scheduledSceneFor({ ...sched, buckets: [{ id: 'only', slots: [1], anchor: 'mkt_grocery', candidates: [] }] }, {
            generalId: 'x', quarter: 1, slotSeq: 3, slot: 4, affinityScene: {},
        });
        assert.isTrue(s === null);
    });

    return suite;
}
