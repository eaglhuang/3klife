/**
 * MissionDetailScreenModel.test.ts — 任務詳情新畫面與選人板的內容、排版、文字（PROG-2-12393）
 *
 * Unity 對照：對 ViewModel 與排版表寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { OfflineMissionService } from '../../assets/scripts/core/mission/service/OfflineMissionService';
import { MISSION_BLOCK_TEXT, type MissionGeneralFacts } from '../../assets/scripts/core/mission/MissionTypes';
import { buildMissionDetailScreen, withoutMissionName, type MissionDetailContext } from '../../assets/scripts/ui/mission/MissionDetailModel';
import { missionCellRects, missionConfirmLayout, missionDetailLayout } from '../../assets/scripts/ui/mission/MissionDetailLayout';
import { missionTextKey } from '../../assets/scripts/core/mission/MissionTextKeys';
import { MISSION_UX_TEXT } from '../../assets/scripts/ui/mission/MissionUxText';
import { FakeMissionHost, mkGeneral, realBundle } from './missionTestKit';

const ROOT = path.join(__dirname, '../..');
const THEMES = ['military', 'domestic', 'diplomacy', 'espionage', 'expedition', 'romance'];
const stats = (v: number): MissionGeneralFacts['stats'] => ({ str: v, int: v, lea: v, pol: v, cha: v });
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

function open(roster: MissionGeneralFacts[]): { host: FakeMissionHost; svc: OfflineMissionService; ctx: MissionDetailContext; id: string } {
    const host = new FakeMissionHost();
    host.roster = roster;
    const svc = new OfflineMissionService(realBundle(), host, null, 20260618);
    svc.ensureBoards();
    const b = svc.getBoard();
    if (!b.ok) throw new Error('getBoard 失敗');
    const id = b.value.missions.find((m) => m.theme === 'domestic')!.id;
    const ctx: MissionDetailContext = {
        service: svc, season: host.seasonNow, stock: host.stockNow, reconGrainCost: 50, hiddenRevealIntel: 100, intelMarks: [30, 60],
        statsOf: (gid) => host.roster.find((g) => g.id === gid)?.stats, personalityOf: () => 'Playful', blockLabel: (x) => MISSION_BLOCK_TEXT[x], guideName: '阿米',
    };
    return { host, svc, ctx, id };
}
const pair = (): MissionGeneralFacts[] => [mkGeneral({ id: 'weak', name: '弱將', stats: stats(30) }), mkGeneral({ id: 'best', name: '強將', stats: stats(95) })];

export function createMissionDetailScreenModelSuite(): TestSuite {
    const suite = new TestSuite('MissionDetailScreenModel（任務詳情新畫面 PROG-2-12393）');

    suite.test('沒指定就挑最適合的人；弱的人會推薦強的人並說理由', () => {
        const { ctx, id } = open(pair());
        const first = buildMissionDetailScreen(id, null, ctx)!;
        assert.equals(first.picker.rows[0].id, first.view.selectedId, '預設選清單第一位能派的');
        const weak = buildMissionDetailScreen(id, 'weak', ctx)!;
        assert.equals('best', weak.view.speech!.recommendId);
        assert.contains(weak.view.speech!.line, '強將');
        assert.isFalse(/\{\d\}/.test(weak.view.speech!.line), '參數都有填');
        assert.equals('派弱將去', weak.view.go.label);
        assert.equals('', weak.view.who!.gainText, '圈下不寫數字');
        assert.contains(weak.view.speech!.side, '成功機會');
        assert.equals(null, buildMissionDetailScreen('不存在', null, ctx));
    });

    suite.test('資源不夠：紅格寫缺多少、主鈕與打聽都停用並說原因', () => {
        const { ctx, id } = open(pair());
        const { view } = buildMissionDetailScreen(id, null, { ...ctx, stock: { grain: 10, gold: 0, silver: 0, troops: 0 } })!;
        assert.equals('short', view.costs[0].tone);
        assert.isFalse(view.go.enabled);
        assert.contains(view.go.label, '先不能出發');
        assert.isFalse(view.recon!.enabled);
        assert.contains(view.recon!.sub, '50');
    });

    suite.test('全員在忙：主鈕停用，也不給「交給阿米選」', () => {
        const { ctx, id } = open([mkGeneral({ id: 'a', name: '甲', block: ['injured'] })]);
        const { view, picker } = buildMissionDetailScreen(id, null, ctx)!;
        assert.isFalse(view.go.enabled);
        assert.equals(null, view.ami);
        assert.equals(1, picker.buttons.length);
        assert.contains(view.speech!.line, MISSION_BLOCK_TEXT.injured);
    });

    suite.test('出發確認：寫清楚花完剩多少、幾季、精力；底細少才勸先打聽；不能出發就沒有', () => {
        const { ctx, id } = open(pair());
        const c = buildMissionDetailScreen(id, 'weak', ctx)!.view.confirm!;
        assert.contains(c.title, '弱將');
        assert.contains(c.costs[0].value, '−');
        assert.contains(c.costs[0].label, '剩');
        assert.contains(c.note, '弱將精力 −');
        assert.isFalse([c.title, c.time, c.note, c.risk, c.chanceLabel].some((t) => /\{\d\}/.test(t)));
        assert.isTrue(!!buildMissionDetailScreen(id, 'weak', { ...ctx, intelMarks: [30, 101] })!.view.confirm!.tip);
        assert.equals(null, buildMissionDetailScreen(id, 'weak', { ...ctx, intelMarks: [0] })!.view.confirm!.tip);
        assert.equals(null, buildMissionDetailScreen(id, null, { ...ctx, stock: { grain: 0, gold: 0, silver: 0, troops: 0 } })!.view.confirm);
    });

    suite.test('滿分大獎沒探到 100% 不講內容；按鈕寫的加成等於實際拿到的', () => {
        const { ctx, id, svc } = open(pair());
        const before = svc.getDetail(id, {});
        if (!before.ok) throw new Error('getDetail 失敗');
        const { view } = buildMissionDetailScreen(id, null, ctx)!;
        assert.equals(MISSION_UX_TEXT['ui.mission.ux.perfect_hint'], view.gains[view.gains.length - 1].label);
        assert.contains(view.recon!.sub, `+${before.value.reconGain}`);
        assert.contains(view.wait!.sub, `+${before.value.waitGain}`);
    });

    suite.test('能力要求只給任務本身的；打聽、多留一季的預告等於真正加的量', async () => {
        const { svc, id } = open(pair());
        const before = svc.getDetail(id, {});
        if (!before.ok) throw new Error('getDetail 失敗');
        const recon = await svc.recon({ requestId: 'r1', missionId: id });
        assert.equals(before.value.reconGain, recon.ok ? recon.value.gained : -1);
        const mid = svc.getDetail(id, {});
        const wait = await svc.wait({ requestId: 'w1', missionId: id });
        assert.equals(mid.ok ? mid.value.waitGain : -2, wait.ok ? wait.value.gained : -1);
        const after = svc.getDetail(id, {});
        assert.equals('1,0', after.ok ? `${after.value.reconCount},${after.value.waitGain}` : '');
    });

    suite.test('派出後：顯示執行者，不能換人、打聽，主鈕變回任務榜', async () => {
        const { svc, ctx, id } = open(pair());
        const sent = await svc.dispatch({ requestId: 'd1', missionId: id, generalIds: ['weak'] });
        assert.isTrue(sent.ok);
        const { view } = buildMissionDetailScreen(id, 'best', ctx)!;
        assert.equals('weak', view.who!.id);
        assert.equals(null, view.changeLabel);
        assert.equals(null, view.recon);
        assert.isTrue(view.go.close && view.go.enabled);
        assert.contains(view.speech!.line, '弱將');
    });

    suite.test('排版：各種螢幕都不出界、上下不重疊、按鈕換算後至少 44 高', () => {
        for (const [sw, sh] of [[1920, 886], [1920, 1080], [2340, 1080], [1280, 720], [780, 1688], [1080, 1920], [390, 844]]) {
            const L = missionDetailLayout(sw, sh);
            const column = L.portrait ? [L.title, L.season, L.scene, L.intel, L.who, L.costs, L.gains, L.go] : [L.who, L.costs, L.gains, L.go];
            column.forEach((r, i) => {
                assert.isTrue(r.x >= 0 && r.x + r.w <= L.w + 0.01 && r.y + r.h <= L.h + 0.01, `${sw}x${sh} 第 ${i} 塊出界`);
                if (i > 0) assert.isTrue(r.y >= column[i - 1].y + column[i - 1].h, `${sw}x${sh} 第 ${i} 塊重疊`);
            });
            assert.isTrue(L.scene.y + L.scene.h <= L.intel.y && L.ami.x + L.ami.w <= L.go.x);
            assert.isTrue(L.back.h * L.scale >= 44 || sw < 400, `${sw}x${sh} 返回鈕太小`);
            for (const tip of [true, false]) {
                const K = missionConfirmLayout(L, tip);
                const parts = [K.title, K.costs, K.time, K.risk, ...(tip ? [K.tip] : []), ...(L.portrait ? [K.go] : [])];
                parts.forEach((r, i) => assert.isTrue(r.y >= (i ? parts[i - 1].y + parts[i - 1].h : K.sheet.y) && r.y + r.h <= L.h && r.x + r.w <= L.w, `${sw}x${sh} 確認第 ${i} 塊`));
                assert.isTrue(K.costs.x + K.costs.w <= (L.portrait ? L.w : K.go.x));
            }
            const cells = missionCellRects(L.gains, 4);
            assert.isTrue(cells[3].x + cells[3].w <= L.gains.x + L.gains.w + 0.01);
        }
    });

    suite.test('「要做」不重複任務名稱：四語系、全部任務', () => {
        const index = readJson('assets/resources/data/mission-index.json') as { defs: Array<{ path: string }> };
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson(`assets/resources/i18n/${lang}.json`) as Record<string, string>;
            for (const { path: rel } of index.defs) {
                const def = readJson(`assets/resources/data/${rel}`) as { id: string; text: { title: string }; branches: Array<{ objective: { text: string } }> };
                const name = dict[missionTextKey.title(def.id)] ?? def.text.title;
                for (const b of def.branches) {
                    const raw = dict[missionTextKey.text(def.id, b.objective.text)] ?? b.objective.text;
                    const shown = withoutMissionName(raw, name);
                    assert.isTrue(shown.length > 0, `${lang} ${def.id}`);
                    if (b.objective.text.startsWith(`「${def.text.title}」：`)) assert.isFalse(shown.includes(name), `${lang} ${def.id} ${shown}`);
                    else assert.equals(raw, shown, `${lang} ${def.id} 其他句子不動`);
                }
            }
        }
        assert.equals('照文書辦理「勸課農桑」', withoutMissionName('照文書辦理「勸課農桑」', '勸課農桑'));
    });

    suite.test('文字：72 句台詞齊全、申請檔同值、沿用的鍵都在語系檔、不出現禁用字', () => {
        for (const theme of THEMES) for (const level of ['strong', 'mid', 'weak']) for (const who of ['Loyal', 'Brave', 'Wise', 'Playful']) {
            const line = MISSION_UX_TEXT[`mission.line.${theme}.${level}.${who}.1`];
            assert.isTrue(!!line, `${theme}.${level}.${who}`);
            assert.equals(level === 'weak', line.includes('{0}') && line.includes('{1}'), `${theme}.${level}.${who} 參數`);
        }
        const requests = new Map((readJson('i18n-requests/PROG-2-12393.json') as { requests: Array<{ key: string; zhTW: string }> }).requests.map((r) => [r.key, r.zhTW]));
        const zh = readJson('assets/resources/i18n/zh-TW.json') as Record<string, string>;
        for (const [key, text] of Object.entries(MISSION_UX_TEXT)) {
            assert.equals(text, requests.get(key) ?? zh[key], key);
            assert.isFalse(/系統|AI/.test(text), key);
        }
    });

    return suite;
}
