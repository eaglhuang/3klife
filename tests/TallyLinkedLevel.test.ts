/**
 * 虎符詳情的虎符層級與戰場同一查法：依虎符模板查灌注紀錄（DUP-03；PROG-2-2081）
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { TigerTallyCard } from '../assets/scripts/core/models/TigerTallyCard';
import { tallyInfusionLevelOf } from '../assets/scripts/core/systems/DuplicatePullRouting';
import { tallyLinkedLevelText } from '../assets/scripts/ui/core/SpiritTallyChain';

const tallies: Record<string, TigerTallyCard> = {
    T1: { uid: 'T1', templateId: 't', sourceGeneralUid: 'zhao-yun', quality: 'SSR', score: 0, source: 'death', producedSeason: 1 },
    T2: { uid: 'T2', templateId: 'tactic-x', sourceGeneralUid: '', quality: 'R', score: 0, source: 'reward', producedSeason: 1 },
};
/** 灌注紀錄：和戰場 tallyInfusionLevelOf 吃同一份 */
const records = (level: number, templateId = 't') => [{ kind: 'INFUSION_RECORD', templateId, cardHash: 'a#1', timestamp: 1, linkedTallyLevel: level }] as any[];
const levelOf = (list: any[]) => (templateId: string) => tallyInfusionLevelOf(list, templateId);

export function createTallyLinkedLevelSuite(): TestSuite {
    const suite = new TestSuite('TallyLinkedLevel (虎符詳情虎符層級 DUP-03 PROG-2-2081)');

    suite.test('顯示值就是戰場查到的層級，沒灌注過為 0', () => {
        assert.equals('虎符層級 3', tallyLinkedLevelText('T1', tallies, levelOf(records(3))));
        assert.equals('虎符層級 0', tallyLinkedLevelText('T1', tallies, levelOf([])));
        // 英靈卡以外的紀錄鍵（別的模板）不算
        assert.equals('虎符層級 0', tallyLinkedLevelText('T1', tallies, levelOf(records(3, 'other'))));
        assert.equals('虎符層級 5', tallyLinkedLevelText('T1', tallies, levelOf(records(9))));
    });

    suite.test('沒有實例、戰法類虎符（沒有來源名將）不顯示', () => {
        assert.equals('', tallyLinkedLevelText(undefined, tallies, levelOf(records(3))));
        assert.equals('', tallyLinkedLevelText('T2', tallies, levelOf(records(3, 'tactic-x'))));
        assert.equals('', tallyLinkedLevelText('missing', tallies, levelOf(records(3))));
    });

    suite.test('虎符詳情抽屜接線', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/ui/components/TigerTallyDetailComposite.ts'), 'utf8');
        const note = readFileSync(join(__dirname, '../assets/scripts/ui/core/LinkedTallyNote.ts'), 'utf8');
        assert.isTrue(src.includes('await linkedTallyNote(data)'));
        assert.isTrue(note.includes('tallyLinkedLevelText(data.instanceUid, services().session.tallyCards, (id) => services().session.tallyInfusionLevelOf(id), lookup)'));
        assert.isTrue(src.includes('seq === this._linkedLevelSeq'));
    });

    return suite;
}
