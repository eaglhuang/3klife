/**
 * AcademyRivalPage.test.ts — 勁敵期中／期末比試結果頁：版面、滾動與跳過、橫屏與旗標關不開、換語言重畫、確認順序。
 */
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { AcademyRivalPage } from '../assets/scripts/ui/coreux/AcademyRivalPage';
import { AcademyFlowController } from '../assets/scripts/ui/core/AcademyFlowController';
import { academyRivalScreen, academyRivalShownScore, RIVAL_PIC_TINT } from '../assets/scripts/ui/coreux/AcademyRivalLayout';
import { CHIBI_GENERAL_IDS, RIVAL_CHIBI_BY_FACTION, rivalChibiOf } from '../assets/scripts/ui/coreux/AcademyMobileArt';
import type { UxButton, UxImage, UxItem, UxRect } from '../assets/scripts/ui/coreux/UxDraw';
import * as fs from 'fs';
import * as path from 'path';
import type { AcademyRivalResult } from '../assets/scripts/core/systems/nurture/AcademyRival';

const result = (outcome: AcademyRivalResult['outcome'], exam: AcademyRivalResult['exam'] = 'midterm'): AcademyRivalResult => ({
    schoolId: 'ACAD_YINGCHUAN', exam, round: 18, rivalScore: 300, playerScore: outcome === 'win' ? 330 : outcome === 'lose' ? 270 : 301,
    outcome, lineKey: 'line', rivalNameKey: 'name',
});
const input = (outcome: AcademyRivalResult['outcome'] = 'win') => ({ result: result(outcome), studentName: '趙雲', studentId: 'zhao-yun', studentGender: '男', studentAge: 16 });
const lookup = (k: string): string => ({ name: '荀小書', line: '哇，你赢了！我昨晚只背到第三章。' } as Record<string, string>)[k] ?? k;
const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const PHONE = { width: 1080, height: 1920 };

