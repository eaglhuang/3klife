/**
 * GeneralPrefsWire.test.ts — 武將喜好表接到送禮、請喝茶、作息（PROG-2-12083）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import type { GeneralPrefs, GeneralPrefsTable } from '../assets/scripts/core/life/GeneralPrefs';
import {
    EARLY_SLOT_FIT, effectiveChronotype, resolveGiftTaste, teaInviteAffection, teaTasteOf, TEA_DISLIKE_MUL, TEA_LIKE_MUL,
} from '../assets/scripts/core/life/GeneralPrefsWire';
import { scoreScenes } from '../assets/scripts/core/life/LifeSceneChooser';
import { giftTasteOf } from '../assets/scripts/core/systems/GiftWorkAffection';
import { GiftReactionService } from '../assets/scripts/core/dialogue/GiftReactionService';
import type { LifeData, LifeGeneralState } from '../assets/scripts/core/life/types';
import { LIFE_GENERAL_PREFS } from '../assets/scripts/core/life/GeneralPrefsLoader';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
const lifeData: LifeData = {
    profiles: read('life-profile.json'), factors: read('life-factors.json'),
    scenes: read('life-scenes.json'), roster: read('life-roster.json'),
};

function prefs(over: Partial<GeneralPrefs>): GeneralPrefs {
    return { likes: ['tag_wine', 'tag_meat'], dislikes: ['tag_book'], places: ['mkt_tavern'], chronotype: 'normal', ...over };
}

export function createGeneralPrefsWireSuite(): TestSuite {
    const suite = new TestSuite('GeneralPrefsWire (PROG-2-12083)');

    // ── 送禮 ──
    suite.test('送禮喜好：prefs 有就用 prefs，查不到退回 life-profile 資料', () => {
        const table: GeneralPrefsTable = { zhang_fei: prefs({ likes: ['tag_tea', 'tag_horse'], dislikes: ['tag_wine'] }) };
        const fb = { likes: ['tag_meat'], dislikes: ['tag_book'] };
        assert.equals(JSON.stringify(['tag_tea', 'tag_horse']), JSON.stringify([...resolveGiftTaste(table, 'zhang_fei', fb).likes]));
        assert.equals(JSON.stringify(['tag_tea', 'tag_horse']), JSON.stringify([...resolveGiftTaste(table, 'zhang-fei', fb).likes]), '連字號 id 也要查得到');
        assert.equals(JSON.stringify(['tag_meat']), JSON.stringify([...resolveGiftTaste(table, 'nobody', fb).likes]));
        assert.equals(JSON.stringify(['tag_meat']), JSON.stringify([...resolveGiftTaste(null, 'zhang_fei', fb).likes]));
    });

    suite.test('giftTasteOf：不給 prefs 維持舊行為，給了就蓋過 life-profile', () => {
        const old = giftTasteOf('zhang-fei', []);
        const table: GeneralPrefsTable = { zhang_fei: prefs({ likes: ['tag_music', 'tag_horse'], dislikes: ['tag_tea'] }) };
        const wired = giftTasteOf('zhang-fei', [], table);
        assert.equals(JSON.stringify(['tag_music', 'tag_horse']), JSON.stringify([...wired.likes]));
        assert.equals(JSON.stringify(['tag_tea']), JSON.stringify([...wired.dislikes]));
        assert.equals(JSON.stringify([...old.likes]), JSON.stringify([...giftTasteOf('zhang-fei', [], {}).likes]), '表內沒有此武將退回 life-profile');
    });

    suite.test('GiftReactionService.levelOf：prefs 先判喜好／討厭，沒命中退回標籤檔 relation', async () => {
        const files: Record<string, unknown> = {
            'data/dialogue/gift/zh-TW/tag_wine': { 'zhang-fei': { relation: 'neutral', lines: { loved: ['L'], liked: ['K'], neutral: ['N'], disliked: ['D'] } } },
            'data/dialogue/generic/zh-TW': { gift: { loved: ['gL'], liked: ['gK'], neutral: ['gN'], disliked: ['gD'] } },
        };
        const loader = {
            load: async (p: string) => (p in files ? files[p] : null),
            release: () => undefined,
        };
        const table: GeneralPrefsTable = { zhang_fei: prefs({ likes: ['tag_wine', 'tag_meat'], dislikes: ['tag_tea'] }) };
        const svc = new GiftReactionService({
            loader: loader as never, locale: () => 'zh-TW', random: () => 0,
            prefs: (id) => table[id.replace(/-/g, '_')] ?? null,
        });
        await svc.ensureTag('tag_wine');
        assert.equals('loved', svc.levelOf('zhang-fei', 'tag_wine') ?? '', 'prefs 喜歡 → loved，即使檔案寫 neutral');
        assert.equals('disliked', svc.levelOf('zhang-fei', 'tag_tea') ?? '');
        assert.equals('loved', svc.pick('zhang-fei', 'tag_wine')?.level ?? '');
        assert.equals(null, svc.levelOf('zhang-fei', 'tag_book'), '未命中且標籤檔未載入回 null');
    });

    // ── 請喝茶 ──
    suite.test('請喝茶：喜歡茶好感加倍、討厭茶減半、其他與查不到照基本值', () => {
        const table: GeneralPrefsTable = {
            a: prefs({ likes: ['tag_tea', 'tag_book'] }),
            b: prefs({ likes: ['tag_wine', 'tag_meat'], dislikes: ['tag_tea'] }),
            c: prefs({}),
        };
        assert.equals('like', teaTasteOf(table, 'a'));
        assert.equals('dislike', teaTasteOf(table, 'b'));
        assert.equals('neutral', teaTasteOf(table, 'c'));
        assert.equals('neutral', teaTasteOf(table, 'nobody'));
        assert.equals(5 * TEA_LIKE_MUL, teaInviteAffection(table, 'a', 5));
        assert.equals(Math.floor(5 * TEA_DISLIKE_MUL), teaInviteAffection(table, 'b', 5));
        assert.equals(5, teaInviteAffection(table, 'c', 5));
        assert.equals(5, teaInviteAffection(table, 'nobody', 5));
        assert.equals(5, teaInviteAffection(null, 'a', 5));
        assert.equals(0, teaInviteAffection(table, 'a', -3), '負的基本值夾 0');
        assert.isTrue(teaInviteAffection(table, 'a', 5) > teaInviteAffection(table, 'c', 5), '喜歡茶要比較高');
    });

    // ── 作息 ──
    suite.test('作息：early／night 取 prefs，normal 與查不到照 life-profile', () => {
        const table: GeneralPrefsTable = { x: prefs({ chronotype: 'early' }), y: prefs({ chronotype: 'night' }), z: prefs({ chronotype: 'normal' }) };
        assert.equals('early', effectiveChronotype(table, 'x', 'day'));
        assert.equals('night', effectiveChronotype(table, 'y', 'day'));
        assert.equals('day', effectiveChronotype(table, 'z', 'day'));
        assert.equals('night', effectiveChronotype(table, 'z', 'night'), 'normal 照舊');
        assert.equals('day', effectiveChronotype(table, 'nobody', 'day'));
        assert.equals('night', effectiveChronotype(undefined, 'x', 'night'));
    });

    suite.test('作息接進挑場景：early 早上加重、night 套夜貓表、normal 分數與不給 prefs 完全相同', () => {
        const id = 'zhuge_liang';
        const state: LifeGeneralState = { generalId: id, faction: 'shu' };
        const base = lifeData.profiles.generals[id]?.chronotype ?? lifeData.profiles.defaults.chronotype;
        const withPrefs = (c: GeneralPrefs['chronotype']): LifeData => ({ ...lifeData, prefs: { [id]: prefs({ chronotype: c }) } });
        const run = (d: LifeData, seq: number) => scoreScenes({ data: d, state, quarter: 1, slotSeq: seq });
        const sig = (a: ReturnType<typeof run>) => JSON.stringify(a);
        for (let seq = 0; seq < 7; seq++) {
            assert.equals(sig(run(lifeData, seq)), sig(run(withPrefs('normal'), seq)), `normal 與未給 prefs 應相同（時段 ${seq}）`);
        }
        // early：時段 1（序號 0）有開門場景的分數，不低於同人用 day 表的結果，且至少一個更高
        const dayData: LifeData = { ...lifeData, profiles: { ...lifeData.profiles, generals: { ...lifeData.profiles.generals, [id]: { ...lifeData.profiles.generals[id], chronotype: 'day' } } } };
        const before = run(dayData, 0), after = run({ ...withPrefs('early'), profiles: dayData.profiles }, 0);
        const gain = after.filter((s) => s.score > (before.find((b) => b.sceneId === s.sceneId)?.score ?? 0));
        assert.isTrue(gain.length > 0, 'early 早上至少一個場景分數變高');
        assert.isTrue(EARLY_SLOT_FIT['1'] > 1 && EARLY_SLOT_FIT['6'] >= 1, 'early 早上加重、晚上不縮');
        // night：套夜貓表，和 life-profile 本來是 night 的結果相同
        const nightProfile: LifeData = { ...dayData, profiles: { ...dayData.profiles, generals: { ...dayData.profiles.generals, [id]: { ...dayData.profiles.generals[id], chronotype: 'night' } } } };
        for (const seq of [0, 4, 5]) {
            assert.equals(sig(run(nightProfile, seq)), sig(run({ ...withPrefs('night'), profiles: dayData.profiles }, seq)), `night 等同夜貓表（時段 ${seq}）`);
        }
        assert.isTrue(base === 'day' || base === 'night');
    });

    suite.test('LifeData 讀入 general-prefs 後，早起型與夜貓型作息不同（PROG-2-12111）', () => {
        // 早起型 zhuge_liang、夜貓型 zhang_fei；兩人 life-profile 都改成同一份預設（作息 day），差異只能來自喜好表
        const early = 'zhuge_liang', night = 'zhang_fei';
        const dayFor = (id: string): LifeData['profiles'] => ({
            ...lifeData.profiles,
            generals: { ...lifeData.profiles.generals, [id]: { ...lifeData.profiles.defaults } },
        });
        const schedule = (id: string, prefs: GeneralPrefsTable | undefined): string[] => {
            const data: LifeData = { ...lifeData, profiles: dayFor(id), prefs };
            const state: LifeGeneralState = { generalId: id, faction: 'shu' };
            return [0, 1, 2, 3, 4, 5, 6].map((seq) => JSON.stringify(scoreScenes({ data, state, quarter: 1, slotSeq: seq })));
        };
        assert.equals(JSON.stringify(schedule(early, undefined)), JSON.stringify(schedule(night, undefined)), '沒有喜好表時兩人作息應相同');
        assert.equals(LIFE_GENERAL_PREFS[early].chronotype, 'early');
        assert.equals(LIFE_GENERAL_PREFS[night].chronotype, 'night');
        const earlyWithPrefs = schedule(early, LIFE_GENERAL_PREFS);
        const nightWithPrefs = schedule(night, LIFE_GENERAL_PREFS);
        assert.isTrue(JSON.stringify(earlyWithPrefs) !== JSON.stringify(nightWithPrefs), '讀入喜好表後早起型與夜貓型排程應不同');
        assert.isTrue(JSON.stringify(earlyWithPrefs) !== JSON.stringify(schedule(early, undefined)), '早起型有喜好表後應與沒有時不同');
    });

    return suite;
}
