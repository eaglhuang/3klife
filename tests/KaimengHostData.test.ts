/**
 * KaimengHostData.test.ts — 開蒙禮大廳資料組裝與存檔分區往返（PROG-2-11178）
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    kaimengChildOf,
    kaimengFriendLv,
    kaimengMentorsOf,
    type KaimengHostSource,
} from '../assets/scripts/ui/core/KaimengHostData';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { queryKaimengRecord } from '../assets/scripts/core/services/KaimengRiteService';
import { SHARED_BASE_SAVE_KEYS } from '../assets/scripts/core/shared-base/SharedBaseTypes';

function general(id: string, name: string, gender: string, age: number, extra: Record<string, unknown> = {}): GeneralConfig {
    return { id, name, gender, age, ...extra } as unknown as GeneralConfig;
}

function source(overrides: Partial<KaimengHostSource> = {}): KaimengHostSource {
    return {
        roster: [
            general('kid', '諸葛小明', '男', 8),
            general('lord', '劉備', '男', 40),
            general('mom', '甘氏', '女', 30),
            general('busy', '張飛', '男', 35),
            general('dead', '孫氏', '女', 30, { status: 'dead' }),
            general('young', '關銀屏', '女', 10),
            general('friend', '黃月英', '女', 28),
        ],
        childId: 'kid',
        round: 12,
        year: 2,
        leadId: 'lord',
        family: { kind: 'biological', parentIds: ['mom'] },
        busyIds: new Set(['busy']),
        friendshipOf: (id) => (id === 'friend' ? 25 : 0),
        ...overrides,
    };
}

export function createKaimengHostDataSuite(): TestSuite {
    const suite = new TestSuite('KaimengHostData (開蒙禮資料組裝 PROG-2-11178)');

    suite.test('友誼值換算等級：0／1／20／50／80 各為 0～4', () => {
        assert.equals('0,1,2,3,4', [0, 1, 20, 50, 80].map(kaimengFriendLv).join(','));
    });

    suite.test('孩子資料：複姓分開；家臣子嗣與沒選中時回傳 null', () => {
        const child = kaimengChildOf(source());
        assert.equals('諸葛', child?.surname);
        assert.equals('小明', child?.givenName);
        assert.equals(null, kaimengChildOf(source({ family: { kind: 'retainerChild', parentIds: [] } })));
        assert.equals(null, kaimengChildOf(source({ childId: null })));
    });

    suite.test('候選排除孩子本人、未成年、已故與忙碌者；家主與生父母免門檻', () => {
        const { candidates, roster } = kaimengMentorsOf(source());
        assert.equals('friend,lord,mom', candidates.map((c) => c.id).sort().join(','));
        assert.equals('HOUSE_HEAD', candidates.find((c) => c.id === 'lord')?.exemptKind);
        assert.equals('BIRTH_PARENT', candidates.find((c) => c.id === 'mom')?.exemptKind);
        assert.equals(2, candidates.find((c) => c.id === 'friend')?.friendLv);
        assert.equals(false, roster.find((r) => r.id === 'busy')?.available);
    });

    suite.test('開蒙紀錄經 GameSession 存檔、讀回仍在（一生一次不因重讀而重來）', async () => {
        const adapter = new MemoryStorageAdapter();
        const make = () => {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([]));
            session.setSaveService(new PlayerSaveService(adapter));
            return session;
        };
        const first = make();
        const record = { childId: 'kid', year: 2, mentorAId: 'lord', mentorBId: 'mom', chosenMentorId: 'lord', chosenSide: 'A', policy: 'steady', chosenShimenId: null };
        first.lineageSlicePort.write(SHARED_BASE_SAVE_KEYS.lineage, { kaimeng: { kid: record }, kaimengByYear: { '2': 1 }, teachLifetime: {}, teachByYear: {} });
        await first.save();
        const second = make();
        assert.isTrue(await second.load());
        assert.equals('lord', queryKaimengRecord(second.lineageSlicePort, 'kid')?.chosenMentorId);
    });

    return suite;
}
