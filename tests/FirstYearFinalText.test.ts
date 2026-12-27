/**
 * 第一年文字定稿（總PM 12/27）：只改第一年；舊存檔與第二年起照舊。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { seasonStoryCardModel } from '../assets/scripts/ui/core/SeasonStoryCardModel';
import { FIRST_YEAR_ZUMAO_CARD } from '../assets/scripts/core/systems/FirstYearFlow';
import { firstYearGoalTable, withFirstYearZh } from '../assets/scripts/core/systems/FirstYearGoals';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';
import { setFirstYearLineSkipSource } from '../assets/scripts/core/systems/FirstYearLineSkip';
import { firstYearSeasonGateStageId, firstYearWinterRaidDue, FIRST_YEAR_WINTER_RAID_ID } from '../assets/scripts/core/systems/FirstYearFlow';
import { FIRST_YEAR_MOMENTS } from '../assets/scripts/ui/core/FirstYearMoments';
import { ceremonyText, setFirstYearSaveSource, FIRST_YEAR_CEREMONY_TEXT } from '../assets/scripts/core/systems/FirstYearText';
import { firstYearOpeningLetterBody } from '../assets/scripts/core/systems/OpeningLetter';
import { introPanelsFor, INTRO_PANELS } from '../assets/scripts/core/systems/NewPlayerOpening';

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf-8');

export function createFirstYearFinalTextSuite(): TestSuite {
    const suite = new TestSuite('FirstYearFinalText');

    suite.test('19 祖茂卡：台詞在前、旁白收尾', () => {
        const card = seasonStoryCardModel(FIRST_YEAR_ZUMAO_CARD, (_key, zh) => zh)!;
        assert.isTrue(card.line.endsWith(FIRST_YEAR_ZUMAO_CARD.bodyZh));
        assert.isTrue(card.line.startsWith(FIRST_YEAR_ZUMAO_CARD.lineZh[0]));
    });

    suite.test('13 熟人怎麼交', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.isTrue(keys.includes('year1.first.friend.action_v2'), 'year1.first.friend.action_v2');
        assert.equals('多找一位少年聊天、送禮，交情到 20（熟人）', zh('year1.first.friend.action_v2'));
    });

    suite.test('16 目標用店裡的按鈕名', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.isTrue(keys.includes('year1.first.learn.errand_guild_v2'), 'year1.first.learn.errand_guild_v2');
        assert.equals('到公會打工，或到店裡按「免費練習」練一次', zh('year1.first.learn.errand_guild_v2'));
        assert.isTrue(keys.includes('year1.first.work.summer_guild_v2'), 'year1.first.work.summer_guild_v2');
        assert.equals('夏天到店裡按「免費練習」練一次，或到公會打工', zh('year1.first.work.summer_guild_v2'));
    });

    suite.test('18 打雜也算找到活路', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.isTrue(keys.includes('year1.first.learn.name_v2'), 'year1.first.learn.name_v2');
        assert.equals('找份活路', zh('year1.first.learn.name_v2'));
        assert.isTrue(keys.includes('year1.first.learn.toast_v2'), 'year1.first.learn.toast_v2');
        assert.equals('有著落了！', zh('year1.first.learn.toast_v2'));
    });

    suite.test('25 打工提示不與春季卡撞句', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.isTrue(keys.includes('year1.first.work.toast_v2'), 'year1.first.work.toast_v2');
        assert.equals('幫上忙了！管事記你一筆。', zh('year1.first.work.toast_v2'));
    });

    suite.test('24 目標用字統一城郊、黃巾夜襲', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.isTrue(keys.includes('year1.first.defend.name_v2'), 'year1.first.defend.name_v2');
        assert.equals('守住城郊', zh('year1.first.defend.name_v2'));
        assert.isTrue(keys.includes('year1.first.defend.sortie_v2'), 'year1.first.defend.sortie_v2');
        assert.equals('黃巾來了，回大廳按「出征」打城郊一仗', zh('year1.first.defend.sortie_v2'));
        assert.isTrue(keys.includes('year1.first.raid.name_v2'), 'year1.first.raid.name_v2');
        assert.equals('黃巾夜襲', zh('year1.first.raid.name_v2'));
        assert.isTrue(keys.includes('year1.first.raid.action_v2'), 'year1.first.raid.action_v2');
        assert.equals('打退黃巾夜襲', zh('year1.first.raid.action_v2'));
    });

    suite.test('22 歲末目標指向歲末典禮', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.isTrue(keys.includes('year1.first.year_end.action_v2'), 'year1.first.year_end.action_v2');
        assert.equals('過完冬天，看歲末典禮', zh('year1.first.year_end.action_v2'));
    });

    suite.test('10 冬天說清楚怎麼送禮', () => {
        const zh = withFirstYearZh((key) => key);
        const goals = firstYearGoalTable(getYear1GoalTable(), 4).goals;
        const keys = goals.flatMap((g) => [g.nameKey, g.actionKey, g.toastKey]);
        assert.equals('到店裡做一件手藝，點少年選「送禮」，再推進季節', zh('year1.first.winter_gift_v2'));
        assert.equals('送禮，再推進季節', zh('year1.first.winter_gift_short_v2'));
    });

    suite.test('12 雜差做過的版本不提打工', () => {
        const src = read('assets/scripts/ui/core/Year1GoalsController.ts');
        for (const text of ['這一季的正事做完了。還可以練手藝，或推進季節', '可練手藝，或推進季節']) { assert.isTrue(src.includes(text)); assert.isFalse(text.includes('打工')); }
        assert.isTrue(src.includes('this._ports.errandDone?.() === true'));
    });

    suite.test('17 第一年統一叫公會', () => {
        const i18n = new I18nSystem();
        try {
            setFirstYearLineSkipSource(() => true);
            assert.equals('公會', i18n.t('life.scene.mkt_guild'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('life.scene.mkt_guild', i18n.t('life.scene.mkt_guild'));
            setFirstYearLineSkipSource(() => true);
            assert.equals('公會', i18n.t('life.throw.zone.gld'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('life.throw.zone.gld', i18n.t('life.throw.zone.gld'));
            setFirstYearLineSkipSource(() => true);
            assert.equals('公會管事', i18n.t('life.resident.npc_10.role'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('life.resident.npc_10.role', i18n.t('life.resident.npc_10.role'));
            setFirstYearLineSkipSource(() => true);
            assert.equals('公會的規矩要守，大家才好做生意。', i18n.t('life.scene_line.mkt_guild.2'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('life.scene_line.mkt_guild.2', i18n.t('life.scene_line.mkt_guild.2'));
            setFirstYearLineSkipSource(() => true);
            assert.equals('在公會打聽消息', i18n.t('life.routine.place.mkt_guild'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('life.routine.place.mkt_guild', i18n.t('life.routine.place.mkt_guild'));
            setFirstYearLineSkipSource(() => true);
            assert.equals('這陣子沒有雜差', i18n.t('life.street_shop.mkt_guild'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('life.street_shop.mkt_guild', i18n.t('life.street_shop.mkt_guild'));
        } finally { setFirstYearLineSkipSource(null); }
    });

    suite.test('14 好感段第一年叫熟人', () => {
        const i18n = new I18nSystem();
        try {
            setFirstYearLineSkipSource(() => true);
            assert.equals('熟人', i18n.t('ui.general.ux.friend_acquaint'));
            setFirstYearLineSkipSource(() => false);
            assert.equals('ui.general.ux.friend_acquaint', i18n.t('ui.general.ux.friend_acquaint'));
        } finally { setFirstYearLineSkipSource(null); }
    });

    suite.test('9 年關夜襲：不再說最後一夜；打贏後不擋、不再彈', () => {
        const lobby = read('assets/scripts/ui/scenes/LobbyScene.ts');
        assert.isTrue(lobby.includes('年關夜襲'));
        assert.isFalse(lobby.includes('今年最後一夜'));
        assert.isFalse(read('assets/scripts/ui/core/SeasonPlateCardModel.ts').includes('最後一夜'));
        assert.equals(null, firstYearSeasonGateStageId(true, 1, 4, [FIRST_YEAR_WINTER_RAID_ID]));
        assert.isFalse(firstYearWinterRaidDue(true, 1, 4, [FIRST_YEAR_WINTER_RAID_ID]));
    });

    suite.test('15、24 當下卡片：不寫獲得稱號，用城郊', () => {
        const text = Object.values(FIRST_YEAR_MOMENTS).map((m) => m.title[1] + m.body[1]).join();
        assert.isFalse(text.includes('獲得稱號') || text.includes('城外'));
        assert.isTrue(text.includes('街坊開始叫你「熟臉孔」'));
    });

    suite.test('21 歲末盤點合計銀兩', () => {
        assert.isTrue(FIRST_YEAR_MOMENTS.yearEnd.body[1].includes('銀兩 +70（歲末銀 20、紅封 50）'));
        assert.equals(70, FIRST_YEAR_MOMENTS.yearEnd.silver);
    });

    suite.test('11 引導卡不再說換季後才打工', () => {
        const src = read('assets/scripts/ui/core/FirstYearOnboardingCard.ts');
        assert.isTrue(src.includes('先到公會打雜或學門手藝、認識六位少年'));
        assert.isFalse(src.includes('換季後打工'));
    });

    suite.test('2 大街第一年：標題與回話鈕照定稿', () => {
        const src = read('assets/scripts/ui/coreux/FirstYearMeetPage.ts');
        for (const text of ['一起上街去', '走，一起逛逛']) assert.isTrue(src.includes(text), text);
        assert.isFalse(src.includes('很高興認識'));
    });

    suite.test('2 歲末典禮第一年三句照定稿；第二年與舊存檔照舊', () => {
        const t = (key: string) => key;
        try {
            setFirstYearSaveSource(() => true);
            for (const line of ['roast', 'hintOut', 'crowdWin3'] as const) {
                assert.equals(FIRST_YEAR_CEREMONY_TEXT[line][1].includes('{') ? ceremonyText(1, line, 'old', t, '我', '2', '3') : FIRST_YEAR_CEREMONY_TEXT[line][1], ceremonyText(1, line, 'old', t, '我', '2', '3'));
                assert.equals('old', ceremonyText(2, line, 'old', t));
            }
            assert.equals('我先預約明年的慶功宴，烤雞誰請客？', ceremonyText(1, 'crowdWin3', 'old', t, '我'));
            assert.isTrue(ceremonyText(1, 'roast', 'old', t).includes('今年先坐台下鼓掌。別急，台階我已經幫你擦好了，明年上來踩！'));
            assert.isTrue(ceremonyText(1, 'hintOut', 'old', t, '2', '3', '4').endsWith('多交朋友、多練本事，明年再來衝榜！'));
            setFirstYearSaveSource(() => false);
            assert.equals('old', ceremonyText(1, 'roast', 'old', t));
        } finally { setFirstYearSaveSource(null); }
    });

    suite.test('2 開場信與長卷第一年照定稿；舊流程照舊', () => {
        const ending = '六位少年已經在門口吵著誰先報到。準備好了，就按下：推開大門。';
        assert.equals('甲\n\n' + ending, firstYearOpeningLetterBody('甲\n\n準備好了，就按下：啟動宿命轉蛋。', ending));
        assert.isTrue(read('assets/scripts/ui/scenes/LobbyScene.ts').includes(ending));
        const first = introPanelsFor(true, (_key, zh) => zh);
        assert.isTrue(first[1].text.endsWith('六位少年正在等你。'));
        assert.isFalse(first[3].text.includes('轉蛋'));
        assert.equals('推開大門', first[3].button);
        const old = introPanelsFor(false, (_key, zh) => zh);
        assert.equals(INTRO_PANELS.map((p) => p.text + p.button).join(), old.map((p) => p.text + p.button).join());
    });

    suite.test('20 阿米入學提示接上，新流程存檔不叫少主', () => {
        assert.isTrue(read('assets/scripts/core/managers/ServiceLoader.ts').includes('setAmiArrivalQuery(() => this.session.isReworkSave() && this.session.hasMetAmi());'));
        const i18n = new I18nSystem();
        try {
            setFirstYearSaveSource(() => true);
            assert.equals('阿米：選好少年和教官，按「入學」就能開始。每回合訓練或休息，36 回合後結業。', i18n.t('ui.academy.flow.enroll.ami_hint'));
            setFirstYearSaveSource(() => false);
            assert.equals('ui.academy.flow.enroll.ami_hint', i18n.t('ui.academy.flow.enroll.ami_hint'));
        } finally { setFirstYearSaveSource(null); }
    });

    suite.test('8 第一年初見：沒有把玩家當失憶旅人的句子，六少年各留一句', () => {
        const lines = JSON.parse(read('assets/resources/data/recruit-lines/zh-TW/first_meet_protagonist.json'));
        const skip = new Set(JSON.parse(read('assets/resources/data/first-year-skip-lines.json')).sources['recruit-lines/first_meet_protagonist']['zh-TW']);
        for (const id of Object.keys(lines)) for (const line of lines[id].filter((l: string) => !skip.has(l.trim()))) {
            assert.isFalse(/旅人|失憶|不記得|不老|不死/.test(line), `${id} ${line}`);
        }
        for (const id of JSON.parse(read('assets/resources/data/first-year-flow.json')).youthIds) assert.isTrue(lines[id].some((l: string) => !skip.has(l)), id);
    });

    return suite;
}
