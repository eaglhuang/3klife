/**
 * LifeProtoSceneWiring.test.ts — 生活圈接線用的「放下」入口 LifePickPlaceHost（PROG-2-11145）
 * 六種結果（love／neutral／hate／closed／full／tooTired）＋連續討厭拒抓；市民層重複掛載守衛。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_LIFE_ENERGY } from '../assets/scripts/core/life/LifeEnergy';
import { baseAffinity, resolveProfile } from '../assets/scripts/core/life/LifeFactors';
import { DEFAULT_PICKPLACE } from '../assets/scripts/core/life/PickPlaceReaction';
import { LifePickPlaceHost } from '../assets/scripts/ui/life/LifePickPlaceHost';
import type { LifeData, LifeSceneDef } from '../assets/scripts/core/life/types';

const ROOT = path.join(__dirname, '..');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', n), 'utf8'));
const data: LifeData = {
    profiles: read('life-profile.json'), factors: read('life-factors.json'), scenes: read('life-scenes.json'), roster: read('life-roster.json'),
    energy: DEFAULT_LIFE_ENERGY,
};
const scene = (id: string): LifeSceneDef => data.scenes.scenes.find(s => s.id === id)!;
const zf = resolveProfile(data.profiles, 'zhang_fei');

export function createLifeProtoSceneWiringSuite(): TestSuite {
    const suite = new TestSuite('LifeProtoSceneWiring / LifePickPlaceHost (PROG-2-11145)');

    suite.test('六種結果各一案，符號與台詞鍵取自設定檔', () => {
        const host = new LifePickPlaceHost();
        const tav = scene('mkt_tavern');
        const drop = (id: string, over: Record<string, unknown>, seq: number) => host.drop({
            generalId: id, slotSeq: seq, profile: zf, scene: tav, slot: 5, occupants: 0, ...over,
        } as never);
        const love = drop('a', {}, 1);
        assert.equals('love', love.kind);
        assert.equals(DEFAULT_PICKPLACE.love.symbol, love.symbol);
        assert.equals(DEFAULT_PICKPLACE.love.lineKey, love.lineKey);
        const hate = drop('b', { scene: scene('gov_library'), slot: 3 }, 1);
        assert.equals('hate', hate.kind);
        assert.isTrue(hate.returns);
        assert.equals('closed', drop('c', { scene: scene('gov_office'), slot: 6 }, 1).kind);
        assert.equals('full', drop('d', { occupants: tav.capacity }, 1).kind);
        assert.equals('tooTired', drop('e', { scene: scene('mil_barracks'), slot: 2, energy: 3 }, 1).kind);
        const mid = data.scenes.scenes.find(s => {
            const raw = baseAffinity(zf, s);
            return raw > DEFAULT_PICKPLACE.levelThreshold.hate && raw < DEFAULT_PICKPLACE.levelThreshold.love && s.openSlots.indexOf(5) >= 0 && s.capacity > 0;
        });
        assert.isTrue(!!mid, '資料裡要有一個對張飛是「普通」的建築');
        assert.equals('neutral', drop('f', { scene: mid!, slot: 5 }, 1).kind);
    });

    suite.test('連續放進同一個討厭建築達上限後拒抓，下個時段恢復', () => {
        const host = new LifePickPlaceHost();
        const lib = scene('gov_library');
        const limit = DEFAULT_PICKPLACE.hateStreak.limit;
        let started = false;
        for (let i = 1; i <= limit; i++) {
            const o = host.drop({ generalId: 'zf', slotSeq: i, profile: zf, scene: lib, slot: 3, occupants: 0 });
            assert.equals('hate', o.kind);
            started = o.startedRefusing;
        }
        assert.isTrue(started, '第 limit 次開始拒抓');
        assert.isFalse(host.canPick('zf', limit));
        const refused = host.drop({ generalId: 'zf', slotSeq: limit, profile: zf, scene: lib, slot: 3, occupants: 0 });
        assert.equals('refused', refused.kind);
        assert.equals(DEFAULT_PICKPLACE.hateStreak.refuseSymbol, refused.symbol);
        assert.equals(DEFAULT_PICKPLACE.hateStreak.refuseLineKey, refused.lineKey);
        assert.isTrue(host.canPick('zf', limit + DEFAULT_PICKPLACE.hateStreak.refuseSlots));
    });

    suite.test('每種結果的台詞鍵四語系都有字', () => {
        const keys = ['love', 'neutral', 'hate', 'closed', 'full', 'tooTired'].map(k => (DEFAULT_PICKPLACE as never as Record<string, { lineKey: string }>)[k].lineKey);
        keys.push(DEFAULT_PICKPLACE.hateStreak.refuseLineKey);
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${loc}.json`), 'utf8'));
            for (const k of keys) assert.isTrue(!!d[k], `${loc} 缺 ${k}`);
        }
    });

    suite.test('市民層 mount 重複呼叫重用既有節點（原始碼守衛）', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeStreetCivilianLayer.ts'), 'utf8');
        const mountAt = src.indexOf('public static mount(');
        const guardAt = src.indexOf("getChildByName('LifeStreetCivilians')", mountAt);
        const newAt = src.indexOf("new Node('LifeStreetCivilians')", mountAt);
        assert.isTrue(guardAt > 0 && newAt > guardAt, 'mount 要先查已有的市民層節點再建新的');
    });

    suite.test('大街接武將信箱：入口自己隱藏、找人接 visitGeneral、不傳來信、回應處留 TODO（原始碼守衛）', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('new MindRequestPanel({') > 0, '要建 MindRequestPanel');
        assert.isTrue(src.indexOf('hideEntry: true') > 0, '入口由本場景自己放');
        assert.isTrue(src.indexOf('onFind: (generalId) => { this.visitGeneral(generalId); }') > 0, '去見一面接 visitGeneral');
        assert.isTrue(src.indexOf('// TODO lordDeeds 呼叫點') > 0, '回應處要留 TODO');
        assert.isTrue(src.indexOf('lifeLetters') < 0 && src.indexOf('markLifeLetterRead') < 0, '本版不接武將來信');
        assert.isTrue(src.indexOf('this.mindPanel.occupiedRects()') > 0, '找人鈕避讓信箱佔用區');
        assert.isTrue(src.indexOf("|| this.mindPanelOpen(),") > 0, '信箱開著時跳過鈕不可用');
    });

    suite.test('信箱面板列入「帶我去會關掉」的頁面清單', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/LifeFindButtonPages.ts'), 'utf8');
        assert.isTrue(src.indexOf("'MindMailboxPanel'") > src.indexOf('FIND_BUTTON_SHOW_PAGES'), '要列在 FIND_BUTTON_SHOW_PAGES');
    });

    return suite;
}
