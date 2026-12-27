/**
 * AcademyFestivalPage.test.ts — 風華祭大賽結果頁：選角固定、版面手機尺寸與字寬、流程與跳過、橫屏與旗標關不開。
 */
import * as fs from 'fs';
import * as path from 'path';
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { runAcademyFestivalContest } from '../assets/scripts/core/systems/nurture/AcademyFestivalContest';
import { ACADEMY_FESTIVAL_PAGE_ON, AcademyFestivalPage } from '../assets/scripts/ui/coreux/AcademyFestivalPage';
import {
    ACADEMY_FESTIVAL_GENERIC_NAME_KEY, ACADEMY_FESTIVAL_PAGE_FALLBACK_ZH_TW, academyFestivalCast, academyFestivalNameOf, academyFestivalRanking, academyFestivalScreen,
    type AcademyFestivalPageInput, type AcademyFestivalPhase,
} from '../assets/scripts/ui/coreux/AcademyFestivalLayout';
import { ACADEMY_FESTIVAL_GAIN_AT, ACADEMY_FESTIVAL_GAIN_STEP, ACADEMY_FESTIVAL_STAGE_MS, ACADEMY_FESTIVAL_STAGE_THEME } from '../assets/scripts/ui/coreux/AcademyFestivalStageLayout';
import { GAIN_AT, GAIN_STEP } from '../assets/scripts/ui/core/RewardMotion';
import { RIVAL_CHIBI_BY_FACTION } from '../assets/scripts/ui/coreux/AcademyMobileArt';
import { uxTextWidth, type UxButton, type UxItem, type UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const PHASES: AcademyFestivalPhase[] = ['intro', 'rounds', 'ranking', 'stage'];
const PHONE = { width: 1080, height: 1920 };

function input(playerStat: number, rewardGranted = false): AcademyFestivalPageInput {
    const cast = academyFestivalCast('seed-1', 'zhao-yun');
    const ids = ['zhao-yun', ...cast.teammates, ...cast.rivals];
    const field = ids.map((id, i) => {
        const v = i === 0 ? playerStat : 50;
        return { id, stats: { str: v, int: v, lea: v, pol: v, cha: v }, mood: 60 };
    });
    return { result: runAcademyFestivalContest('a1b2c3d4e5f60718'.repeat(4), field), cast, studentName: '趙雲', studentId: 'zhao-yun', studentGender: '男', studentAge: 16, rewardGranted };
}
const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
const overlap = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 裝飾圖（月暈、絲幔、燈籠、舞台）本來就超出畫面邊 */
const bleeds = (i: UxItem): boolean => i.k === 'image' && i.path.startsWith('life/festival-stage/');
const inside = (i: UxRect, f: { w: number; h: number }): boolean => i.x >= -0.01 && i.y >= -0.01 && i.x + i.w <= f.w + 0.01 && i.y + i.h <= f.h + 0.01;

interface Request { key: string; zhTW: string; zhCN: string; ja: string; en: string }
function requests(): Request[] {
    const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'i18n-requests', file), 'utf8')) as T;
    const tr = read<{ translations: Record<string, Record<string, string>> }>('academy-festival-1224.translations.json').translations;
    return read<{ requests: { key: string; zhTW: string }[] }>('academy-festival-1224.json').requests
        .map((r) => ({ key: r.key, zhTW: r.zhTW, zhCN: tr['zh-CN'][r.key], ja: tr.ja[r.key], en: tr.en[r.key] }));
}

