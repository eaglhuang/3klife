/**
 * LifeReview1222.test.ts — 生活圈審查 1222（PROG-2-12661）
 * 季序（街頭奇遇、市集、稱讚、消費次數）、街頭事件武將 id、技能經驗顯示、套用後才存、wallet.earn 失敗、
 * 作息一致、街頭挑店順序（用真實設定檔）、不走動者需求回補、精力記憶體保留。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { absoluteLifeSeason } from '../assets/scripts/core/life/LifeClock';
import {
    clampStaleSeasonStamps, createStreetEncounterState, rollMinor, type StreetEncounterData,
} from '../assets/scripts/core/life/StreetEncounterRoller';
import {
    LifeStreetEventModel, normalizeStreetEventState, type StreetEventData, type StreetEventOutcome,
} from '../assets/scripts/ui/life/LifeStreetEventModel';
import { applyStreetEventOutcome, StreetEventPicker, type StreetEventApplyDeps, type StreetEventApplyResult } from '../assets/scripts/ui/life/LifeStreetEventApply';
import { splitLifeSkillsSave, realGeneralKeyOf, type LifeSkillsSave } from '../assets/scripts/core/life/LifeWorks';
import { earnEncounterSilver } from '../assets/scripts/core/life/StreetEncounterReward';
import { resolvePickPlace } from '../assets/scripts/core/life/PickPlaceReaction';
import { energyChronotypeOf } from '../assets/scripts/core/life/GeneralPrefsWire';
import { resolveProfile } from '../assets/scripts/core/life/LifeFactors';
import { DEFAULT_LIFE_ENERGY, LifeEnergyBook } from '../assets/scripts/core/life/LifeEnergy';
import { StreetNeedBook, satisfyNeedsAtVenue, DEFAULT_STREET_NEED, type StreetNeedConfig } from '../assets/scripts/ui/life/StreetNeedBook';
import { pickVenueByPriority } from '../assets/scripts/ui/life/StreetVenuePicker';
import { scheduledSceneFor, type LifeScheduleFile } from '../assets/scripts/ui/life/LifeScheduleModel';
import type { PersonaVenueConfig } from '../assets/scripts/ui/life/StreetPersonaVenue';
import type { GeneralPrefsTable } from '../assets/scripts/core/life/GeneralPrefs';
import type { LifeSceneDef } from '../assets/scripts/core/life/types';

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
const src = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ENC = read('street-encounters.json') as StreetEncounterData;
const EVENTS = read('life-street-events.json') as StreetEventData;
const always = () => 0;
const ctx = (season: number) => ({ sceneId: 'mkt_street', timeOfDay: 'dusk', season, firstStreetVisit: false });

const okDeps = (log: string[], over: Partial<StreetEventApplyDeps> = {}): StreetEventApplyDeps => ({
    hasGeneral: (id) => id === 'liu-bei',
    settle: async (a) => { log.push(`settle:${a.generalId}:${a.friendship}:${a.silver}`); return { ok: true }; },
    practice: (g, s, e) => { log.push(`practice:${g}:${s}:${e}`); return { ok: true }; },
    save: async () => { log.push('save'); },
    ...over,
});
const outcome = (generalId: string, effect: StreetEventOutcome['effect']): StreetEventOutcome => ({ eventId: 'e', generalId, replyKey: 'life.street_event.x', effect });

export function createLifeReview1222Suite(): TestSuite {
    const suite = new TestSuite('LifeReview1222 (生活圈審查 PROG-2-12661)');

    // ── 1/2/9 季序 ──
    suite.test('絕對季序：取遊戲時鐘的 totalSeasonsElapsed，debug 換季偏移會加上去，壞值退 0', () => {
        assert.equals(12, absoluteLifeSeason(12, 0));
        assert.equals(14, absoluteLifeSeason(12, 2));
        assert.equals(0, absoluteLifeSeason(Number.NaN, 0));
        assert.equals(0, absoluteLifeSeason(1, -5));
    });

    suite.test('場景與街頭原型：奇遇、市集、稱讚、消費次數都不再用恆為 1 的 this.quarter 當季別', () => {
        const scene = src('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(/runLifeMarketSlot\(\{ season: this\.absSeason\(\)/.test(scene), '市集');
        assert.isTrue(/setOnStreet\(onStreet, this\.absSeason\(\)/.test(scene), '奇遇');
        assert.isTrue(/runLifeSkillUpPraise\(generalId, skillId, lv, this\.absSeason\(\)\)/.test(scene), '稱讚');
        assert.isTrue(!/\$\{this\.quarter\}`/.test(scene.replace(/seasonOfQuarter/g, '')) || !/consumeCounts[\s\S]{0,80}this\.quarter/.test(scene), '消費次數');
        for (const m of scene.matchAll(/const key = `([^`]+)`;/g)) assert.isTrue(!m[1].includes('this.quarter'), `key 不可含 this.quarter：${m[1]}`);
        const street = src('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.isTrue(!/tryPraiseAny\([^;]*this\.quarter, /.test(street), '街頭原型稱讚');
    });

    suite.test('舊存檔：季別曾恆為 1 的冷卻與婉拒記錄，換成大季序後自然解除（不會永久鎖住）', () => {
        const st = createStreetEncounterState(1);
        st.minorUsed = 4;
        st.lastSeenSeason = { broken_cart: 1, hurt_traveler: 1 };
        st.declinedUntil = { broken_cart: 3, hurt_traveler: 3 };
        const e = rollMinor(ENC, st, ctx(12), always);
        assert.isTrue(e !== null, '第 12 季應能再遇到奇遇');
        assert.equals(1, st.minorUsed, '換季後本季計數歸零');
    });

    suite.test('記錄的季比現在還後面（現在季序較小）：夾回現在，冷卻照跑完就解除', () => {
        const st = createStreetEncounterState(50);
        st.lastSeenSeason = { broken_cart: 50, hurt_traveler: 50 };
        st.declinedUntil = { broken_cart: 999, hurt_traveler: 999 };
        const e = rollMinor(ENC, st, ctx(3), always);
        assert.isTrue(e !== null, '不可因記錄在未來而永久鎖住');
        assert.isTrue(st.declinedUntil.broken_cart <= 3 + ENC.limits.declineCooldownSeasons);
        const st2 = createStreetEncounterState(3);
        st2.lastSeenSeason = { a: 9 };
        clampStaleSeasonStamps(ENC, st2, 3);
        assert.equals(3, st2.lastSeenSeason.a);
    });

    suite.test('每季上限隨季序重置：同一季滿 4 次後不再出，下一季又能出', () => {
        const st = createStreetEncounterState(7);
        st.minorUsed = ENC.limits.minorPerSeason;
        assert.isTrue(rollMinor(ENC, st, ctx(7), always) === null);
        assert.isTrue(rollMinor(ENC, st, ctx(8), always) !== null);
    });

    // ── 3 事件武將 id ──
    suite.test('街頭事件：抽到的武將是正式名冊 id（連字號），不再出現 liu_bei', () => {
        for (let i = 0; i < 40; i++) {
            const m = new LifeStreetEventModel(EVENTS);
            const v = m.drawForDay(`2026-12-${String(i + 1).padStart(2, '0')}`, i * 7919);
            assert.isTrue(!!v && !v!.generalId.includes('_'), `底線 id：${v?.generalId}`);
        }
        const m = new LifeStreetEventModel(EVENTS);
        m.drawForDay('2026-12-22', 5);
        const o = m.choose('a');
        assert.isTrue(!!o && !o!.generalId.includes('_'));
    });

    suite.test('舊存檔當天已抽到底線 id：讀回來改成連字號，不當機', () => {
        const st = normalizeStreetEventState({ day: '2026-12-22', eventId: EVENTS.events[0].id, generalId: 'liu_bei', resolved: false });
        assert.equals('liu-bei', st.generalId);
        const m = new LifeStreetEventModel(EVENTS, { day: '2026-12-22', eventId: EVENTS.events[0].id, generalId: 'zhuge_liang', resolved: false });
        assert.equals('zhuge-liang', m.drawForDay('2026-12-22')!.generalId);
        assert.equals('zhuge-liang', m.choose('a')!.generalId);
    });

    suite.test('套用：底線 id 先換成正式 id 再給好感與經驗；名冊查無此人不發好感與經驗（銀兩照給）', async () => {
        const log: string[] = [];
        const r = await applyStreetEventOutcome(outcome('liu_bei', { friendship: 2, skill: { id: 'food', exp: 3 } }), okDeps(log));
        assert.isTrue(r.applied && r.friendshipApplied && r.skillApplied);
        assert.equals('settle:liu-bei:2:0', log[0]);
        assert.isTrue(log[1].startsWith('practice:liu-bei:'));
        const log2: string[] = [];
        const r2 = await applyStreetEventOutcome(outcome('nobody_here', { friendship: 2, silver: 10, skill: { id: 'food', exp: 3 } }), okDeps(log2));
        assert.isTrue(r2.applied && !r2.friendshipApplied && !r2.skillApplied);
        assert.equals('settle:nobody-here:0:10', log2[0]);
        assert.isTrue(!log2.some((l) => l.startsWith('practice')));
    });

    suite.test('舊存檔：底線 key 與連字號 key 並存、壞資料都安全讀入，不重複加種子、不刪合法 key', () => {
        const saved = {
            'liu-bei': { food: 500 },
            liu_bei: { food: 30, music: 20 },
            bad_one: null,
            bad_two: 'oops',
            bad_three: [1, 2],
            'zhang-fei': { food: 7 },
        } as unknown as LifeSkillsSave;
        const out = splitLifeSkillsSave(saved);
        assert.equals(530, out.exp['liu-bei'].food, '正式 key 的值加上舊 key 的額外練習，不再補一次種子');
        assert.equals(7, out.exp['zhang-fei'].food, '合法 key 不動');
        assert.isTrue(Object.keys(out.exp).every((k) => !k.includes('_')));
        assert.isTrue(!('bad-one' in out.exp) && !('bad-two' in out.exp) && !('bad-three' in out.exp));
        assert.equals('liu-bei', realGeneralKeyOf('liu_bei'));
    });

    // ── 4 技能經驗顯示 ──
    suite.test('技能經驗：額度用完（practice 沒給成）skillApplied=false，面板就不顯示該行', async () => {
        const log: string[] = [];
        const r = await applyStreetEventOutcome(outcome('liu-bei', { friendship: 1, skill: { id: 'food', exp: 3 } }),
            okDeps(log, { practice: () => ({ ok: false }) }));
        assert.isTrue(r.applied && r.friendshipApplied && !r.skillApplied);
        const panel = src('assets/scripts/ui/life/cocos/LifeStreetEventPanel.ts');
        assert.isTrue(/o\.effect\.skill && result\.skillApplied/.test(panel));
    });

    // ── 5 套用後才存＋擋連點 ──
    suite.test('銀兩已入帳但存檔失敗：仍算已生效，不可重選而重複領', async () => {
        const m = new LifeStreetEventModel(EVENTS);
        m.drawForDay('2026-12-22', 3);
        const log: string[] = [];
        const deps = okDeps(log, { save: async () => { throw new Error('disk'); } });
        const picker = new StreetEventPicker();
        const paid = () => applyStreetEventOutcome(outcome('liu-bei', { silver: 10 }), deps);
        assert.equals('applied', (await picker.pick(m, 'a', paid, () => log.push('mark'))).status);
        assert.isTrue(m.state.resolved);
        assert.equals('none', (await picker.pick(m, 'b', paid, () => log.push('mark'))).status);
        assert.equals(1, log.filter((l) => l.startsWith('settle')).length, '只入帳一次');
    });

    suite.test('套用成功才存當天已處理；失敗不存、可重選', async () => {
        const m = new LifeStreetEventModel(EVENTS);
        m.drawForDay('2026-12-22', 3);
        const log: string[] = [];
        const picker = new StreetEventPicker();
        const fail: StreetEventApplyResult = { applied: false, friendshipApplied: false, skillApplied: false };
        const r1 = await picker.pick(m, 'a', async () => { log.push('apply'); return fail; }, () => log.push('save'));
        assert.equals('failed', r1.status);
        assert.equals('apply', log.join(','));
        assert.isFalse(m.state.resolved);
        const r2 = await picker.pick(m, 'b', async () => { log.push('apply2'); return { applied: true, friendshipApplied: false, skillApplied: false }; }, () => log.push('save'));
        assert.equals('applied', r2.status);
        assert.equals('apply,apply2,save', log.join(','), 'save 在 apply 之後');
        assert.isTrue(m.state.resolved);
    });

    suite.test('連點只套用一次；套用丟例外視同失敗並還原', async () => {
        const m = new LifeStreetEventModel(EVENTS);
        m.drawForDay('2026-12-22', 3);
        const picker = new StreetEventPicker();
        let applied = 0;
        let release: () => void = () => undefined;
        const gate = new Promise<void>((res) => { release = res; });
        const p1 = picker.pick(m, 'a', async () => { applied++; await gate; return { applied: true, friendshipApplied: false, skillApplied: false }; }, () => undefined);
        const p2 = await picker.pick(m, 'b', async () => { applied++; return { applied: true, friendshipApplied: false, skillApplied: false }; }, () => undefined);
        assert.equals('busy', p2.status);
        release();
        assert.equals('applied', (await p1).status);
        assert.equals(1, applied);
        const m2 = new LifeStreetEventModel(EVENTS);
        m2.drawForDay('2026-12-23', 4);
        const r = await new StreetEventPicker().pick(m2, 'a', async () => { throw new Error('boom'); }, () => undefined);
        assert.equals('failed', r.status);
        assert.isFalse(m2.state.resolved);
    });

    // ── 6 wallet.earn ──
    suite.test('wallet.earn 失敗（回 ok:false 或丟例外）不顯示收到銀兩', async () => {
        assert.equals('failed', await earnEncounterSilver({ cmd: async () => ({ ok: false }) }, 20));
        assert.equals('failed', await earnEncounterSilver({ cmd: async () => { throw new Error('net'); } }, 20));
        assert.equals('earned', await earnEncounterSilver({ cmd: async () => ({ ok: true }) }, 20));
        assert.equals('none', await earnEncounterSilver({ cmd: async () => ({ ok: true }) }, 0));
        const enc = src('assets/scripts/ui/life/cocos/LifeStreetEncounter.ts');
        assert.isTrue(/earned === 'failed'/.test(enc));
    });

    // ── 7 作息一致 ──
    suite.test('丟到店家：喜好表設夜貓時，與挑場所同樣算晚出（夜貓時段開門）', () => {
        const scenes = read('life-scenes.json').scenes as LifeSceneDef[];
        const night = scenes.find((s) => s.nightOwlSlots && s.nightOwlSlots.length > 0)!;
        const slot = night.nightOwlSlots![0];
        assert.isTrue(night.openSlots.indexOf(slot) < 0);
        const profile = { ...resolveProfile(read('life-profile.json'), 'zhang_fei'), chronotype: 'day' as const };
        const prefs: GeneralPrefsTable = { zhang_fei: { likes: [], dislikes: [], places: [], chronotype: 'night' } };
        const withPrefs = resolvePickPlace({ profile, scene: night, slot, occupants: 0, prefs });
        const without = resolvePickPlace({ profile, scene: night, slot, occupants: 0 });
        assert.equals('closed', without.kind);
        assert.isTrue(withPrefs.kind !== 'closed', '喜好表夜貓應開門');
    });

    suite.test('精力結算：喜好表夜貓用夜貓耗損表、early 與 normal 照日間；沒給表照 life-profile', () => {
        const prefs = (c: 'early' | 'night' | 'normal'): GeneralPrefsTable => ({ zhang_fei: { likes: [], dislikes: [], places: [], chronotype: c } });
        assert.equals('night', energyChronotypeOf(prefs('night'), 'zhang_fei', 'day'));
        assert.equals('day', energyChronotypeOf(prefs('early'), 'zhang-fei', 'night'));
        assert.equals('night', energyChronotypeOf(prefs('normal'), 'zhang_fei', 'night'));
        assert.equals('night', energyChronotypeOf(null, 'zhang_fei', 'night'));
        const street = src('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.isTrue(/energyChronotypeOf\(data\.prefs/.test(street));
    });

    // ── 10 挑店順序（真實設定檔） ──
    const venues = Object.keys(read('street-qhead-proto.json').venues);
    const schedule = read('life-schedule-config.json') as LifeScheduleFile;
    const personaCfg = read('life-persona-venue.json') as PersonaVenueConfig;
    const needCfg = DEFAULT_STREET_NEED;
    const scheduledOf = (id: string, slot: number) => (): string | null => {
        const prof = resolveProfile(read('life-profile.json'), id);
        const scene = scheduledSceneFor(schedule, { generalId: id, quarter: 1, slotSeq: slot - 1, slot, affinityScene: prof.affinityScene });
        return scene ? (venues.indexOf(scene) >= 0 ? scene : 'mkt_street') : null;
    };
    const pick = (over: Partial<Parameters<typeof pickVenueByPriority>[0]> = {}) => pickVenueByPriority({
        generalId: 'zhang_fei', ordered: null, keys: venues.filter((k) => k !== 'mkt_inn'), lowNeed: undefined, needCfg, needRoll: 0,
        personaCfg, personaRng: () => 0, scheduled: scheduledOf('zhang_fei', 3), energyLevel: 'normal' as never, restRoll: 0, ...over,
    });

    suite.test('前提：真實作息表每個時段都有 anchor，一定有值（舊順序因此蓋掉後面三項）', () => {
        for (let slot = 1; slot <= 7; slot++) assert.isTrue(scheduledOf('liu_bei', slot)() !== null, `slot ${slot}`);
    });

    suite.test('挑店：玩家指令永遠最優先，即使有低需求與個性', () => {
        const r = pick({ ordered: 'mkt_pawn', lowNeed: 'hunger' });
        assert.equals('command', r.source);
        assert.equals('mkt_pawn', r.venue);
    });

    suite.test('挑店：需求低時去對應店（壓過個性與作息）', () => {
        const r = pick({ lowNeed: 'sleep' });
        assert.equals('need', r.source);
        assert.isTrue(needCfg.needScenes.sleep.indexOf(r.venue) >= 0, r.venue);
    });

    suite.test('挑店：需求正常且過機率閘走個性偏好；沒過閘仍走作息，不再被 anchor 蓋掉', () => {
        const hit = pick();
        assert.equals('persona', hit.source);
        assert.isTrue(['mkt_tavern', 'mkt_gamble'].indexOf(hit.venue) >= 0, hit.venue);
        const miss = pick({ personaRng: () => 0.99 });
        assert.equals('schedule', miss.source);
        assert.equals(scheduledOf('zhang_fei', 3)(), miss.venue);
        // 沒有個性偏好的武將：直接走作息
        const none = pick({ generalId: 'no_such_general' });
        assert.equals('schedule', none.source);
    });

    suite.test('挑店：作息表查無時才輪到精力偏向', () => {
        const r = pick({ generalId: 'no_such_general', scheduled: () => null });
        assert.equals('rest', r.source);
        assert.isTrue(venues.indexOf(r.venue) >= 0);
        const src2 = src('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.isTrue(/pickVenueByPriority\(/.test(src2));
        assert.isTrue(!/const scheduled = this\.scheduledVenue\(a\);\s*\n\s*if \(scheduled\) return scheduled;/.test(src2));
    });

    // ── 喝酒／跳舞者需求回補 ──
    suite.test('不走動的人：所在店對得上的需求每時段回補 satisfyAmount（不再只減不增）', () => {
        const cfg: StreetNeedConfig = needCfg;
        const book = new StreetNeedBook(cfg);
        book.tick('zhang_fei', 9, cfg); // hunger 100-108 → 0
        assert.isTrue(book.get('zhang_fei').hunger < cfg.lowThreshold);
        const social0 = book.get('zhang_fei').social;
        satisfyNeedsAtVenue(book, 'zhang_fei', 'mkt_tavern', cfg);
        assert.equals(cfg.satisfyAmount, book.get('zhang_fei').hunger);
        assert.equals(social0 + cfg.satisfyAmount, book.get('zhang_fei').social);
        const before = book.get('zhang_fei').sleep;
        satisfyNeedsAtVenue(book, 'zhang_fei', 'mkt_tavern', cfg);
        assert.equals(before, book.get('zhang_fei').sleep, '店對不上的需求不補');
        const street = src('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.isTrue(/role === 'drinker' \|\| a\.cast\.role === 'jumper'\) satisfyNeedsAtVenue/.test(street));
    });

    // ── 8 精力只在記憶體跨進場保留 ──
    suite.test('精力：離開大街存記憶體快照，再進來沿用；GameSession 不進存檔、開新局與讀檔清空', () => {
        const a = new LifeEnergyBook(DEFAULT_LIFE_ENERGY);
        a.applyEvent('zhang_fei', Object.keys(DEFAULT_LIFE_ENERGY.events)[0]);
        const snap = a.snapshot();
        const b = new LifeEnergyBook(DEFAULT_LIFE_ENERGY, snap);
        assert.equals(a.raw('zhang_fei'), b.raw('zhang_fei'));
        const gs = src('assets/scripts/core/managers/GameSession.ts');
        assert.isTrue(/_streetEnergyRuntime/.test(gs));
        assert.isTrue((gs.match(/_streetEnergyRuntime = \{\}/g) ?? []).length >= 2, '開新局與讀檔都要清');
        const snapshotFn = gs.slice(gs.indexOf('public createSnapshot('), gs.indexOf('public createSnapshot(') + 6000);
        assert.isTrue(!/_streetEnergyRuntime/.test(snapshotFn), '不可進存檔');
        const street = src('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.isTrue(/streetEnergyRuntime/.test(street) && /setStreetEnergyRuntime\(this\.energyBook\.snapshot\(\)\)/.test(street));
    });

    return suite;
}
