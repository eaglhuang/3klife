/**
 * LifeShopConsumeTable — 店面消費模板的每一列都要有花費、心情、季上限，且店型是已知的（food／tea）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-shop-consume.json');
const KNOWN_KINDS = ['food', 'tea'];

export function createLifeShopConsumeTableSuite(): TestSuite {
    const suite = new TestSuite('LifeShopConsumeTable（店面消費表）');

    suite.test('每列花費與心情為正、季上限為正整數', () => {
        const shops = (JSON.parse(fs.readFileSync(DATA, 'utf8')) as { shops: Record<string, { silverCost: number; moodDelta: number; perSeasonLimit: number }> }).shops;
        for (const [id, s] of Object.entries(shops)) {
            assert.isTrue(s.silverCost > 0, `${id} silverCost 必須為正`);
            assert.isTrue(s.moodDelta > 0, `${id} moodDelta 必須為正`);
            assert.isTrue(Number.isInteger(s.perSeasonLimit) && s.perSeasonLimit > 0, `${id} perSeasonLimit 必須為正整數`);
        }
    });

    suite.test('店型只能是 food 或 tea，茶館列為 tea', () => {
        const shops = (JSON.parse(fs.readFileSync(DATA, 'utf8')) as { shops: Record<string, { kind?: string }> }).shops;
        for (const [id, s] of Object.entries(shops)) {
            assert.isTrue(KNOWN_KINDS.includes(s.kind ?? ''), `${id} 店型未知：${s.kind}`);
        }
        assert.equals(shops.mkt_teahouse?.kind, 'tea');
        assert.equals(shops.mkt_grocery?.kind, 'food');
    });

    return suite;
}
