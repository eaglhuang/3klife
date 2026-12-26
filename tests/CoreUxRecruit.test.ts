import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { rescueResultLines } from '../assets/scripts/core/systems/DungeonRescue';
import { installOfficerFeatureUnlocks, resetOfficerFeatureUnlocks } from '../assets/scripts/core/systems/OfficerFeatureUnlocks';
import { recruitLockedScreen, recruitVisitScreen, type UxScreen } from '../assets/scripts/ui/coreux/RecruitLayout';
import { recruitLockedView, visitLines, waitText } from '../assets/scripts/ui/coreux/RecruitModel';
import { RecruitFlow, type RecruitFlowHost } from '../assets/scripts/ui/coreux/RecruitFlow';
import { RECRUIT_TEXT, recruitMsg, recruitSay, recruitText } from '../assets/scripts/ui/coreux/RecruitText';
import { RECRUIT_DUMP_FILE, recruitDigest, recruitDump } from './coreux/recruitDump';
import type { UxButton, UxInsets } from '../assets/scripts/ui/coreux/UxDraw';
import { lifeAreaOf, lifeSnapshotNow } from '../assets/scripts/ui/coreux/RecruitAreas';
import { DEFAULT_LIFE_ENERGY } from '../assets/scripts/core/life/LifeEnergy';
import { passerbyTrait } from '../assets/scripts/core/dialogue/AntigravityLines';
import type { LifeData } from '../assets/scripts/core/life/types';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = recruitText();
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const HOUR = 3600000;

function pool(): GeneralConfig[] {
    const ids = (read('assets/resources/data/gacha-config.json') as { poolId: string; candidateIds: string[] }[]).find((p) => p.poolId === 'hero-pool')!.candidateIds;
    const all = read('assets/resources/data/generals.json') as GeneralConfig[];
    return ids.map((id) => all.find((g) => g.id === id)!);
}

function harness(gold: number, over: Partial<RecruitFlowHost> = {}) {
    const s = { gold, owned: new Set(['liu-bei', 'zhao-yun']), wait: 0, went: '' };
    const all = pool();
    const host: RecruitFlowHost = {
        candidates: () => all, ownedIds: () => s.owned, gold: () => s.gold,
        spendGold: (n) => { if (s.gold < n) return false; s.gold -= n; return true; },
        recruit: async (g) => { s.owned.add(g.id); },
        officer: () => ({ tier: 2, exp: 100 }), visitWaitMs: () => s.wait,
        visit: async () => { s.wait = 8 * HOUR; return { outcome: 'commoner', name: '王氏', quality: 'R' }; },
        openGeneral: (id) => { s.went = id; }, openOfficer: () => { s.went = 'officer'; }, ...over,
    };
    const flow = new RecruitFlow(host);
    const page = {
        isOpen: true,
        act: async (action: string): Promise<void> => {
            const next = await flow.act(action);
            if (next.kind === 'close') { page.isOpen = false; next.after?.(); }
        },
    };
    const draw = (w = 1920, h = 1080, insets?: UxInsets): UxScreen => flow.draw(w, h, insets);
    const texts = (): string => draw().items.map((i) => (i.k === 'text' ? i.text : i.k === 'button' ? `${i.label ?? ''}/${i.sub ?? ''}` : '')).join('|');
    const button = (name: string): UxButton | undefined => draw().items.find((i): i is UxButton => i.k === 'button' && i.name === name);
    return { s, page, draw, texts, button };
}

