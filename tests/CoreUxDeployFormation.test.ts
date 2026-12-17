import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { deployFormationView, type DeployFormationInput } from '../assets/scripts/ui/coreux/DeployFormationModel';
import { deployFormationScreen, deploySlotRects } from '../assets/scripts/ui/coreux/DeployFormationLayout';
import { DEPLOY_FORMATION_TEXT, deployFormationText } from '../assets/scripts/ui/coreux/DeployFormationText';
import { DEPLOY_FORMATION_SWITCH, deployFormationInputOf } from '../assets/scripts/ui/coreux/DeployFormationWire';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = deployFormationText();
const FULL: DeployFormationInput = {
    commanderName: '趙雲', slotCount: 6, canSortie: true, bestAvailable: true,
    members: [
        { id: 'zhao-yun', name: '趙雲', unitType: 'PIKE', troops: 1200, commander: true },
        { id: 'guan-yu', name: '關羽', unitType: 'INFANTRY', troops: 1100 },
        { id: 'zhang-fei', name: '張飛', unitType: 'SHIELD', troops: 950 },
        { id: 'huang-zhong', name: '黃忠', unitType: 'ARCHER', troops: 800 },
    ],
    enemy: { name: '黃巾前鋒', lines: ['天氣：晴朗・戰局：有利'], advice: '敵軍弓兵較多，派騎兵衝鋒最快破陣。' },
};
const SPARSE: DeployFormationInput = { commanderName: null, slotCount: 6, canSortie: false, bestAvailable: false, members: [{ id: 'a', name: '無名將' }], enemy: null };
const LONG: DeployFormationInput = { ...FULL, members: [{ id: 'zhuge-liang', name: '司馬懿仲達', unitType: 'CAVALRY', troops: 123456, commander: true }, ...FULL.members.slice(1)], enemy: { name: '董卓軍西涼鐵騎先鋒隊', lines: ['天氣：大雨・戰局：不利・糧草只夠三回合', '前方有伏兵，建議先派斥候探路再出兵'], advice: '敵軍騎兵很多，派長槍兵與盾兵在前頭擋住，弓兵留在後面慢慢射，最快破陣。' } };

