/**
 * UltimateProgressSharedRule.test.ts — 舊武將頁、新武將詳情頁、覺醒判定共用同一個進度函式（PROG-2-0741）headless 測試
 *
 * 鎖住：同一位武將，兩頁的按鈕亮不亮與覺醒判定一致；沒戰績、剛好達標、差一勝、缺事蹟都照規則判；
 * 舊頁不再讀武將身上的 fame／incidents 欄位，只讀名冊戰績。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { ultimateProgressOfGeneral } from '../assets/scripts/core/systems/UltimateProgress';
import { ultimateActionView } from '../assets/scripts/ui/core/UltimateActionView';
import { buildStage, type GeneralDetailContext } from '../assets/scripts/ui/general-detail/GeneralDetailModel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

/** 第 1 階點亮後要點第 2 階：名聲 100、事蹟 1（見 ULTIMATE_STAGE_RULES） */
interface Case {
    name: string;
    battleRecord: unknown;
    fame: number;
    incidents: number;
    ready: boolean;
}

const CASES: readonly Case[] = [
    { name: '沒有戰績', battleRecord: undefined, fame: 0, incidents: 0, ready: false },
    { name: '剛好達標（100 勝、1 事蹟）', battleRecord: { wins: 100, losses: 0, milestones: ['KILL_100'] }, fame: 100, incidents: 1, ready: true },
    { name: '差一勝（99 勝、1 事蹟）', battleRecord: { wins: 99, losses: 0, milestones: ['KILL_100'] }, fame: 99, incidents: 1, ready: false },
    { name: '勝場夠但沒有事蹟', battleRecord: { wins: 500, losses: 0, milestones: [] }, fame: 500, incidents: 0, ready: false },
    { name: '戰績沒有 losses 欄位但已達標', battleRecord: { wins: 100, milestones: ['KILL_100'] }, fame: 100, incidents: 1, ready: true },
];

function generalWith(battleRecord: unknown, extra: Record<string, unknown> = {}): GeneralConfig {
    const general: Record<string, unknown> = {
        id: 'gen_shared',
        name: '武將',
        genes: [],
        bloodlineUltimate: { stageCap: 3, stageCurrent: 1 },
        ...extra,
    };
    if (battleRecord !== undefined) general.battleRecord = battleRecord;
    return general as unknown as GeneralConfig;
}

function detailCtx(general: GeneralConfig): GeneralDetailContext {
    return { general, index: 0, total: 1 } as unknown as GeneralDetailContext;
}

export function createUltimateProgressSharedRuleSuite(): TestSuite {
    const suite = new TestSuite('UltimateProgressSharedRule (舊頁／新頁／覺醒判定同一進度 PROG-2-0741)');

    for (const c of CASES) {
        suite.test(`三處一致：${c.name}`, async () => {
            const general = generalWith(c.battleRecord);
            const progress = ultimateProgressOfGeneral(general);
            assert.equals(c.fame, progress.fame);
            assert.equals(c.incidents, progress.incidents);

            const oldPage = ultimateActionView(general.bloodlineUltimate, progress);
            assert.equals(c.ready, oldPage.awakenEnabled);

            const newPage = buildStage(detailCtx(general));
            assert.equals(c.ready, newPage.action?.enabled === true);

            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([general]));
            const result = await session.awakenBloodlineUltimate(general.id);
            assert.equals(c.ready, result.ok);
        });
    }

    suite.test('舊頁不讀武將身上的 fame／incidents 欄位，只看名冊戰績', () => {
        const general = generalWith(undefined, { fame: 999, incidents: 9, epicIncidents: 9 });
        const progress = ultimateProgressOfGeneral(general);
        assert.equals(0, progress.fame);
        assert.equals(0, progress.incidents);
        assert.equals(0, progress.epicIncidents);
        assert.isFalse(ultimateActionView(general.bloodlineUltimate, progress).awakenEnabled);
    });

    suite.test('沒有武將資料時全部為 0', () => {
        const progress = ultimateProgressOfGeneral(undefined);
        assert.equals(0, progress.fame);
        assert.equals(0, progress.incidents);
        assert.equals(0, progress.epicIncidents);
    });

    return suite;
}
