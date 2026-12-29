/**
 * 提親：有提親又有提示（配偶已滿／未成年）時，提示佔嫁妝列的位置，不可壓到其他可見的列與鈕。
 */
import { TestSuite, assert } from './TestRunner';
import { marriageProposalLayout, marriageNoticeSlot, type MpBox } from '../assets/scripts/ui/core/MarriageProposalLayout';

const overlaps = (a: MpBox, b: MpBox): boolean =>
    !(a.x + a.w / 2 <= b.x - b.w / 2 || b.x + b.w / 2 <= a.x - a.w / 2 || a.y + a.h / 2 <= b.y - b.h / 2 || b.y + b.h / 2 <= a.y - a.h / 2);

export function createMarriageNoticeSlotSuite(): TestSuite {
    const suite = new TestSuite('提親提示位置不壓其他列');
    const visible = ['mpLine', 'mpSuitor', 'btnCycleMpStat', 'btnProbeMpStat', 'mpStatLine', 'btnAcceptMp', 'btnDeclineMp'];
    for (const [label, w, h] of [['直屏', 720, 1280], ['橫屏', 1280, 720]] as const) {
        suite.test(`${label}：有提示時（嫁妝列隱藏）提示框不壓任何可見列`, () => {
            const L = marriageProposalLayout(w, h);
            const slot = marriageNoticeSlot(L, true);
            for (const id of visible) {
                const box = L.boxes[id];
                if (box) assert.isFalse(overlaps(slot, box), `提示壓到 ${id}`);
            }
        });
        suite.test(`${label}：沒有提示時維持原來的 mpNotice 框`, () => {
            const L = marriageProposalLayout(w, h);
            assert.isTrue(marriageNoticeSlot(L, false) === L.boxes.mpNotice);
        });
    }
    return suite;
}
