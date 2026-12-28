import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { cityTributeCatalog, cityTributeCityOf, cityTributeReportLines, type CityTributeOutlook, type CityTributeSeason } from '../assets/scripts/core/systems/CityTribute';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { cityTributeTableLayout, cityTributeTableModel, cityTributeDiffText, cityTributeFitText, CITY_TRIBUTE_TABLE_FONT_MIN, type CityTributeBox } from '../assets/scripts/ui/city-tribute/CityTributeTableModel';
import { estimateTextWidth } from '../assets/scripts/ui/core/PremiumKitLogic';
import { seasonReportReading, CITY_TRIBUTE_ACTION } from '../assets/scripts/ui/reading/SeasonReportReading';
import payroll from '../assets/resources/data/season-payroll.provisional.json';
import { assert, TestSuite } from './TestRunner';

const tr = (_k: string, zh: string, ...a: string[]) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh);
const config = payroll as unknown as SeasonPayrollConfig;

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); }
}

/** 給玩家 n 座城（直接寫城表；只為了測總表） */
async function sessionWithCities(n: number): Promise<GameSession> {
    const session = new GameSession();
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    await session.advanceSeason();
    const save = (session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown } })._worldSave;
    const ids = Object.keys(save.worldCities);
    ids.forEach((id, i) => { save.worldCities[id].ownerId = i < n ? 'player' : 'wei'; });
    save.worldWars = [];
    return session;
}

const season = (over: Partial<CityTributeSeason>): CityTributeSeason => ({ season: 1, seasonOfYear: 1, rows: [], cities: 0, besieged: 0, gold: 0, grain: 0, soldiers: 0, ...over });
const row = (cityId: string, gold: number, grain: number, soldiers: number, reasons: CityTributeSeason['rows'][number]['reasons'] = []) => ({ cityId, gold, grain, soldiers, besieged: false, reasons });

function syntheticOutlook(): CityTributeOutlook {
    const actual = season({
        rows: [row('b', 10, 5, 2), row('a', 30, 1, 1, ['commerce']), row('c', 10, 9, 0), { cityId: 'd', gold: 0, grain: 0, soldiers: 0, besieged: true, reasons: ['besieged'] }],
        cities: 3, besieged: 1, gold: 50, grain: 15, soldiers: 3,
    });
    const last = season({ season: 0, seasonOfYear: 4, rows: [row('a', 20, 1, 1), row('b', 10, 5, 2), row('z', 4, 2, 0)], cities: 3, gold: 34, grain: 8, soldiers: 3 });
    return { actual, lastSeason: last, forecast: season({ season: 2, seasonOfYear: 2, gold: 12, grain: 7 }) };
}

const names = (id: string) => `城${id}`;

