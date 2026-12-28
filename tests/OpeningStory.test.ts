// @spec-source → 開場故事：女主角固定、打贏打輸都接得下去、信只寫發生過的事、預設關
import { firstYearCurrentStages, firstYearSeasonGateStageId, FIRST_YEAR_STORY_STAGE_ID, FIRST_YEAR_WINTER_RAID_ID } from '../assets/scripts/core/systems/FirstYearFlow';
import { pendingStreetYouths } from '../assets/scripts/core/systems/FirstYearMeet';
import { isAbducted } from '../assets/scripts/core/systems/OpeningStory';
import { TestSuite, assert } from './TestRunner';
import { nextOpeningEvent, openingHeroineOf, openingStoryFlagged, openingActivitiesOf, type OpeningFacts } from '../assets/scripts/core/systems/OpeningStory';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setFirstYearPreview } from '../assets/scripts/core/systems/FirstYearFlow';
import { seasonStoryCardModel } from '../assets/scripts/ui/core/SeasonStoryCardModel';
import script from '../assets/resources/data/opening-story-lines.json';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { homeCityId } from '../assets/scripts/core/world/CityStartOwners';
import generals from '../assets/resources/data/generals.json';
import { DEFAULT_LIFE_SKILLS, findLifeSkillDef } from '../assets/scripts/core/life/LifeSkills';

async function withFlag(on: boolean, body: (session: GameSession, store: MemoryStorageAdapter) => Promise<void>, extra = ''): Promise<void> {
    const host = globalThis as { location?: { search?: string } };
    const old = host.location;
    host.location = { search: on ? `?openingStory=1&firstYear=1${extra}` : '' };
    setPreviewUrlSwitches(true);
    setFirstYearPreview(true);
    try {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        const store = new MemoryStorageAdapter();
        session.setSaveService(new PlayerSaveService(store));
        await session.startNewGameWithStarters(20261105, generals as unknown as GeneralConfig[]);
        await body(session, store);
    } finally {
        setPreviewUrlSwitches(false);
        setFirstYearPreview(false);
        host.location = old;
    }
}

function walk(won: boolean): { steps: string[]; letter: readonly string[] } {
    const seen = new Set<string>();
    const facts: OpeningFacts = {
        clearedStageIds: won ? ['yellow-turban-outskirts'] : [], lostOpeningBattle: !won, seen: (id) => seen.has(id),
        activityDone: true, townUpgraded: true, nextActionDayReached: true, presentIds: ['zhao-yun', 'lu-su'],
    };
    const steps: string[] = [];
    let letter: readonly string[] = [];
    for (let e = nextOpeningEvent('p1', facts); e && steps.length < 9; e = nextOpeningEvent('p1', facts)) {
        steps.push(e.step);
        if (e.step === 'letter') letter = e.lineKeys;
        seen.add(e.seenId);
    }
    return { steps, letter };
}

