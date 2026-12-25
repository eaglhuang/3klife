import { TestSuite, assert } from '../../../../tests/TestRunner';
import { percentStatOf } from '../../../../assets/scripts/core/systems/StatLayers';
import { generals, makeSession, PlayerSaveService, MemoryStorageAdapter } from './common';
export function createStartLevelSuite(): TestSuite {
    const suite = new TestSuite('非名人武將起始技能等級不應因先練習而歸零');
    const stats = (g: any) => { const o: any = {}; for (const k of ['str', 'int', 'lea', 'pol', 'cha']) o[k] = percentStatOf(g, k as any) ?? 0; return o; };
    const setup = async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const s = makeSession(store);
        await s.startNewGameWithStarters(5, generals, {});
        s.enrollGenerals([generals.find((g: any) => g.id === 'zhang-chang-pu')]);
        return { s, store, id: 'zhang-chang-pu' };
    };
    suite.test('對照組：先開人物頁（帶屬性）→ 棋藝起始等級 >= 1', async () => {
        const { s, id } = await setup();
        const lv = s.lifeSkills.levels(id, stats(s.roster.find((g) => g.id === id)));
        console.log('  人物頁等級', JSON.stringify(lv));
        assert.isTrue((lv.chess_art ?? 0) >= 1);
    });
    suite.test('新入隊後先到街上練一次釣魚，再開人物頁，棋藝等級應相同', async () => {
        const base = await setup();
        const want = base.s.lifeSkills.levels(base.id, stats(base.s.roster.find((g) => g.id === base.id))).chess_art ?? 0;
        const { s, id, store } = await setup();
        s.applyLifeSkillPractice(id, 'fishing', { game: 'fishing', outcome: 'success', bonusRatio: 1, exp: 1 } as any);
        await s.save();
        const t = makeSession(store); await t.load();
        const got = t.lifeSkills.levels(id, stats(t.roster.find((g) => g.id === id))).chess_art ?? 0;
        assert.equals(want, got, '棋藝起始應為 Lv' + want + '，先練習並存讀檔後變 Lv' + got);
    });
    return suite;
}
