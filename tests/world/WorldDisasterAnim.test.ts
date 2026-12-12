/**
 * WorldDisasterAnim 資料測試：災害與豐收動畫對照（PROG-2-12207）
 * 1. world-disaster-anim.json 的事件 id 都在 world-event-catalog.json，種類都有參數
 * 2. 新事件 disaster_plague、harvest_bumper 在目錄，標題走 i18n 申請檔都有
 * 3. 字章 i18n 鍵都在 i18n-requests/PROG-2-12207.json
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'assets', 'resources', 'data');

function load<T>(p: string): T {
    return JSON.parse(fs.readFileSync(p, 'utf8')) as T;
}

export function createWorldDisasterAnimSuite(): TestSuite {
    const suite = new TestSuite('WorldDisasterAnim (災害與豐收動畫 PROG-2-12207)');
    const anim = load<{
        events: Record<string, string>;
        kinds: Record<string, { durationSec: number; radius: number; particles: number; stampKey: string }>;
        budget: { areaConcurrent: number };
    }>(path.join(DATA, 'world-disaster-anim.json'));
    const catalog = load<{ events: { id: string; kind: string; headlineKey: string }[] }>(path.join(DATA, 'world-stage', 'world-event-catalog.json'));
    const req = load<{ requests: { key: string; zhTW: string }[] }>(path.join(ROOT, 'i18n-requests', 'PROG-2-12207.json'));

    suite.test('事件 id 都在目錄，種類都有參數且五種齊全', () => {
        const ids = new Set(catalog.events.map((e) => e.id));
        for (const [eventId, kind] of Object.entries(anim.events)) {
            assert.isTrue(ids.has(eventId));
            assert.isTrue(anim.kinds[kind] !== undefined);
        }
        for (const k of ['locust', 'flood', 'drought', 'plague', 'harvest']) {
            assert.isTrue(Object.values(anim.events).includes(k));
            const p = anim.kinds[k];
            assert.isTrue(p.durationSec >= 1.2 && p.radius > 0 && p.radius < 0.3 && p.particles >= 0 && p.particles <= 20);
        }
        assert.isTrue(anim.budget.areaConcurrent >= 1);
    });

    suite.test('新事件 disaster_plague、harvest_bumper 在目錄與四語系字串', () => {
        for (const id of ['disaster_plague', 'harvest_bumper']) {
            const ev = catalog.events.find((e) => e.id === id);
            assert.isTrue(ev !== undefined);
            assert.isTrue(req.requests.some((r) => r.key === ev!.headlineKey));
        }
        const plague = req.requests.find((r) => r.key === 'world.event.disaster_plague.headline');
        assert.isTrue(plague !== undefined && !/死|傷|亡|血/.test(plague.zhTW));
    });

    suite.test('字章 i18n 鍵都有申請', () => {
        const keys = new Set(req.requests.map((r) => r.key));
        for (const p of Object.values(anim.kinds)) assert.isTrue(keys.has(p.stampKey));
    });

    return suite;
}