export function createCoreUxDeployFormationSuite(): TestSuite {
    const suite = new TestSuite('CoreUxDeployFormation（出征編制頁 PROG-2-12459）');

    suite.test('每格有名字、兵種、兵力；主將標出來；空格補滿', () => {
        const v = deployFormationView(FULL, t);
        assert.equals(6, v.slots.length);
        assert.equals('主將', v.slots[0].role);
        assert.equals('槍兵　兵力 1200', v.slots[0].detail);
        assert.equals('弓兵　兵力 800', v.slots[3].detail);
        assert.isTrue(v.slots[4].id === null);
        assert.isTrue(v.slots[5].id === null);
        assert.equals('敵軍：黃巾前鋒', v.enemy!.head);
        assert.equals('建議：敵軍弓兵較多，派騎兵衝鋒最快破陣。', v.enemy!.advice);
    });

    suite.test('缺的不編：沒兵種兵力就不寫、沒敵軍不畫、沒有一鍵最佳就不顯示', () => {
        const v = deployFormationView(SPARSE, t);
        assert.equals('', v.slots[0].detail);
        assert.isTrue(v.enemy === null);
        assert.isTrue(v.bestLabel === null);
        assert.equals('', v.sub);
        const s = deployFormationScreen(390, 844, v, t);
        assert.isFalse(s.items.some((d) => d.k === 'button' && d.name === 'BtnDeployBest'));
        assert.isFalse(s.items.some((d) => d.k === 'text' && d.text.startsWith('敵軍')));
        assert.isTrue(s.items.some((d) => d.k === 'button' && d.name === 'BtnDeployGo'));
    });

    for (const [label, input] of [['完整', FULL], ['缺料', SPARSE], ['長字', LONG]] as const) {
        suite.test(`各尺寸版面檢查（含瀏海）：${label}`, () => {
            const view = deployFormationView(input, t);
            const errors: string[] = [];
            for (const size of UX_TEST_SIZES) {
                const s = deployFormationScreen(size.w, size.h, view, t, size.insets);
                errors.push(...checkUxScreen(size, s.frame, s.items));
            }
            assert.equals('', errors.slice(0, 12).join('\n'));
        });
    }

    suite.test('頭像高度至少是格高一半（所有尺寸、有人的格子）', () => {
        const view = deployFormationView(LONG, t);
        const bad: string[] = [];
        for (const size of UX_TEST_SIZES) {
            const s = deployFormationScreen(size.w, size.h, view, t, size.insets);
            const rects = deploySlotRects(s.items);
            assert.equals(6, rects.length);
            rects.slice(0, 4).forEach((r, i) => {
                if (!r.head) bad.push(`${size.w}x${size.h} 第${i}格沒頭像`);
                else if (r.head.h < r.slot.h * 0.5 - 0.5) bad.push(`${size.w}x${size.h} 第${i}格頭像 ${r.head.h.toFixed(0)} < 半格 ${(r.slot.h / 2).toFixed(0)}`);
            });
            rects.slice(4).forEach((r, i) => { if (r.head) bad.push(`${size.w}x${size.h} 空格${i}不該有頭像`); });
        }
        assert.equals('', bad.slice(0, 8).join('\n'));
    });

    suite.test('「出征」鈕在所有直屏尺寸都在安全區內、夠大、不被別的東西蓋住', () => {
        const view = deployFormationView(LONG, t);
        const bad: string[] = [];
        let n = 0;
        for (const size of UX_TEST_SIZES) {
            const s = deployFormationScreen(size.w, size.h, view, t, size.insets);
            const go = s.items.find((d) => d.k === 'button' && d.name === 'BtnDeployGo');
            if (!go) { bad.push(`${size.w}x${size.h} 沒有出征鈕`); continue; }
            if (!s.frame.portrait) continue;
            n++;
            const sf = s.frame.safe;
            if (go.x < sf.x - 0.5 || go.y < sf.y - 0.5 || go.x + go.w > sf.x + sf.w + 0.5 || go.y + go.h > sf.y + sf.h + 0.5) bad.push(`${size.w}x${size.h} 出征鈕出安全區`);
            if (go.h * s.frame.scale < 44 || go.w * s.frame.scale < 44) bad.push(`${size.w}x${size.h} 出征鈕太小`);
            const over = s.items.filter((d) => d !== go && (d.k === 'button' || d.k === 'text' || d.k === 'head') && Math.min(d.x + d.w, go.x + go.w) - Math.max(d.x, go.x) > 1 && Math.min(d.y + d.h, go.y + go.h) - Math.max(d.y, go.y) > 1);
            if (over.length > 0) bad.push(`${size.w}x${size.h} 出征鈕被蓋住`);
        }
        assert.isTrue(n >= 4);
        assert.equals('', bad.join('\n'));
    });

    suite.test('直屏六格拉高填滿到出征鈕上方，不留大片空白；頭像跟著放大', () => {
        const view = deployFormationView(FULL, t);
        for (const size of UX_TEST_SIZES.filter((z) => z.h > z.w)) {
            const s = deployFormationScreen(size.w, size.h, view, t, size.insets);
            const rects = deploySlotRects(s.items);
            const go = s.items.find((d) => d.k === 'button' && d.name === 'BtnDeployGo')!;
            const bottom = Math.max(...rects.map((r) => r.slot.y + r.slot.h));
            const gapBelow = go.y - bottom;
            assert.isTrue(gapBelow <= 24 && gapBelow >= 0, `${size.w}x${size.h} 格子下方空 ${gapBelow.toFixed(0)}`);
        }
        const tall = deploySlotRects(deployFormationScreen(390, 844, view, t).items);
        assert.isTrue(tall[0].head!.h >= 100, `頭像 ${tall[0].head!.h}`);
    });

    suite.test('不能出征時出征鈕停用，頁面不會觸發 onGo', () => {
        const s = deployFormationScreen(390, 844, deployFormationView(SPARSE, t), t);
        const go = s.items.find((d) => d.k === 'button' && d.name === 'BtnDeployGo') as { disabled?: boolean };
        assert.isTrue(!!go.disabled);
    });

    suite.test('Wire：轉接現有資料；缺的不編；開關預設關', () => {
        assert.isFalse(DEPLOY_FORMATION_SWITCH.enabled);
        const i = deployFormationInputOf({ commander: { id: 'zhao-yun', name: '趙雲' }, commanderTroops: 1200, others: [{ id: 'guan-yu', name: '關羽' }], slotCount: 4, enemyName: null, canSortie: true, bestAvailable: false });
        assert.equals(2, i.members.length);
        assert.isTrue(!!i.members[0].commander);
        assert.isTrue(i.enemy === null);
        assert.isTrue((i.members[1].troops ?? null) === null);
        const none = deployFormationInputOf({ commander: null, others: [], slotCount: 4, enemyName: '黃巾', advice: null, canSortie: false, bestAvailable: false });
        assert.equals(0, none.members.length);
        assert.equals('', deployFormationView(none, t).sub);
    });

    suite.test('文字表與翻譯申請檔一致；沒有重複用既有 key', () => {
        const req = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n-requests', 'PROG-2-12459.json'), 'utf8'));
        const entries: Record<string, string> = {};
        for (const r of req.requests) entries[r.key] = r.zhTW;
        const own = Object.keys(DEPLOY_FORMATION_TEXT).filter((k) => k.startsWith('ui.deployForm.'));
        assert.equals(own.length, Object.keys(entries).length);
        for (const k of own) assert.equals((DEPLOY_FORMATION_TEXT as Record<string, string>)[k], entries[k]);
    });

    return suite;
}
