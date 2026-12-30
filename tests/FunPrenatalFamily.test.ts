/**
 * FunPrenatalFamily.test.ts — 待產期家庭小事件（PROG-2-10327）
 *
 * TC-PF-01 題庫 8 則、資料 fail-fast；TC-PF-02 同種子同季同結果、跨季不重複；
 * TC-PF-03 孤兒題只在家裡有孤兒時出；TC-PF-04 二選一都有獎勵、無失敗，數值在規格範圍；
 * TC-PF-05 驗證／入帳／標記流程冪等、錯誤選項被擋；TC-PF-06 四語 i18n 齊備且不含禁用詞。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { emptyFunState, normalizeFunState } from '../assets/scripts/core/fun/FunState';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import {
    PRENATAL_FAMILY_CONFIG, commitPrenatalFamilyResolve, normalizePrenatalFamilyConfig, pendingPrenatalFamilyViews,
    pickPrenatalFamilyEvent, preparePrenatalFamilyClaim, prenatalFamilyGrantKey, queuePrenatalFamily,
} from '../assets/scripts/core/fun/FunPrenatalFamily';

const root = path.resolve(__dirname, '..');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FORBIDDEN = ['AI', '系統', '系统', '血統', '血统', '遺傳', '遗传'];

function table(loc: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/i18n', `${loc}.json`), 'utf8'));
}

function throws(fn: () => unknown): boolean {
    try { fn(); return false; } catch { return true; }
}

export function createFunPrenatalFamilySuite(): TestSuite {
    const suite = new TestSuite('FunPrenatalFamily (PROG-2-10327 待產期家庭小事件)');
    const cfg = PRENATAL_FAMILY_CONFIG;
    const rewardBundles = (JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/reward-config.json'), 'utf8')) as { bundles: Array<{ id: string; sources: string[]; effects: Array<Record<string, unknown>> }> }).bundles;
    const mother = [{ id: 'm1', remainingSeasons: 2 }];
    const clone = (): { schema: string; grantKeyFmt: string; events: Array<{ id: string; options: unknown[] }> } => JSON.parse(JSON.stringify({ schema: cfg.schema, grantKeyFmt: cfg.grantKeyFmt, events: cfg.events }));

    suite.test('TC-PF-01 題庫 8 則；資料壞掉直接丟錯', () => {
        assert.equals(8, cfg.events.length);
        assert.isTrue(throws(() => normalizePrenatalFamilyConfig({ schema: 'x' })));
        const bad = clone();
        bad.events[0].options.pop();
        assert.isTrue(throws(() => normalizePrenatalFamilyConfig(bad)));
        const dup = clone();
        dup.events[1].id = dup.events[0].id;
        assert.isTrue(throws(() => normalizePrenatalFamilyConfig(dup)));
    });

    suite.test('TC-PF-02 同種子同季固定、同季重排不變、同次待產兩季不重複', () => {
        const a = pickPrenatalFamilyEvent(cfg, 'uid', 'm1', 10, [], false);
        const b = pickPrenatalFamilyEvent(cfg, 'uid', 'm1', 10, [], false);
        assert.equals(a?.id, b?.id);
        const q1 = queuePrenatalFamily(cfg, {}, { mothers: mother, orphanIds: [], seasonNo: 10, seed: 'uid' });
        const again = queuePrenatalFamily(cfg, q1.state, { mothers: mother, orphanIds: [], seasonNo: 10, seed: 'uid' });
        assert.equals(JSON.stringify(q1.state), JSON.stringify(again.state));
        assert.equals(0, again.added.length);
        const q2 = queuePrenatalFamily(cfg, q1.state, { mothers: [{ id: 'm1', remainingSeasons: 1 }], orphanIds: [], seasonNo: 11, seed: 'uid' });
        assert.equals(1, q2.added.length);
        assert.isTrue(q1.state.m1.eventId !== q2.state.m1.eventId);
        // 產後（不再待產）的紀錄清掉
        const q3 = queuePrenatalFamily(cfg, q2.state, { mothers: [{ id: 'm1', remainingSeasons: 0 }], orphanIds: [], seasonNo: 12, seed: 'uid' });
        assert.equals(0, Object.keys(q3.state).length);
    });

    suite.test('TC-PF-03 孤兒題只在家裡有孤兒時出，友誼對象取自孤兒名單', () => {
        for (let season = 0; season < 60; season += 1) {
            const pick = pickPrenatalFamilyEvent(cfg, 'uid', 'm1', season, [], false);
            assert.isTrue(pick !== null && pick.requires === 'none');
        }
        let sawOrphan = false;
        for (let season = 0; season < 60; season += 1) {
            const q = queuePrenatalFamily(cfg, {}, { mothers: mother, orphanIds: ['o1', 'o2'], seasonNo: season, seed: 'uid' });
            const entry = q.state.m1;
            const event = cfg.events.find((e) => e.id === entry.eventId)!;
            if (event.requires === 'orphan') { sawOrphan = true; assert.isTrue(entry.friendId === 'o1' || entry.friendId === 'o2'); }
            else assert.equals('', entry.friendId);
        }
        assert.isTrue(sawOrphan);
    });

    suite.test('TC-PF-04 每題二選一都有獎勵、無失敗；套件來源 fun05、數值在規格範圍', () => {
        for (const event of cfg.events) {
            assert.equals(2, event.options.length);
            for (const option of event.options) {
                const bundle = rewardBundles.find((b) => b.id === option.bundleId);
                assert.isTrue(bundle !== undefined);
                assert.isTrue(bundle!.sources.includes('fun05'));
                const effect = bundle!.effects[0];
                if (effect.kind === 'spouseBond') assert.isTrue((effect.amount as number) >= 2 && (effect.amount as number) <= 5);
                else if (effect.kind === 'prenatalNickname') assert.equals(0.03, effect.weight);
                else { assert.equals('friendship', effect.kind); assert.equals(2, effect.amount); assert.equals('orphan', option.target); }
            }
        }
    });

    suite.test('TC-PF-05 驗證→入帳→標記：錯誤選項被擋、已處理不可再選、grantKey 依母親與季數', () => {
        const q = queuePrenatalFamily(cfg, {}, { mothers: mother, orphanIds: ['o1'], seasonNo: 7, seed: 'uid' });
        const eventId = q.state.m1.eventId;
        assert.equals(1, pendingPrenatalFamilyViews(cfg, q.state, 1).length);
        assert.isFalse(preparePrenatalFamilyClaim(cfg, q.state, 'm1', eventId, 'C').ok);
        assert.isFalse(preparePrenatalFamilyClaim(cfg, q.state, 'm1', 'PF_XX', 'A').ok);
        const ok = preparePrenatalFamilyClaim(cfg, q.state, 'm1', eventId, 'A');
        assert.isTrue(ok.ok);
        if (ok.ok) assert.equals('fun05.m1.7', ok.claim.grantKey);
        assert.equals('fun05.m1.7', prenatalFamilyGrantKey(cfg, 'm1', 7));
        const done = commitPrenatalFamilyResolve(q.state, 'm1');
        assert.equals(0, pendingPrenatalFamilyViews(cfg, done, 1).length);
        assert.isFalse(preparePrenatalFamilyClaim(cfg, done, 'm1', eventId, 'A').ok);
        // 存讀檔不重抽：序列化往返後狀態相同
        const fun = { ...emptyFunState(), prenatalFamily: q.state };
        const reloaded = normalizeFunState(JSON.parse(JSON.stringify(fun)));
        assert.equals(JSON.stringify(q.state), JSON.stringify(reloaded.prenatalFamily));
    });

    suite.test('TC-PF-06 四語 i18n 齊備，玩家可見文字不含禁用詞', () => {
        for (const loc of LOCALES) {
            const t = table(loc);
            for (const event of cfg.events) {
                const keys = [event.titleKey, event.descKey, ...event.options.flatMap((o) => [o.labelKey, o.resultKey])];
                for (const key of keys) {
                    assert.isTrue(typeof t[key] === 'string' && t[key] !== '');
                    for (const word of FORBIDDEN) assert.isFalse(t[key].includes(word));
                }
            }
        }
    });

    suite.test('TC-PF-07 配對當季就排出、讀檔同事件不重複發獎、下一季換另一題；配對關窗與母親文案', () => {
        const input = (seasonNo: number, remainingSeasons: number) => ({ mothers: [{ id: 'm1', remainingSeasons }], orphanIds: [] as string[], seasonNo, seed: 'uid' });
        // 配對完成（受孕當季）：關窗回大廳補排，當季就有待決
        const paired = queuePrenatalFamily(cfg, {}, input(20, 2));
        assert.equals(1, pendingPrenatalFamilyViews(cfg, paired.state, 1).length);
        const firstId = paired.state.m1.eventId;
        // 重讀同存檔：不重抽、事件相同
        const reload = (st: typeof paired.state): typeof paired.state => normalizeFunState(JSON.parse(JSON.stringify({ ...emptyFunState(), prenatalFamily: st }))).prenatalFamily;
        const again = queuePrenatalFamily(cfg, reload(paired.state), input(20, 2));
        assert.equals(firstId, again.state.m1.eventId);
        assert.equals(0, again.added.length);
        // 處理完存檔重讀：同季不再出現，也不能重複領獎
        const done = commitPrenatalFamilyResolve(paired.state, 'm1');
        const afterLoad = queuePrenatalFamily(cfg, reload(done), input(20, 2));
        assert.equals(0, pendingPrenatalFamilyViews(cfg, afterLoad.state, 1).length);
        assert.isFalse(preparePrenatalFamilyClaim(cfg, afterLoad.state, 'm1', firstId, 'A').ok);
        // 下一季：換另一題
        const next = queuePrenatalFamily(cfg, reload(done), input(21, 1));
        assert.equals(1, pendingPrenatalFamilyViews(cfg, next.state, 1).length);
        assert.isTrue(next.state.m1.eventId !== firstId);
        // 配對畫面關窗回大廳會補開小事件窗（共用同一個 open，不另開）
        const lobby = readLobbySceneSources();
        const closeFn = lobby.slice(lobby.indexOf('private _closeBondingSetup'), lobby.indexOf('private _refreshBondingSetup'));
        assert.isTrue(closeFn.includes('_childGrowthPopup?.open()'));
        // 母親不報年齡，改寫「待產中」，四語都有
        for (const loc of LOCALES) assert.isTrue(/\{0\}/.test(table(loc)['ui.child.growth.mother'] ?? ''));
    });

    return suite;
}
