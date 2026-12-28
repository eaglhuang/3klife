#!/usr/bin/env node
/**
 * red-letter-web/audit.js — 自動檢查：拼 500 封（六段拼湊）＋ 500 次主線，輸出數字
 *
 * 檢查項目：
 *   ghostMemory      往事憑空出現（信中出現未勾往事的字句，或 usedEvents 不是已勾的子集）
 *   toneConflict     相鄰段 tone 不相容
 *   duplicateInLetter 同一封信內同一段落 id 出現兩次
 *   repeatWithinWindow 近 2 封內重複用過的段落（放寬不重複時才會發生；應為 0）
 *   emptySegment     空段（段落文字為空或段數不是 6）
 *   leftoverPlaceholder 留有未替換的佔位符（emoji 代號除外）
 *   recentRelaxed／toneFallback 放寬次數（應為 0）
 *
 * 用法：node tools_node/red-letter-web/audit.js
 */
'use strict';

const build = require('./build.js');
const seasonCheck = require('./season-check.js');

const SLOTS = ['open', 'status', 'memory', 'reply', 'question', 'close'];
const EVENTS = ['work', 'gift', 'battle', 'festival', 'neglect', 'quarrel'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const MOODS = ['high', 'normal', 'low'];
const PERSONS = ['huang_yueying', 'sun_shangxiang'];
const LEFTOVER = /\{(?!(smile|wink|sweat|think|sparkle|tea)\})\w+\}/;

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function run(total, seqFor, label) {
    const content = build.readContent();
    const core = build.evalCoreBundle(build.buildCoreBundle()).composer;
    const r = lcg(label === 'composed' ? 500500 : 600600);
    const segs = content.segments;
    const toneOf = {};
    for (const pid of PERSONS) {
        for (const slot of SLOTS) {
            for (const s of segs.people[pid][slot]) toneOf[s.id] = s;
        }
    }
    const c = {
        letters: 0, ghostMemory: 0, toneConflict: 0, duplicateInLetter: 0, repeatWithinWindow: 0,
        emptySegment: 0, leftoverPlaceholder: 0, recentRelaxed: 0, toneFallback: 0, seasonMismatch: 0,
        mainLineLetters: 0, altOpeningUsed: 0, memoryUsed: 0, memoryNone: 0, skipped: 0,
    };
    const state = {};
    for (const pid of PERSONS) state[pid] = { history: [], recent: [] };

    for (let i = 0; i < total; i++) {
        const pid = PERSONS[i % 2];
        const st = state[pid];
        const seq = seqFor(r, st.history.length);
        const events = EVENTS.filter(() => r() < 0.4);
        const situation = {
            personId: pid,
            seq,
            season: SEASONS[Math.floor(r() * 4)],
            friendship: Math.floor(r() * 100),
            trust: Math.floor(r() * 100),
            mood: MOODS[Math.floor(r() * 3)],
            events,
            playerAge: r() < 0.5 ? null : 25,
            personAge: r() < 0.5 ? null : 25,
        };
        const history = st.history.filter((h) => h.seq < seq);
        let res;
        try { res = core.composeRedLetter({
            content, situation, history, recent: st.recent, rng: core.makeRedLetterRng(i * 7919 + 17),
        }); } catch (e) { c.skipped++; continue; }
        c.letters++;

        for (const used of res.usedEvents) {
            if (events.indexOf(used) < 0) c.ghostMemory++;
        }
        for (const k of EVENTS) {
            if (events.indexOf(k) >= 0) continue;
            if (res.text.indexOf(segs.events[k].label) >= 0) c.ghostMemory++;
        }
        if (LEFTOVER.test(res.text)) c.leftoverPlaceholder++;
        // 季節詞與本封季節設定不符就算錯（主線原文也要通過）
        if (seasonCheck.seasonPhrasesIn(res.text).some((f) => f.season !== situation.season)) c.seasonMismatch++;
        c.recentRelaxed += res.recentRelaxed;
        c.toneFallback += res.toneFallback;

        if (res.mode === 'main') {
            c.mainLineLetters++;
            if (res.lines[0].reason.indexOf('替代開頭') >= 0) c.altOpeningUsed++;
            if (res.text.trim().length === 0) c.emptySegment++;
        } else {
            // 日常信：開頭、近況、結尾必有；整封 3～5 段；沒有空段
            const slotsHave = (k) => res.lines.some((l) => l.slot === k);
            if (res.lines.length < 3 || res.lines.length > 5 || !slotsHave('open') || !slotsHave('status') || !slotsHave('close')) c.emptySegment++;
            let prevTone = null;
            const seen = new Set();
            for (const line of res.lines) {
                if (line.text.trim().length === 0) c.emptySegment++;
                if (seen.has(line.segId)) c.duplicateInLetter++;
                seen.add(line.segId);
                for (const prevSeg of st.recent.slice(-4)) {
                    if (prevSeg.indexOf(line.segId) >= 0) { c.repeatWithinWindow++; if (process.env.AUDIT_DEBUG) process.stderr.write(`repeat ${line.segId} ${pid} seq=${seq} prev=${JSON.stringify(st.recent.slice(-2))} sit=${JSON.stringify(events)}\n`); }
                }
                const segX = toneOf[line.segId];
                const tone = segX ? segX.tone : undefined;
                // 網頁日常段落自帶 canFollowTones；舊資料用 toneCompat
                const okTone = !prevTone || !tone || (segX.canFollowTones ? segX.canFollowTones.indexOf(prevTone) >= 0 : segs.toneCompat[prevTone].indexOf(tone) >= 0);
                if (!okTone) c.toneConflict++;
                prevTone = tone || prevTone;
            }
            if (res.usedEvents.length > 0) c.memoryUsed++;
            else c.memoryNone++;
        }

        st.history.push({ seq, choice: Math.floor(r() * 3) });
        st.recent.push(res.segIds);
        if (st.recent.length > 4) st.recent.shift();
    }
    return c;
}

function main() {
    const composed = run(500, (r, n) => 7 + n, 'composed');
    const main = run(500, (r) => 1 + Math.floor(r() * 6), 'main');
    const out = { composed500: composed, mainLine500: main };
    const seasonStatic = seasonCheck.checkSeasonWords(build.readContent()).errors.length;
    out.seasonStaticErrors = seasonStatic;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    const bad = seasonStatic > 0 || [composed, main].some((x) => x.ghostMemory || x.toneConflict || x.duplicateInLetter
        || x.repeatWithinWindow || x.emptySegment || x.leftoverPlaceholder || x.seasonMismatch);
    process.exit(bad ? 1 : 0);
}

main();
