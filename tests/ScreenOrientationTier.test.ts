import assert from 'node:assert/strict';
import { SCREEN_TIERS, findLandscapeOnlyHost, isHallIdle, canReloadHall, mayApplyHallOrientation, mayRotateDuringOpening, parseTierTable, setTierOverride, tierOf } from '../assets/scripts/ui/core/ScreenOrientationTier';
import { LOBBY_POPUP_HOST_ORDER } from '../assets/scripts/ui/scenes/LobbyPopupLayer';
import * as fs from 'fs';
import * as path from 'path';
import { backdropSizeFor, landscapeScaleFit, releaseParentWatch } from '../assets/scripts/ui/core/PortraitScaleFit';
import { TestSuite } from './TestRunner';

/** 12/16 直式大廳閒置時 Canvas 上的常駐啟用節點；這些一定要標成 portrait，否則一進大廳就被遮罩擋住 */
const IDLE_ACTIVE = ['Camera', 'SubLabel', 'Background', 'TreasuryStatusWidget', 'HonorWallEntry', '__ui-backdrop', 'LobbyMainHost', 'SeasonHudHost', 'CityHubHost', 'DeckSelectHost', 'LeadSelectHost', 'LobbyHallHost', 'StreetEntryButton', 'Year1GoalsHost', 'LordInteractionHost', 'ToastContainer'];

