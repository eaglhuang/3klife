import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import type { TeaBrewConfig } from '../assets/scripts/core/systems/life/TeaBrewing';
import { currentWaterTemp, pickTeaLeaf, serveTea, startTea, stopTeaWater } from '../assets/scripts/ui/life/LifeTeaPanelModel';

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life', 'tea-brewing.json'), 'utf8')) as TeaBrewConfig;

export function createLifeTeaPanelModelSuite(): TestSuite {
    const suite = new TestSuite('LifeTeaPanelModel (PROG-2-11908)');
    suite.test('三步走完：好茶葉、適溫、好時機＝好評', () => {
        let s = startTea(cfg, () => 0, false);
        assert.equals('leaf', s.step);
        const leaf = cfg.leaves.find((l) => l.taste === s.wantTaste)!;
        s = pickTeaLeaf(cfg, s, leaf.id, 1000);
        assert.equals('water', s.step);
        // 找到落在適溫的時間點
        let t = 1000;
        while (currentWaterTemp(cfg, s, t) < leaf.idealTemp[0] || currentWaterTemp(cfg, s, t) > leaf.idealTemp[1]) t += 10;
        s = stopTeaWater(cfg, s, t);
        assert.equals('steep', s.step);
        const mid = (leaf.steep.good[0] + leaf.steep.good[1]) / 2;
        s = serveTea(cfg, s, t + mid);
        assert.equals('result', s.step);
        assert.equals('good', s.outcome!.rating);
    });
    suite.test('步驟順序不可跳：未選茶葉不能停水溫，未停水溫不能出茶', () => {
        const s = startTea(cfg, () => 0, true);
        assert.equals('leaf', stopTeaWater(cfg, s, 5).step);
        assert.equals('leaf', serveTea(cfg, s, 5).step);
        assert.equals('leaf', pickTeaLeaf(cfg, s, 'nope', 5).step);
    });
    suite.test('新手第一次全錯也至少普通', () => {
        let s = startTea(cfg, () => 0, true);
        const wrong = cfg.leaves.find((l) => l.taste !== s.wantTaste)!;
        s = pickTeaLeaf(cfg, s, wrong.id, 0);
        s = stopTeaWater(cfg, s, 0);
        s = serveTea(cfg, s, 100000);
        assert.equals('ok', s.outcome!.rating);
    });
    return suite;
}
