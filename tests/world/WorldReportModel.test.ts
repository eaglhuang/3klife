/**
 * 諸侯戰報與城主轉移（開關預設關，假資料只在開發示範參數下取用）。
 */
import { assert, TestSuite } from '../TestRunner';
import { buildWorldReportView, latestTransferOf, transferCardLine, type WorldReportNames, type WorldReportView } from '../../assets/scripts/core/world/WorldReportModel';
import { layoutTopBar } from '../../assets/scripts/ui/world/WorldMapTopBar';
import { portraitChrome } from '../../assets/scripts/ui/world/WorldMapPortrait';
import type { LordWorldEvent, WorldWar } from '../../assets/scripts/core/world/WorldEventContract';
import { WORLD_REPORT_DEMO_ALLOWED, WORLD_REPORT_ENABLED, worldReportInputOf } from '../../assets/scripts/core/world/WorldReportFlags';
import { DEMO_WORLD_REPORT_EVENTS, DEMO_WORLD_REPORT_NAMES, DEMO_WORLD_REPORT_WARS } from '../../assets/scripts/core/world/WorldReportDemoData';
import { worldReportRows, worldReportScreen } from '../../assets/scripts/ui/world/WorldReportScreen';

const names: WorldReportNames = {
    lordName: (id) => ({ red: '紅家', blue: '藍家' } as Record<string, string>)[id],
    cityName: (id) => ({ c1: '甲城' } as Record<string, string>)[id],
};

const war = (rounds: WorldWar['rounds']): WorldWar => ({ warId: 'w1', attackerId: 'red', defenderId: 'blue', cityId: 'c1', startSeason: 1, rounds });

