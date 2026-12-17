/**
 * PasserbyTalk.test.ts — 市井大街路人說話（PROG-2-12457）：固定職業、按需載入與釋放、不重複、泡泡位置
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import cfgJson from '../assets/resources/data/street-passerby-talk.json';
import { PasserbyLineService, passerbyLinePath } from '../assets/scripts/core/dialogue/PasserbyLineService';
import {
    BUBBLE_GAP_REL, bubbleSize, passerbyMood, passerbyPeople, pickPassersby, placeBubble, rectsOverlap, tapLineKind,
} from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import type { PasserbyTalkConfig, TalkRect } from '../assets/scripts/ui/civilian/PasserbyTalkModel';

const CFG = cfgJson as PasserbyTalkConfig;
const DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'dialogue', 'npc-pool');

class FakeLoader {
    public loaded: string[] = [];
    public released: string[] = [];
    public constructor(private readonly files: Record<string, unknown>) {}
    public async load(p: string): Promise<unknown | null> {
        await Promise.resolve();
        if (!(p in this.files)) return null;
        this.loaded.push(p);
        return this.files[p];
    }
    public release(p: string): void { this.released.push(p); }
    public balanced(): boolean { return this.loaded.slice().sort().join() === this.released.slice().sort().join(); }
}

const file = (tag: string): unknown => ({ calm: { normal: { greet: [`${tag}嗨`], idle: [1, 2, 3, 4, 5].map((n) => `${tag}${n}`), farewell: [`${tag}掰`] } } });

export function createPasserbyTalkSuite(): TestSuite {
    const suite = new TestSuite('PasserbyTalk (市井大街路人說話 PROG-2-12457)');

    suite.test('設定：每段路的職業四語系都有台詞檔；最多 2 個泡泡、橫屏 6 人、直屏 4 人；橫屏字級至少 24', () => {
        const jobs = new Set<string>();
        for (const s of CFG.segments) for (const o of s.occupations) jobs.add(o);
        for (const o of Array.from(jobs)) {
            for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) assert.isTrue(fs.existsSync(path.join(DIR, loc, `${o}.json`)), `${loc}/${o}`);
        }
        assert.equals(fs.readdirSync(path.join(DIR, 'zh-TW')).filter((n) => n.endsWith('.json')).length, jobs.size, '每種職業都上街');
        assert.equals(2, CFG.maxBubbles);
        assert.isTrue(CFG.maxVisible.landscape <= 6 && CFG.maxVisible.portrait <= 4);
        assert.isTrue(CFG.sizeRel >= 0.8 && CFG.sizeRel < 1, '比武將略小');
        assert.isTrue(CFG.fontPx.landscape >= 24 && CFG.fontPx.portrait >= 30);
    });

    suite.test('名單：每種職業一位，固定站在自己店面那段路', () => {
        const people = passerbyPeople(CFG);
        assert.equals(16, new Set(people.map((p) => p.occupation)).size);
        for (const p of people) {
            const seg = CFG.segments.find((s) => p.home < s.to);
            assert.isTrue(!!seg && seg.occupations.includes(p.occupation), p.occupation);
            assert.isTrue(p.depth >= 0 && p.depth < 1);
        }
        assert.equals('greet,idle,idle,farewell,greet', [0, 1, 2, 3, 4].map(tapLineKind).join());
        assert.equals(passerbyMood(3, 5, 2), passerbyMood(3, 5, 2));
    });

    suite.test('上街：人數不超過上限、左右散開、不排成一列；換時段會換人，一輪下來每位都會出現', () => {
        const people = passerbyPeople(CFG);
        for (const want of [4, 6]) {
            const seen = new Set<number>();
            for (let seq = 0; seq < 40; seq++) {
                const got = pickPassersby(people, want, seq);
                assert.equals(want, new Set(got).size);
                got.forEach((p) => seen.add(p.index));
                const xs = got.map((p) => p.home).sort((a, b) => a - b);
                for (let i = 1; i < xs.length; i++) assert.isTrue(xs[i] - xs[i - 1] > 0.05, `太近 ${want}/${seq}`);
                assert.isTrue(new Set(got.map((p) => p.depth.toFixed(2))).size === want, '前後不同');
                assert.equals(got.map((p) => p.index).join(), pickPassersby(people, want, seq).map((p) => p.index).join());
            }
            assert.equals(16, seen.size, `${want} 人時有人永遠不出現`);
        }
        assert.equals(0, pickPassersby(people, 0, 1).length);
    });

    suite.test('台詞：沒進大街不載；有人開口才載那一職業；同一人不重複最近 3 句', async () => {
        const loader = new FakeLoader({ [passerbyLinePath('zh-TW', 'a')]: file('甲'), [passerbyLinePath('zh-TW', 'b')]: file('乙') });
        const svc = new PasserbyLineService({ loader, locale: () => 'zh-TW' });
        const who = { id: '0', occupation: 'a', seed: 1 };
        assert.equals(null, await svc.line(who, 'idle', 'normal'));
        assert.equals(0, loader.loaded.length);
        svc.open();
        const said: string[] = [];
        for (let i = 0; i < 60; i++) said.push((await svc.line(who, 'idle', 'normal')) ?? '');
        for (let i = 1; i < said.length; i++) assert.isFalse(said.slice(Math.max(0, i - 3), i).includes(said[i]), `第 ${i} 句重複`);
        assert.equals(passerbyLinePath('zh-TW', 'a'), loader.loaded.join());
        svc.close();
        assert.isTrue(loader.balanced());
    });

    suite.test('台詞：超過上限先放最久沒用的；讀檔途中離開也會釋放；缺語系退回中文', async () => {
        const files: Record<string, unknown> = {};
        for (const o of ['a', 'b', 'c']) files[passerbyLinePath('zh-TW', o)] = file(o);
        const loader = new FakeLoader(files);
        const svc = new PasserbyLineService({ loader, locale: () => 'en', maxLoaded: 2 });
        svc.open();
        const say = (o: string): Promise<string | null> => svc.line({ id: o, occupation: o, seed: 0 }, 'greet', 'happy');
        assert.equals('a嗨', await say('a'));
        await say('b');
        await say('a');
        await say('c');
        assert.equals('a,c', svc.loadedOccupations().join());
        const late = say('b');
        const twin = say('b');
        svc.close();
        assert.equals(null, await late);
        assert.equals(null, await twin);
        assert.equals(0, svc.loadedOccupations().length);
        assert.isTrue(loader.balanced(), '載入與釋放次數不符');
    });

    suite.test('泡泡：貼在頭上、在畫面內、不碰武將與自己；左右都被擋就不說', () => {
        const size = bubbleSize('這長矛該換個矛頭套了，磨得有點鈍，回頭得去領新的。', CFG.fontPx.portrait, 476);
        const view: TalkRect = { x: -238, y: -378, w: 476, h: 700 };
        const speaker: TalkRect = { x: -20, y: -300, w: 40, h: 40 };
        const free = placeBubble(speaker, size, view, []);
        assert.isTrue(!!free && Math.abs(free.y - (speaker.y + speaker.h * (1 + BUBBLE_GAP_REL))) < 0.01, '貼在頭上');
        assert.isFalse(rectsOverlap(speaker, free!));
        for (const x of [-238, 198]) {
            const r = placeBubble({ ...speaker, x }, size, view, []);
            assert.isTrue(!r || (r.x >= view.x && r.x + r.w <= view.x + view.w), '超出畫面');
        }
        assert.equals(null, placeBubble(speaker, size, view, [{ x: -40, y: -240, w: 80, h: 60 }]), '頭頂正上方被擋');
        assert.equals(null, placeBubble(speaker, size, view, [{ x: -20, y: -330, w: 40, h: 60 }]), '本人被武將遮住');
        const small = { ...size, w: 200 };
        const side: TalkRect = { x: 60, y: -260, w: 40, h: 60 };
        const r = placeBubble(speaker, small, view, [side]);
        assert.isTrue(!!r && !rectsOverlap(r, side) && r.x <= 0 && r.x + r.w >= 0, '往旁邊靠但仍在頭上');
    });

    suite.test('泡泡：字級不縮，最長的英文句也塞得進直屏', () => {
        const s = bubbleSize('a'.repeat(160), 30, 476);
        assert.isTrue(s.w <= 476 && s.h < 1080 * 0.65, `${s.w}x${s.h}`);
        assert.equals(null, placeBubble({ x: 900, y: 0, w: 40, h: 40 }, s, { x: -238, y: -300, w: 476, h: 700 }, []), '人滑出畫面就不說');
    });

    return suite;
}
