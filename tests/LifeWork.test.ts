import { TestSuite, assert } from './TestRunner';
import { LIFE_WORK, rollWork, workActSteps, workChances } from '../assets/scripts/core/life/work/LifeWork';
import type { LifeWorker } from '../assets/scripts/core/life/work/LifeWork';
import { LifePurse } from '../assets/scripts/core/life/work/LifePurse';
import { LifeWorkDesk, workHappening } from '../assets/scripts/core/life/work/LifeWorkDesk';
import type { EconomySaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { LIFE_WORK_FX_IDS, workFxShapes } from '../assets/scripts/ui/life/LifeWorkFx';
import clipsJson from '../assets/resources/data/q-motion-clips.json';
import catalogJson from '../assets/resources/data/life-skill-catalog.json';
import requestJson from '../i18n-requests/life-work-1223.json';

const VENUES = ['mkt_smithy', 'mkt_tavern', 'mkt_teahouse', 'mkt_grocery'];
const who = (generalId: string, personality: LifeWorker['personality'], level = 0): LifeWorker => ({ generalId, personality, levelOf: () => level });
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const slice = (personalGold: Record<string, number> = {}): EconomySaveSlice => ({ treasury: { gold: 500, grain: 7 }, personalGold });

function economy(start: EconomySaveSlice | null): { box: { slice: EconomySaveSlice | null; commits: number }; purse: LifePurse } {
    const box = { slice: start, commits: 0 };
    const purse = new LifePurse({ read: () => box.slice, commit: (n) => { box.slice = n; box.commits++; } });
    return { box, purse };
}

export function createLifeWorkSuite(): TestSuite {
    const suite = new TestSuite('LifeWork');

    suite.test('資料：四家店、三種結果都有台詞與動作，動作片段與技能都存在', () => {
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

    suite.test('翻譯需求檔與備援中文一致', () => {
        const map: Record<string, string> = {};
        for (const r of (requestJson as { requests: { key: string; zhTW: string }[] }).requests) map[r.key] = r.zhTW;
        for (const k of Object.keys(LIFE_WORK.lines)) assert.equals(map[k], LIFE_WORK.lines[k]);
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
        const zf = rollWork('mkt_teahouse', who('zhang-fei', 'Brave'), () => 0)!;
        assert.equals(zf.lineKey, 'life.work.quirk.zhang_fei_tea');
        assert.equals(workActSteps(zf.act).some((s) => s.fx === 'smash'), true);
        assert.equals(rollWork('mkt_grocery', who('lu-bu', 'Brave'), () => 0)!.act, 'scare');
        const master = workChances('mkt_teahouse', who('zhang-fei', 'Brave', 5))!.flop;
        assert.equals(near(master, workChances('mkt_teahouse', who('x', 'Brave', 5))!.flop), true);
    });

    suite.test('沒有這份工作時回 null；亂數回 1 也不會壞', () => {
        assert.equals(rollWork('nowhere', who('x', 'Loyal'), () => 0), null);
        assert.equals(rollWork('toString', who('x', 'Loyal'), () => 0), null);
        assert.equals(!!LIFE_WORK.lines[rollWork('mkt_smithy', who('x', 'Loyal'), () => 1)!.lineKey], true);
    });

    suite.test('荷包：工錢進武將自己的錢，府庫不變；不夠花就不扣', () => {
        const { box, purse } = economy(slice({ 'guan-yu': 3 }));
        assert.equals(purse.earn('guan-yu', 12), 'paid');
        assert.equals(purse.balance('guan-yu'), 15);
        assert.equals(purse.spend('guan-yu', 10), true);
        assert.equals(purse.spend('guan-yu', 6), false);
        assert.equals(purse.spend('guan-yu', -5), false);
        assert.equals(purse.spend('guan-yu', NaN), false);
        assert.equals(purse.balance('guan-yu'), 5);
        assert.equals(box.slice!.treasury.gold, 500);
        assert.equals(purse.earn('', 5), 'rejected');
    });

    suite.test('荷包：經濟資料還沒建立時不代為建立；工錢先等著，之後只入帳一次', () => {
        const { box, purse } = economy(null);
        assert.equals(purse.earn('lu-bu', 4), 'pending');
        assert.equals(purse.earn('lu-bu', 12), 'pending');
        assert.equals(box.slice, null);
        assert.equals(purse.pending('lu-bu'), 16);
        assert.equals(purse.spend('lu-bu', 1), false);
        box.slice = slice({ 'lu-bu': 100 });
        assert.equals(purse.balance('lu-bu'), 116);
        assert.equals(purse.balance('lu-bu'), 116);
        assert.equals(purse.pending('lu-bu'), 0);
        assert.equals(box.commits, 1);
    });

    suite.test('結算：每季四次、換季重來；被擋下時不發錢也不加經驗', () => {
        const { purse } = economy(slice());
        const exps: string[] = [];
        const desk = new LifeWorkDesk({ purse, rng: () => 0.99, practice: (g, s, e) => { exps.push(`${g}|${s}|${e}`); } });
        const req = { venueId: 'mkt_smithy', worker: who('zhao-yun', 'Loyal'), seasonKey: '190-1' };
        assert.equals(desk.blockOf({ ...req, energy: 'exhausted' }), 'tired');
        assert.equals(desk.blockOf({ ...req, venueId: 'nowhere' }), 'no_job');
        for (let i = 3; i >= 0; i--) {
            const out = desk.work(req);
            assert.equals(out.ok && out.left === i && out.pay === 'paid', true);
        }
        const no = desk.work(req);
        assert.equals(!no.ok && no.reason === 'quota', true);
        assert.equals(purse.balance('zhao-yun'), 48);
        assert.equals(exps.length, 4);
        assert.equals(exps[0], 'zhao-yun|smithing|2');
        const again = new LifeWorkDesk({ purse, rng: () => 0.99, practice: () => undefined }, JSON.parse(JSON.stringify(desk.quotaState)));
        assert.equals(again.left('zhao-yun', '190-1'), 0);
        assert.equals(desk.work({ ...req, seasonKey: '190-2' }).ok, true);
    });

    suite.test('事件：只放代號，搞砸算 fail，工錢放 effects.gold', () => {
        const e = workHappening(rollWork('mkt_grocery', who('lu-bu', 'Brave'), () => 0)!, { season: 3, slotSeq: 9, atSec: 1.5 });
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

    return suite;
}
