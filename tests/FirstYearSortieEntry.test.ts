/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * FirstYearSortieEntry — 第一年新流程首年還不能出征時，大廳按「出征」只說一句話、不進編制。
 * 真 GameSession（新流程存檔）＋ LobbyScene._chooseSortieMode 入口（其餘畫面呼叫全部攔掉）。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { assert, TestSuite } from './TestRunner';

const generals = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];
const ENCOUNTER = { id: 'yellow-turban-outskirts', name: 'yellow-turban-outskirts', enemyGeneralId: 'zhang-jiao', playerGeneralId: 'zhao-yun' };

async function withGame(flag: boolean, run: (session: any) => Promise<void>): Promise<void> {
    const holder = ServiceLoader as unknown as { instance: ServiceLoader | null };
    const previous = holder.instance;
    holder.instance = null;
    BloodlineGraph.getInstance().clear();
    configureFirstYearFlow({ firstYearRework: flag });
    try {
        const s = services();
        s.useEphemeralStorage();
        s.initialize();
        await s.session.startNewGameWithStarters(5, generals, { beautyGeneralId: 'diao-chan' });
        await run(s.session);
    } finally {
        configureFirstYearFlow(null);
        holder.instance = previous;
        BloodlineGraph.getInstance().clear();
    }
}

/** gameTime 回傳的是快照，改時間要走 GameClock.restore（同 DefenseBattle.test.ts 的做法） */
function setGameTime(session: any, year: number, season: number): void {
    const clock = (session as unknown as { _clock: { restore(state: unknown): void } })._clock;
    clock.restore({ ...session.gameTime, currentYear: year, currentSeason: season });
}

/** 大廳按出征：回報走到哪（'loadout'＝開編制、'battle'＝直接開戰）與跳出的提示 */
async function pressSortie(): Promise<{ where: string; toasts: string[] }> {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const scene = Object.create(LobbyScene.prototype);
    let where = '';
    const toasts: string[] = [];
    const off = services().event.on('SHOW_TOAST', (p: unknown) => { toasts.push(String((p as { message?: string }).message ?? '')); });
    Object.assign(scene, {
        _yearEndPrep: null,
        _quickSortiePopup: null,
        _sortieFromBattleEntry: false,
        _currentEncounter: () => ENCOUNTER,
        _askLordDefense: () => false,
        _seasonLockedNextHint: () => null,
        _loadoutGate: { needsLoadout: () => true },
        _openFirstBattleLoadout: async () => { where = 'loadout'; },
        _enterBattle: async () => { where = 'battle'; },
    });
    try { scene._chooseSortieMode(); } finally { off(); }
    // _chooseSortieMode 內的 void 非同步呼叫會在下一個微任務排完，等一下
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { where, toasts };
}

export function createFirstYearSortieEntrySuite(): TestSuite {
    const suite = new TestSuite('FirstYearSortieEntry');

    suite.test('新流程首年還不能出征：按出征不進編制、只顯示一句話', () => withGame(true, async (session) => {
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.isReworkSortieBarred(session.resolveLeadGeneralId(ENCOUNTER.playerGeneralId)), '前提：帶隊者這一戰出不了征');
        const { where, toasts } = await pressSortie();
        assert.equals('', where, '不該進編制也不該開戰');
        assert.equals(1, toasts.length);
        assert.equals('秋天黃巾才會來鬧事，先在城裡安頓下來吧。', toasts[0]);
    }));

    suite.test('第 2 年、無人能出戰：提示不可含「黃巾」（只講真正原因）', () => withGame(true, async (session) => {
        setGameTime(session, 2, 1);
        assert.isTrue(session.isReworkSave());
        const { where, toasts } = await pressSortie();
        assert.equals('', where, '不該進編制也不該開戰');
        assert.equals(1, toasts.length);
        assert.isFalse(toasts[0].includes('黃巾'), `提示不該提黃巾：${toasts[0]}`);
    }));

    suite.test('第一年秋天（季 3）、無人能出戰：提示不可含「黃巾」', () => withGame(true, async (session) => {
        setGameTime(session, 1, 3);
        const { toasts } = await pressSortie();
        assert.equals(1, toasts.length);
        assert.isFalse(toasts[0].includes('黃巾'), `提示不該提黃巾：${toasts[0]}`);
    }));

    suite.test('舊流程存檔按出征照舊進編制、不跳這句話', () => withGame(false, async (session) => {
        assert.isFalse(session.isReworkSave());
        const { where, toasts } = await pressSortie();
        assert.equals('loadout', where);
        assert.equals(0, toasts.length);
    }));

    return suite;
}
