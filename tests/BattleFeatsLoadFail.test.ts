// @spec-source → cloud/D-quality battle-resume-regate-1228b（戰功目標表載入失敗）
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
const { BattleFeatsDirector } = require('../assets/scripts/battle/views/BattleFeatsDirector');

const RAW = (): unknown => JSON.parse(readFileSync('assets/resources/data/battle-feats.json', 'utf8'));

async function withLoader(load: () => Promise<unknown>, run: (swap: (next: () => Promise<unknown>) => void) => Promise<void>): Promise<void> {
    services().initialize();
    const resource = services().resource as any;
    const original = resource.loadJson;
    let current = load;
    resource.loadJson = () => current();
    try { await run((next) => { current = next; }); } finally { resource.loadJson = original; }
}

function setup() {
    const general = { maxHp: 100, currentHp: 100 };
    const ctx = { hud: null, encounterId: 'e', ctrl: { playerGeneralUnitId: 'pg', tutorialBattle: false, state: { getGeneral: () => general, siegeDefender: null, units: new Map() } } };
    const director = new BattleFeatsDirector(ctx as never, {} as never);
    director.refresh = () => undefined;
    const handlers = new Map<string, (data: unknown) => void>();
    director.attach((event: string, handler: (data: unknown) => void) => { handlers.set(event, handler); return () => {}; });
    const die = () => handlers.get(EVENT_NAMES.UnitDied)!({ faction: Faction.Player, unitId: 'pg' });
    const lost = (): boolean => director.tracker.failedNow({ rule: 'winNoGeneralDown', value: 0 });
    return { director, die, lost };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

export function createBattleFeatsLoadFailSuite(): TestSuite {
    const suite = new TestSuite('BattleFeatsLoadFail');

    suite.test('目標表第一次載入失敗：失敗期間的戰功照記，載到後不歸零', () => withLoader(() => Promise.reject(new Error('x')), async (swap) => {
        const { director, die, lost } = setup();
        await director.whenReady(50);
        die();
        await tick();
        assert.isTrue(lost());
        swap(() => Promise.resolve(RAW()));
        await director.whenReady(50);
        assert.isTrue(director.feats.length > 0);
        assert.isTrue(lost(), '晚到的目標表不可清掉已記的戰功');
    }));

    suite.test('目標表一直沒回來：等到上限就放行', () => withLoader(() => new Promise(() => undefined), async () => {
        const { director } = setup();
        const started = Date.now();
        await director.whenReady(30);
        assert.isTrue(Date.now() - started < 2000);
    }));

    suite.test('目標表載不到：結算照常走，不出戰功列也不丟例外', () => withLoader(() => Promise.reject(new Error('x')), async () => {
        const { director } = setup();
        await director.whenReady(30);
        assert.equals(0, director.settle('player-win', false, undefined).length);
    }));

    return suite;
}