export function createScreenOrientationTierSuite(): TestSuite {
    const suite = new TestSuite('ScreenOrientationTier');
    suite.test('沒標級的畫面一律當需橫式', () => {
        assert.equal(tierOf('SomeNewHost'), 'scalable');
        assert.equal(tierOf('GeneralDetailComposite'), 'scalable');
    });
    suite.test('大廳閒置時的常駐節點都標 portrait（不誤擋大廳）', () => {
        for (const n of IDLE_ACTIVE) assert.equal(tierOf(n), 'portrait', n);
    });
    suite.test('橫式大廳的風雲榜與季報信箱入口不算子畫面：轉向時大廳照常重載，不會新舊版面疊在一起', () => {
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'LobbyRankingEntryButton', 'BtnMindMailbox']), true);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'LobbyRankingEntryButton', 'ShopMainHost']), false);
        // 武將閒聊泡泡不算子畫面，轉向時不等它消失；泡泡加彈窗仍要等
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'AvatarTalkBubble']), true);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'AvatarTalkBubble', 'DailyReportHost']), false);
    });
    suite.test('rotation reload waits for mounts, the opening and any sub screen', () => {
        assert.equal(canReloadHall(true, false, IDLE_ACTIVE), true);
        assert.equal(canReloadHall(false, false, IDLE_ACTIVE), false);
        assert.equal(canReloadHall(true, true, IDLE_ACTIVE), false);
        assert.equal(canReloadHall(true, false, [...IDLE_ACTIVE, 'YouthPickHost']), false);
    });
    suite.test('直屏彈窗宿主不會被遮罩擋住，遮罩自己標 portrait', () => {
        for (const n of [...LOBBY_POPUP_HOST_ORDER, 'DaughterRouteHost', 'MarriageProposalHost', 'PrisonerPopupHost']) assert.notEqual(tierOf(n), 'landscape', n);
        assert.equal(tierOf('RotateToLandscapeHost'), 'portrait');
    });
    suite.test('直拿開需橫式畫面 → 回報該宿主；可縮放不擋；橫屏永不擋', () => {
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'X'], 'portrait', { ...SCREEN_TIERS, X: 'landscape' }), 'X');
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'WarehouseHost'], 'portrait'), null);
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'GeneralListPanel'], 'landscape'), null);
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'BrandNewHost'], 'portrait'), null);
    });
    suite.test('武將舊版詳情露出時暫改需橫式：直拿擋住、轉橫可換版面；還原後回到可縮放', () => {
        const names = ['LobbyHallHost', 'GeneralDetailComposite'];
        try {
            setTierOverride('GeneralDetailComposite', 'landscape');
            assert.equal(findLandscapeOnlyHost(names, 'portrait'), 'GeneralDetailComposite');
            assert.equal(mayApplyHallOrientation(true, names, 'landscape'), true);
        } finally {
            setTierOverride('GeneralDetailComposite', null);
        }
        assert.equal(tierOf('GeneralDetailComposite'), 'scalable');
        assert.equal(mayApplyHallOrientation(true, names, 'landscape'), false);
    });

    suite.test('資料檔裡每一筆都是合法級別；解析會丟掉壞值', () => {
        for (const v of Object.values(SCREEN_TIERS)) assert.ok(['portrait', 'scalable', 'landscape'].includes(v));
        assert.deepEqual(parseTierTable({ tiers: { A: 'portrait', B: 'bad', C: 'landscape' } }), { A: 'portrait', C: 'landscape' });
        assert.deepEqual(parseTierTable(null), {});
    });
    suite.test('卡片寬度放得進直式（1000 以內、置中）的彈窗標 portrait：原尺寸顯示，不縮小也不加黑底', () => {
        for (const n of ['LineageMilestoneHost', 'FactorFeedbackHost', 'AcademyGraduationHost', 'AcademyInterruptHost', 'MentorCardDetailHost', 'KaimengHost', 'JournalHubHost', 'GeneralJournalHost', 'BattleReviewHost', 'TournamentHost', 'ExtremeTaskHost', 'BondingProposalHost', 'JealousyPopupHost', 'ChildGrowthPopupHost', 'RankUnlockPopupHost', 'SageOracleHost', 'DaughterRouteHost', 'MarriageProposalHost', 'YearReportHost', 'RetireReviewHost', 'SpiritCodexHost', 'UltimateCodexHost', 'LobbyRankingBoardHost', 'SeasonPassHost']) assert.equal(tierOf(n), 'portrait', n);
    });
    suite.test('大廳殿閒置＝只有常駐節點；開著任何子畫面或彈窗就不算閒置（方向改變先不重載）', () => {
        assert.equal(isHallIdle(IDLE_ACTIVE), true);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'DailyReportHost']), false);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'GeneralListPanel']), false);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'WarehouseHost']), false);
    });
    suite.test('直屏整頁縮放：等比（1920x1080 不拉長）、寬塞滿畫布；底色節點蓋滿畫布；橫屏不套', () => {
        const f = landscapeScaleFit(1080, 1920)!;
        assert.equal(f.scale, 0.5625);
        assert.equal(f.width * f.scale, 1080);
        assert.equal(f.height, 1080);
        assert.equal(f.width / f.height, 1920 / 1080);
        const b = backdropSizeFor(1080, 1920, f.scale);
        assert.equal(b.width * f.scale, 1080);
        assert.equal(b.height * f.scale, 1920);
        assert.equal(landscapeScaleFit(1920, 1080), null);
    });

    suite.test('整頁縮放解除監聽：父節點先被銷毀（換場景順序顛倒）不丟錯、不呼叫 off；父節點還在照舊解除', () => {
        const refit = (): void => {};
        const dead = { isValid: false, off: (): void => { throw new TypeError("Cannot read properties of null (reading 'off')"); } };
        assert.doesNotThrow(() => releaseParentWatch(dead as never, refit));
        const calls: unknown[][] = [];
        const alive = { isValid: true, off: (...a: unknown[]): void => { calls.push(a); } };
        releaseParentWatch(alive as never, refit);
        assert.equal(calls.length, 1);
        assert.equal(calls[0][1], refit);
    });

    suite.test('有直屏版面的宿主一定標 portrait（否則會先被縮放）；沒有畫面再被遮罩擋住', () => {
        const root = path.join(__dirname, '../assets');
        const sources: string[] = [];
        const walk = (dir: string): void => {
            for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
                const p = path.join(dir, e.name);
                if (e.isDirectory()) walk(p); else if (p.endsWith('.ts')) sources.push(fs.readFileSync(p, 'utf8'));
            }
        };
        walk(path.join(root, 'scripts'));
        for (const src of sources) {
            for (const [, host, screenId] of src.matchAll(/'([A-Za-z]+Host)',\s*'([a-z0-9-]+)'/g)) {
                const file = path.join(root, 'resources/ui-spec/screens', screenId + '.json');
                if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).layoutPortrait) assert.equal(tierOf(host), 'portrait', host);
            }
        }
        assert.ok(!Object.values(SCREEN_TIERS).includes('landscape'));
    });

    suite.test('轉向：會自己換版面的畫面開著時照樣套用新方向；其他子畫面仍按住舊尺寸', () => {
        const names = ['Background', 'LobbyHallHost', 'SortieSetupHost'];
        const sortie = (n: string): boolean => n === 'SortieSetupHost';
        assert.equal(mayApplyHallOrientation(true, names, 'landscape'), false);
        assert.equal(mayApplyHallOrientation(true, names, 'landscape', undefined, sortie), true);
        assert.equal(mayApplyHallOrientation(true, names, 'portrait', undefined, sortie), true);
        assert.equal(mayApplyHallOrientation(false, names, 'landscape', undefined, sortie), true);
        // 實包根因：編制頁底下還開著出身頁，蓋住的頁面不該擋轉向
        assert.equal(mayApplyHallOrientation(true, ['Background', 'OriginPickPage', 'LobbyHallHost', 'SortieSetupHost'], 'portrait', undefined, sortie), true);
        assert.equal(mayApplyHallOrientation(true, [...names, 'OpeningIntroHost'], 'landscape', undefined, sortie), false);
    });

    suite.test('開場流程中：只有最上面那頁自己會換版面（首戰前的編制）才跟著轉，其他開場步驟照舊按住', () => {
        const sortie = (n: string): boolean => n === 'SortieSetupHost';
        assert.equal(mayRotateDuringOpening(['Background', 'LobbyHallHost', 'SortieSetupHost'], sortie), true);
        assert.equal(mayRotateDuringOpening(['Background', 'LobbyHallHost', 'SortieSetupHost', 'OpeningIntroHost'], sortie), false);
        assert.equal(mayRotateDuringOpening(['Background', 'LobbyHallHost'], sortie), false);
    });

    return suite;
}
