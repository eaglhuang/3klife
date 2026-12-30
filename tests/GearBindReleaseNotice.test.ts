/** 裝備卸不下來（?gearBind=1）：陣亡武將裝備回倉庫要有一句提示；關著不出提示、卸下照舊可用 */
import { assert, TestSuite } from './TestRunner';
import { gear, general, sessionWith, withBind } from './GearBind.test';
import type { GameSession } from '../assets/scripts/core/managers/GameSession';

type Internal = { _releaseGearOfInactiveGenerals(): void };

function deadSetup(): GameSession {
    return sessionWith(
        [gear('a', 'R', { equippedBy: 'dead', slotId: 'WEAPON' }), gear('c', 'R', { equippedBy: 'g1', slotId: 'WEAPON' })],
        [general('g1'), general('dead', { name: '張三', status: 'dead' })],
    );
}

export function createGearBindReleaseNoticeSuite(): TestSuite {
    const suite = new TestSuite('裝備卸不下來：陣亡提示');

    suite.test('開著：陣亡武將的裝備回倉庫，提示含名字，取走一次就清空', async () => {
        const session = deadSetup();
        await withBind(() => {
            (session as unknown as Internal)._releaseGearOfInactiveGenerals();
            const notes = session.takeGearReleaseNotices();
            assert.equals(1, notes.length);
            assert.isTrue(notes[0].includes('張三'));
            assert.equals(0, session.takeGearReleaseNotices().length);
        });
        assert.isTrue(session.inventoryRecords.find((r) => r.Inventory_ID === 'a')!.equippedBy === null);
    });

    suite.test('開著：離開名冊（欠薪離隊）的武將，裝備回倉庫但不出「陣亡」提示', async () => {
        const session = sessionWith([gear('a', 'R', { equippedBy: 'gone', slotId: 'WEAPON' })], [general('g1')]);
        await withBind(() => {
            (session as unknown as Internal)._releaseGearOfInactiveGenerals();
            assert.equals(0, session.takeGearReleaseNotices().length);
        });
        assert.isTrue(session.inventoryRecords.find((r) => r.Inventory_ID === 'a')!.equippedBy === null);
    });

    suite.test('開著：退役成導師卡的武將，裝備回倉庫但不出「陣亡」提示', async () => {
        const session = sessionWith([gear('a', 'R', { equippedBy: 'm', slotId: 'WEAPON' })], [general('g1'), general('m', { isMentorCard: true })]);
        await withBind(() => {
            (session as unknown as Internal)._releaseGearOfInactiveGenerals();
            assert.equals(0, session.takeGearReleaseNotices().length);
        });
    });

    suite.test('關著：同樣回倉庫，但不出提示（行為照舊）', () => {
        const session = deadSetup();
        (session as unknown as Internal)._releaseGearOfInactiveGenerals();
        assert.equals(0, session.takeGearReleaseNotices().length);
        assert.isTrue(session.inventoryRecords.find((r) => r.Inventory_ID === 'a')!.equippedBy === null);
    });

    suite.test('關著：卸下鈕照舊可用（unequipGear 成功）', () => {
        const session = sessionWith([gear('a', 'R', { equippedBy: 'g1', slotId: 'WEAPON' })]);
        const result = session.unequipGear('g1', 'WEAPON');
        assert.isTrue(result.ok);
    });

    suite.test('開著：卸下被擋（BOUND），裝備仍在身上', async () => {
        const session = sessionWith([gear('a', 'R', { equippedBy: 'g1', slotId: 'WEAPON' })]);
        await withBind(() => {
            const result = session.unequipGear('g1', 'WEAPON');
            assert.isTrue(result.ok === false);
        });
        assert.equals('g1', session.inventoryRecords.find((r) => r.Inventory_ID === 'a')!.equippedBy ?? '');
    });

    return suite;
}
