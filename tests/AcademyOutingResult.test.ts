/**
 * AcademyOutingResult.test.ts — 外出結果小視窗（旗標預設關）
 * 資料：走正式引擎外出，前後快照比對；去重：同一次外出只一次、讀檔重進（無前後轉換）不重跳；
 * 畫面：圖示加數字、「？」只切換說明、點一下關閉；版面：直式橫式都在面板內且不重疊。
 */
import { assert, TestSuite } from './TestRunner';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { buildAcademyOutingResultModel } from '../assets/scripts/core/systems/nurture/AcademyOutingResultModel';
import {
    academyOutingResultView, confirmAcademyOutingResult, layoutAcademyOutingResult, toggleAcademyOutingResultHelp,
    type OutingResultRect,
} from '../assets/scripts/ui/core/AcademyOutingResultView';
import { ACADEMY_OUTING_RESULT_POPUP, academyOutingResultPopupOf } from '../assets/scripts/ui/core/AcademyPopupWire';

const lookup = (k: string): string => k;

function enroll(seed: string): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 40, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    return { ...s, currentTurn: 3, energy: 40 };
}

function inside(a: OutingResultRect, b: OutingResultRect): boolean {
    return a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
}
function overlap(a: OutingResultRect, b: OutingResultRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function createAcademyOutingResultSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingResult (外出結果小視窗)');

    suite.test('旗標預設關：外出後不產生小視窗', () => {
        assert.isFalse(ACADEMY_OUTING_RESULT_POPUP.enabled);
        const prev = enroll('r1');
        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
        assert.equals(null, academyOutingResultPopupOf(prev, next, lookup));
    });

    suite.test('外出後有資料：標題短句、心情與精力變化等於前後相減；去重與讀檔不重跳', () => {
        const prev = enroll('r2');
        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'teahouse' }, YINGCHUAN_GIMMICK);
        const m = buildAcademyOutingResultModel(prev, next);
        assert.isTrue(m !== null, '外出後應有結果');
        assert.equals(next.lastOutingEvent!.lineKey, m!.lineKey);
        assert.equals(Math.round(next.mood - prev.mood), m!.moodDelta);
        assert.equals(Math.round(next.energy - prev.energy), m!.energyDelta);
        assert.equals('teahouse', m!.placeId);
        assert.equals('theater', m!.iconKey);
        assert.equals(null, buildAcademyOutingResultModel(next, next), '讀檔重進（無前後轉換）不重跳');
        const rest = resolveAcademyAction(next, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
        assert.equals(null, buildAcademyOutingResultModel(next, rest), '之後休息不重跳');
        const json = JSON.parse(JSON.stringify(next)) as AcademyStateSnapshot;
        assert.equals(null, buildAcademyOutingResultModel(json, json), '存讀檔後仍不重跳');
    });

    suite.test('訓練與休息不產生外出結果', () => {
        const prev = enroll('r3');
        const trained = resolveAcademyAction({ ...prev, energy: 90 }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
        assert.equals(null, buildAcademyOutingResultModel({ ...prev, energy: 90 }, trained));
    });

    suite.test('旗標開：回傳畫面，圖示加數字，說明預設收起，「？」切換、點一下關閉', () => {
        const prev = enroll('r4');
        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'hill' }, YINGCHUAN_GIMMICK);
        ACADEMY_OUTING_RESULT_POPUP.enabled = true;
        try {
            const view = academyOutingResultPopupOf(prev, next, lookup);
            assert.isTrue(view !== null);
            assert.equals('', view!.texts.outingResultHelp, '說明預設收起');
            assert.isTrue(view!.chips.every((c) => /^[+-]\d+$/.test(c.value)), '數字帶正負號');
            assert.isTrue(view!.texts.outingResultLine.length > 0);
            const opened = academyOutingResultView(buildAcademyOutingResultModel(prev, next)!, lookup, true);
            assert.isTrue(opened.texts.outingResultHelp.length > 0, '展開後有說明');
        } finally {
            ACADEMY_OUTING_RESULT_POPUP.enabled = false;
        }
        assert.isTrue(toggleAcademyOutingResultHelp(false));
        assert.isFalse(toggleAcademyOutingResultHelp(true));
        let closed = 0;
        assert.isTrue(confirmAcademyOutingResult(() => { closed++; }));
        assert.equals(1, closed);
    });

    suite.test('版面：直式與橫式（含小手機）元件都在面板內且互不重疊', () => {
        for (const [w, h] of [[360, 640], [720, 1280], [1280, 720], [640, 360]]) {
            for (const n of [0, 3, 7]) {
                const L = layoutAcademyOutingResult(w, h, n);
                assert.equals(h >= w, L.portrait, `${w}x${h} 方向`);
                assert.isTrue(inside(L.panel, { x: 0, y: 0, w, h }), `${w}x${h} 面板在螢幕內`);
                const parts: [string, OutingResultRect][] = [['icon', L.icon], ['title', L.title], ['line', L.line], ['encounter', L.encounter], ['help', L.help], ['close', L.close]];
                L.chips.forEach((c, i) => parts.push([`chip${i}`, c]));
                assert.equals(n, L.chips.length);
                for (const [name, r] of parts) assert.isTrue(inside(r, L.panel), `${w}x${h} n=${n} ${name} 在面板內`);
                for (let i = 0; i < parts.length; i++) {
                    for (let j = i + 1; j < parts.length; j++) {
                        assert.isFalse(overlap(parts[i][1], parts[j][1]), `${w}x${h} n=${n} ${parts[i][0]} 與 ${parts[j][0]} 重疊`);
                    }
                }
            }
        }
    });

    return suite;
}