function open(size: { width: number; height: number }, enabled = true) {
    const state = { renders: 0, destroyed: 0, off: 0, stopped: 0, items: [] as UxItem[], press: (_a: string) => undefined as void, tick: (_t: number) => undefined as void, locale: () => undefined as void };
    const page = new AcademyRivalPage(enabled, (_p, draw, onAction) => {
        state.press = onAction;
        return {
            node: { isValid: true, destroy: () => { state.destroyed++; } } as never,
            show: () => undefined, hide: () => undefined,
            render: () => { state.renders++; state.items = draw({ ...size, portrait: true, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; },
        };
    }, (_ms, onTick) => { state.tick = onTick; return () => { state.stopped++; }; });
    const original = view.getVisibleSize;
    (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
    let shown: Promise<boolean> | null = null;
    try {
        shown = page.show({} as never, input(), { lookup, onLocaleChanged: (h) => { state.locale = h; return () => { state.off++; }; } });
    } finally {
        (view as { getVisibleSize: unknown }).getVisibleSize = original;
    }
    return { page, state, shown };
}

export function createAcademyRivalPageSuite(): TestSuite {
    const suite = new TestSuite('AcademyRivalPage (勁敵比試結果頁)');

    suite.test('橫屏與旗標關不開', () => {
        assert.isTrue(open({ width: 1920, height: 1080 }).shown === null);
        assert.isTrue(open(PHONE, false).shown === null);
    });

    suite.test('滾動中不露勝負；第一下跳過、第二下收起並回 true', async () => {
        const { page, state, shown } = open(PHONE);
        state.tick(0.5);
        assert.isFalse(texts(state.items).includes('勝利！'));
        assert.equals('直接看結果', buttons(state.items)[0].label);
        state.press('next');
        assert.isTrue(page.open);
        assert.equals(1, state.stopped);
        for (const t of ['勝利！', '330', '300', '你比荀小書多了 30 分', '期中比試']) assert.isTrue(texts(state.items).includes(t), t);
        assert.equals('繼續', buttons(state.items)[0].label);
        state.press('next');
        assert.isTrue(await shown!);
        assert.equals(1, state.destroyed);
        assert.equals(1, state.off);
    });

    suite.test('外部收掉回 false；換語言重畫', async () => {
        const { page, state, shown } = open(PHONE);
        const before = state.renders;
        state.locale();
        assert.equals(before + 1, state.renders);
        page.close();
        assert.isFalse(await shown!);
    });

    suite.test('直→橫→直不收掉：Promise 只 resolve 一次、進度保留、橫屏重按繼續不重複結算', async () => {
        let rp: { render: () => void } = { render: () => undefined };
        let cur = { width: PHONE.width, height: PHONE.height };
        let items: UxItem[] = [];
        let press: (a: string) => void = () => undefined;
        let destroyed = 0;
        const page = new AcademyRivalPage(true, (_p, draw, onAction) => {
            press = onAction;
            rp = {
                render: () => { items = draw({ ...cur, portrait: cur.height > cur.width, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; },
            };
            return {
                node: { isValid: true, destroy: () => { destroyed++; }, on: () => undefined } as never,
                show: () => undefined, hide: () => undefined,
                render: rp.render,
            };
        }, (_ms, onTick) => { onTick(0.5); return () => undefined; });
        const original = view.getVisibleSize;
        (view as { getVisibleSize: unknown }).getVisibleSize = () => PHONE;
        let shown: Promise<boolean> | null = null;
        try { shown = page.show({} as never, input(), { lookup }); } finally { (view as { getVisibleSize: unknown }).getVisibleSize = original; }
        let resolved = 0;
        const result = shown!.then((v) => { resolved++; return v; });
        const flush = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
        press('next');
        assert.isTrue(texts(items).includes('勝利！'), 'a-win-before');
        cur = { width: 1920, height: 1080 };
        rp.render();
        await flush();
        assert.isTrue(page.open, 'b-open-landscape');
        assert.equals(0, resolved);
        assert.equals(0, destroyed);
        assert.equals('繼續', buttons(items)[0].label);
        cur = { width: PHONE.width, height: PHONE.height };
        rp.render();
        assert.isTrue(texts(items).includes('勝利！'), 'c-win-after-back');
        press('next');
        assert.isTrue(await result, 'd-continue');
        press('next');
        assert.isFalse(page.open, 'e-closed');
        await flush();
        assert.equals(1, resolved);
        assert.equals(1, destroyed);
    });

    suite.test('勁敵 Q 版：核可清單的圖都在、同陣營、固定不變、不會是學生本人', () => {
        const dir = path.join(__dirname, '..', 'assets', 'resources', 'sprites', 'generals', 'chibi');
        for (const ids of Object.values(RIVAL_CHIBI_BY_FACTION)) for (const id of ids) {
            assert.isTrue(CHIBI_GENERAL_IDS.includes(id), `清單外 ${id}`);
            assert.isTrue(fs.existsSync(path.join(dir, `${id.replace(/-/g, '_')}_chibi.png`)), `缺圖 ${id}`);
        }
        const key = 'ACAD_YINGCHUAN';
        assert.equals(rivalChibiOf(key, 'shu', 'zhao-yun').join(), rivalChibiOf(key, 'shu', 'zhao-yun').join());
        for (const k of ['ACAD_A', 'ACAD_B', 'ACAD_C', 'ACAD_D', 'ACAD_YINGCHUAN']) {
            const [p] = rivalChibiOf(k, 'shu', 'zhao-yun');
            assert.isTrue(RIVAL_CHIBI_BY_FACTION.shu.some((g) => p.endsWith(`${g.replace(/-/g, '_')}_chibi`)), `非 shu ${k} ${p}`);
            assert.isFalse(p.includes('zhao_yun_chibi'), '不可是學生本人');
        }
        assert.equals(rivalChibiOf(key, null, 'zhao-yun').join(), rivalChibiOf(key, 'no-such', 'zhao-yun').join());
        assert.isTrue(rivalChibiOf(key, null, 'zhao-yun')[0].includes('liu_bei_chibi'));
        assert.isTrue(rivalChibiOf(key, 'wei', 'liu-bei')[0].includes('_chibi'));
        assert.isFalse(rivalChibiOf(key, 'shu', 'liu-bei')[0].includes('liu_bei_chibi'));
    });

    suite.test('勁敵換成同陣營 Q 版（不是剪影）；學生是子嗣查不到陣營時用預設', () => {
        const rivalImage = (items: UxItem[]): UxImage => (items.filter((i): i is UxImage => i.k === 'image' && i.fit === 'contain'))[1];
        const shu = rivalImage(academyRivalScreen(PHONE.width, PHONE.height, input('win'), 1, lookup).items);
        assert.isTrue(RIVAL_CHIBI_BY_FACTION.shu.some((g) => shu.path.endsWith(`${g.replace(/-/g, '_')}_chibi`)), shu.path);
        assert.isTrue(shu.path !== shu.shadowPath);
        assert.equals(RIVAL_PIC_TINT, shu.tint);
        const stu = academyRivalScreen(PHONE.width, PHONE.height, input('win'), 1, lookup).items.filter((i): i is UxImage => i.k === 'image' && i.fit === 'contain')[0];
        assert.isTrue(stu.tint === undefined, '學生不套勁敵色調');
        const child = { ...input('win'), studentId: 'child-x', studentFaction: null };
        const d = rivalImage(academyRivalScreen(PHONE.width, PHONE.height, child, 1, lookup).items);
        assert.isTrue(d.path.endsWith('liu_bei_chibi'), d.path);
        const wei = rivalImage(academyRivalScreen(PHONE.width, PHONE.height, { ...input('win'), studentFaction: 'wei' }, 1, lookup).items);
        assert.isTrue(RIVAL_CHIBI_BY_FACTION.wei.some((g) => wei.path.endsWith(`${g.replace(/-/g, '_')}_chibi`)), wei.path);
    });

    suite.test('分數滾到引擎給的值', () => {
        assert.equals(0, academyRivalShownScore(330, 0));
        assert.equals(330, academyRivalShownScore(330, 1));
    });

    suite.test('手機字級≥14px、按鈕≥60px、字與按鈕不重疊不出界', () => {
        for (const [sw, sh] of PHONES) {
            const c = phoneCanvas(sw, sh);
            for (const outcome of ['win', 'lose', 'draw'] as const) {
                const { frame, items } = academyRivalScreen(c.width, c.height, input(outcome), 1, lookup);
                const k = frame.scale * c.scale;
                for (const i of items) {
                    if (i.k === 'text') assert.isTrue(i.size * k >= 14, `${sw}x${sh} ${i.text} ${i.size * k}`);
                    if (i.k === 'button') assert.isTrue(i.h * k >= 60, `${sw}x${sh} 按鈕 ${i.h * k}`);
                    if (i.k === 'text' || i.k === 'button') assert.isTrue(i.x >= 0 && i.y >= 0 && i.x + i.w <= frame.w + 0.5 && i.y + i.h <= frame.h + 0.5, `出界 ${sw}x${sh}`);
                }
                const solid = items.filter((i) => i.k === 'text' || i.k === 'button') as UxRect[];
                for (let a = 0; a < solid.length; a++) for (let b = a + 1; b < solid.length; b++) {
                    const p = solid[a], q = solid[b];
                    assert.isFalse(Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 0.5 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 0.5, `重疊 ${sw}x${sh} ${a}/${b}`);
                }
            }
        }
    });

    suite.test('按確認：先演比試頁、看完才確認；中途收掉不確認；沒比分或不演照舊', async () => {
        const run = async (rival: boolean, show: () => Promise<boolean> | null): Promise<string[]> => {
            const log: string[] = [];
            const fake = {
                _mode: 'settling', _busy: false, _rivalShowing: false,
                _settle: rival ? { rival: result('win', 'final') } : {},
                _snapshot: () => ({ childId: 'zhao-yun' }),
                _deps: { roster: () => [], showRivalResult: () => { log.push('show'); return show(); } },
                confirm: async () => { log.push('confirm'); },
            };
            await (AcademyFlowController.prototype as unknown as { _confirmByPlayer(this: unknown): Promise<void> })._confirmByPlayer.call(fake);
            return log;
        };
        assert.equals('show,confirm', (await run(true, () => Promise.resolve().then(() => true))).join());
        assert.equals('show', (await run(true, () => Promise.resolve(false))).join());
        assert.equals('show,confirm', (await run(true, () => null)).join());
        assert.equals('confirm', (await run(false, () => null)).join());
    });
    return suite;
}
