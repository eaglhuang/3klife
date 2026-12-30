/**
 * SeasonShowBattleFx 單元測試（PROG-2-12255）
 * 1. 特效挑選：火 > 箭 > 刀光（預設）
 * 2. 時間軸：起手→撞擊→收尾→休息，循環；S 級撞擊較長
 * 3. 預算：只有 clash 組、同時 ≤ 3（低階機再壓低）、S 優先、任何時刻亮著的特效數 ≤ 上限
 * 4. 節流：30FPS 下 1 秒重畫約 30 次
 */
import { assert, TestSuite } from '../TestRunner';
import {
    DEFAULT_BATTLE_FX_TUNING, activeFxCount, fxFrameAt, fxShouldRedraw, fxTimeline, pickBattleFx, planBattleFx, spearPoseAt, SPEAR_THRUST_PORTION,
} from '../../assets/scripts/core/world/SeasonShowBattleFx';
import type { ShowGroup } from '../../assets/scripts/core/world/SeasonShowStage';

function grp(id: string, kind: string, grade: ShowGroup['grade'], anim: ShowGroup['anim'] = 'clash'): ShowGroup {
    return { eventId: id, kind, grade, sides: ['a', 'b'], anim };
}

export function createSeasonShowBattleFxSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowBattleFx');

    suite.test('特效挑選：火攻、箭雨、預設刀光', () => {
        assert.equals('fire', pickBattleFx({ eventId: 'ev_fire_01', kind: 'war' }));
        assert.equals('arrows', pickBattleFx({ eventId: 'ev_ambush_02', kind: 'war' }));
        assert.equals('slash', pickBattleFx({ eventId: 'ev_x', kind: 'war' }));
        assert.equals('fire', pickBattleFx({ eventId: 'ev_arrow_fire', kind: 'war' }), '火攻優先於箭雨');
        assert.equals('arrows', pickBattleFx({ eventId: 'ev_y', kind: 'war' }, 'archer'));
    });

    suite.test('時間軸：階段順序、循環、S 級撞擊較長', () => {
        const tl = fxTimeline('slash', 'B');
        assert.equals('windup', fxFrameAt(tl, 10).phase);
        assert.equals('impact', fxFrameAt(tl, tl.windupMs + 10).phase);
        assert.equals(1, fxFrameAt(tl, tl.windupMs + 10).intensity);
        assert.equals('recover', fxFrameAt(tl, tl.windupMs + tl.impactMs + 10).phase);
        assert.equals('idle', fxFrameAt(tl, tl.totalMs + 10).phase);
        assert.equals('windup', fxFrameAt(tl, tl.periodMs + 10).phase, '循環');
        assert.equals('idle', fxFrameAt(tl, -5).phase);
        assert.isTrue(fxTimeline('slash', 'S').impactMs > fxTimeline('slash', 'B').impactMs);
        assert.isTrue(fxTimeline('fire', 'B').impactMs > fxTimeline('slash', 'B').impactMs);
    });

    suite.test('預算：只演交戰組，同時 ≤3，S 優先，低階機更少', () => {
        const groups = [
            grp('g0', 'war', 'B'), grp('g1', 'truce', 'A', 'bow'), grp('g2', 'war', 'B'), grp('g3', 'war', 'S'),
            grp('g4', 'war', 'A'), grp('g5', 'war', 'B'), grp('g6', 'war', 'B'),
        ];
        const slots = planBattleFx(groups);
        assert.equals(3, slots.length);
        assert.equals('g3', slots[0].eventId);
        assert.equals('g4', slots[1].eventId);
        assert.isTrue(slots.every((s) => groups[s.groupIndex].anim === 'clash'));
        assert.equals(1, planBattleFx(groups, DEFAULT_BATTLE_FX_TUNING, 1).length);
        assert.equals(0, planBattleFx(groups, DEFAULT_BATTLE_FX_TUNING, 0).length);
        let peak = 0;
        for (let t = 0; t < 20000; t += 20) peak = Math.max(peak, activeFxCount(slots, t));
        assert.isTrue(peak <= 3, `peak=${peak}`);
        assert.isTrue(peak >= 1);
    });

    suite.test('預算：沒有交戰組就沒有特效；起手有錯開', () => {
        assert.equals(0, planBattleFx([grp('h', 'harvest', 'B', 'cheer')]).length);
        const s = planBattleFx([grp('a', 'war', 'B'), grp('b', 'war', 'B')]);
        assert.isTrue(s[1].offsetMs > s[0].offsetMs);
    });

    suite.test('槍刺：挑選優先序低於火／箭、高於刀光；時間軸與同時上限共用', () => {
        assert.equals('spear', pickBattleFx({ eventId: 'ev_spear_01', kind: 'war' }));
        assert.equals('spear', pickBattleFx({ eventId: 'ev_x', kind: 'war' }, 'lance'));
        assert.equals('arrows', pickBattleFx({ eventId: 'ev_arrow_spear', kind: 'war' }), '箭雨優先於槍刺');
        assert.equals('fire', pickBattleFx({ eventId: 'ev_fire_spear', kind: 'war' }), '火攻優先於槍刺');
        assert.equals('slash', pickBattleFx({ eventId: 'ev_plain', kind: 'war' }));
        assert.isTrue(fxTimeline('spear', 'B').impactMs > fxTimeline('slash', 'B').impactMs);
        const groups = [grp('s1', 'war_spear', 'S'), grp('s2', 'war_spear', 'A'), grp('s3', 'war_spear', 'B'), grp('s4', 'war_spear', 'B')];
        const slots = planBattleFx(groups);
        assert.equals(3, slots.length);
        let peak = 0;
        for (let t = 0; t < 20000; t += 20) peak = Math.max(peak, activeFxCount(slots, t));
        assert.isTrue(peak <= 3, `peak=${peak}`);
    });

    suite.test('槍刺姿勢：起手後拉、撞擊刺到全伸並頓格、收尾收回；前腳同步跨', () => {
        const w = spearPoseAt({ phase: 'windup', progress: 1, intensity: 0 });
        assert.isTrue(w.reach < 0 && w.stride === 0 && !w.hitStop);
        const mid = spearPoseAt({ phase: 'impact', progress: SPEAR_THRUST_PORTION / 2, intensity: 1 });
        assert.isTrue(mid.reach > -0.2 && mid.reach < 1 && !mid.hitStop, `mid=${mid.reach}`);
        const hit = spearPoseAt({ phase: 'impact', progress: 0.8, intensity: 1 });
        assert.equals(1, hit.reach);
        assert.equals(1, hit.stride);
        assert.isTrue(hit.hitStop);
        const hit2 = spearPoseAt({ phase: 'impact', progress: 0.99, intensity: 1 });
        assert.equals(hit.reach, hit2.reach, '頓格期間槍不動');
        const r = spearPoseAt({ phase: 'recover', progress: 1, intensity: 0 });
        assert.equals(0, r.reach);
        const idle = spearPoseAt({ phase: 'idle', progress: 0, intensity: 0 });
        assert.equals(0, idle.reach);
        // 前進單調：撞擊前段 reach 不會倒退
        let prev = -1;
        for (let p = 0; p <= SPEAR_THRUST_PORTION; p += 0.01) {
            const v = spearPoseAt({ phase: 'impact', progress: p, intensity: 1 }).reach;
            assert.isTrue(v >= prev - 1e-9);
            prev = v;
        }
    });

    suite.test('節流：30FPS 一秒約重畫 30 次，60FPS 輸入也只畫 30', () => {
        let acc = 0;
        let n = 0;
        for (let i = 0; i < 60; i++) {
            const [draw, next] = fxShouldRedraw(acc, 1 / 60, DEFAULT_BATTLE_FX_TUNING.fps);
            acc = next;
            if (draw) n++;
        }
        assert.isTrue(n >= 29 && n <= 31, `n=${n}`);
    });

    return suite;
}
