import { TestSuite, assert } from './TestRunner';
import { activateMonthlyCard, claimMonthlyCardDaily, monthlyCardDaysLeft, normalizeMonthlyCard, type MonthlyCardState } from '../assets/scripts/core/systems/MonthlyCard';

const DAY = 86_400_000;
/** 臺北 2027-01-20 中午 */
const START = Date.UTC(2027, 0, 20, 4, 0, 0);
const at = (day: number, hours = 0) => START + day * DAY + hours * 3_600_000;

/** 一台裝置：依序在各時間點按領取，累計領到的張數 */
function device(initial: MonthlyCardState = activateMonthlyCard(null, START)) {
    const d = {
        state: initial,
        got: 0,
        claim(epochMs: number): number {
            const out = claimMonthlyCardDaily(d.state, epochMs);
            d.state = out.state!;
            d.got += out.speedCards;
            return out.speedCards;
        },
    };
    return d;
}

export function createMonthlyCardClockSuite(): TestSuite {
    const suite = new TestSuite('MonthlyCardClock 月卡與調時間');

    suite.test('正常每天領 30 天（跨月）：30 張，第 31 天沒有', () => {
        const d = device();
        for (let i = 0; i < 30; i += 1) assert.equals(1, d.claim(at(i)));
        assert.equals(0, d.claim(at(30)));
        assert.equals(30, d.got);
        assert.equals('2027-02-18', d.state.expiresDay);
    });

    suite.test('換時區與日光節約：只看 UTC+8 的日子，每天一張、不多不少', () => {
        const before = process.env.TZ;
        const zones = ['Asia/Taipei', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Los_Angeles', 'Europe/London', 'Pacific/Auckland'];
        try {
            const d = device();
            for (let i = 0; i < 30; i += 1) {
                process.env.TZ = zones[i % zones.length];
                assert.equals(1, d.claim(at(i)));
                process.env.TZ = zones[(i + 3) % zones.length];
                assert.equals(0, d.claim(at(i, 1)));
            }
            assert.equals(30, d.got);
        } finally {
            if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
        }
    });

    suite.test('同日重開（存讀檔後）不再給', () => {
        const d = device();
        d.claim(at(0));
        const reloaded = device(normalizeMonthlyCard(JSON.parse(JSON.stringify(d.state)))!);
        assert.equals(0, reloaded.claim(at(0, 5)));
    });

    suite.test('快轉領完再調回：真實日期追上前不給；到期日不動、不扣已領', () => {
        const d = device();
        d.claim(at(0));
        d.claim(at(20));
        const expires = d.state.expiresDay;
        for (let i = 1; i <= 20; i += 1) assert.equals(0, d.claim(at(i)));
        assert.equals(expires, d.state.expiresDay);
        assert.equals(1, d.claim(at(21)));
        for (let i = 22; i < 31; i += 1) d.claim(at(i));
        // 現況缺口：中間 19 天領不到（共 30 天只領到 11 張）；要補得加欄位，見報告
        assert.equals(11, d.got);
    });

    suite.test('逐日快轉領完 30 張再調回：不會再多給', () => {
        const d = device();
        for (let i = 0; i < 30; i += 1) d.claim(at(i));
        for (let i = 0; i < 40; i += 1) d.claim(at(i));
        assert.equals(30, d.got);
    });

    suite.test('離線多天：回來當天給一張，不補發、到期日不變', () => {
        const d = device();
        d.claim(at(0));
        assert.equals(1, d.claim(at(12)));
        assert.equals(18, monthlyCardDaysLeft(d.state, at(12)));
    });

    suite.test('舊存檔只有到期日（沒有上次領取日）：當天可領一次', () => {
        const old = normalizeMonthlyCard({ expiresDay: '2027-02-18' })!;
        assert.equals(null, old.lastClaimDay);
        const d = device(old);
        assert.equals(1, d.claim(at(0)));
        assert.equals(0, d.claim(at(0, 1)));
    });

    return suite;
}
