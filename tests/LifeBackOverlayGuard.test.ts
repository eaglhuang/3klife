/**
 * LifeBackOverlayGuard — 大街右上返回鈕：掛在 LifeProtoScene 上的浮層都要登記到
 * anyOverlayOpen／backFlowBusy（或有 pageClosers 關閉函式），漏登就紅。漏登的後果是返回會直接離開大街。
 * 掃的是原始碼：節點名字面值、具名常數（*_PAGE／*_PANEL）、new UxPage／newUiNode 掛在 this.node 上的名字、
 * 可空的浮層欄位（| null）、以及幾個不以名字存在的浮層（節慶小遊戲、轉盤、名片、劇情、確認框）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');
const SCENE = 'assets/scripts/ui/life/cocos/LifeProtoScene.ts';

/** 掃到名字、但不是浮層（或已由別處最先處理）：名字 → 理由 */
const NOT_OVERLAY: Record<string, string> = {
    LifeStats: '右上角生活數值列（HUD），不是浮層',
    LifeSpotList: 'closeSpotList 由 closeTopPage 最先關，不靠 anyOverlayOpen',
    RosterRailHost: '店內名冊條（只在店內出現，不是浮層）',
};

/** anyOverlayOpen 清單裡沒有關閉函式的節點（以節點名值為鍵）：必須有理由 */
const NAMED_NO_CLOSER: Record<string, string> = {
    LifeShopGame: '小遊戲進行中關掉會丟這局（不結算、不退），返回不動；要玩家按面板自己的離開鈕',
    LifeEncounter: '偶遇結果非同步結算，中途關掉會漏顯示結果；返回不動',
};

/** 關閉函式不是 pageClosers 字面鍵登記、改由別處處理：節點名值 → 必須出現的標記（檔案, 字樣） */
const DYNAMIC_CLOSER: Record<string, [string, string]> = {
    LifeShopPanel: [SCENE, 'this.pageClosers[name] ='],
    HOWTO_CARD_NODE: [SCENE, 'closeOpenHowToCards(this.node)'],
};

/** 掃到的名字 → 以哪個標記登記（名字本身不出現、但由欄位／旗標擋住） */
const NAME_ALIAS: Record<string, string> = {
    WeddingGuest: 'this.weddingGuest',
    WorkMiniGame: '!!this.workActing',
};

/** 可空欄位但不是浮層（按鈕、圖層、版面資料） */
const EXEMPT_FIELDS: Record<string, string> = {
    btnMarketBoard: '按鈕控制項，不是浮層',
    venueFigures: '店內人物圖層，不是浮層',
    venueCardAt: '店內名片版面資料，不是浮層',
};

/** 不以名字登記的浮層：標記字樣 → 必須出現在哪個函式裡 */
const FIELD_MARKS: Array<[string, string]> = [
    ['this.festivalGame.busy', 'backFlowBusy'],
    ['!!this.ring ', 'backFlowBusy'],
    ['!!this.ringAct', 'backFlowBusy'],
    ['!!this.ringReply?.isValid', 'backFlowBusy'],
    ['!!this.workActing', 'backFlowBusy'],
    ['this.venueCard?.cardShown', 'backFlowBusy'],
    ['!!this.storyZoom', 'backFlowBusy'],
    ['this.story?.isPerforming()', 'backFlowBusy'],
    ['this.slotSkipConfirmOpen()', 'backFlowBusy'],
    ["'UiPopup:'", 'backFlowBusy'],
    ['!!this.marketBoard', 'anyOverlayOpen'],
    ['!!this.streetGift', 'anyOverlayOpen'],
    ['!!this.workReward', 'anyOverlayOpen'],
    ['!!this.marriagePage', 'anyOverlayOpen'],
    ['!!this.weddingGuest', 'anyOverlayOpen'],
    ['this.streetEncounter?.busy', 'anyOverlayOpen'],
    ['this.mindPanelOpen()', 'backOverlayOpen'],
    ['this.social?.isPanelOpen()', 'anyOverlayOpen'],
];

/** 可空欄位名 → 它在登記處的代稱（沒有就用欄位名本身找） */
const FIELD_ALIAS: Record<string, string> = {
    letters: 'LIFE_LETTERS_PAGE',
    cookingPanel: "'CookingShopPanel'",
    mindPanel: 'mindPanelOpen',
    figurePage: "'FigureStory'",
    ringTalk: '!!this.ring ',
};

/** 欄位名看起來像浮層的字眼 */
const OVERLAY_FIELD_RE = /game|panel|page|card|gift|reward|encounter|story|ring|market|letters|marriage|guest|mind|venue|popup|board/i;

/** 取出函式本體（signature 須以 { 結尾；用大括號配對） */
function bodyOf(src: string, sig: string): string {
    const at = src.indexOf(sig);
    if (at < 0) return '';
    let depth = 1;
    for (let i = at + sig.length; i < src.length; i++) {
        const c = src.charAt(i);
        if (c === '{') depth++;
        else if (c === '}') {
            depth--;
            if (depth === 0) return src.slice(at + sig.length, i);
        }
    }
    return '';
}

