/**
 * GrowthLoopWiring.test.ts — 成長循環接線（育成 → 畢業寫回名冊）
 *
 * 只驗「上一段的產出真的被下一段讀到」：畢業結果寫回的名冊，要能被另一個服務實例從同一個名冊讀到。
 * 未接上的段落（例如裝備加成沒有呼叫端）不在這裡寫紅測試，見 docs/reports/growth-loop-wiring-1231.md。
 */
import { assert, TestSuite } from './TestRunner';
import { NurtureService } from '../assets/scripts/core/services/NurtureService';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { chooseFate, unveilGeneral, UnveilingGeneral } from '../assets/scripts/core/systems/Unveiling';
import { NURTURE_TOTAL_ROUNDS } from '../assets/scripts/core/systems/NurtureSystem';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

/** 可重現的偽隨機（mulberry32） */
function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeChild(id: string, extra: Partial<UnveilingGeneral> = {}): UnveilingGeneral {
    return {
        id,
        name: id,
        faction: 'shu',
        gender: '男',
        age: 15,
        status: 'Mystery',
        hp: 800,
        str: 60, int: 50, lea: 55, pol: 40, cha: 45, luk: 30,
        hiddenFlags: ['mystery-phase'],
        genes: [],
        ...extra,
    } as UnveilingGeneral;
}

/** 已開獎且已選過宿命、可直接進培育的子嗣（與 Nurture.test.ts 同一做法） */
function readyChild(id: string, extra: Partial<UnveilingGeneral> = {}): UnveilingGeneral {
    const unveiled = unveilGeneral(makeChild(id, extra)).general;
    return chooseFate(unveiled, 'accept');
}

export function createGrowthLoopWiringSuite(): TestSuite {
    const suite = new TestSuite('GrowthLoopWiring (育成→畢業寫回名冊)');

    suite.test('畢業：graduate 把結果寫回名冊、移除會話，且不能重複畢業', () => {
        const store = new InMemoryRosterStore([readyChild('kid') as never]);
        const options = { random: seeded(3), currentSeason: () => 0, admissionsPerSeason: 5 };
        const svc = new NurtureService(store as never, options);
        svc.start('kid', []);
        for (let i = 0; i < NURTURE_TOTAL_ROUNDS && svc.getSession('kid')!.status === 'active'; i++) {
            svc.train('kid', 'rest');
        }
        assert.equals('completed', svc.getSession('kid')!.status, '36 回合後會話應為 completed');

        const beforeJson = JSON.stringify(store.getAll().find((g) => g.id === 'kid'));
        const result = svc.graduate('kid');

        const afterGeneral = store.getAll().find((g) => g.id === 'kid');
        assert.isTrue(!!afterGeneral, '名冊仍有此武將');
        assert.isTrue(JSON.stringify(afterGeneral) !== beforeJson, '名冊中的武將已被畢業結果覆寫');
        assert.equals(JSON.stringify(result.general), JSON.stringify(afterGeneral), '名冊內容等於畢業結果的武將');

        assert.isTrue(svc.getSession('kid') === null, '畢業後會話已移除');
        assert.throws(() => svc.graduate('kid'), '會話已移除，不能再次畢業');
    });

    suite.test('退役→傳承：retireGeneral 產出的教官卡寫入儲存，另一個 LegacyService 實例讀得到（LobbyScene 讀取路徑同源）', async () => {
        const adapter = new MemoryStorageAdapter();
        const roster = [makeChild('elder', { age: 66, status: 'Active' } as Partial<UnveilingGeneral>) as unknown as GeneralConfig];
        const writer = new LegacyService(adapter);
        const time = { currentYear: 1, currentSeason: 1, totalSeasonsElapsed: 4 } as unknown as GameTimeState;
        const { card } = await writer.retireGeneral(roster, 'elder', time);

        const reader = new LegacyService(adapter);
        const cards = await reader.getMentorCards();
        assert.isTrue(cards.some((c) => c.uid === card.uid), '新實例讀得到退役產生的教官卡');
        assert.equals('elder', cards.find((c) => c.uid === card.uid)!.sourceGeneralId, '卡片回指原武將');
    });
    return suite;
}
