/**
 * MissionBoardScreenModel.test.ts — 任務榜、正在進行的內容與排版，以及結果敘事的翻譯申請（PROG-2-12393）
 *
 * Unity 對照：對 ViewModel 與排版表寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { missionTextKey } from '../../assets/scripts/core/mission/MissionTextKeys';
import { MISSION_BLOCK_TEXT } from '../../assets/scripts/core/mission/MissionTypes';
import { OfflineMissionService } from '../../assets/scripts/core/mission/service/OfflineMissionService';
import type { HallBoardKey } from '../../assets/scripts/core/systems/HallMissionBoard';
import type { PickerRect } from '../../assets/scripts/ui/core/GeneralPickerLayout';
import { missionBoardLayout, missionRunningLayout } from '../../assets/scripts/ui/mission/MissionBoardLayout';
import { buildMissionBoardScreen, buildMissionRunningScreen, type MissionBoardContext } from '../../assets/scripts/ui/mission/MissionBoardModel';
import { FakeMissionHost, mkGeneral, realBundle } from './missionTestKit';

const ROOT = path.join(__dirname, '../..');
const stats = (v: number) => ({ str: v, int: v, lea: v, pol: v, cha: v });

function open(extremeLeft = 0): { host: FakeMissionHost; svc: OfflineMissionService; ctx: MissionBoardContext } {
    const host = new FakeMissionHost();
    host.roster = [20, 95, 60, 80, 70].map((v, i) => mkGeneral({ id: `g${v}`, name: `將${i}`, stats: stats(v) }));
    const svc = new OfflineMissionService(realBundle(), host, null, 20260618);
    svc.ensureBoards();
    return {
        host, svc, ctx: {
            service: svc, season: host.seasonNow, stock: host.stockNow, reconGrainCost: 50, hiddenRevealIntel: 100, intelMarks: [30, 60],
            statsOf: (id) => host.roster.find((g) => g.id === id)?.stats, personalityOf: () => 'Playful', blockLabel: (x) => MISSION_BLOCK_TEXT[x], guideName: '阿米',
            wallOfTheme: (t) => (realBundle().themes.get(t)?.wall ?? 'Domestic') as HallBoardKey, extremeLeft,
        },
    };
}
const missions = (svc: OfflineMissionService) => { const b = svc.getBoard(); if (!b.ok) throw new Error('getBoard 失敗'); return b.value.missions; };
async function send(svc: OfflineMissionService, n: number): Promise<string[]> {
    const ids = missions(svc).slice(0, n).map((m) => m.id);
    const people = ['g95', 'g80', 'g70'];
    for (let i = 0; i < n; i++) {
        const r = await svc.dispatch({ requestId: `d${i}`, missionId: ids[i], generalIds: [people[i]] });
        if (!r.ok) throw new Error(`派出失敗：${r.text}`);
    }
    return ids;
}

export function createMissionBoardScreenModelSuite(): TestSuite {
    const suite = new TestSuite('MissionBoardScreenModel（任務榜與正在進行 PROG-2-12393）');

    suite.test('分頁寫件數；極限有得打寫次數，沒得打畫鎖頭', () => {
        const shut = buildMissionBoardScreen('Domestic', 0, 0, open(0).ctx);
        assert.equals('軍事 4,內政 4,天下 4,極限', shut.tabs.map((t) => t.label).join(','));
        assert.equals('false,true,false,false', shut.tabs.map((t) => t.on).join(','));
        assert.isTrue(shut.tabs[3].locked);
        const ready = buildMissionBoardScreen('Domestic', 0, 0, open(3).ctx).tabs[3];
        assert.equals('極限 3', ready.label);
        assert.isFalse(ready.locked);
    });

    suite.test('卡片：插圖、一句話、最拿手三位由高到低、寶箱', () => {
        const v = buildMissionBoardScreen('Domestic', 0, 0, open().ctx);
        assert.equals(4, v.cards.length);
        for (const c of v.cards) {
            assert.equals('g95,g80,g70', c.experts.map((e) => e.id).join(','));
            assert.isTrue(c.scene.length > 0 && c.name.length > 0 && c.short.length > 0 && c.gainText.length > 0);
        }
    });

    suite.test('最後一季標紅', () => {
        const { ctx, svc } = open();
        const m = missions(svc).find((x) => ctx.wallOfTheme(x.theme) === 'Domestic')!;
        const card = buildMissionBoardScreen('Domestic', 0, 0, { ...ctx, season: m.expireSeason }).cards.find((c) => c.id === m.id)!;
        assert.isTrue(card.hot);
        assert.equals('剩 1 季', card.left);
    });

    suite.test('派出的任務離開卡片、進綠條；超過兩件可以翻頁看完', async () => {
        const { ctx, svc } = open();
        const ids = await send(svc, 3);
        const first = buildMissionBoardScreen('Military', 0, 0, ctx);
        const second = buildMissionBoardScreen('Military', 0, 1, ctx);
        assert.equals(2, first.strips.length);
        assert.equals('+1', first.more);
        assert.equals(1, second.strips.length);
        assert.equals([...ids].sort().join(','), [...first.strips, ...second.strips].map((s) => s.missionId).sort().join(','), '三件都看得到');
        assert.isFalse(first.cards.some((c) => ids.includes(c.id)));
        assert.equals(first.strips[0].missionId, buildMissionBoardScreen('Military', 0, 2, ctx).strips[0].missionId, '翻完回到開頭');
    });

    suite.test('正在進行：武將說話、三步驟、可得；沒派出的不給開', async () => {
        const { ctx, svc } = open();
        const open1 = missions(svc)[5].id;
        const [id] = await send(svc, 1);
        assert.equals(null, buildMissionRunningScreen(open1, ctx));
        const v = buildMissionRunningScreen(id, ctx)!;
        assert.equals('g95', v.who!.id);
        assert.equals('出發,辦事中,回來', v.steps.map((s) => s.label).join(','));
        assert.equals(v.left, v.steps[1].sub);
        assert.contains(v.steps[0].sub, '季');
        assert.equals(v.speech!.line, buildMissionRunningScreen(id, ctx)!.speech!.line, '每次打開同一句');
        assert.isFalse(v.speech!.line.startsWith('ui.'), '台詞有中文');
        assert.isFalse(v.gains.some((g) => g.label.includes('100%')), '派出後不能再打聽，不提怎麼揭曉');
    });

    suite.test('排版：橫直屏都不重疊、不出界', () => {
        for (const [w, h] of [[1920, 886], [1920, 1080], [2400, 1080], [780, 1688], [1080, 1920]]) {
            for (const [strips, more, paged] of [[0, false, false], [2, true, true], [1, false, false]] as Array<[number, boolean, boolean]>) {
                const L = missionBoardLayout(w, h, strips, more, paged);
                check([L.close, L.stock, ...L.tabs, ...L.strips, L.more, ...L.cards, L.prev, L.next, L.pageText], L, `${w}x${h} 任務榜 ${strips}`);
                assert.isTrue(L.cards[0].h >= 200, `${w}x${h} 卡片夠高`);
            }
            const R = missionRunningLayout(w, h);
            const body = [R.name, R.note, R.who, R.steps, R.gains, R.go];
            check([R.back, R.close, R.stock, ...body], R, `${w}x${h} 進行中`);
        }
    });

    suite.test('結果敘事每一句都有翻譯申請，鍵名和程式一致', () => {
        const dir = path.join(ROOT, 'i18n-requests');
        const asked = new Map<string, string>();
        for (const f of fs.readdirSync(dir).filter((x) => /^PROG-2-12393-story-\d+\.json$/.test(x))) {
            const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
            assert.isTrue(doc.requests.length <= 100, `${f} 一批不超過 100 句`);
            doc.requests.forEach((r) => asked.set(r.key, r.zhTW));
        }
        let count = 0;
        const walk = (node: unknown): void => {
            if (!node || typeof node !== 'object') return;
            const text = (node as { narrative?: unknown }).narrative;
            if (typeof text === 'string' && text) {
                count += 1;
                assert.equals(text, asked.get(missionTextKey.story(text)), '沒申請：跑 node tools_node/gen-mission-story-requests.js');
            }
            Object.values(node).forEach(walk);
        };
        const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/mission-index.json'), 'utf8')) as { defs: Array<{ path: string }> };
        index.defs.forEach((d) => walk(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data', d.path), 'utf8'))));
        assert.isTrue(count > 600);
    });

    return suite;
}

function check(rects: Array<PickerRect | null>, page: { w: number; h: number }, name: string): void {
    const all = rects.filter((r): r is PickerRect => !!r);
    all.forEach((a, i) => {
        assert.isTrue(a.w > 0 && a.h > 0 && a.x >= 0 && a.y >= 0 && a.x + a.w <= page.w + 0.5 && a.y + a.h <= page.h + 0.5, `${name} 第 ${i} 格出界`);
        all.slice(i + 1).forEach((b, k) => {
            const hit = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
            assert.isFalse(hit, `${name} 第 ${i} 格壓到第 ${i + k + 1} 格`);
        });
    });
}