function collect(src: string, re: RegExp): string[] {
    const out: string[] = [];
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(src)) !== null) out.push(m[1].trim());
    return out;
}

export function createLifeBackOverlayGuardSuite(): TestSuite {
    const suite = new TestSuite('LifeBackOverlayGuard（大街返回鈕不漏登浮層）');

    suite.test('掛在場景上的浮層都登記到 anyOverlayOpen／backFlowBusy（或有 pageClosers 關閉函式）', () => {
        const src = fs.readFileSync(path.join(ROOT, SCENE), 'utf8');
        const anyBody = bodyOf(src, 'private anyOverlayOpen(): boolean {');
        const flowBody = bodyOf(src, 'private backFlowBusy(): boolean {');
        assert.isTrue(anyBody.length > 0, '找不到 anyOverlayOpen');
        assert.isTrue(flowBody.length > 0, '找不到 backFlowBusy');
        const reg = anyBody + '\n' + bodyOf(src, 'private backOverlayOpen(): boolean {') + '\n' + flowBody;

        const consts: Record<string, string> = {};
        const constRe = /^const (\w+) = '([^']+)';/gm;
        let cm: RegExpExecArray | null;
        while ((cm = constRe.exec(src)) !== null) consts[cm[1]] = cm[2];

        const closerKeys = collect(src, /pageClosers\[\s*([^\]]+?)\s*\]\s*=/g);
        const raw: string[] = collect(src, /newUiNode\(\s*([^,()]+?)\s*,\s*this\.node\s*\)/g)
            .concat(collect(src, /new UxPage\(\s*this\.node,\s*([^,()]+?)\s*,/g))
            .concat(collect(src, /openInfoPanel\(\s*([^,()]+?)\s*,/g))
            .concat(collect(src, /openListingBoardNode\(\s*this\.node,\s*([^,()]+?)\s*,/g))
            .concat(collect(src, /this\.node\.getChildByName\(\s*([^,()]+?)\s*\)/g))
            .concat(closerKeys)
            .concat(collect(src, /\b([A-Z][A-Z0-9_]*_(?:PAGE|PANEL))\b/g));

        const missing: string[] = [];
        const seen: string[] = [];
        let scanned = 0;
        for (const t of raw) {
            const lit = /^'([^']+)'$/.exec(t);
            const ident = /^[A-Z][A-Z0-9_]*$/.test(t);
            if (!lit && !ident) continue; // 動態名（變數）不掃
            const value = lit ? lit[1] : (consts[t] ?? null);
            const key = value ?? t;
            if (seen.indexOf(key) >= 0) continue;
            seen.push(key);
            if (NOT_OVERLAY[key] || (value && NOT_OVERLAY[value])) continue;
            scanned++;
            const alias = NAME_ALIAS[key];
            const inReg = reg.indexOf(t) >= 0 || (value !== null && reg.indexOf(`'${value}'`) >= 0) || (alias !== undefined && reg.indexOf(alias) >= 0);
            const inCloser = closerKeys.some((k) => k === t || (value !== null && (k === value || k === `'${value}'`)));
            if (!inReg && !inCloser) missing.push(key);
        }
        assert.isTrue(scanned >= 12, `掃到的浮層太少（${scanned}），掃描規則可能壞了`);
        assert.isTrue(missing.length === 0, '漏登浮層: ' + missing.join(', '));
    });

    suite.test('可空浮層欄位（| null）與不以名字存在的浮層都有登記', () => {
        const src = fs.readFileSync(path.join(ROOT, SCENE), 'utf8');
        const anyBody = bodyOf(src, 'private anyOverlayOpen(): boolean {');
        const flowBody = bodyOf(src, 'private backFlowBusy(): boolean {');
        const reg = anyBody + '\n' + bodyOf(src, 'private backOverlayOpen(): boolean {') + '\n' + flowBody;
        const missing: string[] = [];

        for (const [mark, fn] of FIELD_MARKS) {
            const body = fn === 'backFlowBusy' ? flowBody : fn === 'backOverlayOpen' ? bodyOf(src, 'private backOverlayOpen(): boolean {') : anyBody;
            if (body.indexOf(mark) < 0) missing.push(`${mark}（應在 ${fn}）`);
        }

        const fieldRe = /private (?:readonly )?(\w+)\??:[^;=\n]*\|\s*null/g;
        for (const f of collect(src, fieldRe)) {
            if (!OVERLAY_FIELD_RE.test(f) || EXEMPT_FIELDS[f] !== undefined) continue;
            const alias = FIELD_ALIAS[f] ?? f;
            if (reg.indexOf(alias) < 0) missing.push(`欄位 ${f}`);
        }
        assert.isTrue(missing.length === 0, '漏登欄位: ' + missing.join(' / '));
    });

    suite.test('返回鈕先關最上層頁面，且只有兩個登記處都沒擋才離開大街', () => {
        const src = fs.readFileSync(path.join(ROOT, SCENE), 'utf8');
        const onBack = bodyOf(src, 'private onStreetTopBack(): void {');
        assert.contains(onBack, 'this.closeTopPage()', '返回鈕要先 closeTopPage');
        assert.contains(onBack, 'this.backOverlayOpen() || this.backFlowBusy()', '返回鈕離開大街前要同時看 backOverlayOpen 與 backFlowBusy');
        assert.contains(onBack, 'this.onExit()', '沒有擋住時才離開');
    });

    suite.test('anyOverlayOpen 清單每一項都有關閉函式（pageClosers）或具名豁免（附原因）', () => {
        const src = fs.readFileSync(path.join(ROOT, SCENE), 'utf8');
        const anyBody = bodyOf(src, 'private anyOverlayOpen(): boolean {');
        const m = /const panels = \[([\s\S]*?)\];/.exec(anyBody);
        assert.isTrue(m !== null, '找不到 panels 清單');
        const consts: Record<string, string> = {};
        const constRe = /^const (\w+) = '([^']+)';/gm;
        let cm: RegExpExecArray | null;
        while ((cm = constRe.exec(src)) !== null) consts[cm[1]] = cm[2];
        const closerKeys = collect(src, /pageClosers\[\s*([^\]]+?)\s*\]\s*=/g);
        const toks = (m as RegExpExecArray)[1].split(',').map((x) => x.trim()).filter((x) => x.length > 0);
        const missing: string[] = [];
        for (const t of toks) {
            const lit = /^'([^']+)'$/.exec(t);
            const value = lit ? lit[1] : (consts[t] ?? null);
            const key = value ?? t;
            if (NAMED_NO_CLOSER[key] !== undefined) {
                assert.isTrue(NAMED_NO_CLOSER[key].length > 0, `${key} 豁免缺理由`);
                continue;
            }
            if (DYNAMIC_CLOSER[key] !== undefined) {
                const [file, mark] = DYNAMIC_CLOSER[key];
                const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
                assert.isTrue(text.indexOf(mark) >= 0, `${key} 的關閉標記 ${mark} 不見了`);
                continue;
            }
            const has = closerKeys.some((k) => k === t || (value !== null && (k === value || k === `'${value}'`)));
            if (!has) missing.push(key);
        }
        assert.isTrue(missing.length === 0, '清單裡沒關閉函式也沒豁免: ' + missing.join(', '));
    });

    suite.test('暫停清單（anyOverlayOpen）與 r52 相同：節點名逐一比對（r52 名單寫死在此）', () => {
        const R52_PAUSE_NODES = ['LifeCityPeople', 'LifeFindPage', 'LifeWorkSendPage', 'LifeProfilePage', 'LifeWorksPanel', 'LifeCityMapPanel', 'LifeSkillPractice', 'LifeLettersPage', 'ShopRoster', 'LifeShopPanel', 'LifeShopGame', 'GroceryShopPanel', 'CookingShopPanel', 'FigureStory', 'LifeWeekStory', 'LifeHorseEvent', 'LifeStable', 'LifeMarketSell', 'LifeListingBoard', 'LifeEncounter', 'LifeTea'];
        const src = fs.readFileSync(path.join(ROOT, SCENE), 'utf8');
        const anyBody = bodyOf(src, 'private anyOverlayOpen(): boolean {');
        const m = /const panels = \[([\s\S]*?)\];/.exec(anyBody);
        assert.isTrue(m !== null, '找不到 panels 清單');
        const consts: Record<string, string> = { LIFE_PROFILE_PAGE: 'LifeProfilePage', LIFE_WEEK_PAGE: 'LifeWeekStory' };
        const constRe = /^const (\w+) = '([^']+)';/gm;
        let cm: RegExpExecArray | null;
        while ((cm = constRe.exec(src)) !== null) consts[cm[1]] = cm[2];
        const got = (m as RegExpExecArray)[1].split(',').map((x) => x.trim()).filter((x) => x.length > 0).map((t) => {
            const lit = /^'([^']+)'$/.exec(t);
            return lit ? lit[1] : (consts[t] ?? t);
        });
        assert.isTrue(JSON.stringify(got) === JSON.stringify(R52_PAUSE_NODES), '暫停清單與 r52 不同: ' + got.join(', '));
    });

    suite.test('返回專用清單（backOverlayOpen）＝暫停清單＋4 項', () => {
        const src = fs.readFileSync(path.join(ROOT, SCENE), 'utf8');
        const backBody = bodyOf(src, 'private backOverlayOpen(): boolean {');
        assert.isTrue(backBody.length > 0, '找不到 backOverlayOpen');
        assert.contains(backBody, 'this.anyOverlayOpen()', '返回清單要包含暫停清單');
        assert.contains(backBody, 'this.mindPanelOpen()', '返回清單要含心境面板');
        for (const n of ['ShopEntry', 'LifeStreetEventPanel', 'HOWTO_CARD_NODE']) {
            assert.contains(backBody, n, `返回清單缺 ${n}`);
        }
    });

    return suite;
}