export function createOpeningStorySuite(): TestSuite {
    const suite = new TestSuite('OpeningStory (開場故事)');

    suite.test('預設關，只認 openingStory=1', () => {
        assert.isFalse(openingStoryFlagged(''));
        assert.isFalse(openingStoryFlagged('?openingStory=10'));
        assert.isTrue(openingStoryFlagged('?openingStory=1'));
    });

    suite.test('同一存檔同一位；三位都抽得到；活動是現有的生活技能', () => {
        const picked = new Set(Array.from({ length: 60 }, (_, i) => openingHeroineOf(`player-${i}`)));
        assert.equals(3, picked.size);
        assert.equals(openingHeroineOf('p1'), openingHeroineOf('p1'));
        for (const id of Array.from(picked)) {
            for (const skill of openingActivitiesOf(id)) assert.isTrue(!!findLifeSkillDef(DEFAULT_LIFE_SKILLS, skill), skill);
        }
    });

    suite.test('打贏是獲救、打輸是脫身，之後都走完；信跟著寫；隊友只列在場的', () => {
        const win = walk(true);
        const lose = walk(false);
        assert.equals('rescued,invite,together,upgrade,letter', win.steps.join());
        assert.equals('escaped,invite,together,upgrade,letter', lose.steps.join());
        assert.isTrue(win.letter.some((k) => k.endsWith('.letter.body.m')) && !win.letter.some((k) => k.endsWith('.letter.escaped')));
        assert.isTrue(lose.letter.some((k) => k.endsWith('.letter.escaped')));
    });

    suite.test('沒打過仗不觸發；活動沒做完停在邀約後', () => {
        const base: OpeningFacts = { clearedStageIds: [], lostOpeningBattle: false, seen: () => false, activityDone: false, townUpgraded: false, nextActionDayReached: false, presentIds: [] };
        assert.equals(null, nextOpeningEvent('p1', base));
        assert.equals(null, nextOpeningEvent('p1', { ...base, seen: (id) => id !== 'OPENING_upgrade' }));
    });

    suite.test('被擄走的那位在名冊裡、不能出戰；看過獲救後可用；關著照舊', async () => {
        await withFlag(true, async (session) => {
            const id = session.openingAbductedId()!;
            assert.isTrue(['huang-yue-ying', 'cai-yan', 'sun-shang-xiang'].includes(id));
            assert.isTrue(session.roster.some((g) => g.id === id));
            assert.isTrue(session.checkSortieDeployable(id).reasons.includes('abducted'));
            assert.equals(null, session.nextOpeningStoryEvent());
            await session.markOpeningStorySeen('OPENING_rescue');
            assert.equals(null, session.openingAbductedId());
            assert.isFalse(session.checkSortieDeployable(id).reasons.includes('abducted'));
            const card = session.pendingSeasonStories()[0];
            assert.equals('OPENING_invite', card.id);
            const model = seasonStoryCardModel(card, (_k, zh) => zh)!;
            assert.equals('前往,知道了', model.options.map((o) => o.title).join());
            assert.equals(openingActivitiesOf(id)[0], card.goSkillId);
            await session.markOpeningStorySeen(card.id);
            assert.equals(null, session.nextOpeningStoryEvent());
            const skill = openingActivitiesOf(id)[0];
            const practice = { game: 'timing', outcome: 'success', bonusRatio: 0, exp: 10 };
            assert.isTrue(session.applyLifeSkillPractice('zhao-yun', skill, practice as never).ok);
            const together = session.pendingSeasonStories()[0];
            assert.equals('OPENING_together', together.id);
            await session.markOpeningStorySeen(together.id);
            const upgrade = session.nextOpeningStoryEvent()!;
            assert.equals('upgrade', upgrade.step);
            assert.equals(3, upgrade.companionIds.length);
            const said = seasonStoryCardModel(session.pendingSeasonStories()[0], (_k, zh) => zh)!.line;
            assert.isTrue(said.includes('趙雲：') && said.includes('城牆修固') && !said.includes('{'), said);
            await session.markOpeningStorySeen(upgrade.seenId);
            assert.equals(null, session.nextOpeningStoryEvent());
            assert.isTrue(session.applyLifeSkillPractice('lu-su', 'farming', practice as never).ok);
            (session as unknown as { _clearedStageIds: string[] })._clearedStageIds.push('yellow-turban-outskirts');
            const letter = seasonStoryCardModel(session.pendingSeasonStories()[0], (_k, zh) => zh)!.line;
            assert.isTrue(!letter.includes('{') && letter.includes('主公'), letter);
        });
        await withFlag(false, async (session) => { assert.equals(null, session.openingAbductedId()); });
    });

    suite.test('開城市系統：經驗不夠不升；夠了出升級鈕，按了才升級、接升級卡', () => withFlag(true, async (session) => {
        await session.setRivals(createRivalWorld());
        for (const id of ['OPENING_rescue', 'OPENING_invite', 'OPENING_activity', 'OPENING_together']) await session.markOpeningStorySeen(id);
        const home = homeCityId(session.playerHallMapSeat);
        assert.isTrue(!!session.cityExpView(home), '根據地要看得到城市經驗');
        assert.equals(null, session.nextOpeningStoryEvent());
        let done = 0;
        for (let season = 0; season < 12 && !session.cityExpView(home)!.canUpgrade; season++) {
            for (const skill of ['smithing', 'music_tea', 'hunting', 'farming', 'fishing', 'cooking_brew', 'weaving', 'pottery', 'carpentry', 'trading']) {
                for (const who of ['protagonist', 'zhao-yun', 'lu-su', 'guo-jia']) session.recordCityActivity(null, 'general', skill, who, true);
                done++;
            }
            if (!session.cityExpView(home)!.canUpgrade) await session.advanceSeason();
        }
        assert.isTrue(session.cityExpView(home)!.canUpgrade, `做了 ${done} 輪仍不能升：${JSON.stringify(session.cityExpView(home)!.exp)}`);
        const card = session.pendingSeasonStories()[0];
        assert.equals('OPENING_ready', card.id);
        assert.equals('升級,知道了', seasonStoryCardModel(card, (_k, zh) => zh)!.options.map((o) => o.title).join());
        assert.isTrue(session.applyCityUpgrade(card.goUpgradeCityId!).ok);
        assert.equals('upgrade', session.nextOpeningStoryEvent()!.step);
    }, '&cityTribute=1'));

    suite.test('開場獎勵：做完邀約活動就能按升級；只給一次，讀檔不重給', () => withFlag(true, async (session, store) => {
        await session.setRivals(createRivalWorld());
        for (const id of ['OPENING_rescue', 'OPENING_invite']) await session.markOpeningStorySeen(id);
        const home = homeCityId(session.playerHallMapSeat);
        const skill = session.pendingSeasonStories().length === 0 ? openingActivitiesOf(openingHeroineOf((session as unknown as { _npcPlayerId: string })._npcPlayerId))[0] : '';
        assert.isTrue(session.applyLifeSkillPractice('protagonist', skill, { game: 'timing', outcome: 'success', bonusRatio: 0, exp: 10 } as never).ok);
        const view = session.cityExpView(home)!;
        assert.isTrue(view.canUpgrade && view.exp.have === view.exp.need, JSON.stringify(view.exp));
        await session.markOpeningStorySeen('OPENING_together');
        assert.equals('ready', session.nextOpeningStoryEvent()!.step);
        await session.save();

        const again = new GameSession();
        again.setRosterStore(new InMemoryRosterStore([]));
        again.setSaveService(new PlayerSaveService(store));
        await again.load();
        await again.setRivals(createRivalWorld());
        const have = again.cityExpView(home)!.exp.have;
        assert.equals(view.exp.need, have, '讀檔後經驗要留著');
        (again as unknown as { _noteOpeningAction(id: string): void })._noteOpeningAction(skill);
        (again as unknown as { _grantOpeningTownExp(): void })._grantOpeningTownExp();
        assert.equals(have, again.cityExpView(home)!.exp.have);
        assert.isTrue(again.applyCityUpgrade(home).ok);
        assert.equals(0, again.cityExpView(home)!.exp.have, '升完不能再補');
        (again as unknown as { _grantOpeningTownExp(): void })._grantOpeningTownExp();
        assert.equals(0, again.cityExpView(home)!.exp.have);
    }, '&cityTribute=1'));

    suite.test('已經是小城就不給', () => withFlag(true, async (session) => {
        await session.setRivals(createRivalWorld());
        const home = homeCityId(session.playerHallMapSeat);
        (session as unknown as { _cityDev: object })._cityDev = { [home]: { scale: 'small', exp: 0, largeType: null } };
        (session as unknown as { _grantOpeningTownExp(): void })._grantOpeningTownExp();
        assert.equals(0, session.cityExpView(home)!.exp.have);
    }, '&cityTribute=1'));

    suite.test('黃巾提前到春天：打贏前擋換季、關卡只出這一關；打贏後秋天不重打、冬天夜襲照舊', () => {
        const S = FIRST_YEAR_STORY_STAGE_ID, none = new Set<string>(), won = new Set<string>([S]);
        const stages = [{ id: 'a' }, { id: S, firstYearStory: true }];
        for (const season of [1, 2, 3]) {
            assert.equals(S, firstYearSeasonGateStageId(true, 1, season, none, true));
            assert.equals(1, firstYearCurrentStages(stages, true, 1, season, none, true).length);
            assert.equals(null, firstYearSeasonGateStageId(true, 1, season, won, true));
        }
        assert.equals(null, firstYearSeasonGateStageId(true, 1, 1, none, false));
        assert.equals(null, firstYearSeasonGateStageId(true, 2, 1, none, true));
        assert.equals(FIRST_YEAR_WINTER_RAID_ID, firstYearSeasonGateStageId(true, 1, 4, won, true));
    });

    suite.test('春天快轉停下，打贏後可換季；被擄走的人不上街、不在初見名單', () => withFlag(true, async (session) => {
        assert.equals(FIRST_YEAR_STORY_STAGE_ID, session.seasonGateStageId());
        assert.isTrue(await session.advanceSeason().then(() => false, () => true), "沒打贏不能換季");
        const gone = session.openingAbductedId()!;
        assert.isTrue(!!gone && isAbducted(gone) && session.roster.some((g) => g.id === gone), 'A' + gone);
        assert.equals(-1, pendingStreetYouths(session).indexOf(gone));
        (session as unknown as { _clearedStageIds: string[] })._clearedStageIds.push(FIRST_YEAR_STORY_STAGE_ID);
        assert.equals(null, session.seasonGateStageId());
        assert.isTrue(!isAbducted(gone) && pendingStreetYouths(session).indexOf(gone) >= 0, 'B' + isAbducted(gone) + pendingStreetYouths(session) + session.firstMeetGeneralIds);
        await session.advanceSeason();
    }));

    suite.test('台詞表：六人都有、不含酒字', () => {
        const lines = Object.entries(script.lines as Record<string, string>);
        for (const id of ['huang-yue-ying', 'cai-yan', 'sun-shang-xiang', 'zhao-yun', 'guo-jia', 'lu-su']) assert.isTrue(lines.some(([k]) => k.includes(id)), id);
        assert.equals('', lines.filter(([, v]) => v.includes('酒')).map(([k]) => k).join());
    });

    return suite;
}
