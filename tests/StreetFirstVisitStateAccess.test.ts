/**
 * StreetFirstVisitStateAccess.test.ts — 大街首訪狀態存取收成單一入口（StreetEntry.ts）
 * 鎖住：
 *   ① 讀寫各只有一個入口函式（readStreetFirstVisitState／writeStreetFirstVisitState）；
 *      模組內保存變數只在這兩個函式內出現，其他檔案完全不碰。
 *   ② 首訪流程（帶路→找到→完成）每一步的存檔序列化與基準一字不差（行為零改變）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    buildStreetRoster, openStreetFirstVisit, resetStreetFirstVisitMemory, saveStreetFirstVisit,
} from '../assets/scripts/ui/life/StreetEntry';
import type { RealGeneral } from '../assets/scripts/ui/life/StreetEntry';

const SRC_ROOT = path.join(__dirname, '../assets/scripts');
const ENTRY_FILE = path.join(SRC_ROOT, 'ui/life/StreetEntry.ts');
const STORE_NAME = 'firstVisitStore';
const READ_FN = 'readStreetFirstVisitState';
const WRITE_FN = 'writeStreetFirstVisitState';

function walk(dir: string, out: string[]): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.name.endsWith('.ts')) out.push(full);
    }
    return out;
}

const g = (id: string, name: string, gender = '男', faction = 'shu'): RealGeneral => ({ id, name, gender, faction });

/** 基準：HEAD 07517b2378 時，首訪流程每一步 openStreetFirstVisit().state 的 JSON（開始前、帶路、找齊前一位、找到第 1、2、3 位後完成）。 */
const GOLDEN_FLOW_SNAPSHOTS: string[] = [
    '{"phase":"locked","guideId":null,"targetIds":[],"foundIds":[]}',
    '{"phase":"escort","guideId":"a","targetIds":[],"foundIds":[]}',
    '{"phase":"searching","guideId":"a","targetIds":["b","c","d"],"foundIds":[]}',
    '{"phase":"searching","guideId":"a","targetIds":["b","c","d"],"foundIds":["b"]}',
    '{"phase":"searching","guideId":"a","targetIds":["b","c","d"],"foundIds":["b","c"]}',
    '{"phase":"done","guideId":"a","targetIds":["b","c","d"],"foundIds":["b","c","d"]}',
];

export function createStreetFirstVisitStateAccessSuite(): TestSuite {
    const suite = new TestSuite('StreetFirstVisitStateAccess (大街首訪狀態單一入口)');

    suite.test('① 讀寫各只有一個入口，保存變數只在入口內、其他檔案不碰', () => {
        const entrySrc = fs.readFileSync(ENTRY_FILE, 'utf8');
        assert.isTrue(new RegExp(`export function ${READ_FN}\\b`).test(entrySrc), '應有唯一讀入口 ' + READ_FN);
        assert.isTrue(new RegExp(`export function ${WRITE_FN}\\b`).test(entrySrc), '應有唯一寫入口 ' + WRITE_FN);

        // 其他檔案不得出現保存變數名
        const others = walk(SRC_ROOT, []).filter((f) => path.resolve(f) !== path.resolve(ENTRY_FILE));
        const leaks = others.filter((f) => new RegExp(`\\b${STORE_NAME}\\b`).test(fs.readFileSync(f, 'utf8')));
        assert.equals(0, leaks.length, '其他檔案直接碰首訪保存變數：' + leaks.map((f) => path.relative(SRC_ROOT, f)).join(','));

        // 入口檔內：保存變數只能出現在宣告行，或讀／寫入口函式本體內
        const lines = entrySrc.split(/\r?\n/);
        let current: string | null = null;
        const bad: string[] = [];
        lines.forEach((line, i) => {
            const fn = /^export function (\w+)/.exec(line);
            if (fn) current = fn[1];
            else if (/^}/.test(line)) current = null;
            if (new RegExp(`\\b${STORE_NAME}\\b`).test(line) && !/^let\s+firstVisitStore\b/.test(line)) {
                if (current !== READ_FN && current !== WRITE_FN) bad.push(`${i + 1}(${current ?? '模組層'})`);
            }
        });
        assert.equals(0, bad.length, '保存變數在入口外被使用：' + bad.join(','));
    });

    suite.test('② 首訪流程（帶路→找到→完成）每步存檔序列化與基準一字不差', () => {
        resetStreetFirstVisitMemory();
        const r = buildStreetRoster({
            retainers: [g('a', 'A'), g('b', 'B'), g('c', 'C'), g('d', 'D')],
            visitors: [],
            intimacyOf: (id) => ({ a: 90, b: 70, c: 50, d: 30 } as Record<string, number>)[id] ?? 0,
            maxActors: 24,
            maxVisitors: 4,
        });
        const facts = { firstBattleDone: true, seasonIndex: 1 };
        const snaps: string[] = [];
        const snap = () => snaps.push(JSON.stringify(openStreetFirstVisit().state));

        const v = openStreetFirstVisit();
        snap();
        v.tryStartEscort(facts, r.candidates);
        saveStreetFirstVisit(v);
        snap();
        v.finishEscort(r.candidates);
        saveStreetFirstVisit(v);
        snap();
        for (const id of v.state.targetIds.slice()) {
            v.markFound(id);
            saveStreetFirstVisit(v);
            snap();
        }
        assert.equals(GOLDEN_FLOW_SNAPSHOTS.join('\n'), snaps.join('\n'), '首訪流程存檔序列化與基準不同');
        resetStreetFirstVisitMemory();
    });

    return suite;
}
