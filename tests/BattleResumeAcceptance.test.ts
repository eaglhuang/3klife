// 戰鬥接續驗收（v65）：壞資料安全回大廳、舊存檔照常、存檔指紋（換檔／跨季／換主將）不接、已結算不再接
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { TestSuite, assert } from './TestRunner';
import { lobbyBattleResumeCore } from '../assets/scripts/battle/views/BattleResumeSession';
import {
    BATTLE_RESUME_KEY, battleResumeSaveKey, battleResumeSaveKeyOfSession, readBattleResume, type BattleResumeSnapshot,
} from '../assets/scripts/core/systems/BattleResume';
import { RULE_VER } from '../assets/scripts/shared/api/RuleVersion';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };
const NOW = 1_700_000_000_000;

async function withStorage(run: (data: Map<string, string>) => Promise<void>): Promise<void> {
    const host = globalThis as unknown as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(host, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(host, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
    setBattleResumeOverride(true);
    try { await run(data); } finally {
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(host, 'localStorage', had); else delete host.localStorage;
    }
}

function snapshotFor(saveKey: string, battleId = 'battle-1'): BattleResumeSnapshot {
    return {
        v: 1, battleId, ruleVer: RULE_VER, savedAt: NOW, saveKey, entry: ENTRY,
        setup: { rng: 1, rewardSeed: 2, digest: 'd' }, ops: [], digest: 'd', turn: 1,
    };
}

export function createBattleResumeAcceptanceSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeAcceptance');

    suite.test('壞資料（壞 JSON、缺欄位、型別錯）：回大廳不丟例外，暫存清掉', async () => {
        services().initialize();
        const key = battleResumeSaveKeyOfSession(services().session, 'p');
        const bad: string[] = [
            '{bad json',
            'null',
            '[]',
            JSON.stringify({ ...snapshotFor(key), ops: 'oops' }),
            JSON.stringify({ ...snapshotFor(key), ops: [['playerTurn', 'notArray', 0]] }),
            JSON.stringify({ ...snapshotFor(key), setup: { rng: 'x', rewardSeed: 2, digest: 'd' } }),
            JSON.stringify({ ...snapshotFor(key), battleId: 7 }),
            JSON.stringify({ ...snapshotFor(key), savedAt: 'yesterday' }),
        ];
        for (const text of bad) {
            await withStorage(async (data) => {
                data.set(BATTLE_RESUME_KEY, text);
                const core = lobbyBattleResumeCore(() => undefined, () => NOW);
                let status: unknown = null;
                try { status = await core.check(); } catch (e) { throw new Error(`壞資料丟例外：${(e as Error).message}`); }
                const kind = (status as { kind?: string }).kind;
                assert.isTrue(kind === 'rejected', `壞資料應回 rejected：${text.slice(0, 40)} 實得 ${kind}`);
                assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '', `壞資料應清掉：${text.slice(0, 40)}`);
                const again = await core.check();
                assert.equals('none', (again as { kind: string }).kind);
            });
        }
    });

    suite.test('舊存檔沒有接續資料：照常、不寫入、不跳窗', async () => {
        services().initialize();
        await withStorage(async (data) => {
            const core = lobbyBattleResumeCore(() => undefined, () => NOW);
            const status = await core.check();
            assert.equals('none', (status as { kind: string }).kind);
            assert.equals(0, data.size);
        });
    });

    suite.test('換存檔、跨季、換主將、名冊增減：指紋不同就不接', () => {
        const base = { saveId: 'clan-a', season: 10, leadId: 'p', leadProgress: '[]', rosterIds: ['p', 'q'], cityTroops: 0 };
        const k0 = battleResumeSaveKey(base);
        const changed = [
            { ...base, saveId: 'clan-b' },
            { ...base, season: 11 },
            { ...base, leadId: 'q' },
            { ...base, rosterIds: ['p', 'q', 'r'] },
            { ...base, leadProgress: '["stage-1"]' },
        ];
        for (const parts of changed) {
            const stored = snapshotFor(k0);
            const read = readBattleResume(
                { getItem: () => JSON.stringify(stored), setItem: () => undefined },
                NOW, RULE_VER, battleResumeSaveKey(parts), null,
            );
            assert.equals('discard', read.status);
            assert.equals('save-changed', (read as { reason: string }).reason);
        }
        // 名冊順序無關：同一份存檔不應被判成不同
        const reordered = battleResumeSaveKey({ ...base, rosterIds: ['q', 'p'] });
        assert.equals(k0, reordered);
    });

    suite.test('已結算的場（編號已入帳）：不再接，且不跳窗', () => {
        const key = battleResumeSaveKey({ saveId: 'clan-a', season: 10, leadId: 'p', leadProgress: '[]', rosterIds: ['p'], cityTroops: 0 });
        const stored = snapshotFor(key, 'battle-42');
        const read = readBattleResume(
            { getItem: () => JSON.stringify(stored), setItem: () => undefined },
            NOW, RULE_VER, key, 'battle-42',
        );
        assert.equals('discard', read.status);
        assert.equals('settled', (read as { reason: string }).reason);
    });

    return suite;
}
