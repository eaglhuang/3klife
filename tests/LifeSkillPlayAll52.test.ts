/**
 * LifeSkillPlayAll52.test.ts — 52 項生活技能專屬玩法整合驗收（PROG-2-12013）
 * 驗收：技能目錄 52 項全部有登錄玩法；每個玩法至少用到一個非方塊的圖形（圓、橢圓、多邊形、線、弧之一）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { skillPopupArtTexturePath, hasSkillPopupArt } from '../assets/scripts/core/life/LifeSkillArtPaths';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay, listSkillPlays } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import { PART_ART } from '../assets/scripts/ui/life/cocos/SkillPlayPartArt';

const ROOT = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-skill-catalog.json'), 'utf8')) as { skills: { id: string }[] };

/** 從圖形繪製原始碼取出各圖形的函式本體（key → 本體文字） */
function shapeBodies(): Map<string, string> {
    const dir = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos');
    const out = new Map<string, string>();
    for (const f of ['SkillPlayShapes.ts', 'SkillPlayShapesGroup5.ts']) {
        const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
        let key = '';
        for (const l of lines) {
            const m = l.match(/^ {4}(\w+): /);
            if (m) { key = m[1]; out.set(key, ''); }
            if (key) out.set(key, (out.get(key) ?? '') + l + '\n');
        }
    }
    return out;
}

