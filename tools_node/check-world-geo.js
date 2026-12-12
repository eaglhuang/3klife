#!/usr/bin/env node
'use strict';

/**
 * check-world-geo — 天下大地圖共用地理資料（world-geo.v1.json）驗證（PROG-2-12193）
 *
 * 只讀，不改任何資料。檢查項目：
 *   ERROR（有則 exit 1）：
 *     - schema 為 world-geo.v1；城市 id 唯一；tier／道路 kind 合法
 *     - 城市 province 存在於 hall-map/han13-provinces.json
 *     - 道路端點存在、不自連、道路 id 唯一
 *     - 全圖連通（所有城市可由第一城經道路到達）
 *     - 每城至少連 2 條道路
 *     - frontier 欄位完整：id、tribeId、nameKey、kind、homeCityId（存在）、homeLon/homeLat、territory（≥3 點）、
 *       personality、linkedNations（非空陣列）；offMapEdge 若有須為 north|south|east|west
 *     - landmarks 欄位完整（id、kind、nameKey、lon、lat）
 *     - seatOf 與 capital 欄位型別正確；provinces 的 capitalCityId 存在
 *   WARN（不阻擋）：
 *     - 城市座標落在遮罩（hall-map/han13-mask.png）的非本州像素（座標估值，第一期以遮罩校正）
 *     - playable 城市的 lifeMap 對應 life-city-map.<lifeMap>.json 找不到
 *
 * 用法：node tools_node/check-world-geo.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets', 'resources', 'data');
const GEO_PATH = path.join(DATA_DIR, 'world-geo.v1.json');
const PROVINCES_PATH = path.join(DATA_DIR, 'hall-map', 'han13-provinces.json');
const MASK_PATH = path.join(DATA_DIR, 'hall-map', 'han13-mask.png');

const TIERS = ['famous', 'mid', 'small', 'pass', 'port'];
const ROAD_KINDS = ['road', 'pass', 'plank', 'ferry', 'sea'];
const EDGES = ['north', 'south', 'east', 'west'];

const errors = [];
const warns = [];
const err = (where, msg) => errors.push(`ERROR ${where}: ${msg}`);
const warn = (where, msg) => warns.push(`WARN  ${where}: ${msg}`);

function readJson(p) {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function mapPoint(lon, lat, proj) {
    return {
        x: (lon - proj.lonMin) / (proj.lonMax - proj.lonMin),
        y: (proj.latMax - lat) / (proj.latMax - proj.latMin),
    };
}

function findLifeMapFile(cityId) {
    const target = `life-city-map.${cityId}.json`;
    const stack = [DATA_DIR];
    while (stack.length) {
        const dir = stack.pop();
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) stack.push(full);
            else if (ent.name === target) return full;
        }
    }
    return null;
}

function main() {
    const geo = readJson(GEO_PATH);
    const han = readJson(PROVINCES_PATH);
    const provinceIds = han.provinces.map((p) => p.id);
    const proj = han.projection;

    if (geo.schema !== 'world-geo.v1') err('schema', `應為 world-geo.v1，實際為 ${geo.schema}`);

    // ── 州 ──
    const provinceSet = new Set();
    for (const p of geo.provinces || []) {
        if (provinceSet.has(p.id)) err(`province ${p.id}`, 'id 重複');
        provinceSet.add(p.id);
        if (!provinceIds.includes(p.id)) err(`province ${p.id}`, '不存在於 han13-provinces.json');
    }

    // ── 城市 ──
    const cities = geo.cities || [];
    const cityIds = new Set();
    for (const c of cities) {
        const where = `city ${c.id}`;
        if (typeof c.id !== 'string' || !c.id) { err(where, 'id 缺失'); continue; }
        if (cityIds.has(c.id)) err(where, 'id 重複');
        cityIds.add(c.id);
        if (!provinceIds.includes(c.province)) err(where, `province ${c.province} 不存在於 han13-provinces.json`);
        if (!TIERS.includes(c.tier)) err(where, `tier 不合法：${c.tier}`);
        if (typeof c.lon !== 'number' || typeof c.lat !== 'number') err(where, 'lon/lat 缺失');
        if (c.seatOf !== undefined && typeof c.seatOf !== 'string') err(where, 'seatOf 應為字串');
        if (c.capital !== undefined && typeof c.capital !== 'boolean') err(where, 'capital 應為布林值');
        if (typeof c.playable !== 'boolean') err(where, 'playable 應為布林值');
        if (c.playable === true) {
            const lm = c.lifeMap || c.id;
            if (!findLifeMapFile(lm)) warn(where, `playable 但找不到 life-city-map.${lm}.json`);
        }
    }

    for (const p of geo.provinces || []) {
        if (p.capitalCityId && !cityIds.has(p.capitalCityId)) {
            err(`province ${p.id}`, `capitalCityId ${p.capitalCityId} 不存在`);
        }
    }

    // ── 道路 ──
    const adj = new Map();
    for (const id of cityIds) adj.set(id, []);
    const roadIds = new Set();
    for (const r of geo.roads || []) {
        const where = `road ${r.id}`;
        if (roadIds.has(r.id)) err(where, 'id 重複');
        roadIds.add(r.id);
        if (!cityIds.has(r.from)) err(where, `端點 from 不存在：${r.from}`);
        if (!cityIds.has(r.to)) err(where, `端點 to 不存在：${r.to}`);
        if (r.from === r.to) err(where, '兩端為同一城市');
        if (!ROAD_KINDS.includes(r.kind)) err(where, `kind 不合法：${r.kind}`);
        if (cityIds.has(r.from) && cityIds.has(r.to)) {
            adj.get(r.from).push(r.to);
            adj.get(r.to).push(r.from);
        }
    }

    for (const id of cityIds) {
        if (adj.get(id).length < 2) err(`city ${id}`, `連線數 ${adj.get(id).length} < 2`);
    }

    if (cityIds.size > 0) {
        const first = cities[0].id;
        const seen = new Set([first]);
        const queue = [first];
        while (queue.length) {
            const cur = queue.shift();
            for (const nb of adj.get(cur)) {
                if (!seen.has(nb)) { seen.add(nb); queue.push(nb); }
            }
        }
        for (const id of cityIds) {
            if (!seen.has(id)) err(`city ${id}`, `與 ${first} 不連通`);
        }
    }

    // ── 城市座標 vs 遮罩 ──
    if (fs.existsSync(MASK_PATH)) {
        const { PNG } = require('pngjs');
        const png = PNG.sync.read(fs.readFileSync(MASK_PATH));
        for (const c of cities) {
            if (typeof c.lon !== 'number' || typeof c.lat !== 'number') continue;
            const pt = mapPoint(c.lon, c.lat, proj);
            const px = Math.min(png.width - 1, Math.max(0, Math.round(pt.x * png.width)));
            const py = Math.min(png.height - 1, Math.max(0, Math.round(pt.y * png.height)));
            const val = png.data[(py * png.width + px) * 4];
            const idx = provinceIds.indexOf(c.province) + 1;
            if (val !== idx) {
                warn(`city ${c.id}`, `座標落在遮罩值 ${val}（應為 ${idx} = ${c.province}）；估值待校正`);
            }
        }
    } else {
        warn('mask', 'han13-mask.png 不存在，略過座標檢查');
    }

    // ── 邊疆 ──
    for (const f of geo.frontier || []) {
        const where = `frontier ${f.id}`;
        for (const key of ['id', 'tribeId', 'nameKey', 'kind', 'homeCityId', 'personality']) {
            if (typeof f[key] !== 'string' || !f[key]) err(where, `缺少 ${key}`);
        }
        if (f.homeCityId && !cityIds.has(f.homeCityId)) err(where, `homeCityId ${f.homeCityId} 不存在`);
        if (typeof f.homeLon !== 'number' || typeof f.homeLat !== 'number') err(where, 'homeLon/homeLat 缺失');
        if (!Array.isArray(f.territory) || f.territory.length < 3) err(where, 'territory 至少 3 點');
        if (!Array.isArray(f.linkedNations) || f.linkedNations.length === 0) err(where, 'linkedNations 應為非空陣列');
        if (f.offMapEdge !== undefined && !EDGES.includes(f.offMapEdge)) err(where, `offMapEdge 不合法：${f.offMapEdge}`);
    }

    // ── 地標 ──
    for (const l of geo.landmarks || []) {
        const where = `landmark ${l.id}`;
        for (const key of ['id', 'kind', 'nameKey']) {
            if (typeof l[key] !== 'string' || !l[key]) err(where, `缺少 ${key}`);
        }
        if (typeof l.lon !== 'number' || typeof l.lat !== 'number') err(where, 'lon/lat 缺失');
    }

    // ── 輸出 ──
    const summary = `cities=${cities.length} roads=${(geo.roads || []).length} frontier=${(geo.frontier || []).length} landmarks=${(geo.landmarks || []).length}`;
    for (const line of [...errors, ...warns]) console.log(line);
    console.log(`check-world-geo: ${summary}; errors=${errors.length} warnings=${warns.length}`);
    process.exit(errors.length > 0 ? 1 : 0);
}

main();