export function createCityTributeTableSuite(): TestSuite {
    const suite = new TestSuite('各城收益總表');

    suite.test('版面：直版 390×844 與橫版 844×390 都排得下，字級不小於 12', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const L = cityTributeTableLayout(w, h);
            const boxes = [L.columnHead, L.list, L.total, L.footer];
            for (const b of boxes) {
                assert.isTrue(b.left >= 0 && b.top >= 0 && b.left + b.w <= w && b.top + b.h <= h, `${w}x${h} 出界`);
            }
            assert.isTrue(L.columnHead.top + L.columnHead.h <= L.list.top, `${w}x${h} 標題壓到列表`);
            assert.isTrue(L.list.top + L.list.h <= L.total.top, `${w}x${h} 列表壓到合計`);
            assert.isTrue(L.total.top + L.total.h <= L.footer.top, `${w}x${h} 合計壓到預估`);
            const cols = [L.cols.name, L.cols.gold, L.cols.grain, L.cols.soldiers];
            assert.equals(L.list.w, cols.reduce((s, c) => s + c.w, 0));
            assert.isTrue(L.visibleRows >= 3, `${w}x${h} 可見列太少`);
            assert.equals(L.list.w, L.columnHead.w);
            for (const f of Object.values(L.font)) assert.isTrue(f >= CITY_TRIBUTE_TABLE_FONT_MIN, `${w}x${h} 字太小`);
        }
    });

    suite.test('版面：橫版 844×390 可見至少 6 列（每列 40，差額與原因同列）', () => {
        const L = cityTributeTableLayout(844, 390);
        assert.isTrue(L.inline);
        assert.isFalse(L.portrait);
        assert.equals(40, L.rowHeight);
        assert.isTrue(L.visibleRows >= 6, `橫版可見列 ${L.visibleRows} 少於 6`);
        assert.isTrue(L.list.h >= 6 * L.rowHeight);
        assert.isTrue(L.total.top + L.total.h <= 390 && L.footer.top + L.footer.h <= 390);
    });

    suite.test('版面：橫版列內格子互不重疊、都在列範圍內（數字與差額、名與原因）', () => {
        for (const [w, h] of [[844, 390], [390, 844]]) {
            const L = cityTributeTableLayout(w, h);
            const C = L.cells;
            const named: Array<[string, CityTributeBox]> = [
                ['name', C.name], ['reason', C.reason], ['goldNum', C.gold.number], ['goldDiff', C.gold.diff],
                ['grainNum', C.grain.number], ['grainDiff', C.grain.diff], ['soldiers', C.soldiers],
            ];
            for (const [n, b] of named) {
                assert.isTrue(b.left >= 0 && b.top >= 0 && b.left + b.w <= L.list.w && b.top + b.h <= L.rowHeight, `${w}x${h} ${n} 出界`);
            }
            for (let i = 0; i < named.length; i++) {
                for (let j = i + 1; j < named.length; j++) {
                    const [na, a] = named[i];
                    const [nb, b] = named[j];
                    const xOverlap = a.left < b.left + b.w && b.left < a.left + a.w;
                    const yOverlap = a.top < b.top + b.h && b.top < a.top + a.h;
                    assert.isTrue(!(xOverlap && yOverlap), `${w}x${h} ${na} 與 ${nb} 重疊`);
                }
            }
            if (L.inline) {
                assert.isTrue(C.reason.left >= C.name.left + C.name.w, '橫版原因壓到名字');
                assert.isTrue(C.gold.diff.left >= C.gold.number.left + C.gold.number.w, '橫版差額壓到黃金數字');
                assert.isTrue(C.grain.diff.left >= C.grain.number.left + C.grain.number.w, '橫版差額壓到軍糧數字');
                assert.equals(C.reason.top, C.name.top);
                assert.equals(C.gold.diff.top, C.gold.number.top);
            }
        }
    });

    suite.test('版面：橫版長原因截成 …，寬度不超過原因欄；短的原樣保留', () => {
        const L = cityTributeTableLayout(844, 390);
        const longText = '被圍，本季不上繳；兩季內易主，只收一半；由當地官吏代管，收成普通；離治所遠，運送耗去大半';
        const cut = cityTributeFitText(longText, L.cells.reason.w, L.font.sub);
        assert.isTrue(cut.endsWith('…'));
        assert.isTrue(estimateTextWidth(cut, L.font.sub) <= L.cells.reason.w);
        assert.equals('離治所遠', cityTributeFitText('離治所遠', L.cells.reason.w, L.font.sub));
    });

    suite.test('版面：直版 390×844 不變（列高 70、列數 10 以上、格子位置同舊版）', () => {
        const P = cityTributeTableLayout(390, 844);
        assert.isTrue(P.portrait);
        assert.isFalse(P.inline);
        assert.equals(70, P.rowHeight);
        assert.isTrue(P.visibleRows >= 10, `直版可見列 ${P.visibleRows} 變少`);
        assert.equals(4, P.cells.gold.number.top);
        assert.equals(24, P.cells.gold.diff.top);
        assert.equals(40, P.cells.reason.top);
        assert.equals(30, P.cells.reason.h);
        assert.equals(P.cols.gold.left, P.cells.gold.diff.left);
        assert.equals(P.cols.gold.w, P.cells.gold.diff.w);
    });

    suite.test('版面：列多時可捲動（列表高度固定，列數不影響版面）', () => {
        const a = cityTributeTableLayout(390, 844);
        assert.equals(a.list.h, cityTributeTableLayout(390, 844).list.h);
        assert.isTrue(cityTributeTableLayout(844, 390).visibleRows < a.visibleRows);
    });

    suite.test('模型：依黃金排序，合計 = 各列加總，差額與箭頭', () => {
        const m = cityTributeTableModel(syntheticOutlook(), names, tr);
        assert.equals('a,c,b,d', m.rows.map((r) => r.cityId).join());
        assert.equals(50, m.total.gold);
        assert.equals(15, m.total.grain);
        assert.equals(3, m.total.soldiers);
        assert.equals(m.rows.reduce((s, r) => s + r.gold, 0), m.total.gold);
        assert.equals(16, m.total.goldDiff);
        assert.equals('up', m.total.goldArrow);
        const a = m.rows[0];
        assert.equals(10, a.goldDiff);
        assert.equals('up', a.goldArrow);
        assert.equals('▼ -4', cityTributeDiffText('down', -4, '持平'));
        assert.equals('持平', cityTributeDiffText('flat', 0, '持平'));
        assert.equals(1, m.lostCities);
        assert.isTrue(m.lostLine !== null && m.lostLine.includes('1 座城'));
        assert.isTrue(m.rows[3].besieged);
        assert.isTrue(m.rows[0].reasons.length === 1 && m.rows[0].reasons[0].includes('商業興盛'));
        assert.isTrue(m.forecastLine.includes('若無天災'));
    });

    suite.test('入帳快照：總表與季末實收一致（開著）；沒開沒有快照', () => withFlag(true, async () => {
        const session = await sessionWithCities(10);
        const report = (await session.settleSeasonPayroll(config))!;
        const snap = session.cityTributeSnapshot!;
        assert.isTrue(snap !== null);
        assert.equals(`${report.cityTribute!.gold}|${snap.outlook.actual.grain}`, `${snap.line.gold}|${snap.line.food + (snap.line.grainOverflow ?? 0)}`);
        const m = cityTributeTableModel(snap.outlook, names, tr);
        assert.equals(report.cityTribute!.gold, m.total.gold);
        assert.equals(snap.outlook.actual.grain, m.total.grain);
        assert.equals(m.rows.length, report.cityTribute!.cities);
        const catalog = cityTributeCatalog(session.cityTributeHome());
        const worldCities = (session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string }> } })._worldSave.worldCities;
        const mine = Object.keys(worldCities).filter((id) => worldCities[id].ownerId === 'player').map((id) => cityTributeCityOf(id, catalog));
        assert.equals(mine.length, m.rows.length);
        const line = cityTributeReportLines(snap.line, tr)[0];
        assert.equals(line, cityTributeReportLines(report.cityTribute, tr)[0]);
        const reading = seasonReportReading({ seasonLabel: 'x', reports: [], sections: [{ id: 'actions', title: '本季行動', lines: [line] }], cityTributeLine: line }, { back: '返回', hall: '', bond: '' }, () => undefined);
        const tapped = reading.columns[0].rows.find((r) => r.text === line);
        assert.equals(CITY_TRIBUTE_ACTION, tapped?.action ?? '');
        assert.equals(null, await session.settleSeasonPayroll(config));
        assert.isTrue(session.cityTributeSnapshot === snap);
    }));

    suite.test('沒開：沒有快照，季報那一行不可點', () => withFlag(false, async () => {
        const session = await sessionWithCities(10);
        await session.settleSeasonPayroll(config);
        assert.equals(null, session.cityTributeSnapshot);
        const reading = seasonReportReading({ seasonLabel: 'x', reports: [], sections: [{ id: 'actions', title: '本季行動', lines: ['各城上繳'] }] }, { back: '返回', hall: '', bond: '' }, () => undefined);
        assert.equals('', reading.columns[0].rows.map((r) => r.action ?? '').join(''));
    }));

    return suite;
}