export function createLifeSkillPlayAll52Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayAll52 52 項專屬玩法整合 (PROG-2-12013)');

    suite.test('52 個 skillId 全都有登錄玩法，登錄表沒有多餘項目', () => {
        assert.equals(52, catalog.skills.length, '目錄 52 項');
        for (const s of catalog.skills) assert.isTrue(findSkillPlay(s.id) !== null, `${s.id} 已登錄玩法`);
        assert.equals(52, listSkillPlays().length, '登錄 52 套');
        assert.equals(52, new Set(listSkillPlays().map((e) => e.def.skillId)).size, 'skillId 不重複');
    });

    suite.test('每個玩法至少用到一個非方塊的形狀', () => {
        const bodies = shapeBodies();
        const NON_BLOCK = /fillCircle|fillEllipse|fillPoly|\bline\(|\.arc\(|\bdisc\(|\boval\(|\bpoly\(|\bseg\(/;
        for (const e of listSkillPlays()) {
            const ok = e.def.art.some((a) => a.shape !== 'button' && NON_BLOCK.test(bodies.get(a.shape) ?? ''));
            assert.isTrue(ok, `${e.def.skillId} 用到非方塊形狀`);
        }
    });

    suite.test('52 項都有練習熱點、彈出插圖，以及開始／成功／失敗三句專屬台詞（四語系鍵齊全）', () => {
        const hotspots = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-practice-hotspots.json'), 'utf8')) as { hotspots: { skillId: string }[] };
        const spotted = new Set(hotspots.hotspots.map((h) => h.skillId));
        const parts = path.join(ROOT, 'assets', 'resources', 'i18n', 'parts');
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'].map((l) => JSON.parse(fs.readFileSync(path.join(parts, `LIFEPLAY.${l}.json`), 'utf8')) as Record<string, string>);
        for (const s of catalog.skills) {
            assert.isTrue(spotted.has(s.id), `${s.id} 有練習熱點`);
            assert.isTrue(fs.existsSync(path.join(ROOT, 'assets', 'resources', 'life', 'skill-art', 'popups', `${s.id}.png`)), `${s.id} 有彈出插圖`);
            for (const kind of ['start', 'success', 'fail']) {
                for (const dict of langs) assert.isTrue((dict[`life.play.${s.id}.line.${kind}`] ?? '').length > 0, `${s.id} 有 ${kind} 台詞`);
            }
            const zh = langs[0];
            assert.isTrue(new Set(['start', 'success', 'fail'].map((k) => zh[`life.play.${s.id}.line.${k}`])).size === 3, `${s.id} 三句不同`);
        }
    });

    suite.test('換皮改做的四組：核心操作與控制鈕組成各不相同（棍／槍、鋸木／雕刻、書法／繪畫、玉雕／篆刻）', () => {
        const pairs = [['staff', 'spear_drill'], ['carpentry', 'carving'], ['calligraphy', 'painting'], ['jade_carving', 'seal_carving']];
        for (const [a, b] of pairs) {
            const ea = findSkillPlay(a)!.def; const eb = findSkillPlay(b)!.def;
            const ca = ea.controls.map((c) => c.kind + ':' + c.id.replace(/\d+$/, '')).sort().join(',');
            const cb = eb.controls.map((c) => c.kind + ':' + c.id.replace(/\d+$/, '')).sort().join(',');
            assert.isTrue(ca !== cb, `${a} 與 ${b} 控制鈕組成不同`);
            assert.isTrue(ea.coreOp !== eb.coreOp, `${a} 與 ${b} 核心操作不同`);
        }
    });

    suite.test('52 項技能彈出插圖：貼圖路徑都對得到 png 檔與 texture 子資產（載入走 Texture2D）', () => {
        for (const sk of catalog.skills) {
            assert.isTrue(hasSkillPopupArt(sk.id), `${sk.id} 應有插圖`);
            const tp = skillPopupArtTexturePath(sk.id)!;
            assert.equals(`life/skill-art/popups/${sk.id}/texture`, tp, `${sk.id} 貼圖路徑`);
            const png = path.join(ROOT, 'assets', 'resources', 'life', 'skill-art', 'popups', `${sk.id}.png`);
            assert.isTrue(fs.existsSync(png), `${sk.id} 圖檔存在`);
            const meta = JSON.parse(fs.readFileSync(`${png}.meta`, 'utf8'));
            const subs = Object.values(meta.subMetas ?? {}) as { name?: string; importer?: string }[];
            assert.isTrue(subs.some((m) => m.name === 'texture' && m.importer === 'texture'), `${sk.id} meta 有 texture 子資產`);
        }
    });

    suite.test('52 項「玩家什麼都不按」開場至少 5 秒內不會結束（限時題短於 5 秒者除外）', () => {
        for (const e of listSkillPlays()) {
            const limit = Math.min(5, e.def.durationSec);
            for (const seed of ['a', 'b', 'c', 'd', 'e']) {
                const inst = e.create(makeRng(`idle-${seed}`));
                let t = 0;
                for (; t < 120 && !inst.finished(); t += 0.05) inst.tick(0.05);
                assert.isTrue(t >= limit - 0.001, `${e.def.skillId}（種子 ${seed}）閒置 ${t.toFixed(1)} 秒就結束，少於 ${limit} 秒`);
                assert.isTrue(inst.finished(), `${e.def.skillId} 閒置最後一定會結束`);
            }
        }
    });

    suite.test('主物件插圖（partSprite）：圖檔與 texture 子資產都在，且是原圖大小內的小圖（不塞大圖）', () => {
        let n = 0;
        for (const e of listSkillPlays()) {
            for (const a of e.def.art) {
                if (!a.partSprite) continue;
                n += 1;
                const png = path.join(ROOT, 'assets', 'resources', `${a.partSprite}.png`);
                assert.isTrue(fs.existsSync(png), `${e.def.skillId}.${a.id} 圖檔存在`);
                const meta = JSON.parse(fs.readFileSync(`${png}.meta`, 'utf8'));
                const subs = Object.values(meta.subMetas ?? {}) as { name?: string; importer?: string }[];
                assert.isTrue(subs.some((m) => m.name === 'texture' && m.importer === 'texture'), `${e.def.skillId}.${a.id} meta 有 texture 子資產`);
                const buf = fs.readFileSync(png);
                assert.isTrue(buf.readUInt32BE(16) <= 320 && buf.readUInt32BE(20) <= 320, `${e.def.skillId}.${a.id} 尺寸不超過 320`);
            }
        }
        assert.isTrue(n >= 4, `至少 4 個主物件換圖（實際 ${n}）`);
    });

    suite.test('零件圖對應（PART_ART）：每個路徑都有圖檔與 texture meta、尺寸 ≤256，且圖案 id 在某個玩法裡真的用到', () => {
        const used = new Set<string>();
        for (const e of listSkillPlays()) { for (const a of e.def.art) used.add(a.shape); for (const c of e.def.controls) used.add(c.shape); }
        const tints = ['none', 'item0', 'item1', 'item2', 'item3', 'item4', 'bad', 'gray'] as const;
        for (const [shape, spec] of Object.entries(PART_ART)) {
            assert.isTrue(used.has(shape as never), `${shape} 有玩法在用`);
            for (const t of tints) {
                const p = spec!.path({ value: 0.5, value2: 0, tint: t });
                const png = path.join(ROOT, 'assets', 'resources', `${p}.png`);
                assert.isTrue(fs.existsSync(png), `${shape}/${t} 圖檔存在：${p}`);
                const meta = JSON.parse(fs.readFileSync(`${png}.meta`, 'utf8'));
                assert.isTrue(Object.values(meta.subMetas ?? {}).some((m) => (m as { name?: string }).name === 'texture'), `${shape}/${t} meta 有 texture`);
                const buf = fs.readFileSync(png);
                assert.isTrue(buf.readUInt32BE(16) <= 256 && buf.readUInt32BE(20) <= 256, `${shape}/${t} 尺寸 ≤256`);
            }
            if (spec!.mode === 'under') assert.isDefined(spec!.overlay, `${shape} under 模式要有 overlay 向量`);
        }
    });

    return suite;
}
