/**
 * AcademySecretEventGrant 單元測試：奧義只能由事件取得（PM 暫定 12/07）。
 * 點數購買、結業自動學、傳承師來源一律拒絕；非奧義與已學會有各自的理由碼。
 */
import { assert, TestSuite } from './TestRunner';
import {
    listSecretIdsInPool,
    grantSecretByEvent,
    isSecretTactic,
} from '../assets/scripts/core/systems/nurture/AcademySecretEventGrant';

const SECRETS = ['tactic-tpl-cao-cao-ult-control'];
const SECRET_ID = 'tactic-tpl-cao-cao-ult-control';

export function createAcademySecretEventGrantSuite(): TestSuite {
    const suite = new TestSuite('AcademySecretEventGrant');

    suite.test('事件來源給予奧義：成功並加入學會集合', () => {
        const result = grantSecretByEvent(new Set(), SECRET_ID, SECRETS, 'EVENT');
        assert.isTrue(result.ok, '事件來源應成功');
        if (result.ok) {
            assert.isTrue(result.learned.has(SECRET_ID), '學會集合含奧義');
            assert.equals(1, result.learned.size, '只新增一個');
        }
    });

    suite.test('點數購買來源拒絕：reason 為 not-allowed-source', () => {
        const result = grantSecretByEvent(new Set(), SECRET_ID, SECRETS, 'PURCHASE');
        assert.isFalse(result.ok, '購買來源應拒絕');
        if (!result.ok) {
            assert.equals('not-allowed-source', result.reason, '理由碼');
        }
    });

    suite.test('結業來源拒絕：reason 為 not-allowed-source', () => {
        const result = grantSecretByEvent(new Set(), SECRET_ID, SECRETS, 'GRADUATION');
        assert.isFalse(result.ok, '結業來源應拒絕');
        if (!result.ok) {
            assert.equals('not-allowed-source', result.reason, '理由碼');
        }
    });

    suite.test('傳承師來源拒絕：奧義不在本函式處理，reason 為 not-allowed-source', () => {
        const result = grantSecretByEvent(new Set(), SECRET_ID, SECRETS, 'INHERIT_MASTER');
        assert.isFalse(result.ok, '傳承師來源應拒絕');
        if (!result.ok) {
            assert.equals('not-allowed-source', result.reason, '理由碼');
        }
    });

    suite.test('非奧義 id：回 not-secret，即使來源是事件', () => {
        const result = grantSecretByEvent(new Set(), 'tactic-cavalry-shock', SECRETS, 'EVENT');
        assert.isFalse(result.ok, '非奧義應拒絕');
        if (!result.ok) {
            assert.equals('not-secret', result.reason, '理由碼');
        }
    });

    suite.test('已學會的奧義再給予：回 already-learned', () => {
        const learned = new Set([SECRET_ID]);
        const result = grantSecretByEvent(learned, SECRET_ID, SECRETS, 'EVENT');
        assert.isFalse(result.ok, '已學會應拒絕');
        if (!result.ok) {
            assert.equals('already-learned', result.reason, '理由碼');
        }
    });

    suite.test('成功給予不改傳入的 Set：原集合大小與內容不變，回傳為新 Set', () => {
        const original = new Set(['tactic-cavalry-shock']);
        const result = grantSecretByEvent(original, SECRET_ID, SECRETS, 'EVENT');
        assert.equals(1, original.size, '原集合大小仍為 1');
        assert.isFalse(original.has(SECRET_ID), '原集合不含奧義');
        assert.isTrue(result.ok, '應成功');
        if (result.ok) {
            assert.isFalse(result.learned === original, '回傳的是新 Set');
            assert.equals(2, result.learned.size, '新集合含原有與奧義');
        }
    });

    suite.test('池中奧義偵測：只挑出奧義 id，非奧義與順序保留', () => {
        const pool = ['tactic-cavalry-shock', SECRET_ID, 'tactic-spear-phalanx'];
        const found = listSecretIdsInPool(pool, SECRETS);
        assert.lengthEquals(1, found, '只偵測到一個奧義');
        assert.equals(SECRET_ID, found[0], '偵測到的是奧義 id');
        assert.lengthEquals(0, listSecretIdsInPool(['tactic-spear-phalanx'], SECRETS), '無奧義時回空陣列');
        assert.isTrue(isSecretTactic(SECRET_ID, SECRETS), 'isSecretTactic 對奧義回 true');
    });

    return suite;
}
