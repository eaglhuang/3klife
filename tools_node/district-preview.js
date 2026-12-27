#!/usr/bin/env node
/**
 * 排列資料 → 預覽圖（SVG，瀏覽器直接開）。
 * 用法：node tools_node/district-preview.js <排列資料.json> [輸出.svg] [spring|summer|autumn|winter] [winter|night|rain]
 * 積木清單固定讀 assets/resources/data/district/pieces.json；畫的順序與遊戲同一套 composeDistrict。
 */
'use strict';
const fs = require('fs');
const path = require('path');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'commonjs', target: 'es2019' } });
const { composeDistrict, districtAtlases } = require('../assets/scripts/ui/life/DistrictAssembly');
const { tintDistrict, districtWeather } = require('../assets/scripts/ui/life/DistrictMood');

const root = path.join(__dirname, '..');
const [, , input, output, season = 'summer', mood] = process.argv;
if (!input) { console.error('用法：node tools_node/district-preview.js <排列資料.json> [輸出.svg] [季節]'); process.exit(1); }
const layout = JSON.parse(fs.readFileSync(input, 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/district/pieces.json'), 'utf8')).pieces;
const H = layout.height;
// 店名：有同城的城市地圖就顯示中文名，沒有就顯示代號
const cityMap = path.join(root, 'assets/resources/data/life-city-map.luoyang.json');
const names = fs.existsSync(cityMap) ? new Map(JSON.parse(fs.readFileSync(cityMap, 'utf8')).spots.map((s) => [s.id, s.name])) : new Map();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function art(d) {
    if (!d.art) return null;
    const file = path.join(root, 'assets/resources', `${d.art}.png`);
    return fs.existsSync(file) ? `data:image/png;base64,${fs.readFileSync(file).toString('base64')}` : null;
}

/** 素色幾何塊（圖還沒到時用）：照積木的 parts 畫，parts 原點在左下 */
function shape(d, x, y, w, h, fill) {
    return d.parts.map(([kind, color, ...n]) => {
        const look = `fill="${color || fill}" stroke="#ffffff" stroke-width="2"`;
        if (kind === 'r') return `<rect x="${x + n[0] * w}" y="${y + (1 - n[1] - n[3]) * h}" width="${n[2] * w}" height="${n[3] * h}" ${look}/>`;
        if (kind === 'e') return `<ellipse cx="${x + n[0] * w}" cy="${y + (1 - n[1]) * h}" rx="${n[2] * w}" ry="${n[3] * h}" ${look}/>`;
        const points = [];
        for (let i = 0; i < n.length; i += 2) points.push(`${x + n[i] * w},${y + (1 - n[i + 1]) * h}`);
        return `<polygon points="${points.join(' ')}" ${look}/>`;
    }).join('');
}

/** 圖片積木的染色（遊戲裡是節點顏色相乘）：同一色只定義一次濾鏡 */
const filters = new Map();
function shade(tint) {
    if (!tint) return '';
    if (!filters.has(tint)) filters.set(tint, `t${filters.size}`);
    return ` filter="url(#${filters.get(tint)})"`;
}

const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${H}" viewBox="0 0 ${layout.width} ${H}">`];
const moods = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/district/moods.json'), 'utf8'));
if (mood && !moods[mood]) { console.error(`沒有這種天候：${mood}`); process.exit(1); }
const spec = mood ? moods[mood] : null;
let draws = composeDistrict(layout, catalog, (spec && spec.season) || season);
if (spec) draws = tintDistrict(draws, spec);
for (const d of draws) {
    if (d.kind === 'road') { out.push(`<line x1="${d.x}" y1="${H - d.y}" x2="${d.x + d.w}" y2="${H - d.y - d.h}" stroke="${d.tint || d.color}" stroke-width="${d.thick}" stroke-linecap="round"/>`); continue; }
    const y = H - d.y - d.h;
    if (d.kind === 'shadow') { out.push(`<ellipse cx="${d.x + d.w / 2}" cy="${H - d.y - d.h / 2}" rx="${d.w / 2}" ry="${d.h / 2}" fill="${d.color}" opacity="0.22"/>`); continue; }
    const img = art(d);
    const flip = d.flip ? ` transform="translate(${2 * d.x + d.w},0) scale(-1,1)"` : '';
    if (d.kind === 'ground' && !img) out.push(`<rect x="${d.x}" y="${y}" width="${d.w}" height="${d.h}" fill="${d.tint || d.color}"/>`);
    else if (img) out.push(`<image x="${d.x}" y="${y}" width="${d.w}" height="${d.h}" preserveAspectRatio="none" href="${img}"${flip}${shade(d.tint)}/>`);
    else out.push(`<g${flip}>${shape(d, d.x, y, d.w, d.h, d.tint || d.color)}</g>`);
}
// 天氣層蓋在積木上、店名下
for (const m of spec ? districtWeather(layout.width, H, draws, spec) : []) {
    const y = H - m.y - m.h;
    if (m.kind === 'streak') out.push(`<line x1="${m.x}" y1="${H - m.y}" x2="${m.x + m.w}" y2="${H - m.y - m.h}" stroke="${m.color}" stroke-width="${m.thick}" opacity="${m.alpha}"/>`);
    else out.push(`<ellipse cx="${m.x + m.w / 2}" cy="${y + m.h / 2}" rx="${m.w / 2}" ry="${m.h / 2}" fill="${m.color}" opacity="${m.alpha}"/>`);
}
for (const s of layout.spots) {
    out.push(`<text x="${s.label[0]}" y="${H - s.label[1]}" font-size="22" text-anchor="middle" fill="#14425a" stroke="#ffffff" stroke-width="5" paint-order="stroke">${esc(names.get(s.spot) || s.spot)}</text>`);
}
for (const [tint, id] of filters) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16) / 255);
    out.push(`<filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0"/></filter>`);
}
out.push('</svg>');
const target = output || input.replace(/\.json$/, '.svg');
fs.writeFileSync(target, out.join('\n'));
console.log(`${target}　圖集：${districtAtlases(layout, catalog).join(' + ')}　季節：${(spec && spec.season) || season}　天候：${mood || '無'}`);
