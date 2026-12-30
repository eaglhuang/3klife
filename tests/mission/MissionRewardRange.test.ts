// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5；任務新畫面（PROG-2-12393）
/**
 * MissionRewardRange.test.ts — 玩家看到的獎勵與花費要和實際入帳一致（用真實任務資料）
 *
 * 1. 成功時實得的每一項都落在畫面寫的最少～最多之間；寫固定數的就剛好是那個數。
 * 2. 內政任務不花兵源；軍事、天下沙盤照難度表。
 * 3. 每件任務都有 20 字內的一句話與存在的插圖。
 */
import { TestSuite, assert } from '../TestRunner';
import { computeCost } from '../../assets/scripts/core/mission/MissionFitness';
import { projectMission } from '../../assets/scripts/core/mission/MissionProjection';
import { resolveMission } from '../../assets/scripts/core/mission/MissionResolver';
import type { MissionDefinition } from '../../assets/scripts/core/mission/MissionTypes';
import { dispatched, mkGeneral, mkInstance, realBundle } from './missionTestKit';

const fs = require('fs');
const path = require('path');
const SCENES = path.resolve(__dirname, '..', '..', 'assets/resources/life/scenes');

export function createMissionRewardRangeSuite(): TestSuite {
    const suite = new TestSuite('MissionRewardRange (PROG-2-12393)');
    const bundle = realBundle();
    const defs: MissionDefinition[] = Array.from(bundle.defs.values());
    const view = (def: MissionDefinition, variant: string, intel: number, id = 'M1') => projectMission({
        def, instance: mkInstance(def, variant, intel, id), saveSeed: 7, flags: {}, general: mkGeneral(), balance: bundle.balance,
    });

    suite.test('成功時實得落在畫面範圍內，寫固定數的剛好相等（全部任務、全部變體）', () => {
        let successes = 0;
        for (const def of defs) for (const { id: variant } of def.variants) for (const intel of [65, 95]) {
            for (let n = 0; n < 12; n += 1) {
                const general = mkGeneral();
                const inst = dispatched(def, mkInstance(def, variant, intel, `R${n}`), general);
                const out = resolveMission({ def, instance: inst, general, saveSeed: 7, season: 2, flags: {}, balance: bundle.balance });
                if (out.tier !== 'success') continue;
                successes += 1;
                const gains: Record<string, number> = {};
                for (const e of out.effects) {
                    if (e.kind === 'resource') gains[e.res] = (gains[e.res] ?? 0) + e.amount;
                    else if (e.kind === 'generalExp' || e.kind === 'fame' || e.kind === 'officerExp') gains[e.kind] = (gains[e.kind] ?? 0) + e.amount;
                }
                const items = view(def, variant, intel, `R${n}`).rewardItems!;
                const where = `${def.id}/${variant}/${intel}`;
                for (const i of items) {
                    const got = gains[i.kind] ?? 0;
                    assert.isTrue(Math.max(0, got) >= i.lo! && got <= i.hi!, `${where} ${i.kind} 實得 ${got}，畫面 ${i.lo}～${i.hi}`);
                }
                for (const k of Object.keys(gains)) if (gains[k] > 0) assert.isTrue(items.some(i => i.kind === k), `${where} 拿到沒寫的 ${k}`);
            }
        }
        assert.isTrue(successes > 500, `樣本太少：${successes}`);
    });

    suite.test('倉廩點查：底細 30 只露種類，60 起寫真的可能拿到的最少～最多', () => {
        const def = bundle.defs.get('DOM_GRANARY_AUDIT')!;
        const grain = (intel: number) => view(def, 'STRICT', intel).rewardItems!.find(i => i.kind === 'grain')!;
        assert.equals(undefined, grain(30).hi);
        assert.equals('0～35', `${grain(60).lo}～${grain(60).hi}`);
        assert.equals('0～46', `${grain(90).lo}～${grain(90).hi}`, '底細 70 以上換成獎勵多三成的查法');
    });

    suite.test('內政不花兵源、軍事與天下沙盤不花黃金；任務自己寫了就照任務', () => {
        for (const def of defs) {
            const wall = bundle.themes.get(def.theme)!.wall;
            const { troops, gold } = computeCost(def, null, bundle.balance);
            const table = bundle.balance.difficulties[def.difficulty].cost;
            assert.equals(wall === 'Domestic' ? 0 : table.troops, troops, def.id);
            assert.equals(def.cost?.gold ?? (wall === 'Domestic' ? table.gold : 0), gold, def.id);
            assert.equals(JSON.stringify(computeCost(def, null)), JSON.stringify(computeCost(def, null, bundle.balance)), `${def.id} 內建值要和資料檔一致`);
        }
        const dom = defs.find(d => d.theme === 'domestic')!;
        assert.equals(20, computeCost({ ...dom, cost: { troops: 20 } }, null, bundle.balance).troops);
    });

    suite.test('每件任務都有 20 字內的一句話和存在的插圖', () => {
        for (const def of defs) {
            const v = view(def, def.variants[0].id, 50);
            assert.isTrue(!!v.short && v.short.length <= 20, `${def.id}：${v.short}`);
            assert.equals(`mission.def.${def.id}.short`, v.shortRef!.key);
            assert.isTrue(fs.existsSync(path.join(SCENES, `${v.scene}.png`)), `${def.id} 插圖 ${v.scene}`);
        }
    });

    return suite;
}
