/**
 * LifeWorkshopLabor — 工坊打工模板的資料：開關預設關、工坊有規則、技能 id 存在、數值為正、店存在於街上
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');

export function createLifeWorkshopLaborSuite(): TestSuite {
    const suite = new TestSuite('LifeWorkshopLabor（工坊打工規則）');

    suite.test('開關預設關', () => {
        const file = JSON.parse(fs.readFileSync(path.join(DATA, 'life-workshop-labor.json'), 'utf8')) as { enabled: boolean };
        assert.equals(file.enabled, false);
    });

    suite.test('百鍊鐵匠鋪（mkt_smithy）規則數值為正，技能指向 smithing', () => {
        const file = JSON.parse(fs.readFileSync(path.join(DATA, 'life-workshop-labor.json'), 'utf8')) as {
            venues: Record<string, { skillId: string; actionPointCost: number; actionPointsPerSeason: number; goldReward: number; exp: number }>;
        };
        const r = file.venues.mkt_smithy;
        assert.isTrue(!!r, '缺少 mkt_smithy');
        assert.equals(r.skillId, 'smithing');
        assert.isTrue(r.actionPointCost > 0 && r.actionPointsPerSeason >= r.actionPointCost, '行動點設定不合理');
        assert.isTrue(r.goldReward > 0 && r.exp > 0, '金幣與經驗必須為正');
    });

    suite.test('工坊店存在於店面表，技能 id 存在於技能目錄', () => {
        const shops = (JSON.parse(fs.readFileSync(path.join(DATA, 'life-shop-entry.json'), 'utf8')) as { shops: Record<string, unknown> }).shops;
        assert.isTrue(!!shops.mkt_smithy, 'life-shop-entry 缺 mkt_smithy');
        const catalog = fs.readFileSync(path.join(DATA, 'life-skill-catalog.json'), 'utf8');
        assert.isTrue(catalog.includes('"id": "smithing"'), '技能目錄缺 smithing');
    });

    return suite;
}
