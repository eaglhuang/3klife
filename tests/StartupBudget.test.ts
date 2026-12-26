/** 大廳啟動必載量上限（靜態檢查；清單 tools_node/startup-budget.json） */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const budgetTool = require('../tools_node/check-startup-budget.js');

const LOBBY = `
class L {
    async start() {
        const mounts: Array<() => Promise<void>> = [
            () => this._a(),
            async () => { await this._b(); },
            ...(x ? [] : [() => this._c()]),
        ];
        await loadJson<unknown>('data/extra', {});
        this._ready = true;
    }
}`;

export function createStartupBudgetSuite(): TestSuite {
    const suite = new TestSuite('StartupBudget（大廳啟動必載量）');

    suite.test('目前的專案在上限內', () => {
        assert.equals('', budgetTool.checkRepo().problems.join('、'));
    });

    suite.test('超過大小、檔數、面板數，讀了清單外的 json，清單對不到檔：都會列出來', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-'));
        try {
            fs.mkdirSync(path.join(dir, 'data', 'm', 'a'), { recursive: true });
            fs.writeFileSync(path.join(dir, 'data', 'm', 'a', '1.json'), '12345');
            fs.writeFileSync(path.join(dir, 'data', 'm', '2.json'), '12345');
            const over = budgetTool.check({ files: ['data/m/**/*.json', 'data/gone.json'], limitBytes: 9, limitFiles: 1, limitBlockingMounts: 2 }, dir, LOBBY);
            assert.equals(10, over.bytes);
            assert.equals(2, over.files);
            assert.equals(3, over.mounts);
            assert.equals(5, over.problems.length, over.problems.join('、'));
            const ok = budgetTool.check({ files: ['data/m/**/*.json', 'data/extra.json'], limitBytes: 100, limitFiles: 5, limitBlockingMounts: 3 }, (fs.writeFileSync(path.join(dir, 'data', 'extra.json'), '{}'), dir), LOBBY);
            assert.equals('', ok.problems.join('、'));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    suite.test('萬用字元寫在檔名中間也對得到', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-glob-'));
        try {
            fs.mkdirSync(path.join(dir, 'data'));
            for (const f of ['mission-a.json', 'mission-b.json', 'other.json']) fs.writeFileSync(path.join(dir, 'data', f), '{}');
            assert.equals('data/mission-a.json,data/mission-b.json', budgetTool.expand('data/mission-*.json', dir).sort().join());
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    suite.test('skin 裡引用的圖會算進去；沒有檔案的路徑與非圖片欄位略過', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-skin-'));
        try {
            fs.mkdirSync(path.join(dir, 'sprites'));
            fs.writeFileSync(path.join(dir, 'sprites', 'a.png'), '1');
            fs.writeFileSync(path.join(dir, 'sprites', 'b.jpg'), '1');
            const skin = { slots: { x: { path: 'sprites/a' }, y: { normal: 'sprites/b/spriteFrame', pressed: 'sprites/none' }, z: { font: 'sprites/a' } } };
            assert.equals('sprites/a.png,sprites/b.jpg', budgetTool.skinImages(skin, dir).join());
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    return suite;
}
