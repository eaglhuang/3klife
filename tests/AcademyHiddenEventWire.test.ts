/** 隱藏事件接線：旗標關閉不動、開啟後條件成立加成一次並記入已見、舊存檔（沒開這局）不觸發 */
import { assert, TestSuite } from './TestRunner';
import { HIDDEN_EVENT_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyHiddenEvent';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(hiddenEvents: boolean): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'hid-seed', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 95, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
        childOrigin: 'reborn', ...(hiddenEvents ? { hiddenEvents: true } : {}),
    }, YINGCHUAN_GIMMICK);
}

/** 玩到第 turns 回合（遇打斷與清談用預設選項） */
function playTo(start: AcademyStateSnapshot, turn: number): AcademyStateSnapshot {
    let s = start;
    for (let i = 0; i < 400 && !s.graduated && s.currentTurn < turn; i++) {
        if (s.pendingInterrupt) s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] }, YINGCHUAN_GIMMICK);
        else if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
        else s = resolveAcademyAction({ ...s, energy: 90 }, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
    }
    return s;
}

export function createAcademyHiddenEventWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyHiddenEventWire');
    const cfg = HIDDEN_EVENT_CONFIG as { enabled: boolean };

    suite.test('這局沒開隱藏事件：欄位不存在、也不觸發', () => {
        const s = playTo(fresh(false), 14);
        assert.isTrue(s.hiddenEventSeenIds === undefined, '沒開就沒有已見清單');
        assert.isTrue(!s.hiddenEventLast);
    });

    suite.test('設定旗標關閉：這局開了也不觸發', () => {
        assert.isFalse(cfg.enabled, '預設旗標關閉');
        const s = playTo(fresh(true), 14);
        assert.equals(0, s.hiddenEventSeenIds!.length);
        assert.equals(playTo(fresh(false), 14).stats.int, s.stats.int, '旗標關閉時五維與沒開的一局相同');
    });

    suite.test('旗標開啟：轉世、智力 90 以上、第 12 回合後觸發老靈魂，加 3 智力，且只一次', () => {
        const old = cfg.enabled;
        cfg.enabled = true;
        try {
            const s = playTo(fresh(true), 14);
            assert.isTrue(s.hiddenEventSeenIds!.includes('hid_reborn_old_soul'), `已見：${s.hiddenEventSeenIds}`);
            assert.equals('hid_reborn_old_soul', s.hiddenEventLast!.id);
            assert.equals(playTo(fresh(false), 14).stats.int + 3, s.stats.int, '比沒開的一局多 3 智力');
            const later = playTo(s, 20);
            assert.equals(1, later.hiddenEventSeenIds!.filter((id) => id === 'hid_reborn_old_soul').length, '只觸發一次');
        } finally { cfg.enabled = old; }
    });

    return suite;
}
