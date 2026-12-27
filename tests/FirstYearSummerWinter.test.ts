/**
 * FirstYearSummerWinter.test.ts — 第一年夏天聽說書（茶館）、冬天送年禮的指路
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { claimer, mountPanel, newGame, nextSeason, practice, withFlag } from './FirstYearSpringStreet.test';
import { setStorytellerSeasonSource, shopEntryItems, storytellerRuleOf } from '../assets/scripts/ui/life/LifeShopEntryKinds';
import { firstYearGoalTable } from '../assets/scripts/core/systems/FirstYearGoals';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { Year1GoalsController, year1PortraitLines } from '../assets/scripts/ui/core/Year1GoalsController';
import { isMarkedLine } from '../assets/scripts/core/systems/AdultGate';
import { year1CardFit } from '../assets/scripts/ui/core/Year1CardFit';

const ids = () => shopEntryItems({ venueId: 'mkt_teahouse', hasPerson: true, hasArt: false, practiceSpotIds: [] })!.map((i) => i.id);

/** 指定季節、指定已完成目標的卡片 */
function card(season: number, completed: string[]) {
    return new Year1GoalsController({
        session: { year1Goals: { completed, claimed: [], sprintRank: null }, currentYear: getYear1GoalTable().year } as never,
        claim: async () => ({ ok: false }) as never,
        t: (key) => key, toast: () => undefined,
        table: firstYearGoalTable(getYear1GoalTable(), season), focusSeason: () => season,
    }).getView();
}

/** 這一季以前（含）的目標，歲末結算除外 */
const doneThrough = (season: number) => firstYearGoalTable(getYear1GoalTable(), season).goals
    .filter((g) => !g.followingYear && g.season <= season && g.trigger.type !== 'year-end-rank').map((g) => g.id);

export function createFirstYearSummerWinterSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSummerWinter');

    suite.test('茶館聽書只在第一年夏天開，不掛「進去講書」；學府照舊', () => {
        try {
            for (const season of [null, 1, 3, 4]) {
                setStorytellerSeasonSource(() => season);
                assert.equals(null, storytellerRuleOf('mkt_teahouse'));
                assert.isFalse(ids().includes('story_listen'));
            }
            setStorytellerSeasonSource(() => 2);
            assert.isTrue(ids().includes('story_listen'));
            assert.isFalse(ids().includes('story_enter'));
            assert.isTrue(!!storytellerRuleOf('edu_academy'));
        } finally { setStorytellerSeasonSource(() => null); }
    });

    suite.test('接線：有人在的茶館拖少年進去也開選單；店門頁優先算少年', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.contains(scene, 'this.isFirstYearYouth(a.id)) this.openVenueChoice(a, o.venueId);');
        assert.contains(scene, 'const person = youth ?? here[0] ?? null;');
    });

    suite.test('六位少年拖進茶館的那句：提到酒的都在年齡閘標記裡', () => {
        for (const id of ['zhao-yun', 'huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang']) {
            const path = join(__dirname, `../assets/resources/data/grabdrop/${id}.json`);
            if (!existsSync(path)) continue; // 沒有專屬檔的用通用句
            const file = JSON.parse(readFileSync(path, 'utf8'));
            const raw = file.lines?.['place_like.teahouse'] ?? [];
            for (const line of ([] as string[]).concat(raw)) if (/酒|醉|釀/.test(line)) assert.isTrue(isMarkedLine(line), line);
        }
    });

    suite.test('夏天本季做完：指去茶館、有前往；春秋照舊沒有', () => {
        const summer = card(2, doneThrough(2));
        assert.equals('可帶少年到茶館聽說書', year1PortraitLines(summer).second);
        assert.equals('street', summer.nextAction);
        for (const season of [1, 3]) assert.equals(null, card(season, doneThrough(season)).nextAction);
    });

    suite.test('冬天夜襲打完：提送年禮，鈕仍是推進季節；夜襲前不換字', () => {
        const before = card(4, doneThrough(3));
        assert.isFalse(year1PortraitLines(before).second.includes('年禮'));
        const after = card(4, doneThrough(4));
        assert.equals('送份年禮，再推進季節', year1PortraitLines(after).second);
        assert.equals('season', after.nextAction);
        const fit = year1CardFit(null, 0.36);
        for (const view of [after, card(2, doneThrough(2))]) assert.isTrue(year1PortraitLines(view).second.length * fit.font <= fit.textWidth, year1PortraitLines(view).second);
    });

    suite.test('真開局推到夏天：卡片接得上', () => withFlag(true, async () => {
        const session = await newGame();
        const panel = await mountPanel();
        practice(session);
        await claimer(session).settle();
        await nextSeason(session);
        assert.isTrue(['street'].includes(panel.view().nextAction!));
    }));

    return suite;
}
