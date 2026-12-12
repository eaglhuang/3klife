/**
 * DestinyOpeningController.test.ts — 新局宿命池流程（PROG-2-0645；PROG-2-2243 改為十連全收、單鍵確定）
 *
 * Unity 對照：像開局選角畫面的 Presenter 測試，點按鈕 → 檢查畫面欄位與 GameSession 結果。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { STARTER_GENERAL_IDS } from '../assets/scripts/core/services/StarterRosterService';
import { buildStarterYouth, getStarterYouthConfig, isYouthGeneral } from '../assets/scripts/core/services/StarterYouthService';

import { isDestinyStar } from '../assets/scripts/core/systems/DestinyPool';
import { DestinyOpeningController, DESTINY_INTRO, youthStatsText } from '../assets/scripts/ui/core/DestinyOpeningController';

const SEEDLING_ID = 'child_starter_seedling';

function readJson<T>(relative: string): T {
    return JSON.parse(readFileSync(join(__dirname, '..', relative), 'utf8')) as T;
}

const generals = readJson<GeneralConfig[]>('assets/resources/data/generals.json');
const heroPool = readJson<GachaConfig[]>('assets/resources/data/gacha-config.json').find(c => c.poolId === 'destiny-pool')!;

function newSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.99);
    return session;
}

function makeController(config: GachaConfig = heroPool, session = newSession(), started: string[] = []) {
    const controller = new DestinyOpeningController({
        config: () => config,
        generals: () => generals,
        session,
        random: () => 0.3,
        seed: () => 7,
        onStarted: (id) => { started.push(id); },
    });
    return { controller, session, started };
}

export function createDestinyOpeningControllerSuite(): TestSuite {
    const suite = new TestSuite('DestinyOpeningController (宿命池：十連全收、單鍵確定)');

    suite.test('轉一輪：十位不重複、恰一位宿命名將，核心就是那位', () => {
        const { controller } = makeController();
        assert.isTrue(controller.roll());
        const view = controller.getView();
        assert.equals(10, new Set(view.rolledIds).size);
        const stars = view.rolledIds.filter(isDestinyStar);
        assert.equals(1, stars.length);
        assert.equals(stars[0], view.coreId);
        assert.equals(DESTINY_INTRO[view.coreId as keyof typeof DESTINY_INTRO].quote, view.quote);
    });

    suite.test('重轉免費不限次數，每輪仍恰一位名將', () => {
        const { controller } = makeController();
        assert.isFalse(controller.reroll(), '還沒轉不能重轉');
        controller.roll();
        for (let i = 1; i <= 5; i++) {
            assert.isTrue(controller.reroll());
            assert.equals(i, controller.getView().resets);
            assert.equals(1, controller.getView().rolledIds.filter(isDestinyStar).length);
        }
    });

    suite.test('確定：不用點選，十位全部入名冊，本輪名將當核心主將', async () => {
        const { controller, session, started } = makeController();
        assert.isFalse(await controller.confirm(), '還沒轉不能確定');
        controller.roll();
        const view = controller.getView();
        assert.isTrue(await controller.confirm());
        assert.isTrue(controller.started);
        assert.equals(view.coreId, session.leadGeneralId);
        assert.equals(view.coreId, started[0]);
        assert.equals([...view.rolledIds].sort().join(','), session.roster.filter(g => !isYouthGeneral(g) && g.id !== SEEDLING_ID).map(g => g.id).sort().join(','));
        assert.equals(1, session.roster.filter(g => isYouthGeneral(g)).length, '新開局恰有一位少年名將');
        assert.equals(1, session.roster.filter(g => g.id === SEEDLING_ID).length, '新開局恰有一位 7 歲幼苗（PROG-2-10058）');
        assert.equals(undefined, session.roster.find(g => g.id === 'starter-royal-child'), '不再送 4 歲宗室幼苗');
        assert.isFalse(controller.reroll(), '確定後不能再重轉');
        assert.isFalse(await controller.confirm(), '不能重複開局');
    });

    suite.test('確定前先三選一挑少年名將：選誰就送誰，名單照設定', async () => {
        const offered: string[][] = [];
        const controller = new DestinyOpeningController({
            config: () => heroPool, generals: () => generals, session: newSession(),
            random: () => 0.3, seed: () => 7, onStarted: () => undefined,
            pickYouth: async (options) => { offered.push(options.map(o => o.id)); return 'zhuge-liang'; },
        });
        controller.roll();
        assert.isTrue(await controller.confirm());
        assert.equals('zhao-yun,guan-yu,zhuge-liang', offered[0].join(','));
        const youth = (controller as unknown as { _deps: { session: GameSession } })._deps.session.roster.filter(g => isYouthGeneral(g));
        assert.equals('zhuge-liang', youth[0].id);
        assert.equals(14, youth[0].age);
    });

    suite.test('開局失敗退回已抽狀態，可以再按確定', async () => {
        const session = newSession();
        let fail = true;
        const original = session.startNewGameWithStarters.bind(session);
        session.startNewGameWithStarters = async (...args: Parameters<typeof original>) => {
            if (fail) throw new Error('boom');
            return original(...args);
        };
        const { controller } = makeController(heroPool, session);
        controller.roll();
        assert.isFalse(await controller.confirm());
        assert.isTrue(controller.getView().message.includes('開局失敗'));
        assert.equals('rolled', controller.state.phase);
        fail = false;
        assert.isTrue(await controller.confirm());
        assert.isTrue(controller.started);
    });

    suite.test('少年挑選：每位少年帶武力／智力／統率，數值等於 buildStarterYouth 算出的少年版', () => {
        const { controller } = makeController();
        const options = controller.youthOptions();
        assert.equals(getStarterYouthConfig().candidates.length, options.length);
        for (const option of options) {
            const adult = generals.find(g => g.id === option.id)!;
            const youth = buildStarterYouth(adult) as unknown as { stats: Record<string, number> };
            assert.equals(Math.round(youth.stats.str), option.stats.str, `${option.id} str`);
            assert.equals(Math.round(youth.stats.int), option.stats.int, `${option.id} int`);
            assert.equals(Math.round(youth.stats.lea), option.stats.lea, `${option.id} lea`);
        }
        assert.equals('武力 1　智力 2　統率 3', youthStatsText({ stats: { str: 1, int: 2, lea: 3 } }, '武力 {0}　智力 {1}　統率 {2}'));
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = readJson<Record<string, string>>(`assets/resources/i18n/${locale}.json`);
            assert.isTrue(['{0}', '{1}', '{2}'].every(token => (table['ui.opening.youth_pick.stats'] ?? '').includes(token)), locale);
        }
    });

    suite.test('六位名將都有台詞', () => {
        for (const id of STARTER_GENERAL_IDS) assert.isTrue(!!DESTINY_INTRO[id].quote, id);
    });

    return suite;
}
