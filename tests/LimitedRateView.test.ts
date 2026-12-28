/**
 * 限定池詳情表：看得到本期 UP；沒接伺服器時照舊引擎列（不寫伺服器獎池的 SSR 90／SR 10）。
 */
import { assert, TestSuite } from './TestRunner';
import { buildRateTableRows, localLimitedRateView, withFocusInRateView } from '../assets/scripts/core/gacha/GachaRateTable';

const ENTRIES = [
    { id: 'liu-bei', tier: 'SSR' as const }, { id: 'lu-bu', tier: 'SSR' as const }, { id: 'cao-cao', tier: 'SSR' as const },
    { id: 'x', tier: 'SR' as const }, { id: 'y', tier: 'R' as const },
];
const base = { poolId: 'limited-pool', entries: ENTRIES, featuredIds: ['liu-bei'], rates: { SSR: 0.03, SR: 0.1, R: 0.87 }, pullCount: 120, sinceSsr: 120, srEvery: 50 };
const titles = (v: Parameters<typeof buildRateTableRows>[0]) => buildRateTableRows(v, (_k, id) => id).map((r) => `${r.title}｜${r.detail}`);

export function createLimitedRateViewSuite(): TestSuite {
    const suite = new TestSuite('LimitedRateView（限定池詳情表）');
    suite.test('單機：列出本期 UP 與逐張機率，只寫第 50 抽 SR 保底', () => {
        const rows = titles(localLimitedRateView(base));
        assert.isTrue(rows.some((r) => r.startsWith('SSR 共 3%　UP（1 張）｜liu-bei 2.1%')), rows.join('\n'));
        assert.isTrue(rows.some((r) => r.startsWith('SR 以上 保底｜第 50 抽必出')));
        assert.isFalse(rows.some((r) => r.startsWith('SSR 保底') || r.includes('第 90 抽') || r.includes('第 10 抽')));
    });
    suite.test('單機開天井：多一列 SSR 第 50 抽；舊存檔超過上限顯示下一抽 100%', () => {
        const rows = titles(localLimitedRateView({ ...base, ssrHardAt: 50 }));
        assert.isTrue(rows.some((r) => r === 'SSR 保底｜第 50 抽必出（目前 49 抽，下一抽 100%）'), rows.join('\n'));
    });
    suite.test('接伺服器：靜態視圖照本期焦點分出 UP，其他階不動', () => {
        const view = localLimitedRateView({ ...base, featuredIds: [] });
        const out = withFocusInRateView(view, ['lu-bu']);
        const ssr = out.tiers[0].entries;
        assert.equals('lu-bu', ssr.filter((e) => e.isUp).map((e) => e.entryId).join(','));
        assert.isTrue(Math.abs(ssr.reduce((s, e) => s + e.rate, 0) - 0.03) < 1e-9);
        assert.equals(view.tiers[1], out.tiers[1]);
    });
    return suite;
}
