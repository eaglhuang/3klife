/**
 * PasserbyTalk.test.ts — 市井大街路人說話（PROG-2-12457）：固定職業、按需載入與釋放、不重複、泡泡位置
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import cfgJson from '../assets/resources/data/street-passerby-talk.json';
import streetJson from '../assets/resources/data/life-proto-street.json';
import { PasserbyLineService, passerbyLinePath } from '../assets/scripts/core/dialogue/PasserbyLineService';
import {
    bubbleSize, passerbyHome01, passerbyMood, passerbyOccupation, placeBubble, rectsOverlap, tapLineKind,
} from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import type { PasserbyTalkConfig, TalkRect } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import { layoutStreet, type StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, portraitStreetWidth, squeezeToWalkBand } from '../assets/scripts/ui/life/LifeStreetPortrait';

const CFG = cfgJson as PasserbyTalkConfig;
const ZH_TW_1217_ONLY = ['drunkard', 'songstress'];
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

    suite.test('設定：每段路的職業四語系都有台詞檔與圓牌字；最多 2 個泡泡；橫屏字級至少 24', () => {
        const jobs = new Set<string>();
        for (const s of CFG.segments) for (const o of s.occupations) jobs.add(o);
        for (const o of Array.from(jobs)) {
            assert.equals(1, Array.from(CFG.glyph[o] ?? '').length, `${o} 圓牌字`);
            // drunkard／songstress 只有 12/17 繁中池（npc-pool-1217），其他語系池尚無檔，暫不強求
            if (ZH_TW_1217_ONLY.includes(o)) continue;
            for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) assert.isTrue(fs.existsSync(path.join(DIR, loc, `${o}.json`)), `${loc}/${o}`);
        }
        assert.equals(fs.readdirSync(path.join(DIR, 'zh-TW')).filter((n) => n.endsWith('.json')).length, jobs.size - ZH_TW_1217_ONLY.length, '每種職業都上街');
        assert.equals(2, CFG.maxBubbles);
        assert.isTrue(CFG.fontPx.landscape >= 24 && CFG.fontPx.portrait >= 30);
    });

    suite.test('職業：同一人固定，且屬於他所在的那段路', () => {
        for (let i = 0; i < 40; i++) {
            const job = passerbyOccupation(CFG, i);
            assert.equals(job, passerbyOccupation(CFG, i));
            const seg = CFG.segments.find((s) => passerbyHome01(i) < s.to);
            assert.isTrue(!!seg && seg.occupations.includes(job), `第 ${i} 位 ${job}`);
        }
        assert.isTrue(new Set(Array.from({ length: 10 }, (_, i) => passerbyOccupation(CFG, i))).size >= 6, '街上至少六種職業');
        assert.equals('greet,idle,idle,farewell,greet', [0, 1, 2, 3, 4].map(tapLineKind).join());
        assert.equals(passerbyMood(3, 5, 2), passerbyMood(3, 5, 2));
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

    suite.test('泡泡：橫直屏照真實街景擺，找到的位置都在畫面內、不碰武將；大多數時候找得到位置', () => {
        for (const [w, h] of [[1920, 1080], [2340, 1080], [500, 1080], [1080, 1920]]) {
            const portrait = h > w;
            const ww = portraitStreetWidth(w, h);
            const base = layoutStreet(ww, h, streetJson as unknown as StreetConfig);
            const L = portrait ? squeezeToWalkBand(base, h) : squeezeToWalkBand(base, h, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
            const d = L.headH * 0.8;
            const size = bubbleSize('這長矛該換個矛頭套了，磨得有點鈍，回頭得去領新的。', portrait ? CFG.fontPx.portrait : CFG.fontPx.landscape, w - 24);
            const view: TalkRect = { x: -w / 2 + 12, y: -h * 0.35, w: w - 24, h: h * 0.65 };
            let seed = 7;
            const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
            let found = 0;
            const rounds = 400;
            for (let k = 0; k < rounds; k++) {
                const avoid: TalkRect[] = [];
                for (let i = 0; i < 12; i++) {
                    const yard = L.cells[Math.floor(rnd() * L.cells.length)].yard;
                    avoid.push({ x: yard.x + rnd() * yard.w - L.headH * 0.65, y: yard.y + rnd() * yard.h * 0.5, w: L.headH * 1.3, h: L.headH * 1.4 });
                }
                const speaker: TalkRect = { x: view.x + rnd() * (view.w - d), y: L.ground.y + d * 0.6, w: d, h: d };
                const r = placeBubble(speaker, size, view, avoid);
                if (!r) continue;
                found++;
                assert.isTrue(r.x >= view.x - 0.01 && r.x + r.w <= view.x + view.w + 0.01 && r.y >= view.y && r.y + r.h <= view.y + view.h, '超出畫面');
                assert.isFalse(avoid.some((a) => rectsOverlap(a, r)), '蓋到武將');
                assert.isFalse(rectsOverlap(speaker, r), '蓋到自己');
            }
            assert.isTrue(found / rounds > 0.6, `${w}x${h} 找到位置的比例 ${(found / rounds).toFixed(2)}`);
            console.log(`      ${w}x${h} 泡泡 ${size.w}x${size.h}，找得到位置 ${Math.round((found / rounds) * 100)}%`);
        }
    });

    suite.test('泡泡：字級不縮，最長的英文句也塞得進直屏', () => {
        const s = bubbleSize('a'.repeat(160), 30, 476);
        assert.isTrue(s.w <= 476 && s.h < 1080 * 0.65, `${s.w}x${s.h}`);
        assert.equals(null, placeBubble({ x: 900, y: 0, w: 40, h: 40 }, s, { x: -238, y: -300, w: 476, h: 700 }, []), '人滑出畫面就不說');
    });

    return suite;
}
