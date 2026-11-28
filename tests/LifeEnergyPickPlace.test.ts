/**
 * LifeEnergyPickPlace.test.ts — 生活 v3：精力與作息時段、抓起放下建築反應（QLIFE-01 6.8.2／6.10，PROG-2-10301）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_LIFE_ENERGY, LifeEnergyBook, energyLevel, energySceneMul, isRestScene, slotDelta } from '../assets/scripts/core/life/LifeEnergy';
import { PickPlaceLedger, resolvePickPlace } from '../assets/scripts/core/life/PickPlaceReaction';
import { chooseScene, scoreScenes } from '../assets/scripts/core/life/LifeSceneChooser';
import { resolveProfile } from '../assets/scripts/core/life/LifeFactors';
import type { LifeData, LifeGeneralState, LifeSceneDef } from '../assets/scripts/core/life/types';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
const data: LifeData = {
    profiles: read('life-profile.json'), factors: read('life-factors.json'), scenes: read('life-scenes.json'), roster: read('life-roster.json'),
    energy: DEFAULT_LIFE_ENERGY,
};
const scene = (id: string): LifeSceneDef => data.scenes.scenes.find(s => s.id === id)!;
const prof = (id: string) => resolveProfile(data.profiles, id);

export function createLifeEnergyPickPlaceSuite(): TestSuite {
    const suite = new TestSuite('LifeEnergy / PickPlaceReaction (PROG-2-10301)');

    suite.test('資料：休息／睡覺場景都真的存在，i18n 四語系有反應台詞', () => {
        const ids = data.scenes.scenes.map(s => s.id);
        for (const id of [...DEFAULT_LIFE_ENERGY.sleepScenes, ...DEFAULT_LIFE_ENERGY.restScenes, ...Object.keys(DEFAULT_LIFE_ENERGY.sceneDelta)]) {
            assert.isTrue(ids.indexOf(id) >= 0, `不存在的場景 ${id}`);
        }
        const react = read('life-pickplace-scene-reactions.json');
        const keys: string[] = [];
        for (const k of ['love', 'neutral', 'hate', 'closed', 'full', 'tooTired']) keys.push(react[k].lineKey);
        keys.push(react.hateStreak.refuseLineKey);
        for (const t of Object.keys(react.traitVariant)) for (const v of Object.values(react.traitVariant[t])) keys.push(v as string);
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${loc}.json`), 'utf8'));
            for (const k of keys) assert.isTrue(!!d[k], `${loc} 缺 ${k}`);
        }
    });

    suite.test('時段結算：練武耗精力、夜貓夜裡耗得少；睡覺處深夜大回復；茶館澡堂回復', () => {
        const c = DEFAULT_LIFE_ENERGY;
        const barracks = scene('mil_barracks');
        const day = slotDelta(c, barracks, 6, 'day');
        const night = slotDelta(c, barracks, 6, 'night');
        assert.isTrue(day < night && night < 0, `日行傍晚後耗更多：${day} vs ${night}`);
        assert.equals(c.sleepGain.deepNight, slotDelta(c, scene('home_general'), 7, 'night'));
        assert.equals(c.sleepGain.otherSlot, slotDelta(c, scene('home_general'), 3, 'day'));
        assert.isTrue(slotDelta(c, scene('mkt_bath'), 5, 'day') > 0);
        assert.isTrue(slotDelta(c, scene('mkt_tavern'), 7, 'day') < slotDelta(c, scene('mkt_tavern'), 5, 'day'), '深夜沒睡覺額外扣');
    });

    suite.test('帳本：預設 80、上下限夾住、事件加減、快照可還原', () => {
        const b = new LifeEnergyBook();
        assert.equals(0.8, b.ratio('zhang_fei'));
        for (let i = 0; i < 20; i++) b.applySlot('zhang_fei', scene('mil_barracks'), 2, 'day');
        assert.equals(0, b.raw('zhang_fei'));
        assert.equals('exhausted', b.level('zhang_fei'));
        for (let i = 0; i < 5; i++) b.applySlot('zhang_fei', scene('home_general'), 7, 'day');
        assert.equals(100, b.raw('zhang_fei'));
        const after = b.applyEvent('zhang_fei', 'duel');
        assert.equals(100 + DEFAULT_LIFE_ENERGY.events.duel, after);
        assert.equals(after, b.applyEvent('zhang_fei', 'nope'), '未知事件不動');
        assert.equals(after, new LifeEnergyBook(DEFAULT_LIFE_ENERGY, b.snapshot()).raw('zhang_fei'));
    });

    suite.test('疲勞等級與場景乘數：累了偏向休息、遠離操練；精力夠不動', () => {
        const c = DEFAULT_LIFE_ENERGY;
        assert.equals('fresh', energyLevel(c, 90));
        assert.equals('ok', energyLevel(c, 50));
        assert.equals('tired', energyLevel(c, 20));
        assert.equals('exhausted', energyLevel(c, 5));
        assert.equals(1, energySceneMul(c, undefined, scene('mil_barracks')));
        assert.equals(1, energySceneMul(c, 60, scene('mil_barracks')));
        assert.isTrue(energySceneMul(c, 20, scene('mil_barracks')) < 1);
        assert.isTrue(energySceneMul(c, 20, scene('home_general')) > 1);
        assert.isTrue(isRestScene(c, scene('mkt_clinic')));
        assert.isTrue(!isRestScene(c, scene('mil_barracks')));
    });

    suite.test('挑場景接精力：精力耗盡的張飛下午，兵營分數降、自宅分數升，且仍可重現', () => {
        const base: LifeGeneralState = { generalId: 'zhang_fei', faction: 'shu' };
        const tired: LifeGeneralState = { ...base, energy: 5 };
        const score = (st: LifeGeneralState, id: string) => scoreScenes({ data, state: st, quarter: 1, slotSeq: 3 }).find(s => s.sceneId === id)!.score;
        assert.isTrue(score(tired, 'mil_barracks') < score(base, 'mil_barracks'));
        assert.isTrue(score(tired, 'home_general') >= score(base, 'home_general'));
        const a = chooseScene({ data, state: tired, quarter: 1, slotSeq: 3 });
        const b = chooseScene({ data, state: { ...tired }, quarter: 1, slotSeq: 3 });
        assert.equals(a.sceneId, b.sceneId);
    });

    suite.test('抓起放下：喜歡／普通／討厭三級，性格變體、道具加成', () => {
        const zf = prof('zhang_fei');
        const love = resolvePickPlace({ profile: zf, scene: scene('mkt_tavern'), slot: 5, occupants: 0 });
        assert.equals('love', love.kind);
        assert.equals(2, love.gestureChanceMul, '酒館有專屬酒罈道具');
        assert.equals(3, love.moodDelta);
        assert.equals(1, love.stayslots);
        const hate = resolvePickPlace({ profile: zf, scene: scene('gov_library'), slot: 3, occupants: 0, trait: 'Brave' });
        assert.equals('hate', hate.kind);
        assert.isTrue(hate.returns);
        assert.equals('life.pickplace.hate.brave', hate.lineKey);
        const zl = prof('zhuge_liang');
        assert.equals('love', resolvePickPlace({ profile: zl, scene: scene('gov_library'), slot: 3, occupants: 0 }).kind);
    });

    suite.test('抓起放下：打烊、客滿視為普通結果並自己走回；太累放操練場被拒、放休息處反而喜歡', () => {
        const zf = prof('zhang_fei');
        assert.equals('closed', resolvePickPlace({ profile: zf, scene: scene('gov_office'), slot: 6, occupants: 0 }).kind);
        const tav = scene('mkt_tavern');
        assert.equals('full', resolvePickPlace({ profile: zf, scene: tav, slot: 5, occupants: tav.capacity }).kind);
        const tooTired = resolvePickPlace({ profile: zf, scene: scene('mil_barracks'), slot: 2, occupants: 0, energy: 3 });
        assert.equals('tooTired', tooTired.kind);
        assert.isTrue(tooTired.returns);
        const rest = resolvePickPlace({ profile: zf, scene: scene('mkt_bath'), slot: 5, occupants: 0, energy: 3 });
        assert.equals('love', rest.kind);
        assert.equals('pickRestLove', rest.energyEvent);
        assert.isTrue(DEFAULT_LIFE_ENERGY.events[rest.energyEvent] > DEFAULT_LIFE_ENERGY.events.pickDrag);
    });

    suite.test('連續 3 次放進同一討厭場景：下一時段拒抓；換場景或其他結果清零', () => {
        const l = new PickPlaceLedger();
        assert.isTrue(!l.record('zhang_fei', 'gov_library', 'hate', 10));
        assert.isTrue(!l.record('zhang_fei', 'gov_library', 'hate', 10));
        assert.isTrue(l.record('zhang_fei', 'gov_library', 'hate', 10));
        assert.isTrue(!l.canPick('zhang_fei', 10));
        assert.isTrue(l.canPick('zhang_fei', 11));
        assert.isTrue(!l.record('zhang_fei', 'gov_library', 'hate', 12));
        assert.isTrue(!l.record('zhang_fei', 'gov_hall', 'hate', 12), '換場景重算');
        assert.isTrue(!l.record('zhang_fei', 'gov_hall', 'love', 12));
        assert.isTrue(!l.record('zhang_fei', 'gov_hall', 'hate', 12), '被其他結果清零');
    });

    return suite;
}
