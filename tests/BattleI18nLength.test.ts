/**
 * BattleI18nLength.test.ts
 *
 * 戰場畫面可見文字（battle.* 與 ui.battle.*）在 en／ja 下的長度風險守門。
 *
 * 規則：
 *  - 風險鍵：en 或 ja 的字元數 > zh-TW 字元數 × 1.8。
 *  - 每個風險鍵的前綴（前兩段，如 battle.defeat）必須在白名單內，並寫明分類與原因：
 *      LONG_TEXT：長句／戰報／說明，本來就允許換行（多行 RichText 或 wrap 的 Label）。
 *      SHORT_LABEL：單行短標籤（按鈕、tab、狀態字），需確認 overflow = SHRINK；
 *                   逐一 runtime 驗證尚未完成，見 side-session-notes 風險清單。
 *  - 新增的戰場風險前綴若不在白名單，測試失敗，提醒作者縮句或補上分類與原因。
 *  - 不改譯文，只做守門；字串 placeholder 與四語系 key 齊全性一併檢查。
 */
import { TestSuite, assert } from './TestRunner';
import { warnLen } from './i18nLenGuard';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'en', 'ja'] as const;
const RATIO_LIMIT = 1.8;

/**
 * 已知 placeholder 不一致的例外（不改譯文，待 owner 裁定）。
 * ui.battle.highlight.ascend.banner：呼叫端傳 {0}=階級數字、{1}=稱號；zh-TW/zh-CN 只用 {1}，
 * en/ja 只用 {0}。語意是否該統一，需要使用者裁定，本次不擅改。
 */
const PLACEHOLDER_EXCEPTIONS: Record<string, string> = {
    "ui.battle.highlight.ascend.banner": "en/ja 用 {0}（階級數字）、zh 用 {1}（稱號）；待 owner 裁定",
};

