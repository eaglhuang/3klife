/**
 * LifeMishapSlot.test.ts — 街頭小劇場「每時段最多一則」抽選純函式測試
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { pickSlotMishap, validateMishapHistory } from '../assets/scripts/core/life/LifeMishapSlot';
import type { MishapSlotData } from '../assets/scripts/core/life/LifeMishapSlot';
import { validateMishapData } from '../assets/scripts/core/life/LifeMishapEvents';
import type { MishapEventData } from '../assets/scripts/core/life/LifeMishapEvents';
import { MISHAP_FALLBACK_ZH } from '../assets/scripts/ui/life/cocos/StreetMishapFallbackZh';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const raw = JSON.parse(fs.readFileSync(path.join(RES, 'data', 'life-mishap-events.json'), 'utf8')) as MishapEventData & MishapSlotData;
const data: MishapSlotData = { events: raw.events, history: raw.history };

/** 固定序列的假 rng（循環取值），用來精準控制閘門與分支 */
function seqRng(values: number[]): () => number {
    let i = 0;
    return () => values[i++ % values.length];
}

export function createLifeMishapSlotSuite(): TestSuite {
    const suite = new TestSuite('LifeMishapSlot (街頭小劇場每時段一則)');

    suite.test('資料：life-mishap-events.json 通過結構檢查（含 history）', () => {
        assert.isTrue(validateMishapData(raw).length === 0);
        assert.isTrue(validateMishapHistory(raw.history).length === 0);
        assert.isTrue((raw.history ?? []).length >= 5);
    });

    suite.test('資料：每個 lineKey 都有中文後備', () => {
        const keys = [...raw.events.map((e) => e.lineKey), ...(raw.history ?? []).map((h) => h.lineKey)];
        for (const k of keys) assert.isTrue(typeof MISHAP_FALLBACK_ZH[k] === 'string', `缺後備：${k}`);
    });

    suite.test('同種子同結果（可重現，防 SL 重抽）', () => {
        const present = ['guan_yu', 'liu_bei', 'zhang_fei', 'cao_cao'];
        for (let s = 0; s < 40; s++) {
            const a = pickSlotMishap({ dayKey: '1:0', slotSeq: s, present, data });
            const b = pickSlotMishap({ dayKey: '1:0', slotSeq: s, present: [...present].reverse(), data });
            assert.isTrue(JSON.stringify(a) === JSON.stringify(b), `slot ${s} 結果不一致`);
        }
    });

    suite.test('閘門 chance=0 永不出現；注入 rng 時閘門值 >= chance 不出現', () => {
        for (let s = 0; s < 50; s++) {
            assert.isTrue(pickSlotMishap({ dayKey: 'd', slotSeq: s, present: ['guan_yu', 'liu_bei'], data, slotChance: 0 }) === null);
        }
        assert.isTrue(pickSlotMishap({ dayKey: 'd', slotSeq: 0, present: ['guan_yu', 'liu_bei'], data, slotChance: 0.4, rng: seqRng([0.9]) }) === null);
    });

    suite.test('史實事件只在 actors 全在街上時出現', () => {
        // 只有關羽在街上：history 候選只能是 hist_wen_jiu（actors=[guan_yu]）
        for (let s = 0; s < 60; s++) {
            const hit = pickSlotMishap({ dayKey: 'd', slotSeq: s, present: ['guan_yu'], data, slotChance: 1, historyShare: 1 });
            assert.isTrue(hit !== null && hit.kind === 'history' && hit.eventId === 'hist_wen_jiu_zhan_hua_xiong', `slot ${s} 結果異常`);
        }
        // 劉備＋曹操都在：zhu_jiu 可出；只有劉備時 zhu_jiu 不可出
        for (let s = 0; s < 60; s++) {
            const hit = pickSlotMishap({ dayKey: 'd', slotSeq: s, present: ['liu_bei'], data, slotChance: 1, historyShare: 1 });
            assert.isTrue(hit === null, `slot ${s} 只有劉備時不該出現任何史實（只剩 null）`);
        }
    });

    suite.test('沒有史實候選時退回兩兩日常意外；只有一人且無史實則回 null', () => {
        const hit = pickSlotMishap({ dayKey: 'd', slotSeq: 3, present: ['zhou_yu', 'diao_chan'], data, slotChance: 1, historyShare: 1 });
        assert.isTrue(hit !== null && hit.kind === 'pair');
        assert.isTrue(pickSlotMishap({ dayKey: 'd', slotSeq: 3, present: ['zhou_yu'], data, slotChance: 1, historyShare: 0 }) === null);
    });

    suite.test('泡泡只冒在街上的武將頭上（actorId 必在 present）', () => {
        const present = ['guan_yu', 'liu_bei', 'zhang_fei', 'zhuge_liang'];
        for (let s = 0; s < 200; s++) {
            const hit = pickSlotMishap({ dayKey: 'x', slotSeq: s, present, data, slotChance: 1 });
            if (hit) assert.isTrue(present.includes(hit.actorId), `slot ${s} actor ${hit.actorId} 不在街上`);
        }
    });

    suite.test('空街或空資料回 null；不產生 friendship 之外的副作用（回傳結構不含數值欄）', () => {
        assert.isTrue(pickSlotMishap({ dayKey: 'd', slotSeq: 0, present: [], data, slotChance: 1 }) === null);
        assert.isTrue(pickSlotMishap({ dayKey: 'd', slotSeq: 0, present: ['guan_yu', 'liu_bei'], data: { events: [] }, slotChance: 1 }) === null);
        const hit = pickSlotMishap({ dayKey: 'd', slotSeq: 1, present: ['guan_yu', 'liu_bei'], data, slotChance: 1, rng: seqRng([0.1, 0.1, 0.99]) });
        assert.isTrue(hit !== null && Object.keys(hit).sort().join(',') === 'actorId,eventId,icon,kind,lineKey');
    });

    suite.test('機率粗驗：預設閘門約 40%（1000 時段）', () => {
        const present = ['guan_yu', 'liu_bei', 'zhang_fei'];
        let n = 0;
        for (let s = 0; s < 1000; s++) if (pickSlotMishap({ dayKey: '2026:1', slotSeq: s, present, data })) n++;
        assert.isTrue(n > 300 && n < 500, `命中數 ${n} 不在 300~500`);
    });

    return suite;
}

if (require.main === module) {
    void createLifeMishapSlotSuite().run().then((results) => {
        for (const result of results) process.stdout.write(`${result.passed ? 'PASS' : 'FAIL'} ${result.caseName}${result.error ? ': ' + result.error : ''}\n`);
        if (results.some((result) => !result.passed)) process.exitCode = 1;
    });
}
