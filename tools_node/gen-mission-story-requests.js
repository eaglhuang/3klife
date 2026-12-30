#!/usr/bin/env node
/**
 * gen-mission-story-requests.js — 任務結果敘事句的翻譯申請檔（PROG-2-12393）
 *
 * 敘事原文只寫在任務定義 JSON 的 narrative；鍵是 mission.story.<原文雜湊>，同一句在多件任務共用一把鍵
 * （與 MissionTextKeys.ts 的 missionTextKey.story 一致，單測會比對）。
 * 每批 100 句寫成 i18n-requests/PROG-2-12393-story-<n>.json，畫面缺譯時顯示中文。
 * 用法：node tools_node/gen-mission-story-requests.js [--check]   --check 只檢查有沒有漏申請
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'assets/resources/data');
const OUT = path.join(ROOT, 'i18n-requests');
const BATCH = 100;
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function textHash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
}

/** 鍵 → { zh, title }；title 是第一件用到這句的任務名，給譯者看前後文 */
function collectStories() {
    const out = new Map();
    for (const entry of read(path.join(DATA, 'mission-index.json')).defs) {
        const def = read(path.join(DATA, entry.path));
        const walk = (node) => {
            if (!node || typeof node !== 'object') return;
            if (typeof node.narrative === 'string' && node.narrative) {
                const key = `mission.story.${textHash(node.narrative)}`;
                const old = out.get(key);
                if (old && old.zh !== node.narrative) throw new Error(`鍵雜湊衝突：${key}`);
                if (!old) out.set(key, { zh: node.narrative, title: def.text.title });
            }
            Object.values(node).forEach(walk);
        };
        walk(def);
    }
    return out;
}

function main() {
    const stories = [...collectStories()];
    const files = fs.readdirSync(OUT).filter((f) => /^PROG-2-12393-story-\d+\.json$/.test(f));
    const asked = new Set(files.flatMap((f) => read(path.join(OUT, f)).requests.map((r) => r.key)));
    const missing = stories.filter(([key]) => !asked.has(key));
    if (process.argv.includes('--check')) {
        console.log(`[mission-story] ${stories.length} 句，未申請 ${missing.length} 句`);
        process.exit(missing.length ? 1 : 0);
    }
    let n = files.length;
    for (let i = 0; i < missing.length; i += BATCH) {
        const requests = missing.slice(i, i + BATCH).map(([key, s]) => ({
            key, zhTW: s.zh, screen: 'missionResult', maxWidth: 60, note: `任務「${s.title}」的結果敘事，你＝玩家`,
        }));
        fs.writeFileSync(path.join(OUT, `PROG-2-12393-story-${++n}.json`), `${JSON.stringify({ task: 'PROG-2-12393', requests }, null, 2)}\n`, 'utf8');
    }
    console.log(`[mission-story] 新增申請 ${missing.length} 句`);
}

main();
