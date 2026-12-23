/**
 * LifeProtoEntryWiring.test.ts — 大廳「生活」入口接線檢查（PROG-2-10472）
 *
 * 只做結構層級檢查（不載入 Cocos 節點）：
 * - 大廳 LobbyScene 會呼叫 LifeProtoEntry.install
 * - 入口鈕不再受 ?lifeProto 旗標閘控，文字走 life.entry.enter
 * - 點擊入口會進 LifeProtoScene；返回大廳會銷毀疊層
 * - life.entry.enter 在四語系都有非空譯文
 */
import { assert, TestSuite } from './TestRunner';

import { readLobbySceneSources } from './helpers/readLobbySceneSources';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const ENTRY_SRC = 'assets/scripts/ui/life/cocos/LifeProtoEntry.ts';
const SCENE_SRC = 'assets/scripts/ui/life/cocos/LifeProtoScene.ts';
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function read(file: string): string {
    return fs.readFileSync(file, 'utf8');
}

export function createLifeProtoEntryWiringSuite(): TestSuite {
    const suite = new TestSuite('LifeProtoEntryWiring (大廳生活入口接線 PROG-2-10472)');

    suite.test('大廳 LobbyScene 會安裝生活入口', () => {
        assert.isTrue(readLobbySceneSources().includes('LifeProtoEntry.install(this.node)'), 'LobbyScene 未呼叫 LifeProtoEntry.install');
    });

    suite.test('入口鈕不再受 ?lifeProto 旗標閘控（旗標只控制自動打開）', () => {
        const src = read(ENTRY_SRC);
        assert.isFalse(src.includes('if (!flag || canvas.getChildByName(ENTRY_NODE))'), '入口仍被旗標閘控');
        assert.isTrue(src.includes('if (canvas.getChildByName(ENTRY_NODE)) return;'), 'install 缺少防重複放置判斷');
        assert.isTrue(src.includes("if (flag === 'open') LifeProtoEntry.open(canvas);"), '?lifeProto=open 自動打開功能被移除');
    });

    suite.test('入口文字使用 life.entry.enter，點擊經 onEntryTap 導向 LifeProtoEntry.open', () => {
        const src = read(ENTRY_SRC);
        assert.isTrue(src.includes("label.string = t('life.entry.enter');"), '入口文字未走 life.entry.enter');
        // #3302 起點擊先過 onEntryTap（大街未開放時給提示），開放時才呼叫 open
        assert.isTrue(src.includes('btn.on(Node.EventType.TOUCH_END, () => LifeProtoEntry.onEntryTap(canvas));'), '點擊未導向 onEntryTap');
        const tapBody = src.slice(src.indexOf('public static onEntryTap('), src.indexOf('public static open('));
        assert.isTrue(tapBody.includes('LifeProtoEntry.open(canvas);'), 'onEntryTap 開放時未導向生活場景');
    });

    suite.test('入口鈕由常駐守護元件維持在大廳層之上（不被後建立的大廳層蓋住）', () => {
        const src = read(ENTRY_SRC);
        assert.isTrue(src.includes('class LifeProtoEntryKeeper extends Component'), '缺少層級守護元件');
        assert.isTrue(src.includes("canvas.addComponent(LifeProtoEntryKeeper)"), '守護元件未掛在大廳 Canvas 上');
        assert.isTrue(src.includes("getSiblingIndex() + 1"), '入口鈕未跟隨大廳層級排序');
        assert.isTrue(src.includes("this.node.getChildByName(LAYER_NODE)"), '生活層開啟時未收起入口鈕');
    });

    suite.test('生活層（非市井大街）有返回大廳鈕，文字走 life.entry.back', () => {
        const src = read(SCENE_SRC);
        assert.isTrue(src.includes("'LifeBackToLobby'"), '生活層缺少返回大廳鈕');
        assert.isTrue(src.includes("this.t('life.entry.back')"), '返回鈕文字未走 i18n');
        assert.isTrue(src.includes('if (!this.opts.visit) this.buildLobbyBack();'), '返回鈕未在生活層建置時建立');
        for (const locale of LOCALES) {
            const data = JSON.parse(read(`assets/resources/i18n/${locale}.json`)) as Record<string, string>;
            assert.isTrue(typeof data['life.entry.back'] === 'string' && data['life.entry.back'].trim().length > 0, `${locale} 缺 life.entry.back`);
        }
    });

    suite.test('生活場景返回大廳會銷毀疊層', () => {
        assert.isTrue(read(SCENE_SRC).includes('onBackToLobby: () => this.onExit()'), '返回鍵未接到 onExit');
        assert.isTrue(read(ENTRY_SRC).includes('() => { if (layer.isValid) layer.destroy(); }'), '離開時未銷毀疊層');
    });

    suite.test('life.entry.enter 四語系皆有非空譯文', () => {
        for (const locale of LOCALES) {
            const data = JSON.parse(read(`assets/resources/i18n/${locale}.json`)) as Record<string, string>;
            assert.isTrue(typeof data['life.entry.enter'] === 'string' && data['life.entry.enter'].trim().length > 0, `${locale} 缺 life.entry.enter`);
        }
    });

    suite.test('市井大街建築可點：本體與屋頂都接 onBuildingTap（PROG-2-10727）', () => {
        const src = read(SCENE_SRC);
        assert.isTrue(src.includes('body.on(Node.EventType.TOUCH_END, () => this.onBuildingTap(id));'), '建築本體未接點擊');
        assert.isTrue(src.includes('roof.on(Node.EventType.TOUCH_END, () => this.onBuildingTap(id));'), '屋頂未接點擊');
        assert.isTrue(src.includes('if (hasArt) {'), '無店面小玩法且有美術的店應直接進場景');
    });

    suite.test('店面小玩法判斷必須先於「有美術直接進場景」（PROG-2-10815：六家有美術的店也要走得到小玩法）', () => {
        const src = read(SCENE_SRC);
        const gameIdx = src.indexOf('const game = shopGameOf(venueId);');
        const artIdx = src.indexOf('if (hasArt) {');
        assert.isTrue(gameIdx > 0 && artIdx > 0, '缺少店面小玩法或有美術分支');
        assert.isTrue(gameIdx < artIdx, '有美術分支不可先於店面小玩法判斷');
        assert.isTrue(src.includes("this.t('life.shop_game.enter')"), '有美術的小玩法店應提供「進店看看」');
    });

    suite.test('出去逛逛入口：安裝時大廳殿未掛好也要被叫醒（Canvas 排程輪詢，PROG-2-10815）', () => {
        const src = read('assets/scripts/ui/life/cocos/LifeStreetEntry.ts');
        assert.isTrue(src.includes('director.getScheduler().schedule(tickEntryKeeper, canvas, POLL_SEC);'), '缺 Canvas 排程輪詢');
        assert.isTrue(src.includes('startEntryKeeper(canvas);'), 'install 未啟動 Canvas 輪詢');
        assert.isTrue(src.includes('?.refresh();'), '輪詢未呼叫入口鈕 refresh');
        assert.isFalse(src.includes('LifeStreetEntryKeeper'), '不可再宣告第二個 Component（Cocos 3615）');
    });

    suite.test('街上店家資料：shopLines 只能指向街上場景，且 i18n key 四語系皆有譯文（PROG-2-10727）', () => {
        const street = JSON.parse(read('assets/resources/data/life-proto-street.json')) as { venues: string[]; shopLines: Record<string, string>; shopDefaultLine: string };
        for (const venue of Object.keys(street.shopLines)) {
            assert.isTrue(street.venues.includes(venue), `shopLines 的 ${venue} 不在街上 venues`);
        }
        const keys = [...Object.values(street.shopLines), street.shopDefaultLine, 'life.street_shop.closed', 'life.street_shop.close', 'life.practice.noPerson.next', 'life.practice.backToStreet', 'life.practice.ok'];
        for (const locale of LOCALES) {
            const data = JSON.parse(read(`assets/resources/i18n/${locale}.json`)) as Record<string, string>;
            for (const k of keys) assert.isTrue(typeof data[k] === 'string' && data[k].trim().length > 0, `${locale} 缺 ${k}`);
        }
    });

    suite.test('練習熱區沒人時不擋玩家：名冊可用武將代練、再不行由主角補位，並在提示條說明是誰（PROG-2-12355）', () => {
        const src = read(SCENE_SRC);
        const m = /private onPracticeSpot\(spot: PracticeSpot\): void \{[\s\S]*?\r?\n    \}\r?\n/.exec(src);
        assert.isTrue(!!m, '找不到 onPracticeSpot');
        assert.isFalse(src.includes('showNoPersonPanel'), '「沒有人」面板應已移除');
        assert.isTrue(m![0].includes('this.pickStandInGeneral()'), '場景沒人時未挑名冊武將代練');
        assert.isTrue(m![0].includes('PROTAGONIST_PRACTICE_ID'), '名冊也空時未由主角補位');
        assert.isTrue(m![0].includes("this.t('life.practice.standIn'") && m![0].includes("this.t('life.practice.soloHint')"), '提示條缺代練／主角說明');
        assert.isTrue(/LifeSkillPracticePanel\.open\(/.test(m![0]), '沒人時也要真的開技能面板');
        // 代練人選：跳過已死與被占用（出征、學府、傳承等）的武將
        const p = /private pickStandInGeneral\(\)[\s\S]*?\r?\n    \}\r?\n/.exec(src);
        assert.isTrue(!!p && p[0].includes("status !== 'dead'") && p[0].includes('occupiedGeneralIds()'), '代練人選未跳過已死或被占用者');
    });

    suite.test('無參數網址（沒有 ?lifeProto）時不放「生活」鈕：install 在旗標為 null 時直接 return，放鈕在其後（開發路徑，正式入口是「出去逛逛」）', () => {
        const src = read(ENTRY_SRC);
        const install = src.slice(src.indexOf('public static install('), src.indexOf('/** 市井大街 Q 頭生活雛形'));
        const gate = install.indexOf('if (flag === null) return;');
        const place = install.indexOf('makeBox(canvas, ENTRY_NODE');
        assert.isTrue(gate > 0, 'install 缺少無旗標即 return 的閘');
        assert.isTrue(place > gate, '放鈕程式必須在旗標閘之後');
    });

    suite.test('命中順序：天空觸控層先建、建築本體後建（後建者在上層先命中）；名稱／雪／光層不接觸控', () => {
        const src = read(SCENE_SRC);
        const sky = src.indexOf("makeBox(this.worldNode, 'Sky'");
        const body = src.indexOf('makeBox(this.worldNode, `Body_${id}`');
        assert.isTrue(sky > 0 && body > sky, '建築本體必須建在天空觸控層之上（後建）');
        for (const layer of ['nameLayer', 'snowLayer', 'glowLayer']) {
            assert.isFalse(src.includes(`${layer}.on(`), `${layer} 不應攔截觸控`);
        }
    });

    return suite;
}
