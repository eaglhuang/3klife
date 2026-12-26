/**
 * V63SmallFixes.test.ts — 任務板開著時逛逛鈕收起；季事件按鈕標題不重複寫花費
 */
import { assert, TestSuite } from './TestRunner';
import { missionScreenOpen } from '../assets/scripts/ui/core/LobbyOverlayRules';
import { seasonEventModalModel } from '../assets/scripts/ui/core/SeasonEventModalModel';
import { seasonEventView } from '../assets/scripts/ui/core/SeasonEventPopupController';
import { SEASON_PERSONALITY_EVENTS, type SeasonEventInstance } from '../assets/scripts/core/systems/SeasonPersonalityEvents';
import * as fs from 'fs';
import * as path from 'path';

const tr = (_key: string, zhTW: string, ...args: string[]): string => zhTW.split('{0}').join(args[0] ?? '');

export function createV63SmallFixesSuite(): TestSuite {
    const suite = new TestSuite('V63SmallFixes（v63 兩件小修）');

    suite.test('任務板那幾頁開著才收逛逛鈕；別的頁面與關著的不算', () => {
        for (const name of ['HallBoardHost', 'MissionBoardScreen', 'MissionDetailScreen', 'MissionRunningScreen']) {
            assert.isTrue(missionScreenOpen([{ name, activeInHierarchy: true }]), name);
            assert.isTrue(!missionScreenOpen([{ name, activeInHierarchy: false }]), name);
        }
        assert.isTrue(!missionScreenOpen([{ name: 'LobbyHallHost', activeInHierarchy: true }]));
        const scene = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(scene.indexOf("streetEntryGate.set('mission-screen', missionScreenOpen(children))") >= 0);
    });

    suite.test('每個季事件：標題不帶「黃金 -N」，花費仍寫在花費那行', () => {
        let paid = 0;
        for (const def of SEASON_PERSONALITY_EVENTS) {
            const instance = { eventId: def.id, generalId: 'g', generalName: '甲' } as unknown as SeasonEventInstance;
            const model = seasonEventModalModel(instance, seasonEventView(instance), tr);
            model.options.forEach((option, i) => {
                const cost = def.options[i as 0 | 1].effect.costGold;
                assert.isTrue(option.title.length > 0, def.id);
                if (!cost) return;
                paid++;
                assert.isTrue(option.title.indexOf(`-${cost}`) < 0, `${def.id} ${option.title}`);
                assert.isTrue(option.cost.indexOf(String(cost)) >= 0, `${def.id} ${option.cost}`);
            });
        }
        assert.isTrue(paid > 0, '沒有任何花錢的選項，檢查沒跑到');
    });

    suite.test('四語的花費括號都拿得掉；不是花費的括號保留', () => {
        const instance = { eventId: SEASON_PERSONALITY_EVENTS.find((d) => d.options[0].effect.costGold === 50)!.id, generalId: 'g', generalName: '甲' } as unknown as SeasonEventInstance;
        const titleOf = (label: string): string => seasonEventModalModel(instance, seasonEventView(instance, (key) => (key.endsWith('_A_LABEL') ? label : key)), tr).options[0].title;
        assert.equals('撥款犒賞', titleOf('撥款犒賞（黃金 -50）'));
        assert.equals('Reward them', titleOf('Reward them (Gold -50)'));
        assert.equals('撥款犒賞（大宴）', titleOf('撥款犒賞（大宴）'));
        assert.equals('撥款（黃金 -500）', titleOf('撥款（黃金 -500）'));
    });

    return suite;
}
