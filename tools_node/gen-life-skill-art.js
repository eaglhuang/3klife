#!/usr/bin/env node
/**
 * gen-life-skill-art.js — 從 life-skill-catalog.json 產生生活技能插圖總表
 *
 * 輸出：assets/resources/data/life-skill-art.json
 *   { schema, dir, skills: [{ skillId, category, path, hasArt }] }
 * - path：resources 內路徑（不含副檔名），規則 textures/life-skill-art/<skillId>
 * - hasArt：assets/resources/textures/life-skill-art/<skillId>.png 是否存在
 *
 * 用法：node tools_node/gen-life-skill-art.js          （重新產生）
 *       node tools_node/gen-life-skill-art.js --check  （與現有檔不同時 exit 1）
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'assets', 'resources');
const CATALOG = path.join(RES, 'data', 'life-skill-catalog.json');
const OUT = path.join(RES, 'data', 'life-skill-art.json');
const ART_DIR = 'textures/life-skill-art';

function build() {
    const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
    const skills = catalog.skills.map((s) => ({
        skillId: s.id,
        category: s.category,
        path: `${ART_DIR}/${s.id}`,
        hasArt: fs.existsSync(path.join(RES, ART_DIR.split('/').join(path.sep), `${s.id}.png`)),
    }));
    return { schema: 'life-skill-art.v1', dir: ART_DIR, skills };
}

function main() {
    const text = JSON.stringify(build(), null, 2) + '\n';
    if (process.argv.includes('--check')) {
        const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
        if (current !== text) {
            console.error('life-skill-art.json 與 catalog／圖檔不同步，請執行 node tools_node/gen-life-skill-art.js');
            process.exit(1);
        }
        console.log('life-skill-art.json 已同步');
        return;
    }
    fs.writeFileSync(OUT, text, 'utf8');
    console.log(`已寫入 ${OUT}`);
}

main();
