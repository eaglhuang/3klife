#!/usr/bin/env node
/**
 * 排列資料 → 預覽圖（SVG，瀏覽器直接開）。
 * 用法：node tools_node/district-preview.js <排列資料.json> [輸出.svg] [spring|summer|autumn|winter]
 * 積木清單固定讀 assets/resources/data/district/pieces.json；畫的順序與遊戲同一套 composeDistrict。
 */
'use strict';
const fs = require('fs');
const path = require('path');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'commonjs', target: 'es2019' } });
const { composeDistrict, districtAtlases } = require('../assets/scripts/ui/life/DistrictAssembly');

const root = path.join(__dirname, '..');
const [, , input, output, season = 'summer'] = process.argv;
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

/** 素色幾何塊（圖還沒到時用）：框內座標，左上原點 */
function shape(d, x, y, w, h, fill) {
    const poly = (pts, c) => `<polygon points="${pts.map(([a, b]) => `${x + a * w},${y + b * h}`).join(' ')}" fill="${c}" stroke="#ffffff" stroke-width="2"/>`;
    const rect = (a, b, c, e, color) => `<rect x="${x + a * w}" y="${y + b * h}" width="${c * w}" height="${e * h}" rx="4" fill="${color}" stroke="#ffffff" stroke-width="2"/>`;
    if (d.shape === 'fence') return rect(0, 0.45, 1, 0.16, fill) + [0.04, 0.27, 0.5, 0.73, 0.9].map((a) => rect(a, 0.15, 0.07, 0.85, fill)).join('');
    if (d.shape === 'laundry') return rect(0, 0, 0.05, 1, '#9a7a58') + rect(0.95, 0, 0.05, 1, '#9a7a58') + rect(0, 0.08, 1, 0.05, '#9a7a58') + rect(0.12, 0.14, 0.22, 0.5, fill) + rect(0.42, 0.14, 0.18, 0.4, '#f2a0a0') + rect(0.68, 0.14, 0.2, 0.55, '#ffffff');
    if (d.shape === 'plot') return rect(0, 0, 1, 1, '#b08a62') + [0.12, 0.42, 0.72].map((b) => rect(0.05, b, 0.9, 0.16, fill)).join('');
    const ring = (cx, r, c) => `<circle cx="${x + cx * w}" cy="${y + h * 0.5}" r="${r * h}" fill="${c}" stroke="#ffffff" stroke-width="2"/>`;
    if (d.shape === 'range') return rect(0, 0, 1, 1, fill) + [0.25, 0.75].map((c) => ring(c, 0.38, '#d9534f') + ring(c, 0.24, '#ffffff') + ring(c, 0.1, '#d9534f')).join('');
    if (d.shape === 'arena') return rect(0, 0.55, 1, 0.45, fill) + [0.02, 0.93].map((a) => rect(a, 0, 0.05, 0.6, '#9a7a58')).join('') + [0.1, 0.32].map((b) => rect(0.02, b, 0.96, 0.06, '#d9534f')).join('');
    if (d.shape === 'drill') return rect(0, 0, 1, 1, fill) + [0.2, 0.5, 0.8].map((a) => rect(a - 0.025, 0.2, 0.05, 0.7, '#9a7a58') + rect(a - 0.09, 0.36, 0.18, 0.1, '#9a7a58') + ring(a, 0, '#9a7a58') + `<circle cx="${x + a * w}" cy="${y + h * 0.18}" r="${h * 0.12}" fill="#c49a6c"/>`).join('');
    if (d.shape === 'house') return rect(0.08, 0.4, 0.84, 0.6, fill) + poly([[0, 0.42], [0.5, 0], [1, 0.42]], '#9a6a58') + rect(0.42, 0.68, 0.16, 0.32, '#8a7560');
    if (d.shape === 'tree') return rect(0.43, 0.6, 0.14, 0.4, '#9a7a58') + `<ellipse cx="${x + w / 2}" cy="${y + h * 0.36}" rx="${w / 2}" ry="${h * 0.36}" fill="${fill}"/>`;
    if (d.shape === 'rock') return poly([[0, 1], [0.15, 0.35], [0.5, 0], [0.85, 0.3], [1, 1]], fill);
    if (d.shape === 'tower') return rect(0.25, 0.3, 0.5, 0.7, fill) + rect(0.05, 0.1, 0.9, 0.22, '#9a6a58');
    if (d.shape === 'gate') return rect(0.06, 0.3, 0.18, 0.7, fill) + rect(0.76, 0.3, 0.18, 0.7, fill) + poly([[0, 0.34], [0.5, 0], [1, 0.34]], '#9a6a58');
    if (d.shape === 'sign') return rect(0.44, 0.5, 0.12, 0.5, '#9a7a58') + rect(0, 0, 1, 0.55, fill);
    return rect(0, 0, 1, 1, fill);
}

const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${H}" viewBox="0 0 ${layout.width} ${H}">`];
for (const d of composeDistrict(layout, catalog, season)) {
    if (d.kind === 'road') { out.push(`<line x1="${d.x}" y1="${H - d.y}" x2="${d.x + d.w}" y2="${H - d.y - d.h}" stroke="${d.color}" stroke-width="${d.thick}" stroke-linecap="round"/>`); continue; }
    const y = H - d.y - d.h;
    if (d.kind === 'shadow') { out.push(`<ellipse cx="${d.x + d.w / 2}" cy="${H - d.y - d.h / 2}" rx="${d.w / 2}" ry="${d.h / 2}" fill="${d.color}" opacity="0.22"/>`); continue; }
    const img = art(d);
    const flip = d.flip ? ` transform="translate(${2 * d.x + d.w},0) scale(-1,1)"` : '';
    if (d.kind === 'ground' && !img) out.push(`<rect x="${d.x}" y="${y}" width="${d.w}" height="${d.h}" fill="${d.tint || d.color}"/>`);
    else if (img) out.push(`<image x="${d.x}" y="${y}" width="${d.w}" height="${d.h}" preserveAspectRatio="none" href="${img}"${flip}/>`);
    else out.push(`<g${flip}>${shape(d, d.x, y, d.w, d.h, d.tint || d.color)}</g>`);
}
for (const s of layout.spots) {
    out.push(`<text x="${s.label[0]}" y="${H - s.label[1]}" font-size="22" text-anchor="middle" fill="#14425a" stroke="#ffffff" stroke-width="5" paint-order="stroke">${esc(names.get(s.spot) || s.spot)}</text>`);
}
out.push('</svg>');
const target = output || input.replace(/\.json$/, '.svg');
fs.writeFileSync(target, out.join('\n'));
console.log(`${target}　圖集：${districtAtlases(layout, catalog).join(' + ')}　季節：${season}`);
