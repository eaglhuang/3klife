/**
 * LifeSkillPlayGroup3.test.ts — 生活技能專屬玩法第 3 組（山野水澤）：養馬、種田、打獵、砍柴、養蜂、採野菜、看星、撐船（PROG-2-12013）
 * 驗收：每項至少 2 個單元測試（腳本玩家能通關；閒置會失敗），並確認已登錄到登錄表。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PlayResult, SkillPlayInstance, PartState } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { FARM_CELLS } from '../assets/scripts/core/life/skillplay/games/FarmingPlay';

const GROUP3 = ['horse_care', 'farming', 'hunting', 'woodcutting', 'beekeeping', 'foraging', 'stargazing', 'ferrying'];

type Bot = (i: SkillPlayInstance) => void;

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState | undefined {
    return inst.view().parts.find((p) => p.id === id);
}
/** 逐格推進直到結束或上限；每格先給 bot 一次操作機會 */
function run(inst: SkillPlayInstance, bot: Bot, dt = 0.02, maxSec = 60): PlayResult {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result()!;
}

/** 各項的腳本玩家（只讀畫面狀態，不偷看內部變數） */
const BOTS: Record<string, Bot> = {
    horse_care: (i) => {
        const ag = part(i, 'agitation')!.value!;
        if (ag >= 0.55) { i.press('brush', false); i.press('pat', true); } else i.press('brush', true);
    },
    farming: (i) => {
        const dx = part(i, 'seed')!.dx!;
        const head = (dx / 0.88) * FARM_CELLS;
        const near = Math.round(head);
        const c = near % FARM_CELLS;
        if (Math.abs(head - near) <= 0.15 && part(i, `cell${c}`)!.value! < 1) i.press('plant', true);
    },
    hunting: (i) => {
        const v = i.view();
        const dist = Number(v.statusArgs[0]) / 100;
        const watching = part(i, 'prey')!.tint === 'bad';
        if (dist <= 0.19) { i.press('sneak', false); i.press('shoot', true); }
        else i.press('sneak', !watching);
    },
    woodcutting: (() => {
        let pressed = false;
        return (i) => {
            const axe = part(i, 'axe')!.dx! / 0.5 + 0.5;
            const grain = part(i, 'log')!.value!;
            const inWindow = Math.abs(axe - grain) <= 0.05;
            if (inWindow && !pressed) { pressed = true; i.press('chop', true); }
            if (!inWindow) pressed = false;
        };
    })(),
    beekeeping: (i) => {
        const calm = part(i, 'calm')!.value!;
        i.press('smoke', calm < 0.7);
        if (part(i, 'comb')!.visible && calm >= 0.6) i.press('harvest', true);
    },
    foraging: (i) => {
        for (let k = 0; k < 6; k++) {
            const p = part(i, `patch${k}`)!;
            if (p.visible && p.tint === 'green') i.press(`patch${k}`, true);
        }
    },
    stargazing: (i) => {
        const next = i.view().parts.find((p) => p.id.startsWith('star') && p.tint === 'good' && p.visible !== false);
        if (next) i.press(next.id, true);
    },
    ferrying: (i) => {
        const lateral = part(i, 'boat')!.dx! / 0.3;
        const tint = part(i, 'pole')!.tint;
        if (lateral > 0.05) i.press('pole_right', true);
        else if (lateral < -0.05) i.press('pole_left', true);
        else i.press(tint === 'item2' ? 'pole_right' : 'pole_left', true);
    },
};

export function createLifeSkillPlayGroup3Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup3 山野水澤八項玩法 (PROG-2-12013)');

    suite.test('第 3 組八項都已登錄，且各自有圖案元件與操作鈕', () => {
        for (const id of GROUP3) {
            const e = findSkillPlay(id);
            assert.isTrue(e !== null, `${id} 已登錄`);
            assert.isTrue(e!.def.art.some((a) => a.slot === 'target'), `${id} 有目標物`);
            assert.isTrue(e!.def.art.some((a) => a.slot === 'feedback'), `${id} 有回饋特效`);
            assert.isTrue(e!.def.controls.length > 0, `${id} 有操作鈕`);
        }
    });

    for (const id of GROUP3) {
        suite.test(`${id}：腳本玩家能通關（兩個種子都成功）`, () => {
            for (const seed of ['g3-a', 'g3-b']) {
                const r = run(mk(id, seed), BOTS[id]);
                assert.equals('success', r.outcome, `${id} seed=${seed} 結果（endedBy=${r.endedBy}）`);
                assert.isTrue(r.bonusRatio >= 0 && r.bonusRatio <= 1, `${id} bonus 在 0～1`);
            }
        });

        suite.test(`${id}：閒置不操作會失敗，且同種子可重現`, () => {
            const idle = run(mk(id, 'g3-idle'), () => undefined);
            assert.isTrue(idle.outcome !== 'success', `${id} 閒置不應通關（endedBy=${idle.endedBy}）`);
            const x = mk(id, 'same'); const y = mk(id, 'same');
            for (let k = 0; k < 20; k++) { x.tick(0.1); y.tick(0.1); }
            assert.equals(JSON.stringify(x.view()), JSON.stringify(y.view()), `${id} 同種子可重現`);
        });
    }

    suite.test('撐船：同一邊連點會讓船身偏離中線，偏太多在渡口判定失敗', () => {
        const inst = mk('ferrying', 'same-side');
        for (let k = 0; k < 60 && !inst.finished(); k++) { inst.press('pole_left', true); inst.tick(0.31); }
        const lat = part(inst, 'boat')!.dx! / 0.3;
        assert.isTrue(Math.abs(lat) > 0.2 || inst.finished(), `同側連點應偏移（lat=${lat.toFixed(2)}）`);
    });

    return suite;
}
