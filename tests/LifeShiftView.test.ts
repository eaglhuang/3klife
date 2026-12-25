import * as assert from 'assert';
import { EMPTY_DUTY, offDutyScene, planDuty, shiftIconPath } from '../assets/scripts/ui/life/LifeShiftView';
import { GENERAL_WORK, shiftOf, type ShiftContext } from '../assets/scripts/core/life/work/GeneralShift';
import * as fs from 'fs';

const ctx = (slot: ShiftContext['slot'], dayKey: number): ShiftContext => ({ seasonIndex: 1, dayKey, slot, awayOf: () => 'none', moodOf: () => 1, ageOf: () => 30 });
const ids = Object.keys(GENERAL_WORK.assignments);
const people = ids.map((id) => ({ lifeId: `life:${id}`, realId: id }));

// 找一組「這個時段在上班、下一輪沒上班」的人
let found = false;
for (let day = 1; day < 8 && !found; day++) {
    for (const slot of [1, 2, 3, 4, 5, 6] as const) {
        const now = planDuty(people, ctx(slot, day), () => true, EMPTY_DUTY);
        const later = planDuty(people, ctx((slot + 1) as ShiftContext['slot'], day), () => true, now);
        if (!now.on.size || !later.left.size) continue;
        const [lifeId, post] = Array.from(now.on)[0];
        const s = shiftOf(lifeId.slice(5), ctx(slot, day))!;
        assert.strictEqual(post.sceneId, s.sceneId, '當班去打工表指定的店');
        assert.strictEqual(post.skillId, s.skillId);
        const [gone, scene] = Array.from(later.left)[0];
        assert.ok(!later.on.has(gone), '下班的人不在當班名單');
        assert.strictEqual(offDutyScene(later, gone, scene, 'mkt_street'), 'mkt_street', '下班離開那家店');
        assert.strictEqual(offDutyScene(later, gone, 'mkt_other', 'mkt_street'), 'mkt_other', '本來就要去別處照舊');
        found = true;
        break;
    }
}
assert.ok(found, '找得到上下班的例子');
assert.strictEqual(planDuty(people, ctx(3, 1), () => false, EMPTY_DUTY).on.size, 0, '站不了人的場景不改去向');

// 每個可能掛出的技能都有現成圖
const skills = new Set<string>();
for (const job of Object.values(GENERAL_WORK.jobs)) job.skillIds.forEach((s) => skills.add(s));
const used = new Set<string>();
for (const a of Object.values(GENERAL_WORK.assignments)) { used.add(a[1]); used.add(a[3]); }
for (const id of used) assert.ok(fs.existsSync(`assets/resources/${shiftIconPath(id)}.png`), `缺工作圖 ${id}`);
console.log(`LifeShiftView ok（技能圖 ${used.size}/${skills.size}）`);