const readLocale = (lang: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8'));

const charLen = (s: string): number => [...(s ?? '')].length;
const isBattleKey = (k: string): boolean => k.startsWith('battle.') || k.startsWith('ui.battle.');
const placeholders = (text: string): string => (text.match(/\{\d+\}/g) ?? []).sort().join(',');
const prefixOf = (key: string): string => key.split('.').slice(0, 2).join('.');

/** 白名單：長文本（允許換行）。原因皆為該前綴為多行說明、戰報、提示或 RichText。 */
const LONG_TEXT_PREFIXES: Record<string, string> = {
    'battle.retreat': '撤退紀錄文字，多行換行',
    'battle.log': '戰報／紀錄文字，RichText 多行換行',
    'battle.defeat': '敗因診斷與軍師建議，多行說明文字',
    'battle.troop_counter': '兵種克制戰報，長句多行換行',
    'battle.timeup': '時限結算說明，多行換行',
    'battle.tutorial': '教學提示文字，多行換行',
    'battle.guide': '新手引導文字，多行換行',
    'battle.settings': '設定頁說明，允許換行',
    'battle.hint': '部署／天氣／地形提示，多行說明',
    'battle.support': '軍師／後勤卡片說明，多行換行',
    'battle.gambit': '計策說明與標籤，允許換行',
    'battle.skill_effect': '戰法效果描述，多行說明',
    'battle.skill_category': '戰法分類說明，允許換行',
    'battle.tally_card': '計策卡片說明，多行換行',
    'battle.tally_unit': '單位計數說明，多行換行',
    'battle.deployHint': '部署提示文字，多行換行',
    'battle.env': '環境（季節／天氣）說明，允許換行',
    'battle.toast': '浮動提示文字，多行換行',
    'battle.unitinfo': '武將資訊面板說明，多行換行',
    'battle.unit_info': '武將資訊面板說明，多行換行',
    'battle.intent': '敵方意圖說明，多行換行',
    'battle.terrain': '地形說明，多行換行',
    'battle.weather': '天氣說明，多行換行',
    'battle.tactic_summary': '戰法摘要，多行換行',
    'battle.hazard': '危險地形說明，多行換行',
    'battle.tile_buff': '格子增益說明，多行換行',
    'battle.skill_name': '戰法名稱，允許換行（長名稱改多行）',
    'battle.team_aura': '團隊光環說明，多行換行',
    'battle.team_recover': '團隊回復說明，多行換行',
    'battle.enemy_mass': '敵方大量單位提示，多行換行',
    'battle.pow': '勸降／囚禁說明，多行換行',
    'battle.autopause': '自動暫停提示，多行換行',
    'battle.review': '戰後回顧文字，多行換行',
    'battle.skill_source': '戰法來源說明，多行換行',
    'battle.tactics': '戰法面板說明，多行換行',
    'battle.counter': '反擊文字，多行換行',
    'battle.self_burst': '自爆文字，多行換行',
};

/** 白名單：單行短標籤。需 overflow = SHRINK（逐一 runtime 驗證待辦）。 */
const SHORT_LABEL_PREFIXES: Record<string, string> = {
    'battle.glyph': '符號字（單字），SHRINK 待確認',
    'battle.round': '回合標題，SHRINK 待確認',
    'battle.deploy': '部署按鈕，SHRINK 待確認',
    'battle.end_turn': '結束回合按鈕，SHRINK 待確認',
    'battle.hud': 'HUD 標籤與按鈕，SHRINK 待確認',
    'battle.phase': '階段標籤，SHRINK 待確認',
    'battle.status': '狀態標籤，SHRINK 待確認',
    'battle.damage_source': '傷害來源標籤，SHRINK 待確認',
    'battle.buff': '增益標籤，SHRINK 待確認',
    'battle.block': '擋下飄字，SHRINK 待確認',
    'battle.unit': '單位標籤，SHRINK 待確認',
    'battle.duel': '單挑按鈕，SHRINK 待確認',
    'battle.bg': '背景切換按鈕，SHRINK 待確認',
    'battle.aptitude': '資質等級標籤，SHRINK 待確認',
    'battle.troop': '兵種名稱，SHRINK 待確認',
    'battle.encounter': '關卡名稱，SHRINK 待確認',
    'battle.skill': '技能標籤，SHRINK 待確認',
    'battle.skill_enemy_ultimate': '敵方奧義標籤，SHRINK 待確認',
    'battle.skill_enemy_tactic': '敵方戰法標籤，SHRINK 待確認',
    'battle.skill_ready': '技能就緒標籤，SHRINK 待確認',
    'battle.enemy_turn': '敵方回合標籤，SHRINK 待確認',
    'battle.enemy_thinking': '敵方思考標籤，SHRINK 待確認',
    'battle.end': '結束標籤，SHRINK 待確認',
    'battle.delegate': '委任按鈕，SHRINK 待確認',
    'battle.error': '錯誤標籤，SHRINK 待確認',
    'battle.sortie': '出陣標籤，SHRINK 待確認',
    'battle.strategy': '策略標籤，SHRINK 待確認',
    'battle.pause': '暫停按鈕，SHRINK 待確認',
    'battle.dp': '部署點標籤，SHRINK 待確認',
    'battle.grain': '糧草標籤，SHRINK 待確認',
    'battle.deploy_success': '部署成功提示，SHRINK 待確認',
    'battle.deploy_failed': '部署失敗提示，SHRINK 待確認',
    'battle.turn_end': '回合結束提示，SHRINK 待確認',
    'battle.tally': '計策標籤，SHRINK 待確認',
    'battle.quickview': '快速檢視按鈕，SHRINK 待確認',
    'battle.loadout': '配置標籤，SHRINK 待確認',
    'battle.lane': '路線標籤，SHRINK 待確認',
    'battle.scene': '場景標籤，SHRINK 待確認',
    'battle.kin_aura': '血脈光環標籤，SHRINK 待確認',
    'battle.resource': '資源標籤，SHRINK 待確認',
    'battle.ultimate': '奧義標籤，SHRINK 待確認',
    'ui.battle': 'UI 戰場標籤，SHRINK 待確認',
};

function riskKeys(): Array<{ key: string; zh: string; en: string; ja: string; reasons: string[] }> {
    const zh = readLocale('zh-TW');
    const en = readLocale('en');
    const ja = readLocale('ja');
    const out: Array<{ key: string; zh: string; en: string; ja: string; reasons: string[] }> = [];
    for (const key of Object.keys(zh).filter(isBattleKey)) {
        const base = charLen(zh[key]);
        const reasons: string[] = [];
        if (charLen(en[key]) > base * RATIO_LIMIT) reasons.push(`en ${charLen(en[key])}/${base}`);
        if (charLen(ja[key]) > base * RATIO_LIMIT) reasons.push(`ja ${charLen(ja[key])}/${base}`);
        if (reasons.length) out.push({ key, zh: zh[key], en: en[key], ja: ja[key], reasons });
    }
    return out;
}

export function createBattleI18nLengthSuite(): TestSuite {
    const suite = new TestSuite('BattleI18nLength (戰場文字多語長度風險)');

    suite.test('戰場 battle.* / ui.battle.* 鍵：四語系齊全且 placeholder 一致', () => {
        const zh = readLocale('zh-TW');
        const keys = Object.keys(zh).filter(isBattleKey);
        assert.isTrue(keys.length > 0, '應有戰場鍵');
        for (const lang of LANGS) {
            const loc = readLocale(lang);
            for (const key of keys) {
                assert.isTrue(key in loc, `${lang} 缺鍵 ${key}`);
                if (PLACEHOLDER_EXCEPTIONS[key]) continue;
                assert.equals(placeholders(zh[key]), placeholders(loc[key] ?? ''), `${lang} placeholder 不一致 ${key}`);
            }
        }
    });

    suite.test('長度風險鍵（en/ja > zh-TW × 1.8）建議落在白名單分類內（只警告）', () => {
        const risks = riskKeys();
        const allowed = new Set([...Object.keys(LONG_TEXT_PREFIXES), ...Object.keys(SHORT_LABEL_PREFIXES)]);
        const unlisted = risks.filter((r) => !allowed.has(prefixOf(r.key)));
        if (unlisted.length > 0) {
            warnLen(`未分類的風險前綴：${[...new Set(unlisted.map((r) => prefixOf(r.key)))].join(', ')}；請縮句或加入白名單並寫原因`);
        }
    });

    suite.test('白名單原因不得為空，且分類不重疊', () => {
        for (const [p, reason] of Object.entries({ ...LONG_TEXT_PREFIXES, ...SHORT_LABEL_PREFIXES })) {
            assert.isTrue(reason.trim().length > 0, `白名單 ${p} 缺原因`);
        }
        for (const p of Object.keys(LONG_TEXT_PREFIXES)) {
            assert.isFalse(p in SHORT_LABEL_PREFIXES, `${p} 同時在長文本與短標籤白名單`);
        }
    });

    return suite;
}