function open(size: { width: number; height: number }, data: AcademyFestivalPageInput, enabled = true) {
    const state = { destroyed: 0, off: 0, items: [] as UxItem[], press: (_a: string) => undefined as void, tick: (_t: number) => undefined as void, locale: () => undefined as void, lang: '' };
    const page = new AcademyFestivalPage(enabled, (_p, draw, onAction) => {
        state.press = onAction;
        return {
            node: { isValid: true, destroy: () => { state.destroyed++; } } as never,
            show: () => undefined, hide: () => undefined,
            render: () => { state.items = draw({ ...size, portrait: true, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; },
        };
    }, (_ms, onTick) => { state.tick = onTick; return () => undefined; });
    const original = view.getVisibleSize;
    (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
    let shown: Promise<boolean> | null = null;
    try {
        shown = page.show({} as never, data, { lookup: (k) => (state.lang && k.endsWith('.skip') ? state.lang : k), onLocaleChanged: (h) => { state.locale = h; return () => { state.off++; }; } });
    } finally {
        (view as { getVisibleSize: unknown }).getVisibleSize = original;
    }
    return { page, state, shown };
}

export function createAcademyFestivalPageSuite(): TestSuite {
    const suite = new TestSuite('AcademyFestivalPage (風華祭大賽結果頁)');

    suite.test('同團 3、對手 4：固定可重現、不重複、不含本人、都在端莊清單', () => {
        const approved = new Set(Object.values(RIVAL_CHIBI_BY_FACTION).flat());
        for (const id of ['zhao-yun', 'cao-cao', 'child-001']) {
            const cast = academyFestivalCast('s', id);
            const all = [...cast.teammates, ...cast.rivals];
            assert.equals(3, cast.teammates.length);
            assert.equals(4, cast.rivals.length);
            assert.equals(7, new Set(all).size);
            assert.isFalse(all.includes(id));
            assert.isTrue(all.every((g) => approved.has(g)));
            assert.equals(all.join(), [...academyFestivalCast('s', id).teammates, ...academyFestivalCast('s', id).rivals].join());
        }
    });

    suite.test('先祖教官生鍵去前綴查名；查不到回通用稱呼，不露出原 id', () => {
        const generic = '教官';
        for (const raw of ['sima-hui', 'zhao-yun']) {
            assert.equals(academyFestivalNameOf(raw, 'X'), academyFestivalNameOf(`MENTOR_ANCESTOR_${raw}`, 'X'));
        }
        assert.equals(generic, academyFestivalNameOf('MENTOR_ANCESTOR_no-such-general', generic));
        assert.equals(generic, academyFestivalNameOf('no-such-general', generic));
        assert.equals(ACADEMY_FESTIVAL_GENERIC_NAME_KEY, 'ui.general.overview.role.Mentor');
        const named = texts(academyFestivalScreen(1080, 1920, input(100, true), 'ranking', 1, { lookup: (k) => k }).items);
        assert.isFalse(named.some((t) => t.includes('MENTOR_ANCESTOR_')));
    });

    suite.test('名次表與引擎名次一致', () => {
        for (const stat of [0, 50, 100]) {
            const r = input(stat).result;
            assert.equals(r.rank, academyFestivalRanking(r.totals).find((row) => row.index === 0)!.rank);
        }
    });

    suite.test('三種手機、四段、四語：字≥14px、鈕≥60px、不出界、按鈕不相疊、字放得下', () => {
        const all = requests();
        assert.equals(Object.keys(ACADEMY_FESTIVAL_PAGE_FALLBACK_ZH_TW).length, all.length);
        const langs = (['zhTW', 'zhCN', 'ja', 'en'] as const).map((l) => new Map(all.map((r) => [r.key, r[l]])));
        for (const [sw, sh] of PHONES) {
            const c = phoneCanvas(sw, sh);
            for (const phase of PHASES) {
                for (const table of langs) {
                    const sc = academyFestivalScreen(c.width, c.height, input(100, true), phase, 1, { lookup: (k) => table.get(k) ?? k });
                    const k = sc.frame.scale * c.scale;
                    for (const item of sc.items) {
                        assert.isTrue(bleeds(item) || inside(item, sc.frame), `${phase} ${item.k} 出界`);
                        if (item.k === 'text') {
                            assert.isTrue(item.size * k >= 14, `${phase} 字太小 ${item.text}`);
                            if (!item.wrap) assert.isTrue(uxTextWidth(item.text, item.size) <= item.w, `${phase} 放不下 ${item.text}`);
                        }
                    }
                    const bs = buttons(sc.items);
                    for (const b of bs) assert.isTrue(b.h * k >= 60 && b.w * k >= 60, `${phase} 鈕太小`);
                    if (bs.length === 2) assert.isFalse(overlap(bs[0], bs[1]));
                }
            }
        }
    });

    suite.test('沒發獎就不顯示獎勵', () => {
        const draw = (granted: boolean): string[] => texts(academyFestivalScreen(1080, 1920, input(100, granted), 'stage', 1, { lookup: (k) => k }).items);
        assert.isFalse(draw(false).some((t) => t.includes('學識點')));
        assert.isTrue(['學識點', '+30', '好感', '+6'].every((v) => draw(true).includes(v)));
    });

    suite.test('前三名同一舞台（配稱號與名次）、進場與待機每一格都在畫面內、整頁可點', () => {
        const data = input(100, true);
        const titles = ['風華首席', '風華次席', '風華三席'];
        for (const rank of [1, 2, 3]) {
            const ranked = { ...data, result: { ...data.result, rank } };
            for (const [sw, sh] of PHONES) {
                const c = phoneCanvas(sw, sh);
                for (const [p, idle] of [[0, 0], [0.3, 0], [0.45, 0], [0.7, 0], [1, 0], [1, 0.37], [1, 0.9]]) {
                    const sc = academyFestivalScreen(c.width, c.height, ranked, 'stage', p, { lookup: (k) => k }, undefined, idle);
                    assert.equals(titles[rank - 1], texts(sc.items)[0]);
                    assert.isTrue(texts(sc.items).includes(`第 ${rank} 名`));
                    assert.isTrue(sc.items.some((i) => i.k === 'image' && i.action === 'next' && i.w === sc.frame.w && i.h === sc.frame.h));
                    for (const item of sc.items) {
                        assert.isTrue(bleeds(item) || inside(item, sc.frame), `${rank}/${p} ${item.k} 出界`);
                    }
                    assert.isTrue(sc.items.length < 110, `節點過多 ${sc.items.length}`);
                }
            }
        }
    });

    suite.test('360×640 舞台定格：四語文字不相疊、圖層給 path 就畫圖', () => {
        const all = requests();
        const c = phoneCanvas(360, 640);
        for (const l of ['zhTW', 'zhCN', 'ja', 'en'] as const) {
            const table = new Map(all.map((r) => [r.key, r[l]]));
            const sc = academyFestivalScreen(c.width, c.height, input(100, true), 'stage', 1, { lookup: (k) => table.get(k) ?? k });
            const words = sc.items.filter((i) => i.k === 'text' || i.k === 'button');
            for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
                assert.isFalse(overlap(words[i], words[j]), `${l} 相疊 ${words[i].y} ${words[j].y}`);
            }
        }
        const layers = ACADEMY_FESTIVAL_STAGE_THEME.layers as Record<string, { path?: string; paths?: string[] }>;
        for (const l of Object.values(layers)) {
            for (const p of [l.path, ...(l.paths ?? [])]) {
                if (!p) continue;
                const file = path.join(process.cwd(), 'assets/resources', p);
                assert.isTrue(fs.existsSync(`${file}.png.meta`) || fs.existsSync(`${file}.jpg.meta`), `缺圖 ${p}`);
            }
        }
        // 沒給圖用佔位、給了圖就畫圖
        const names = Object.keys(layers).filter((n) => layers[n].path !== undefined);
        const saved = names.map((n) => ({ ...layers[n] }));
        const draw = (): UxItem[] => academyFestivalScreen(c.width, c.height, input(100, true), 'stage', 1, { lookup: (k) => k }).items;
        try {
            names.forEach((n) => { layers[n].path = ''; delete layers[n].paths; });
            assert.isFalse(draw().some((i) => bleeds(i) && i.k === 'image' && !i.path.endsWith('/bg')));
            names.forEach((n) => { layers[n].path = `art/${n}`; });
            const drawn = draw();
            for (const n of names) assert.isTrue(drawn.some((i) => i.k === 'image' && i.path === `art/${n}`), `${n} 沒畫圖`);
        } finally {
            names.forEach((n, i) => { Object.assign(layers[n], saved[i]); });
        }
    });

    suite.test('舞台演完接待機；點畫面只領一次', async () => {
        const { state, shown } = open(PHONE, input(100, true));
        state.press('skip');
        state.press('next'); state.press('next');
        assert.equals('風華首席', texts(state.items)[0]);
        state.tick(1);
        const drawn = state.items;
        state.tick(0.25);
        assert.isFalse(state.items === drawn);
        state.press('next');
        state.press('next');
        assert.isTrue(await shown!);
        assert.equals(1, state.destroyed);
    });

    suite.test('舞台獎勵：節奏同統一領獎、直接彈出實加數字', () => {
        assert.equals(GAIN_AT, ACADEMY_FESTIVAL_GAIN_AT);
        assert.equals(GAIN_STEP, ACADEMY_FESTIVAL_GAIN_STEP);
        const data = { ...input(100, true), affinity: [{ generalId: 'a', delta: 2 }, { generalId: 'b', delta: 6 }] };
        const at = (seconds: number): string[] => texts(academyFestivalScreen(1080, 1920, data, 'stage', seconds / (ACADEMY_FESTIVAL_STAGE_MS / 1000), { lookup: (k) => k }).items);
        assert.isFalse(at(1.1).some((t) => t.startsWith('+')));
        assert.isTrue(at(1.4).includes('+30'));
        assert.isFalse(at(1.4).includes('+2~6'));
        assert.isTrue(at(2.6).includes('+2~6'));
        assert.isTrue(texts(academyFestivalScreen(1080, 1920, data, 'ranking', 1, { lookup: (k) => k }).items).some((t) => t.endsWith('好感 +2~6')));
    });
    suite.test('只有從舞台收起才回報已在舞台領', async () => {
        for (const [stat, expected] of [[100, 1], [0, 0]] as const) {
            let seen = 0;
            const { state, shown } = open(PHONE, { ...input(stat, true), onStageReward: () => { seen++; } });
            state.press('skip');
            state.press('next'); state.press('next'); state.press('next'); state.press('next');
            assert.isTrue(await shown!);
            assert.equals(expected, seen);
        }
    });
    suite.test('開場列出自己與對手的手感；名次頁看得到獎勵', () => {
        const data = input(70, true);
        const intro = texts(academyFestivalScreen(1080, 1920, data, 'intro', 1, { lookup: (k) => k }).items);
        assert.isTrue(intro.some((t) => t.startsWith('你今天手感')));
        assert.isTrue(intro.some((t) => t.startsWith('手感最旺的對手是')));
        const ranking = texts(academyFestivalScreen(1080, 1920, data, 'ranking', 1, { lookup: (k) => k }).items);
        assert.isTrue(ranking.some((t) => t.startsWith('學識點 +')));
    });

    suite.test('開關開；橫屏與旗標關改簡單結果頁，不漏比賽', () => {
        assert.isTrue(ACADEMY_FESTIVAL_PAGE_ON);
        assert.isFalse(new AcademyFestivalPage().open);
        assert.isFalse(open({ width: 1920, height: 1080 }, input(100)).shown === null);
        assert.isFalse(open(PHONE, input(100), false).shown === null);
    });

    suite.test('尺寸每次改變都重算：方形→直式、直式→橫向→直式，計時器重建與釋放', async () => {
        // 打包版第一次繪製是 1080x1080，之後才是直式 1080x2094；演到一半轉橫向停在原段落，轉回也不重播
        let size = { width: 1080, height: 1080 };
        const active = new Set<object>();
        const state = { items: [] as UxItem[], press: (_a: string) => undefined as void, tick: (_t: number) => undefined as void, redraw: () => undefined as void, destroyed: 0 };
        const page = new AcademyFestivalPage(true, (_p, draw, onAction) => {
            state.press = onAction;
            const render = (): void => { state.items = draw({ ...size, portrait: size.height > size.width, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; };
            state.redraw = render;
            return {
                node: { isValid: true, destroy: () => { state.destroyed++; } } as never,
                show: () => undefined, hide: () => undefined, render,
            };
        }, (_ms, onTick) => {
            const token = {};
            active.add(token);
            state.tick = (t) => { if (active.has(token)) onTick(t); };
            return () => { active.delete(token); };
        });
        const original = view.getVisibleSize;
        (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
        let shown: Promise<boolean> | null = null;
        try {
            shown = page.show({} as never, input(100, true), { lookup: (k) => k });
        } finally {
            (view as { getVisibleSize: unknown }).getVisibleSize = original;
        }
        assert.equals('桂月風華祭', texts(state.items)[0]);
        assert.equals(1, active.size);
        // 方形 → 直式：不鎖簡易，流程照走
        size = PHONE;
        state.redraw();
        assert.equals('桂月風華祭', texts(state.items)[0]);
        state.press('next'); state.press('next');
        assert.equals('第 1 回合（共 4 回合）', texts(state.items)[0]);
        // 直式 → 橫向 → 直式：停在同一段、計時器不重開
        for (const next of [{ width: 2094, height: 1080 }, PHONE]) {
            size = next;
            state.redraw();
            assert.equals(1, active.size);
            assert.equals('第 1 回合（共 4 回合）', texts(state.items)[0]);
            assert.equals(0, state.destroyed);
        }
        state.press('skip');
        state.press('next'); state.press('next'); state.press('next'); state.press('next');
        assert.isTrue(await shown!);
        assert.equals(1, state.destroyed);
        assert.equals(0, active.size);
    });

    suite.test('舞台上轉橫再轉回：仍在舞台、只回報一次領獎', async () => {
        let size = PHONE;
        let claimed = 0;
        const state = { items: [] as UxItem[], press: (_a: string) => undefined as void, redraw: () => undefined as void };
        const page = new AcademyFestivalPage(true, (_p, draw, onAction) => {
            state.press = onAction;
            const render = (): void => { state.items = draw({ ...size, portrait: size.height > size.width, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; };
            state.redraw = render;
            return { node: { isValid: true, destroy: () => undefined } as never, show: () => undefined, hide: () => undefined, render };
        }, () => () => undefined);
        const original = view.getVisibleSize;
        (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
        let shown: Promise<boolean> | null = null;
        try {
            shown = page.show({} as never, { ...input(100, true), onStageReward: () => { claimed++; } }, { lookup: (k) => k });
        } finally {
            (view as { getVisibleSize: unknown }).getVisibleSize = original;
        }
        state.press('skip');
        state.press('next'); state.press('next');
        // 橫拿左右分欄、順序不同：比內容
        const content = (): string => JSON.stringify([...texts(state.items)].sort());
        const stage = content();
        for (const next of [{ width: 1920, height: 1080 }, PHONE]) {
            size = next;
            state.redraw();
            assert.equals(stage, content());
        }
        state.press('next'); state.press('next');
        assert.isTrue(await shown!);
        assert.equals(1, claimed);
    });

    suite.test('第一名：登場→回合→名次→舞台→收起回 true', async () => {
        const { page, state, shown } = open(PHONE, input(100));
        const title = (): string => texts(state.items)[0];
        const next = (): void => { state.press('next'); };
        assert.equals('桂月風華祭', title());
        next(); next();
        assert.equals('第 1 回合（共 4 回合）', title());
        state.tick(0.6);
        assert.equals('第 3 回合（共 4 回合）', title());
        next(); next();
        assert.equals('你是第 1 名！', title());
        next(); next();
        assert.equals('風華首席', title());
        next(); next();
        assert.isTrue(await shown!);
        assert.isFalse(page.open);
        assert.equals(1, state.destroyed);
        assert.equals(1, state.off);
    });

    suite.test('跳過到名次；沒得第一沒有舞台', async () => {
        const { state, shown } = open(PHONE, input(0));
        state.press('skip');
        assert.equals('你是第 8 名！', texts(state.items)[0]);
        assert.isFalse(buttons(state.items).some((b) => b.action === 'skip'));
        state.press('next'); state.press('next');
        assert.isTrue(await shown!);
    });

    suite.test('換語言立刻重畫；外部收掉回 false', async () => {
        const { page, state, shown } = open(PHONE, input(100));
        state.lang = 'Skip';
        state.locale();
        assert.isTrue(buttons(state.items).some((b) => b.label === 'Skip'));
        page.close();
        assert.isFalse(await shown!);
    });

    return suite;
}
