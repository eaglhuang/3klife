/**
 * MountSource.test.ts — ?mount=1 取得來源：沒圖的馬不進池、讀檔不重領、GameSession 排卡與扣軍糧、開關關著不給。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { COMMON_MOUNTS, FAMOUS_MOUNTS, MOUNT_RULES } from '../assets/scripts/core/systems/mount/MountData';
import {
    acceptMount, mountRecordsOf, mountStateOfRecords, openingMountState, rollMountOffer, setMountState, type MountState,
} from '../assets/scripts/core/systems/mount/MountStable';

export function createMountSourceSuite(): TestSuite {
    const suite = new TestSuite('坐騎取得來源');
    const roll = (state: MountState, key: string, source: 'city' | 'merit' = 'city', season = 40) =>
        rollMountOffer(state, { source, key, seed: 7, season });

    suite.test('沒圖的馬不進池', () => {
        const arted = [...FAMOUS_MOUNTS, ...COMMON_MOUNTS].filter((d) => d.artKey).map((d) => d.k);
        let got = 0;
        for (let i = 0; i < 400; i++) {
            const offer = roll(openingMountState(), `c${i}`);
            if (!offer) continue;
            got++;
            assert.isTrue(arted.indexOf(offer.row.k) >= 0);
        }
        assert.isTrue(got > 0);
    });

    suite.test('讀檔後同一事件不重領（含長鍵），本季免費名額仍算得到', () => {
        for (const source of ['city', 'merit'] as const) {
            let found = false;
            for (let i = 0; i < 200 && !found; i++) {
                const key = `a-very-long-general-or-city-identifier-${i}:3`;
                const offer = roll(openingMountState(), key, source);
                if (!offer) continue;
                found = true;
                const loaded = mountStateOfRecords(mountRecordsOf(acceptMount(openingMountState(), offer))).state;
                assert.equals(null, roll(loaded, key, source, 41));
                for (let n = 0; n < 50; n++) assert.equals(null, roll(loaded, `other${n}`, source, 40));
            }
            assert.isTrue(found);
        }
    });

    suite.test('GameSession：打城給馬一次、偶遇先問再扣軍糧；開關關著不給', async () => {
        const session = new GameSession(3);
        const inner = session as unknown as {
            _grantMount(source: 'city', key: string): void;
            _offerMount(source: 'encounter'): void;
            _clock: { advanceSeason(): unknown };
            _military: { food: number };
        };
        const g = globalThis as { location?: unknown };
        const before = g.location;
        const at = (search: string): void => { g.location = { search }; };
        setPreviewUrlSwitches(true);
        try {
            at('');
            for (let i = 0; i < 40; i++) inner._grantMount('city', `c${i}`);
            assert.equals(undefined, session.peekMountNotice(true));

            at('?mount=1');
            setMountState(null);
            const count = (): number => session.mountState!.list.length;
            const start = count();
            for (let i = 0; i < 40 && count() === start; i++) inner._grantMount('city', `c${i}`);
            assert.equals(start + 1, count());
            const card = session.peekMountNotice(false)!;
            assert.equals('got', card.kind);
            session.dropMountNotice(card);

            // 換到之後的季，直到路上真的遇到馬
            for (let season = 1; season < 400 && !session.peekMountNotice(false); season++) {
                inner._clock.advanceSeason();
                inner._offerMount('encounter');
            }
            const offer = session.peekMountNotice(false)!;
            assert.equals('offer', offer.kind);
            inner._military.food = 0;
            assert.equals('food_low', await session.takeMountOffer(offer));
            inner._military.food = MOUNT_RULES.sources.encounter.feedFood;
            assert.equals('ok', await session.takeMountOffer(offer));
            assert.equals(0, inner._military.food);
            assert.equals(start + 2, count());
            assert.equals('gone', await session.takeMountOffer(offer));
        } finally {
            setPreviewUrlSwitches(false);
            g.location = before;
            setMountState(null);
        }
    });

    return suite;
}