export function createWorldReportModelSuite(): TestSuite {
    const suite = new TestSuite('WorldReportModel');

    suite.test('戰報列只來自 warEnded；有回合紀錄才寫雙方折損', () => {
        const ev: LordWorldEvent = { season: 3, kind: 'warEnded', lordId: 'red', targetLordId: 'blue', cityId: 'c1', warId: 'w1', outcome: 'captured' };
        const v = buildWorldReportView([ev], names, [war([{ season: 2, attackerLoss: 100, defenderLoss: 40 }, { season: 3, attackerLoss: 5, defenderLoss: 9 }])]);
        assert.equals(1, v.battles.length);
        assert.equals('captured', v.battles[0].outcome);
        assert.equals(105, v.battles[0].losses?.attacker ?? -1);
        assert.equals(49, v.battles[0].losses?.defender ?? -1);
        const noRounds = buildWorldReportView([ev], names, [war([])]);
        assert.isTrue(noRounds.battles[0].losses === null, '沒有回合紀錄不編折損數字');
    });

    suite.test('查不到勢力名或城名的事件整筆不顯示，不捏造', () => {
        const unknownCity: LordWorldEvent = { season: 1, kind: 'warEnded', lordId: 'red', targetLordId: 'blue', cityId: 'zz', outcome: 'repelled' };
        const unknownLord: LordWorldEvent = { season: 1, kind: 'warEnded', lordId: 'ghost', targetLordId: 'blue', cityId: 'c1', outcome: 'repelled' };
        const v = buildWorldReportView([unknownCity, unknownLord], names);
        assert.equals(0, v.battles.length);
    });

    suite.test('城主轉移為舊主→新主；無主來源（沒有舊主名）不顯示', () => {
        const captured: LordWorldEvent = { season: 4, kind: 'cityCaptured', lordId: 'red', targetLordId: 'blue', cityId: 'c1' };
        const fromNobody: LordWorldEvent = { season: 4, kind: 'cityCaptured', lordId: 'red', targetLordId: '', cityId: 'c1' };
        const v = buildWorldReportView([captured, fromNobody], names);
        assert.equals(1, v.transfers.length);
        assert.equals('藍家', v.transfers[0].fromName);
        assert.equals('紅家', v.transfers[0].toName);
        assert.equals('甲城', latestTransferOf(v, 'c1')?.cityName ?? '');
        assert.isTrue(latestTransferOf(v, 'c9') === null, '沒有轉移紀錄的城回 null');
    });

    suite.test('開關預設關；關著時不取任何資料（假資料也不取）', () => {
        assert.isTrue(WORLD_REPORT_ENABLED === false, '戰報開關預設為 false');
        assert.isTrue(WORLD_REPORT_DEMO_ALLOWED === false, '假資料開關預設為 false');
        let called = false;
        const got = worldReportInputOf({ enabled: false, allowDemo: true, demoRequested: true }, 'real', () => { called = true; return 'demo'; });
        assert.isTrue(got === null, '關著回 null');
        assert.isTrue(!called, '關著不呼叫假資料');
    });

    suite.test('正式路徑（開、未允許假資料）只吃真資料，不呼叫假資料', () => {
        let called = false;
        const got = worldReportInputOf({ enabled: true, allowDemo: false, demoRequested: true }, 'real', () => { called = true; return 'demo'; });
        assert.equals('real', got ?? '');
        assert.isTrue(!called, '正式路徑永不餵假資料');
    });

    suite.test('假資料只有開發允許且網址要求示範時才取用', () => {
        const got = worldReportInputOf({ enabled: true, allowDemo: true, demoRequested: true }, null, () => 'demo');
        assert.equals('demo', got ?? '');
    });

    suite.test('假資料轉得出戰報與城主轉移，名稱全是【假】', () => {
        const v = buildWorldReportView(DEMO_WORLD_REPORT_EVENTS, DEMO_WORLD_REPORT_NAMES, DEMO_WORLD_REPORT_WARS);
        assert.equals(2, v.battles.length);
        assert.equals(1, v.transfers.length);
        assert.isTrue(v.battles.every((b) => b.attackerName.startsWith('【假】')), '假資料名稱需標示');
    });

    suite.test('畫面列：沒資料只寫空白說明；有資料才列戰報與轉移', () => {
        const t = (key: string, ...args: (string | number)[]) => `${key}${args.length ? ':' + args.join(',') : ''}`;
        assert.equals(0, worldReportRows({ battles: [], transfers: [] }, t).length);
        const rows = worldReportRows(buildWorldReportView(DEMO_WORLD_REPORT_EVENTS, DEMO_WORLD_REPORT_NAMES, DEMO_WORLD_REPORT_WARS), t);
        assert.isTrue(rows.some((r) => r.text.startsWith('world.report.transfer.heading')), '有轉移才有轉移標題');
        const laid = worldReportScreen(667, 375, { battles: [], transfers: [] }, t);
        assert.isTrue(laid.items.some((i) => i.k === 'box' && i.style === 'paper'), '白瓷底');
    });

    suite.test('城資訊卡舊主→新主：開關關或無紀錄或缺名字都回 null', () => {
        const v: WorldReportView = {
            battles: [],
            transfers: [
                { season: 1, cityId: 'c1', cityName: '甲城', fromName: '紅家', toName: '藍家' },
                { season: 2, cityId: 'c2', cityName: '乙城', fromName: '', toName: '藍家' },
            ],
        };
        assert.equals('紅家 → 藍家', transferCardLine(true, v, 'c1', '{0} → {1}') ?? '');
        assert.isTrue(transferCardLine(false, v, 'c1', '{0} → {1}') === null, '開關關不顯示');
        assert.isTrue(transferCardLine(true, null, 'c1', '{0} → {1}') === null, '沒 view 不顯示');
        assert.isTrue(transferCardLine(true, v, 'c9', '{0} → {1}') === null, '沒轉移紀錄不顯示');
        assert.isTrue(transferCardLine(true, v, 'c2', '{0} → {1}') === null, '查不到舊主名不顯示');
    });

    suite.test('頂列戰報鈕：沒給第 4 寬度時版面不變；給了就排在自動演鈕左邊且不重疊', () => {
        const base = { W: 1600, H: 900, unitsPerPt: 1, safeTop: 0, safeRight: 0, safeBottom: 0, drawH: 38 };
        const off = layoutTopBar({ ...base, widths: [96, 120, 150] });
        assert.isTrue(off.report === null, '關著時沒有戰報鈕');
        const on = layoutTopBar({ ...base, widths: [96, 120, 150, 96] });
        const r = on.report;
        assert.isTrue(r !== null, '開著時有戰報鈕');
        if (r) {
            assert.isTrue(r.x + r.w / 2 <= on.auto.x - on.auto.w / 2, '戰報鈕不壓到自動演鈕');
            assert.equals(off.auto.x, on.auto.x, '加戰報鈕不移動既有按鈕');
        }
    });

    suite.test('直式戰報鈕：與返回、季末演出、回我城互不重疊', () => {
        const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
            Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
        for (const [W, H] of [[375, 812], [390, 844], [360, 800]]) {
            const c = portraitChrome({ W, H, unitsPerPt: 1, safeTop: 0, safeBottom: 0 });
            for (const o of [c.back, c.show, c.home]) assert.isFalse(hit(c.report, o), `${W}x${H} 戰報鈕不壓到其他鈕`);
        }
    });

    return suite;
}
