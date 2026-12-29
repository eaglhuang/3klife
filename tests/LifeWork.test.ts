import { guildErrandDone, guildErrandSilver } from '../assets/scripts/core/life/work/GuildErrand';
import { TestSuite, assert } from './TestRunner';
import { LIFE_WORK, rollLifeWork, workActSteps, workChances, workPerSeasonOf } from '../assets/scripts/core/life/work/LifeWork';
import type { LifeWorker } from '../assets/scripts/core/life/work/LifeWork';
import { LifePurse } from '../assets/scripts/core/life/work/LifePurse';
import { LifeWorkDesk, workHappening } from '../assets/scripts/core/life/work/LifeWorkDesk';
import { normalizeWorkQuota } from '../assets/scripts/core/life/work/LifeWorkQuota';
import { emptyPracticeQuota } from '../assets/scripts/core/life/LifeSkillPracticeQuota';
import { LifeWorksLedger, mergeLifeSkillsSave, splitLifeSkillsSave } from '../assets/scripts/core/life/LifeWorks';
import type { LifeSkillsSave } from '../assets/scripts/core/life/LifeWorks';
import { guardLifeSkillsSave } from '../assets/scripts/core/economy/EconomySaveGuard';
import type { EconomySaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { LIFE_WORK_FX_IDS, workFxShapes } from '../assets/scripts/ui/life/LifeWorkFx';
import clipsJson from '../assets/resources/data/q-motion-clips.json';
import catalogJson from '../assets/resources/data/life-skill-catalog.json';
import requestJson from '../i18n-requests/life-work-1223.json';
import enterRequestJson from '../i18n-requests/life-workbtn-1224.json';
import { LIFE_WORK_ENTER_ZH } from '../assets/scripts/ui/life/cocos/LifeWorkZh';
import { playButtonKey, workEnterText, workWageText } from '../assets/scripts/ui/life/LifeWorkButtonPlan';

const VENUES = ['mkt_smithy', 'mkt_tavern', 'mkt_teahouse', 'mkt_grocery', 'out_ferry', 'mkt_pharmacy', 'mkt_guild'];
const who = (generalId: string, personality: LifeWorker['personality'], level = 0): LifeWorker => ({ generalId, personality, levelOf: () => level });
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const slice = (personalGold: Record<string, number> = {}): EconomySaveSlice => ({ treasury: { gold: 500, grain: 7 }, personalGold });

function economy(start: EconomySaveSlice | null): { box: { slice: EconomySaveSlice | null; commits: number }; purse: LifePurse } {
    const box = { slice: start, commits: 0 };
    const purse = new LifePurse({ read: () => box.slice, commit: (n) => { box.slice = n; box.commits++; } });
    return { box, purse };
}

function shop(purse: LifePurse) {
    const log: string[] = [];
    let quota = emptyPracticeQuota();
    const desk = new LifeWorkDesk({
        purse, rng: () => 0.99, isBusy: (id) => id === 'ma-chao', quota: () => quota,
        commit: (g, s, e, q) => { log.push(`${g}|${s}|${e}`); quota = q; },
    });
    return { desk, log, req: { venueId: 'mkt_smithy', worker: who('zhao-yun', 'Loyal'), seasonKey: '190-1' } };
}

export function createLifeWorkSuite(): TestSuite {
    const suite = new TestSuite('LifeWork');

    suite.test('資料：七處（含採藥、行會）、三種結果都有台詞與動作，動作片段與技能都存在', () => {
        assert.equals(Object.keys(LIFE_WORK.jobs).sort().join(), VENUES.slice().sort().join());
        const clips = (clipsJson as { clips: Record<string, unknown> }).clips;
        const catalog = JSON.stringify(catalogJson);
        for (const v of VENUES) {
            for (const skill of LIFE_WORK.jobs[v].skillIds) assert.equals(catalog.indexOf(`"id":"${skill}"`) >= 0, true, `沒有技能 ${skill}`);
            for (const g of ['great', 'ok', 'flop']) {
                assert.equals(!!LIFE_WORK.lines[`life.work.${v}.${g}.1`], true, `${v} ${g} 缺台詞`);
                assert.equals(workActSteps(`${LIFE_WORK.jobs[v].act}_${g}`).length > 0, true, `${v} ${g} 缺動作`);
            }
        }
        for (const act of Object.keys(LIFE_WORK.acts)) {
            const steps = workActSteps(act);
            for (const st of steps) assert.equals(!!clips[st.clip], true, `${act} 沒有片段 ${st.clip}`);
            assert.equals(steps.reduce((n, st) => n + st.sec, 0) <= 3, true, `${act} 超過 3 秒`);
        }
        for (const q of LIFE_WORK.quirks) assert.equals(!!LIFE_WORK.lines[`life.work.quirk.${q.id}`], true, `${q.id} 缺台詞`);
    });

    suite.test('行會雜差：第一年春夏開放、發薪前也能做、付家族銀兩；其他店照舊要等發薪', () => {
        assert.equals(guildErrandSilver(true, 1), 15);
        assert.equals(guildErrandSilver(true, 2), 20);
        assert.equals(guildErrandSilver(true, 3), null);
        assert.equals(guildErrandSilver(false, 1), null);
        let family = 0;
        let quota = emptyPracticeQuota();
        let silver: number | null = 15;
        const desk = new LifeWorkDesk({
            purse: economy(null).purse, rng: () => 0.99, isBusy: () => false, quota: () => quota,
            commit: (_g, _s, _e, q) => { quota = q; },
            errand: { silver: () => silver, pay: (n) => { family += n; return true; } },
        });
        const req = { venueId: 'mkt_guild', worker: who('zhao-yun', 'Loyal'), seasonKey: '1-1' };
        const out = desk.work(req);
        assert.equals(out.ok && out.result.gold, 15);
        assert.equals(family, 15);
        assert.equals(quota.counts['zhao-yun'], 1);
        assert.isTrue(guildErrandDone(quota, '1-1'));
        assert.equals(desk.work(req).ok, false);
        assert.equals(desk.blockOf({ ...req, worker: who('ma-chao', 'Brave') }), 'quota');
        assert.equals(family, 15);
        assert.equals(desk.blockOf({ ...req, seasonKey: '1-2' }), null);
        assert.equals(desk.blockOf({ ...req, venueId: 'mkt_smithy' }), 'closed');
        silver = null;
        assert.equals(desk.blockOf(req), 'no_job');
    });

    suite.test('店門打工鈕：全域工錢範圍與剩餘次數寫在整句裡', () => {
        assert.equals(workWageText('mkt_pharmacy'), '4～18');
        assert.equals(workWageText('mkt_smithy'), '4～18');
        const zh = (k: string): string => LIFE_WORK_ENTER_ZH[k];
        assert.equals(workEnterText('out_ferry', 3, zh), '打工賺錢\n工錢4～18金 剩3次');
        assert.equals(workEnterText('mkt_smithy', null, zh), '打工賺錢 工錢4～18金\n要先派一位家臣進店');
        for (const r of enterRequestJson.requests) assert.equals(r.zhTW, LIFE_WORK_ENTER_ZH[r.key]);
    });

    suite.test('翻譯需求檔與備援中文一致', () => {
        const map: Record<string, string> = {};
        for (const r of (requestJson as { requests: { key: string; zhTW: string }[] }).requests) map[r.key] = r.zhTW;
        for (const k of Object.keys(LIFE_WORK.lines)) assert.equals(map[k], LIFE_WORK.lines[k]);
        for (const k of Object.keys(LIFE_WORK.stories)) assert.equals(map[k], LIFE_WORK.stories[k].zh);
    });

    suite.test('機會：總和為 1，技能越高越順，個性合適比不合適好', () => {
        const kinds: LifeWorker['personality'][] = ['Loyal', 'Brave', 'Wise', 'Playful'];
        for (const v of VENUES) for (const p of kinds) for (const id of ['x', 'lu-bu', 'zhang-fei', 'diao-chan']) {
            let last = 2;
            for (let lv = 0; lv <= 5; lv++) {
                const c = workChances(v, who(id, p, lv))!;
                assert.equals(near(c.great + c.ok + c.flop, 1) && c.ok >= 0 && c.great > 0 && c.flop > 0, true, `${v} ${p} ${id} ${lv}`);
                assert.equals(c.flop <= last, true, '等級變高反而更容易搞砸');
                last = c.flop;
            }
        }
        const good = workChances('mkt_teahouse', who('x', 'Wise'))!;
        const bad = workChances('mkt_teahouse', who('x', 'Brave'))!;
        assert.equals(good.great > bad.great && good.flop < bad.flop, true);
    });

    suite.test('張飛端茶多半砸杯子，呂布嚇跑客人；練到滿級就不再特別出糗', () => {
        assert.equals(workChances('mkt_teahouse', who('zhang-fei', 'Brave'))!.flop > 0.6, true);
        const zf = rollLifeWork('mkt_teahouse', who('zhang-fei', 'Brave'), () => 0)!;
        assert.equals(zf.lineKey, 'life.work.quirk.zhang_fei_tea');
        assert.equals(workActSteps(zf.act).some((s) => s.fx === 'smash'), true);
        assert.equals(rollLifeWork('mkt_grocery', who('lu-bu', 'Brave'), () => 0)!.act, 'scare');
        const master = workChances('mkt_teahouse', who('zhang-fei', 'Brave', 5))!.flop;
        assert.equals(near(master, workChances('mkt_teahouse', who('x', 'Brave', 5))!.flop), true);
    });

    suite.test('沒有這份工作時回 null；亂數回 1 也不會壞', () => {
        assert.equals(rollLifeWork('nowhere', who('x', 'Loyal'), () => 0), null);
        assert.equals(rollLifeWork('toString', who('x', 'Loyal'), () => 0), null);
        assert.equals(!!LIFE_WORK.lines[rollLifeWork('mkt_smithy', who('x', 'Loyal'), () => 1)!.lineKey], true);
    });

    suite.test('荷包：工錢進武將自己的錢，府庫不變；不夠花就不扣', () => {
        const { box, purse } = economy(slice({ 'guan-yu': 3 }));
        assert.equals(purse.earn('guan-yu', 12), true);
        assert.equals(purse.balance('guan-yu'), 15);
        assert.equals(purse.spend('guan-yu', 10), true);
        for (const bad of [6, -5, 0, NaN, Infinity]) assert.equals(purse.spend('guan-yu', bad), false);
        assert.equals(purse.balance('guan-yu'), 5);
        assert.equals(box.slice!.treasury.gold, 500);
        assert.equals(purse.earn('', 5), false);
    });

    suite.test('荷包：第一次發薪前不代為建立經濟資料，也不讓人白做工', () => {
        const { box, purse } = economy(null);
        assert.equals(purse.ready || purse.earn('lu-bu', 4) || purse.spend('lu-bu', 1), false);
        assert.equals(box.commits, 0);
        const { desk, req } = shop(purse);
        assert.equals(desk.blockOf(req), 'closed');
        box.slice = slice();
        assert.equals(desk.blockOf(req), null);
    });

    suite.test('結算：每季四次、換季重來；被擋下時不發錢也不加經驗', () => {
        const { purse } = economy(slice());
        const { desk, req, log } = shop(purse);
        assert.equals(desk.blockOf({ ...req, energy: 'exhausted' }), 'tired');
        assert.equals(desk.blockOf({ ...req, venueId: 'nowhere' }), 'no_job');
        assert.equals(desk.blockOf({ ...req, worker: who('ma-chao', 'Brave') }), 'busy');
        for (let i = 3; i >= 0; i--) {
            const out = desk.work(req);
            assert.equals(out.ok && out.left === i, true);
        }
        const no = desk.work(req);
        assert.equals(!no.ok && no.reason === 'quota', true);
        assert.equals(purse.balance('zhao-yun'), 48);
        assert.equals(log.join(), 'zhao-yun|smithing|2,zhao-yun|smithing|2,zhao-yun|smithing|2,zhao-yun|smithing|2');
        assert.equals(desk.work({ ...req, seasonKey: '190-2' }).ok, true);
    });

    suite.test('存檔：舊存檔沒有打工次數照常讀；新欄位存讀一致，超量與壞值會修正', () => {
        const old = splitLifeSkillsSave({ 'zhang-fei': { smithing: 30 }, __practiceQuota: { season: '190-1', counts: { 'zhang-fei': 2 } } } as unknown as LifeSkillsSave);
        assert.equals(Object.keys(old.workQuota.counts).length, 0);
        assert.equals(old.quota.counts['zhang-fei'], 2);
        const kept = guardLifeSkillsSave({ 'zhang-fei': { smithing: 30 }, __workQuota: { season: '190-1', counts: { 'zhang-fei': 3 } } });
        const now = splitLifeSkillsSave(kept as LifeSkillsSave);
        assert.equals(Object.keys(now.exp).join(), 'zhang-fei');
        assert.equals(now.workQuota.counts['zhang-fei'], 3);
        const again = splitLifeSkillsSave(JSON.parse(JSON.stringify(mergeLifeSkillsSave(now.exp, new LifeWorksLedger(), now.quota, now.workQuota))));
        assert.equals(JSON.stringify(again.workQuota), JSON.stringify(now.workQuota));
        assert.equals(mergeLifeSkillsSave({}, new LifeWorksLedger(), old.workQuota, old.workQuota), undefined);
        const fixed = normalizeWorkQuota({ season: '190-1', counts: { a: 99, b: -1, c: 'x', d: 2.9, e: 0.5 } });
        assert.equals(JSON.stringify(fixed.counts), JSON.stringify({ a: 4, d: 2 }));
        for (const bad of [null, 5, 'x', [], { season: 1, counts: {} }]) assert.equals(normalizeWorkQuota(bad).season, '');
    });

    suite.test('故事：36 則都有；挑合個性的，招牌橋段不配故事', () => {
        assert.equals(Object.keys(LIFE_WORK.stories).length, 36);
        const r = rollLifeWork('mkt_smithy', who('x', 'Playful'), () => 0.99)!;
        assert.equals(r.storyKey, 'life.work.story.mkt_smithy.ok.3');
        assert.equals(rollLifeWork('mkt_grocery', who('lu-bu', 'Brave'), () => 0)!.storyKey, null);
    });

    suite.test('事件：只放代號，搞砸算 fail，工錢放 effects.gold', () => {
        const e = workHappening(rollLifeWork('mkt_grocery', who('lu-bu', 'Brave'), () => 0)!, { season: 3, slotSeq: 9, atSec: 1.5 });
        assert.equals(e.outcome, 'fail');
        assert.equals(e.effects.gold, LIFE_WORK.gold.flop);
        assert.equals(e.causeId, null);
        assert.equals(/[\u4e00-\u9fff]/.test(JSON.stringify(e)), false);
    });

    suite.test('特效：資料用到的代號都畫得出來，座標都是有效數字，播完不殘留', () => {
        for (const act of Object.keys(LIFE_WORK.acts)) for (const st of workActSteps(act)) {
            if (st.fx) assert.equals(LIFE_WORK_FX_IDS.indexOf(st.fx) >= 0, true, `沒有特效 ${st.fx}`);
        }
        for (const fx of LIFE_WORK_FX_IDS) for (let i = 0; i <= 20; i++) {
            const shapes = workFxShapes(fx, i / 20);
            assert.equals(shapes.length > 0, true, fx);
            assert.equals(/null/.test(JSON.stringify(shapes)), false, `${fx} 有無效數字`);
        }
        assert.equals(workFxShapes('spark', 1.01).length + workFxShapes('toString', 0.5).length, 0);
    });

    suite.test('藥鋪、茶館、渡口：工錢照全域表；經驗 2／每季 4 次仍是店覆寫', () => {
        const w = who('zhao-yun', 'Loyal');
        for (const v of ['mkt_pharmacy', 'mkt_teahouse', 'out_ferry']) {
            assert.equals(LIFE_WORK.jobs[v].gold, undefined);
            assert.equals(LIFE_WORK.jobs[v].exp, 2);
            assert.equals(LIFE_WORK.jobs[v].perSeason, 4);
            for (const g of ['great', 'ok', 'flop'] as const) {
                const r = rollLifeWork(v, w, () => 0.5, LIFE_WORK, g);
                assert.equals(r!.gold, LIFE_WORK.gold[g]);
                assert.equals(r!.exp, 2);
            }
        }
        const smithy = rollLifeWork('mkt_smithy', w, () => 0.5, LIFE_WORK, 'great');
        assert.equals(smithy!.gold, LIFE_WORK.gold.great);
        assert.equals(smithy!.exp, LIFE_WORK.exp.great);
        assert.equals(workPerSeasonOf('mkt_smithy'), LIFE_WORK.perSeason);
        assert.equals(workPerSeasonOf('out_ferry'), 4);
    });

    suite.test('每店次數：渡口本季第 5 次擋下，鐵匠不受影響', () => {
        let quota = emptyPracticeQuota();
        const desk = new LifeWorkDesk({
            purse: { ready: true, earn: () => true } as unknown as LifePurse, rng: () => 0.99, isBusy: () => false,
            quota: () => quota, commit: (_g, _s, _e, q) => { quota = q; },
        });
        const worker = who('zhao-yun', 'Loyal');
        const req = (venueId: string) => ({ venueId, worker, seasonKey: '190-1' });
        for (let i = 0; i < 4; i++) assert.isTrue(desk.work(req('out_ferry'), 'ok').ok);
        assert.isFalse(desk.work(req('out_ferry'), 'ok').ok);
        assert.equals(desk.left('zhao-yun', '190-1', 'out_ferry'), 0);
        assert.equals(desk.left('zhao-yun', '190-1', 'mkt_smithy'), LIFE_WORK.perSeason - 4);
    });

    suite.test('打工店的小玩法鈕改叫免費練習，其他店照舊', () => {
        assert.equals('life.shop_game.free_practice', playButtonKey('mkt_smithy'));
        assert.equals('life.shop_game.play', playButtonKey('mkt_gamble_none'));
    });

    return suite;
}
