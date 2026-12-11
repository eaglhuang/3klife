#!/usr/bin/env node
/**
 * zh-cn-traditional-check.js — 偵測 zh-CN 語系檔內殘留的繁體字（可重用）
 *
 * 用途：找出 zh-CN 字串中含「繁體專用字形」的條目，以及與 zh-TW 完全相同且含繁體字的條目（繁體照抄）。
 * 預設掃描：assets/resources/data/life-skill-lines/zh-CN/*.json（生活技能台詞，與同名 zh-TW 檔比對）。
 *
 * 用法：
 *   node tools_node/zh-cn-traditional-check.js            # 掃預設範圍，超過門檻 exit 1
 *   node tools_node/zh-cn-traditional-check.js --json     # 輸出 JSON（給腳本讀）
 *   node tools_node/zh-cn-traditional-check.js --threshold 0.01 <檔案或目錄> ...
 *
 * 判定：
 *   - 繁體專用字表 TRAD_ONLY 只收「簡體有不同字形」的字，避免把簡繁相同的字誤判。
 *   - 比例 = 含繁體字的 zh-CN 字串數 / 全部含中文的 zh-CN 字串數。
 *   - 不做自動轉換；殘留條目需人工或對照表（opencc 類）轉成簡體後再回填。
 *
 * 測試：tests/ZhCnLifeSkillTraditional.test.ts 會呼叫 scanZhCn() 並要求比例低於門檻。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_TARGETS = ['assets/resources/data/life-skill-lines/zh-CN'];
const DEFAULT_THRESHOLD = 0.01;

/** 繁體專用字形（簡體另有不同字） */
const TRAD_ONLY = [
    '們這個說會國對後時經還點與開關車學員響應處發實體當總態變來為書機場門體頭專業過畫話語麼裡長題銀將軍寶貝財錢買賣賞慶藝號攤鋪賬飛戲舊歲傳條錄釋寫聽幾氣簡聲隊陣離雙種線嗎罰辦嚴認臺幹聯項寬務劍讓鬥衛豐獲壓養幫亂讀邊鄉錯鍋錦鎮鐵陰際隨雜難靈顯驚龍劉趙備關張',
    '愛網紅綠華乾灣傷鳳鶴階獎餘歡歷寵滿圖測誌轉亞製禮醫嘗夠擔歸紀劃穩沒藥筆試價該應調結槍勁講腳樣馬東風燒採魚謎繩罷貨顏緊針輕塊',
    '鬆勢剛換鍾嶼譯鍊煉練險豬隻錘擇獨臥蝦鴨鴻鹽幣蘋蟲衝蠶贏覺體膚詳興蓋藍遞醜邁還貪鷹鮮黃齒齡',
].join('');
const TRAD_SET = new Set([...TRAD_ONLY]);
const CJK = /[一-鿿]/;

function collectJsonFiles(target) {
    const abs = path.isAbsolute(target) ? target : path.join(REPO_ROOT, target);
    if (!fs.existsSync(abs)) return [];
    if (fs.statSync(abs).isDirectory()) {
        return fs.readdirSync(abs)
            .filter((f) => f.endsWith('.json'))
            .sort()
            .map((f) => path.join(abs, f));
    }
    return abs.endsWith('.json') ? [abs] : [];
}

function walkStrings(node, visit, key) {
    if (typeof node === 'string') {
        visit(node, key);
        return;
    }
    if (node && typeof node === 'object') {
        for (const k of Object.keys(node)) {
            walkStrings(node[k], visit, key ? `${key}.${k}` : k);
        }
    }
}

function hasTrad(text) {
    for (const ch of text) {
        if (TRAD_SET.has(ch)) return true;
    }
    return false;
}

/**
 * 掃描 zh-CN 檔案（目錄或檔案路徑，相對於 repo 根）。
 * zh-TW 同名檔存在時，另計「與 zh-TW 相同且含繁體字」的條目。
 */
function scanZhCn(targets = DEFAULT_TARGETS, threshold = DEFAULT_THRESHOLD) {
    let cjkStrings = 0;
    let tradStrings = 0;
    let identicalTrad = 0;
    const files = [];
    const samples = [];

    for (const target of targets) {
        for (const file of collectJsonFiles(target)) {
            const twFile = file.replace(/zh-CN/g, 'zh-TW');
            const cn = JSON.parse(fs.readFileSync(file, 'utf8'));
            const tw = fs.existsSync(twFile) ? JSON.parse(fs.readFileSync(twFile, 'utf8')) : null;
            let fileTrad = 0;
            // 以 zh-CN 為主；key 對齊 zh-TW 同路徑
            const twIndex = new Map();
            if (tw) walkStrings(tw, (v, k) => twIndex.set(k, v));
            walkStrings(cn, (value, key) => {
                if (!CJK.test(value)) return;
                cjkStrings++;
                if (hasTrad(value)) {
                    tradStrings++;
                    fileTrad++;
                    if (samples.length < 20) samples.push(`${path.relative(REPO_ROOT, file)} ${key}: ${value}`);
                    if (twIndex.get(key) === value) identicalTrad++;
                }
            }, '');
            files.push({ file: path.relative(REPO_ROOT, file).replace(/\\/g, '/'), tradStrings: fileTrad });
        }
    }

    const ratio = cjkStrings === 0 ? 0 : tradStrings / cjkStrings;
    return {
        threshold,
        cjkStrings,
        tradStrings,
        identicalTrad,
        ratio,
        pass: ratio < threshold,
        files,
        samples,
    };
}

module.exports = { scanZhCn, TRAD_ONLY, DEFAULT_TARGETS, DEFAULT_THRESHOLD, hasTrad };

if (require.main === module) {
    const args = process.argv.slice(2);
    const asJson = args.includes('--json');
    const tIdx = args.indexOf('--threshold');
    const threshold = tIdx >= 0 ? Number(args[tIdx + 1]) : DEFAULT_THRESHOLD;
    const targets = args.filter((a, i) => !a.startsWith('--') && (tIdx < 0 || i !== tIdx + 1));
    const result = scanZhCn(targets.length ? targets : DEFAULT_TARGETS, threshold);
    if (asJson) {
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else {
        process.stdout.write(
            `zh-CN 含繁體字字串：${result.tradStrings} / ${result.cjkStrings}` +
            `（${(result.ratio * 100).toFixed(2)}%，門檻 ${(threshold * 100).toFixed(2)}%）\n` +
            `與 zh-TW 相同且含繁體字：${result.identicalTrad}\n`,
        );
        for (const s of result.samples) process.stdout.write(`  ${s}\n`);
        process.stdout.write(result.pass ? 'PASS\n' : 'FAIL\n');
    }
    process.exit(result.pass ? 0 : 1);
}
