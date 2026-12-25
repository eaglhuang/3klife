/**
 * IntelWarSession.test.ts — 情報戰接線模組（雲端 B 線）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { BattleTactic, TerrainType, TroopType, Weather } from '../assets/scripts/shared/CommonEnums';
import {
    NEWBIE_CAUTIOUS_BELOW, NEWBIE_OFF_BELOW, SEEN_STRATEGIST_SEASONS,
    answerPreparedIntelWar, createMemorySeenStrategistStore, intelWarOffReason, intelWarSeedOf, prepareIntelWar, recordSeenStrategist,
    type IntelWarReady, type IntelWarSessionRequest, type SeenStrategistStore,
} from '../assets/scripts/core/systems/intel/IntelWarSession';

const FOE = 'foe-general';
const json = (v: unknown): string => JSON.stringify(v);

function request(over: Partial<IntelWarSessionRequest> = {}): IntelWarSessionRequest {
    return {
        season: 10, encounterId: 'e1', enemyGeneralId: FOE, tutorial: false, clearedBefore: 6,
        world: { base: 73, median: 70 },
        field: {
            weather: Weather.Clear, terrain: { [TerrainType.Plain]: 40 }, attacker: 'ally',
            troops: { ally: { [TroopType.Pikeman]: 2 }, foe: { [TroopType.Pikeman]: 2 } },
        },
        player: { commanderInt: 60, intel: 60 }, enemy: { commanderInt: 75, intel: 60 },
        playerResponse: 'auto', enemyStyleId: 'steady', ...over,
    };
}
function ready(over: Partial<IntelWarSessionRequest> = {}, store: SeenStrategistStore = createMemorySeenStrategistStore()): IntelWarReady {
    const got = prepareIntelWar(request(over), store);
    if (got.status !== 'ready') throw new Error(`應該要開情報戰：${got.reason}`);
    return got;
}
const seeing = (strategistInt: number | null, season = 10): SeenStrategistStore => createMemorySeenStrategistStore({ [FOE]: { strategistInt, season } });

function sourceFiles(dir: string, out: string[] = []): string[] {
    for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
        else if (name.endsWith('.ts')) out.push(full);
    }
    return out;
}

export function createIntelWarSessionSuite(): TestSuite {
    const suite = new TestSuite('IntelWarSession (情報戰接線)');
    const test = (name: string, fn: () => void): void => { suite.test(name, fn); };

    test('提醒和敵方指令講同一件事（看過高智軍師／敵主將夠強兩種組合）', () => {
        let held = 0; let cast = 0;
        for (let i = 0; i < 500; i++) {
            const quiet = ready({ encounterId: `q${i}` }, seeing(95));
            const loud = ready({ encounterId: `l${i}`, enemy: { commanderInt: 85, intel: 60 } }, seeing(95));
            for (const r of [quiet, loud]) assert.equals(r.warning.scheme ?? 'none', r.commands.foe.scheme);
            const newbie = ready({ encounterId: `n${i}`, clearedBefore: 2, enemyStyleId: 'bold', enemy: { commanderInt: 85, intel: 60 } });
            assert.equals(newbie.warning.scheme ?? 'none', newbie.commands.foe.scheme);
            if (quiet.commands.foe.scheme === 'none') held++;
            if (loud.commands.foe.scheme !== 'none') cast++;
        }
        assert.equals(500, held); assert.isTrue(cast > 400, String(cast));
    });
    test('沒看過和看過高智軍師，敵方打法不同（紀錄真的有讀到）', () => {
        let unseen = 0;
        for (let i = 0; i < 500; i++) if (ready({ encounterId: `u${i}` }).commands.foe.scheme !== 'none') unseen++;
        assert.isTrue(unseen > 400, String(unseen));
    });
    test('沒交手過：換掉玩家軍師，敵方指令與提醒不變', () => {
        for (let i = 0; i < 300; i++) {
            const base = ready({ encounterId: `s${i}` });
            for (const strategistInt of [null, 0, 95, 150]) {
                const other = ready({ encounterId: `s${i}`, player: { commanderInt: 60, intel: 60, strategistInt } });
                assert.equals(json([base.commands.foe, base.warning]), json([other.commands.foe, other.warning]));
            }
        }
    });
    test('關閉條件：教學、新手、固定戰法；normal 不算固定', () => {
        assert.equals('tutorial', intelWarOffReason({ tutorial: true, clearedBefore: 9 }));
        assert.equals('newbie', intelWarOffReason({ tutorial: false, clearedBefore: NEWBIE_OFF_BELOW - 1 }));
        assert.equals('fixed-tactic', intelWarOffReason({ tutorial: false, clearedBefore: 9, fixedTactic: BattleTactic.Siege }));
        assert.equals(null, intelWarOffReason({ tutorial: false, clearedBefore: NEWBIE_OFF_BELOW, fixedTactic: BattleTactic.Normal }));
        assert.equals('off', prepareIntelWar(request({ tutorial: true }), createMemorySeenStrategistStore()).status);
        assert.throws(() => intelWarOffReason({ tutorial: false, clearedBefore: -1 }));
    });
    test('性格邊界：通關 2、3 強制謹慎，通關 4 起照敵將性格', () => {
        let differs = 0;
        for (let i = 0; i < 300; i++) {
            const at = (clearedBefore: number, enemyStyleId: string): string => json(ready({ encounterId: `b${i}`, clearedBefore, enemyStyleId }).commands.foe);
            assert.equals(at(6, 'cautious'), at(2, 'bold'));
            assert.equals(at(6, 'bold'), at(4, 'bold'));
            if (at(6, 'bold') !== at(6, 'cautious')) differs++;
        }
        assert.isTrue(differs > 0, '兩種性格沒有差別，測試守不住');
    });
    test('新手期敵方用謹慎性格', () => {
        for (let i = 0; i < 300; i++) {
            const id = `c${i}`;
            const newbie = ready({ encounterId: id, clearedBefore: NEWBIE_CAUTIOUS_BELOW - 1, enemyStyleId: 'bold' });
            const cautious = ready({ encounterId: id, enemyStyleId: 'cautious' });
            assert.equals(json(cautious.commands.foe), json(newbie.commands.foe));
        }
    });
    test('待發動的計併成指定的計；用得了就用掉', () => {
        const r = ready({ pendingScheme: BattleTactic.FireAttack, player: { commanderInt: 90, intel: 90 } });
        assert.equals<string>(BattleTactic.FireAttack, r.commands.ally.scheme);
        assert.isTrue(r.consumePending); assert.equals(null, r.pendingBlocked);
    });
    test('待發動的計用不了：敵方照判，pending 保留', () => {
        const r = ready({ pendingScheme: BattleTactic.FloodAttack, player: { commanderInt: 90, intel: 90 } });
        assert.equals<string>('none', r.commands.ally.scheme);
        assert.isFalse(r.consumePending); assert.isTrue(r.pendingBlocked !== null);
        assert.equals(json(ready({ player: { commanderInt: 90, intel: 90 } }).commands.foe), json(r.commands.foe));
    });
    test('主將智力或情報不到場景戰法原有門檻：不擲、保留', () => {
        for (const [pendingScheme, player, why] of [[BattleTactic.FireAttack, { commanderInt: 10, intel: 90 }, 'int'], [BattleTactic.AmbushAttack, { commanderInt: 90, intel: 0 }, 'intel']] as const) {
            const r = ready({ pendingScheme, player });
            assert.equals<string>(why, String(r.pendingBlocked));
            assert.equals<string>('none', r.commands.ally.scheme); assert.isFalse(r.consumePending);
        }
    });
    test('沒有待發動的計：玩家不出手', () => {
        const r = ready();
        assert.equals<string>('none', r.commands.ally.scheme); assert.isFalse(r.consumePending);
    });
    test('識破敵計會停下來問，回答後續算完成', () => {
        let asked = 0;
        for (let i = 0; i < 400; i++) {
            const r = ready({ encounterId: `a${i}`, playerResponse: 'ask', player: { commanderInt: 80, intel: 100 }, enemy: { commanderInt: 95, intel: 60 } });
            if (r.outcome.status !== 'awaiting-response') continue;
            asked++;
            for (const response of ['break', 'turn'] as const) {
                const done = answerPreparedIntelWar(r, response);
                assert.equals<string>(response, done.commands.ally.response);
                if (done.outcome.status !== 'resolved') { assert.isTrue(false, done.outcome.status); continue; }
                const theirs = done.outcome.results.filter((x) => x.by === 'foe').map((x) => x.outcome).join();
                assert.isTrue(response === 'break' ? theirs === 'broken' : theirs === 'turned' || theirs === 'turnFailed', `${response}:${theirs}`);
            }
        }
        assert.isTrue(asked > 20, String(asked));
        assert.throws(() => answerPreparedIntelWar(ready(), 'break'));
    });
    test('同樣資料結果逐字相同；不改動傳進來的資料', () => {
        const req = request({ pendingScheme: BattleTactic.FireAttack });
        const before = json(req);
        const store = seeing(80);
        assert.equals(json(prepareIntelWar(req, store)), json(prepareIntelWar(JSON.parse(before), seeing(80))));
        assert.equals(before, json(req));
    });
    test('種子固定：同季同關相同，換季或換關不同', () => {
        assert.equals(intelWarSeedOf(10, 'e1'), intelWarSeedOf(10, 'e1'));
        assert.notEquals(intelWarSeedOf(10, 'e1'), intelWarSeedOf(11, 'e1'));
        assert.notEquals(intelWarSeedOf(10, 'e1'), intelWarSeedOf(10, 'e2'));
        const seed = intelWarSeedOf(0, '');
        assert.isTrue(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
    });
    test('紀錄保存 8 季；紀錄比現在新當沒看過；clear 清掉', () => {
        const store = seeing(95, 10);
        assert.equals(json({ strategistInt: 95 }), json(store.read(FOE, 10 + SEEN_STRATEGIST_SEASONS)));
        assert.equals<unknown>('unseen', store.read(FOE, 11 + SEEN_STRATEGIST_SEASONS));
        assert.equals<unknown>('unseen', store.read(FOE, 9));
        assert.equals<unknown>('unseen', store.read('toString', 10));
        store.clear();
        assert.equals<unknown>('unseen', store.read(FOE, 10));
    });
    test('snapshot 寫出、讀回是同一份；改 snapshot 不影響內部', () => {
        const store = seeing(null);
        const copy = store.snapshot();
        assert.equals(json(copy), json(createMemorySeenStrategistStore(copy).snapshot()));
        (copy[FOE] as { season: number }).season = 0;
        assert.equals(10, store.snapshot()[FOE].season);
    });
    test('壞紀錄丟錯', () => {
        const store = createMemorySeenStrategistStore();
        assert.throws(() => createMemorySeenStrategistStore({ [FOE]: { strategistInt: -1, season: 1 } }));
        for (const strategistInt of [NaN, -1]) assert.throws(() => store.write(FOE, { strategistInt, season: 1 }));
        assert.throws(() => store.write(FOE, { strategistInt: 50, season: 1.5 }));
        assert.throws(() => store.write('', { strategistInt: 50, season: 1 }));
    });
    test('戰後記錄：覆蓋舊值；教學、新手、極速決戰、沒有敵將 id 不記', () => {
        const store = createMemorySeenStrategistStore();
        const base = { enemyGeneralId: FOE, strategistInt: 80, season: 3, tutorial: false, clearedBefore: 5 };
        for (const skip of [{ tutorial: true }, { clearedBefore: 1 }, { offBoard: true }, { enemyGeneralId: null }]) {
            assert.isFalse(recordSeenStrategist(store, { ...base, ...skip }));
        }
        assert.equals<unknown>('unseen', store.read(FOE, 3));
        assert.isTrue(recordSeenStrategist(store, { ...base, clearedBefore: NEWBIE_OFF_BELOW }));
        assert.isTrue(recordSeenStrategist(store, base));
        assert.isTrue(recordSeenStrategist(store, { ...base, strategistInt: null, season: 4 }));
        assert.equals(json({ strategistInt: null }), json(store.read(FOE, 4)));
    });
    test('遊戲其他地方不直接呼叫敵方 AI 與軍師提醒（一律走接線模組）', () => {
        const root = path.join(__dirname, '..', 'assets', 'scripts');
        const intel = path.join(root, 'core', 'systems', 'intel') + path.sep;
        const hits = sourceFiles(root).filter((file) => !file.startsWith(intel)
            && /\b(enemyAiWarning|resolveAgainstEnemyAi|strategistWarning)\s*\(|intel\/(EnemyGambitAi|StrategistWarning)/.test(fs.readFileSync(file, 'utf8')));
        assert.equals('', hits.join(','));
    });
    return suite;
}