export function createCoreUxRecruitSuite(): TestSuite {
    const suite = new TestSuite('CoreUxRecruit（招賢館新畫面 PROG-2-12431）');

    suite.test('招募：扣 3,000、標題換成加入了、按鈕改去名冊', async () => {
        const h = harness(3200);
        await h.page.act('pick:4');
        assert.equals('招募周瑜/黃金 3,000，直接進名冊', `${h.button('BtnRecruitGo')!.label}/${h.button('BtnRecruitGo')!.sub}`);
        await h.page.act('hire');
        assert.equals(200, h.s.gold);
        assert.isTrue(h.texts().includes('周瑜加入了') && h.texts().includes('已招 3 位'));
        assert.equals('去名冊看周瑜', h.button('BtnRecruitGo')!.label);
        await h.page.act('roster');
        assert.equals('zhou-yu/false', `${h.s.went}/${h.page.isOpen}`);
    });

    suite.test('連點兩下只扣一次黃金', async () => {
        let done: () => void = () => undefined;
        const h = harness(9000, { recruit: () => new Promise<void>((ok) => { done = ok; }) });
        const first = h.page.act('hire');
        await h.page.act('hire');
        done();
        await first;
        assert.equals(6000, h.s.gold);
    });

    suite.test('黃金不夠：按鈕不能按，寫還差多少；已經有的人不會再招', async () => {
        const h = harness(1000);
        assert.equals('黃金不夠/要 3,000，還差 2,000/true', [h.button('BtnRecruitGo')!.label, h.button('BtnRecruitGo')!.sub, h.button('BtnRecruitGo')!.disabled].join('/'));
        await h.page.act('hire');
        assert.equals(1000, h.s.gold);
        await h.page.act('pick:1');
        assert.equals('去名冊看劉備', h.button('BtnRecruitGo')!.label);
    });

    suite.test('翻頁到底就停；20 位共 4 頁', async () => {
        const h = harness(0);
        assert.isTrue(h.button('BtnRecruitPrev')!.disabled === true);
        for (let i = 0; i < 6; i++) await h.page.act('page:1');
        assert.isTrue(h.texts().includes('第 4／4 頁'));
        assert.isTrue(h.button('BtnRecruitNext')!.disabled === true);
    });

    suite.test('民間尋訪：看完經過回招賢館，時間沒到按不下去；尋訪失敗留在原頁', async () => {
        const h = harness(0);
        await h.page.act('visit');
        assert.isTrue(h.texts().includes('王氏歸入名冊（R）') && h.texts().includes('再等 8 小時 0 分能再去'));
        await h.page.act('back');
        assert.isTrue(h.page.isOpen);
        assert.equals('民間尋訪　再等 8 小時 0 分/true', `${h.button('BtnRecruitVisit')!.label}/${h.button('BtnRecruitVisit')!.disabled}`);
        await h.page.act('back');
        assert.isFalse(h.page.isOpen);
        const bad = harness(0, { visit: async () => null });
        await bad.page.act('visit');
        assert.isTrue(bad.button('BtnRecruitVisit') !== undefined);
        assert.equals('59 分鐘,1 分鐘', [waitText(59 * 60000), waitText(1)].map((m) => recruitSay(t, m)).join());
        for (const o of ['commoner', 'noble-lady', 'noble'] as const) {
            assert.equals(rescueResultLines(o, '王氏', 'R').slice(0, 2).join(), visitLines({ outcome: o, name: '王氏', quality: 'R' }).slice(0, 2).map((m) => recruitSay(t, m)).join());
        }
    });

    suite.test('官職不到：寫升到哪個官職、還差多少經驗；到了就能進', async () => {
        installOfficerFeatureUnlocks(read('assets/resources/data/officer-feature-unlocks.json'));
        try {
            const h = harness(9000, { officer: () => ({ tier: 1, exp: 40 }) });
            assert.isTrue(h.texts().includes('升到「縣府佐官」就開放') && h.texts().includes('40／100'), h.texts());
            assert.equals(undefined, h.button('BtnRecruitGo'));
            await h.page.act('officer');
            assert.equals('officer/false', `${h.s.went}/${h.page.isOpen}`);
            assert.equals(null, recruitLockedView(2, 100));
        } finally {
            resetOfficerFeatureUnlocks();
        }
    });

    suite.test('路人傳聞：有地點才出現；同一人重點不重複；沒給地點就改說不帶地點的一句（不亂編）', async () => {
        const h = harness(3200, { areaOf: () => '洛陽' });
        await h.page.act('pick:3');
        const name = pool()[3].name;
        const first = h.texts();
        assert.isTrue(first.includes(name) && first.includes('洛陽'));
        assert.equals(first, h.texts());
        const rumorOf = (): string => h.draw().items.flatMap((i) => (i.k === 'text' && i.text.includes('洛陽') ? [i.text] : []))[0];
        let last = rumorOf();
        for (let i = 0; i < 20; i++) { await h.page.act('pick:3'); const now = rumorOf(); assert.isTrue(now !== last); last = now; }
        const bare = harness(3200);
        await bare.page.act('pick:3');
        const texts = bare.draw().items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
        assert.isFalse(texts.some((x) => x.includes('洛陽')));
        assert.isTrue(texts.some((x) => x.includes(pool()[3].name) && !/\{\d\}/.test(x) && /路人|有人|聽聞|茶客|據說/.test(x)), texts.join('|'));
    });

    suite.test('傳聞看人：武力高說身手、智力高說腦袋、其他中性句', async () => {
        assert.equals('str|int|null|null|null', [passerbyTrait(100, 30), passerbyTrait(45, 100), passerbyTrait(90, 85), passerbyTrait(70, 60), passerbyTrait(79, 20)].map(String).join('|'));
        const rumor = async (g: Partial<GeneralConfig>): Promise<string> => {
            const all = pool().map((x) => ({ ...x, ...g })) as GeneralConfig[];
            const h = harness(3200, { candidates: () => all, areaOf: () => '洛陽' });
            await h.page.act('pick:3');
            return h.draw().items.flatMap((i) => (i.k === 'text' && i.text.includes('洛陽') ? [i.text] : []))[0];
        };
        for (let i = 0; i < 30; i++) {
            const str = await rumor({ str: 100, int: 30 });
            assert.isFalse(/腦袋|足智|經綸/.test(str), str);
            const int = await rumor({ str: 40, int: 100 });
            assert.isFalse(/身手|力大|武藝/.test(int), int);
            const mid = await rumor({ str: 60, int: 60 });
            assert.isFalse(/身手|力大|武藝|腦袋|足智|經綸/.test(mid), mid);
        }
        assert.isTrue(/身手|力大|武藝/.test(await rumor({ str: 100, int: 30 })));
        assert.isTrue(/腦袋|足智|經綸/.test(await rumor({ str: 40, int: 100 })));
    });

    suite.test('真實地點：用生活層作息快照給場景名；不在名冊或查不到名字就沒有傳聞', () => {
        const dir = path.join(__dirname, '..', 'assets', 'resources', 'data');
        const rd = (n: string) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
        const data: LifeData = { profiles: rd('life-profile.json'), factors: rd('life-factors.json'), scenes: rd('life-scenes.json'), roster: rd('life-roster.json'), energy: DEFAULT_LIFE_ENERGY };
        const zh = rd('../i18n/zh-TW.json') as Record<string, string>;
        const lookup = (k: string): string => zh[k] ?? k;
        const snap = lifeSnapshotNow(data, 1, 1);
        assert.equals(JSON.stringify(snap.choices), JSON.stringify(lifeSnapshotNow(data, 1, 1).choices));
        const areaOf = lifeAreaOf(snap, lookup);
        const all = read('assets/resources/data/generals.json') as GeneralConfig[];
        const inRoster = (data.roster.generals as { id: string }[]).map((g) => g.id);
        let named = 0;
        for (const id of inRoster) {
            const g = all.find((x) => x.id === id.replace(/_/g, '-'));
            if (!g) continue;
            const place = areaOf(g);
            assert.isTrue(!!place && place === zh[`life.scene.${snap.choices[id].sceneId}`], `${id}`);
            named++;
        }
        assert.isTrue(named >= 3, `名冊武將有地點的只有 ${named}`);
        assert.equals(null, areaOf({ id: 'not-in-roster' } as unknown as GeneralConfig));
        assert.equals(null, lifeAreaOf(snap, undefined)(all[0]));
        assert.equals(null, lifeAreaOf(null, lookup)(all[0]));
        assert.equals(null, lifeAreaOf(snap, (k) => k)({ id: inRoster[0].replace(/_/g, '-') } as unknown as GeneralConfig));
    });

    suite.test('各種螢幕：三種頁面都不出界、不重疊、字與按鈕夠大', async () => {
        const errors: string[] = [];
        const longest = pool().map((g) => ({ ...g, name: '公孫瓚將' })) as GeneralConfig[];
        const area = (g: GeneralConfig): string => `${g.name}所在的長安城`;
        const pages = [harness(3200, { areaOf: area }), harness(1000, { areaOf: area }), harness(99999999, { candidates: () => longest, visitWaitMs: () => 7.9 * HOUR }), harness(0, { candidates: () => [] })];
        for (let i = 0; i < 3; i++) await pages[1].page.act('page:1');
        for (const size of UX_TEST_SIZES) {
            const shots = [
                ...pages.map((p) => p.draw(size.w, size.h, size.insets)),
                ...(['commoner', 'noble-lady', 'noble'] as const).map((outcome) => recruitVisitScreen(size.w, size.h, { sub: recruitMsg('ui.recruit.visitSub', waitText(7.9 * HOUR)), lines: visitLines({ outcome, name: '歐陽家千金', quality: 'SR' }) }, t, size.insets)),
                ...[0, 40, 100].map((exp) => recruitLockedScreen(size.w, size.h, { title: recruitMsg('ui.recruit.locked.title', '縣府佐官'), exp, need: 100 }, t, size.insets)),
            ];
            for (const s of shots) errors.push(...checkUxScreen(size, s.frame, s.items));
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('分層：每個元件的位置與文字和基準相同（全部狀態、全部螢幕，不載入 Cocos）', async () => {
        const was = fs.readFileSync(RECRUIT_DUMP_FILE, 'utf8').replace(/\r/g, '').split('\n');
        const now = recruitDigest(await recruitDump()).split('\n');
        assert.equals('', now.filter((l, i) => l !== was[i]).slice(0, 8).join('\n'));
        assert.equals(was.length, now.length);
    });

    suite.test('分層：資料層、版面層（含間接引用）沒有引用 cc；繪製層會被抓到', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { findCcImports } = require('../tools_node/check-ui-layering') as { findCcImports: (entries?: string[]) => string[] };
        assert.equals('', findCcImports().join('\n'));
        assert.isTrue(findCcImports(['assets/scripts/ui/coreux/RecruitPage.ts']).length > 0);
    });

    suite.test('分層：版面設定的 headH 等於共用標題列高度', () => {
        const spec = read('assets/resources/ui-spec/layouts/recruit-hall-ux.metrics.json');
        for (const [size, want] of [[UX_TEST_SIZES[7], spec.landscape.headH], [UX_TEST_SIZES[9], spec.portrait.headH]] as const) {
            const s = harness(0).draw(size.w, size.h, size.insets);
            const header = s.items.find((i) => i.k === 'box' && i.style === 'header')!;
            assert.equals(want, Math.round(header.h - s.frame.safe.y));
        }
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const asked = new Map<string, string>(read('i18n-requests/PROG-2-12431.json').requests.map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        const parts = fs.readdirSync(path.join(__dirname, '../assets/resources/i18n/parts')).filter((f) => f.endsWith('.zh-TW.json'));
        const zh: Record<string, string> = Object.assign({}, ...parts.map((f) => read(`assets/resources/i18n/parts/${f}`)), read('assets/resources/i18n/zh-TW.json'));
        for (const [key, text] of Object.entries(RECRUIT_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
