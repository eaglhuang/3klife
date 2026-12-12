/**
 * TribeVarietyData.test.ts — 外族（部族）事件性格係數差異化資料檢查（PROG-2-11801）
 *
 * 驗收：
 * - 外族事件（barbarian 且帶 tribeId）的 personalityCoef 皆為七軸之一、數值在 -1～1。
 * - 各部族以事件係數平均得到的性格向量，主導軸互不相同（南蠻好戰、羌重利、烏桓謹慎、鮮卑重信）。
 * - 各部族向量兩兩 L1 距離 ≥ 0.5，確保有明顯差異。
 * 數值由 PM 授權，由戰場專家設計；本測試只守資料範圍與差異性，不改程式行為。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage', 'world-event-catalog.json');
const AXES = ['aggression', 'ambition', 'greed', 'honor', 'cunning', 'charm', 'caution'];
const MIN_L1_DISTANCE = 0.5;

interface TribalEvent {
    id: string;
    kind: string;
    tribeId?: string;
    personalityCoef: Record<string, number>;
}

function loadTribalEvents(): TribalEvent[] {
    const doc = JSON.parse(fs.readFileSync(DATA, 'utf8')) as { events: TribalEvent[] };
    return doc.events.filter(e => e.kind === 'barbarian' && typeof e.tribeId === 'string');
}

/** 各部族於七軸上的平均係數（未出現的軸視為 0） */
function tribeVectors(events: TribalEvent[]): Record<string, Record<string, number>> {
    const sums: Record<string, Record<string, number>> = {};
    const counts: Record<string, number> = {};
    for (const e of events) {
        const tribe = e.tribeId as string;
        counts[tribe] = (counts[tribe] || 0) + 1;
        sums[tribe] = sums[tribe] || {};
        for (const a of AXES) sums[tribe][a] = (sums[tribe][a] || 0) + (e.personalityCoef[a] || 0);
    }
    const out: Record<string, Record<string, number>> = {};
    for (const tribe of Object.keys(sums)) {
        out[tribe] = {};
        for (const a of AXES) out[tribe][a] = sums[tribe][a] / counts[tribe];
    }
    return out;
}

function dominantAxis(vec: Record<string, number>): string {
    let best = AXES[0];
    for (const a of AXES) if (vec[a] > vec[best]) best = a;
    return best;
}

function l1(a: Record<string, number>, b: Record<string, number>): number {
    return AXES.reduce((sum, ax) => sum + Math.abs(a[ax] - b[ax]), 0);
}

export function createTribeVarietyDataSuite(): TestSuite {
    const suite = new TestSuite('TribeVarietyData (外族事件性格係數差異化 PROG-2-11801)');

    suite.test('外族事件數量足夠，且每部族至少一筆', () => {
        const events = loadTribalEvents();
        assert.isTrue(events.length >= 4, `外族事件僅 ${events.length} 筆`);
        const tribes = Object.keys(tribeVectors(events));
        for (const t of ['NANMAN', 'WUHUAN', 'XIANBEI', 'QIANG', 'SHANYUE', 'XIONGNU']) {
            assert.isTrue(tribes.indexOf(t) >= 0, `缺部族 ${t}`);
        }
    });

    suite.test('山越（SHANYUE）事件：山地偏好、係數量級比照南蠻、四語系有 headline', () => {
        // 依總 PM 12/12 裁決新增；係數比照南蠻（同量級），主導軸改為 cunning 以免與南蠻重複。
        const doc = JSON.parse(fs.readFileSync(DATA, 'utf8')) as { events: (TribalEvent & { preferredTerrain?: string; headlineKey: string; baseWeight: number })[] };
        const shanyue = doc.events.find(e => e.tribeId === 'SHANYUE');
        const nanman = doc.events.find(e => e.tribeId === 'NANMAN');
        assert.isTrue(!!shanyue, '缺山越事件');
        assert.equals(shanyue!.preferredTerrain, 'mountain', '山越地形偏好應為山地');
        assert.equals(shanyue!.baseWeight, nanman!.baseWeight, '山越 baseWeight 應與南蠻相同');
        const mag = (c: Record<string, number>) => Object.values(c).map(v => Math.abs(v)).sort().join(',');
        assert.equals(mag(shanyue!.personalityCoef), mag(nanman!.personalityCoef), '山越係數量級應比照南蠻');
        const i18nFiles = ['zh-TW', 'zh-CN', 'en', 'ja'].map(l => path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${l}.json`));
        for (const f of i18nFiles) {
            const dict = JSON.parse(fs.readFileSync(f, 'utf8')) as Record<string, string>;
            assert.isTrue(typeof dict[shanyue!.headlineKey] === 'string' && dict[shanyue!.headlineKey].length > 0, `${path.basename(f)} 缺 ${shanyue!.headlineKey}`);
        }
    });

    suite.test('外族事件 personalityCoef 軸名合法且數值在 -1～1', () => {
        for (const e of loadTribalEvents()) {
            for (const [axis, coef] of Object.entries(e.personalityCoef)) {
                assert.isTrue(AXES.indexOf(axis) >= 0, `${e.id} 軸名非法：${axis}`);
                assert.isTrue(typeof coef === 'number' && coef >= -1 && coef <= 1, `${e.id}.${axis}=${coef} 超出 -1～1`);
            }
        }
    });

    suite.test('各部族主導軸互不相同（性格有別）', () => {
        const vecs = tribeVectors(loadTribalEvents());
        const dominants = Object.keys(vecs).map(t => `${t}:${dominantAxis(vecs[t])}`);
        const axesOnly = Object.keys(vecs).map(t => dominantAxis(vecs[t]));
        assert.equals(new Set(axesOnly).size, axesOnly.length, `主導軸重複：${dominants.join(', ')}`);
    });

    suite.test('各部族性格向量兩兩 L1 距離 ≥ 0.5（差異明顯）', () => {
        const vecs = tribeVectors(loadTribalEvents());
        const tribes = Object.keys(vecs);
        for (let i = 0; i < tribes.length; i++) {
            for (let j = i + 1; j < tribes.length; j++) {
                const d = l1(vecs[tribes[i]], vecs[tribes[j]]);
                assert.isTrue(d >= MIN_L1_DISTANCE, `${tribes[i]} 與 ${tribes[j]} 差異不足：L1=${d.toFixed(2)}`);
            }
        }
    });

    return suite;
}
