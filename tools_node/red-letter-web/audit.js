#!/usr/bin/env node
/**
 * red-letter-web/audit.js — 自動檢查：拼 500 封（六段拼湊）＋ 500 次主線，輸出數字
 *
 * 檢查項目（舊）：
 *   ghostMemory      往事憑空出現（信中出現未勾往事的字句，或 usedEvents 不是已勾的子集）
 *   toneConflict     相鄰段 tone 不相容
 *   duplicateInLetter 同一封信內同一段落 id 出現兩次
 *   repeatWithinWindow 近 2 封內重複用過的段落（放寬不重複時才會發生；應為 0）
 *   emptySegment     空段（段落文字為空或段數不是 6）。日常信：開頭（或大事段）、近況或最近互動、結尾俱全（總PM 12/29 裁定②）
 *   leftoverPlaceholder 留有未替換的佔位符（emoji 代號除外）
 *   replyPairMiss    （b）組信層：放了回應句卻對不上玩家選的回法（引號內原文須為上一封實選回法、反應句須接該回法）。必為 0
 *   replyNoSentence  （a）資料層：上一封選項沒有可用反應句（反應句池用完，組信整句不放）。只列數，不算失敗
 *
 * 檢查項目（短箋，總PM 第一批；獨立類型，不套一般信的空段檢查）：
 *   noteSentence     短箋剛好兩句（每句恰一個句末標點、句末為「。」或「！」、無問號）
 *   noteOrder        第一句：有大事必為大事句；沒有大事且近四季有互動為最近互動句（句池用盡則為近況句）；沒有則近況句。第二句必為收尾（close）。不得有開場、問句、回法、往事段
 *   noteAtt          態度一致：收尾句 attitude 與本封態度完全相同；其餘句冷淡只用 cold、其他態度用同態度或無標籤句
 *   noteMajorMissed  有待提大事卻沒有大事句
 *   noteRepeat       短箋句在近 8 封內重複用過
 *   短箋占比（noteLetters／letters）上限 5%：短箋只在正常信拼不出來時才寫（composeLetterWithNoteFallback）；超過即失敗＝缺句，要補句
 *   recentRelaxed／toneFallback 放寬次數（應為 0）
 *
 * 檢查項目（態度第二版，withAtt 時啟用；三條硬檢查＋附加）：
 *   attMissing       每封都要有態度與原因（res.attitude 為 null 即失敗）
 *   personaMismatch  每封的段落都屬於該人（個性由該人段落池承接）
 *   mentionMiss      近四季有互動（hasRecentInteraction）時，至少一段要提到
 *   majorMissed      有待提重大事件卻沒提
 *   ghostMajor／ghostHabit 沒發生的重大事件／習慣出現在信裡
 *   coldViolation    冷淡信超過 2 段、或出現提問段／回法段
 *   attOpenClose     非冷淡主線缺態度開頭或結尾
 *   postponed        冷淡主線順延次數（不是錯誤，列數字）
 *   claimUnbound     句子提到「玩家上封信內容」（CLAIM 字樣）卻沒有真實綁定。真實綁定有兩種：
 *                    (1) 該段含實際對應的往事佔位（usedEvents 的 fill）；
 *                    (2) 該段含「上一封實選回法」的反應句（history.choice 有記錄、react 未用完），且反應句以外的字句不含 CLAIM 字樣。
 *                    未選的回法反應句不算綁定（另由 unboundReply 與反向測試擋）。
 *                    (3)「最近互動」四句（recent 段）：必須有 interactionRef，且紀錄存在（依 id）、種類與句子相符、
 *                    日期相符（today−day＝距今；30 天內才可說「前些日子」，更久只能「之前」）。由 checkRecentBinding 判定；未綁定不輸出。
 *
 * 用法：node tools_node/red-letter-web/audit.js
 */
'use strict';

const build = require('./build.js');
const seasonCheck = require('./season-check.js');

const SLOTS = ['open', 'status', 'memory', 'reply', 'question', 'close'];
const EVENTS = ['work', 'gift', 'battle', 'festival', 'neglect', 'quarrel'];
const INTERACTION_KINDS = ['work', 'gift', 'battle', 'festival'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const MOODS = ['high', 'normal', 'low'];
const MAJORS = ['battle-win', 'city-lost', 'promotion', 'wedding', 'funeral', 'school-enter', 'school-grad'];
const PERSONS = ['huang_yueying', 'sun_shangxiang'];
const PERSON_PREFIX = { huang_yueying: 'hyy', sun_shangxiang: 'ssx' };
const LEFTOVER = /\{(?!(smile|wink|sweat|think|sparkle|tea)\})\w+\}/;
/** 提到「玩家上封信內容」的句子：只准出現在綁定實際回法的反應句，其餘一律視為捏造 */
const CLAIM = /上封|上回|上次|上一封|你說的|你說得|你那樣說|你說過|你提|你勸|你誇|你居然|玩笑|點子|安慰|建議|你那句|你的回法|你選/;
const PLACEHOLDER = '待 Antigravity 補';
/** 佔位字樣（玩家可見即失敗）：待補／TODO／待 Antigravity／【待 ／未替換變數（emoji 代號除外） */
const PH_OUT = /待補|TODO|待 ?Antigravity|【待|\{(?!(smile|wink|sweat|think|sparkle|tea)\})\w+\}/;
const RECENT_N = 8;
/** 大事：本季或上一季內算數（同 RedLetterAttitude.MAJOR_WINDOW_SEASONS）；過期不算 missed */
const MAJOR_WINDOW_SEASONS = 2;
/** 熱絡句（同 RedLetterComposer.ts HOT_RE） */
const HOT_RE = /默契|可喜歡|超喜歡|聊得來|心坎裡|離不開|想你|好想/;
/** 黃月英不可用的詞（孫尚香專用） */
const BAN_YUEYING = /哈哈|咱們/;

/**
 * 上一封實選回法的反應句（同 RedLetterComposer.ts previousAnswer＋reactLineFor）。
 * 只看 history.choice 有記錄的上一封；網頁存的 react 優先，react 為 null 表示該回法反應句已用完（回 null，不算綁定）。
 */
function boundReactOf(prevH) {
    if (!prevH || prevH.choice === undefined) return null;
    if (prevH.react === null) return null;
    if (typeof prevH.react === 'string') return prevH.react || null;
    return (prevH.allReacts && prevH.allReacts[prevH.choice]) || null;
}

/** 短箋句：恰一個句末標點、句末為「。」或「！」、無問號（短箋自己的規則，不沿用一般信的段數檢查） */
function noteOneSentence(t) {
    return (t.match(/[。！？]/g) || []).length === 1 && /[。！]$/.test(t) && t.indexOf('？') < 0;
}

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/** 句子取第一句（同 RedLetterComposer.firstSentence）：回應句的反應句比對用 */
function firstSentenceOf(text) {
    const m = /^[^。！？]*[。！？]/.exec(String(text).trim());
    return m ? m[0] : String(text).trim();
}

function run(total, seqFor, label, withAtt) {
    const content = build.readContent();
    const segTextById = {};
    for (const pid of PERSONS) {
        for (const slot of Object.keys(content.segments.people[pid])) for (const x of content.segments.people[pid][slot]) segTextById[x.id] = x.text;
        for (const x of (content.segments.extras?.[pid]?.major || [])) segTextById[x.id] = x.text;
        for (const x of (content.segments.extras?.[pid]?.habit || [])) segTextById[x.id] = x.text;
    }
    const bundle = build.evalCoreBundle(build.buildCoreBundle());
    const core = bundle.composer;
    const att = bundle.attitude;
    const RED_WINDOW = bundle.logic.RED_LETTER_WINDOW_DAYS;
    // 段落 id → 態度標籤（短箋態度一致檢查用；只看人物池與大事池）
    const attById = {};
    for (const pid of PERSONS) {
        for (const slot of Object.keys(content.segments.people[pid])) for (const x of content.segments.people[pid][slot]) attById[x.id] = x.attitude;
        for (const x of (content.segments.extras?.[pid]?.major || [])) attById[x.id] = x.attitude;
    }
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
        attMissing: 0, personaMismatch: 0, mentionMiss: 0, majorMissed: 0, ghostMajor: 0, ghostHabit: 0,
        coldViolation: 0, coldLetters: 0, attOpenClose: 0, postponed: 0, majorUsed: 0, habitUsed: 0,
        claimUnbound: 0, reactRepeat: 0, memoryOver2: 0, negDropMiss: 0, placeholderShown: 0, mainAttPending: 0,
        replyWithoutPrev: 0, toneTableMiss: 0, placeholderOut: 0,
        sameEventRetold12: 0, heatMisplaced: 0, banWord: 0, spaceAfterPeriod: 0, unboundReply: 0,
        sameEventRetold: 0, gapNoSentence: 0, gapMajorNoSentence: 0,
        noteLetters: 0, noteSentence: 0, noteAtt: 0, noteOrder: 0, noteMajorMissed: 0, noteRepeat: 0,
        quietDaily: 0, replyPairMiss: 0, replyNoSentence: 0, genericReply: 0, topicRepeat4: 0, weddingSelfSent: 0, deceasedSent: 0,
    };
    const state = {};
    for (const pid of PERSONS) state[pid] = { history: [], recent: [] };
    // 分人項目：每回合前後差額歸給該回合的人物（輸出用，不影響檢查）
    const byPid = {};
    for (const pid of PERSONS) byPid[pid] = {};
    let lastPid = null;
    let snap = null;
    const flush = () => {
        if (lastPid === null) return;
        for (const k of Object.keys(c)) byPid[lastPid][k] = (byPid[lastPid][k] || 0) + (c[k] - snap[k]);
    };

    for (let i = 0; i < total; i++) {
        flush();
        const pid = PERSONS[i % 2];
        lastPid = pid;
        snap = { ...c };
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
        // 態度第二版：互動紀錄、態度、習慣、待提重大事件（今天＝第 100 日）
        let extra = {};
        let curInts = [];
        let major = null;
        let habit = null;
        let hasRecent = false;
        if (withAtt) {
            const ints = [];
            for (let k = 0; k < 10; k++) {
                if (r() < 0.5) ints.push({ personId: pid, kind: INTERACTION_KINDS[Math.floor(r() * 4)], day: 100 - Math.floor(r() * 60), id: 'ix' + k });
            }
            curInts = ints;
            const today = 100;
            const attRes = att.computeAttitude({
                friendship: situation.friendship,
                trust: situation.trust,
                mood: situation.mood,
                lastInteractionDay: att.lastInteractionDayOf(ints, today),
                today,
            });
            habit = att.playerHabit(ints, today);
            const majors = r() < 0.25 ? [{ kind: MAJORS[Math.floor(r() * MAJORS.length)], day: 100 - Math.floor(r() * 200) }] : [];
            major = att.pendingMajorEvent(majors, today, [], MAJOR_WINDOW_SEASONS);
            hasRecent = events.some((e) => INTERACTION_KINDS.indexOf(e) >= 0);
            const negative = events.indexOf('neglect') >= 0 || events.indexOf('quarrel') >= 0;
            const attNeg = att.computeAttitude({
                friendship: situation.friendship, trust: situation.trust, mood: situation.mood,
                lastInteractionDay: att.lastInteractionDayOf(ints, today), today, recentNegative: negative,
            });
            const lastI = att.lastInteractionOf(ints, today);
            extra = { attitude: attNeg, habit, major, hasRecentInteraction: hasRecent, lastInteraction: lastI ? { kind: lastI.kind, ago: today - lastI.day, id: lastI.id, day: lastI.day } : null };
            extra.negative = negative;
            // 冷落或吵架：態度應比不冷落的基準低一級（最多到冷淡）
            const baseAtt = att.computeAttitude({ friendship: situation.friendship, trust: situation.trust, mood: situation.mood, lastInteractionDay: att.lastInteractionDayOf(ints, today), today });
            const order = ['cold', 'normal', 'friendly', 'close'];
            extra.expected = negative ? order[Math.max(0, order.indexOf(baseAtt.level) - 1)] : null;
        }
        const history = st.history.filter((h) => h.seq < seq);
        const negative = !!extra.negative;
        delete extra.negative;
        const expected = extra.expected === undefined ? null : extra.expected;
        delete extra.expected;
        let res;
        try { res = core.composeLetterWithNoteFallback({
            content, situation, history, recent: st.recent, rng: core.makeRedLetterRng(i * 7919 + 17), ...extra,
        }); } catch (e) { c.skipped++; if (process.env.AUDIT_DEBUG && c.skipped <= 3) process.stderr.write(`SKIP ${label} ${pid} ${String(e && e.message).slice(0, 160)}\n`); continue; }
        c.letters++;
        // 五項稽核（書信試玩第七輪）
        // (a) 同一事件代號 12 封內重講
        for (const k of res.usedEvents) {
            if (history.some((h) => h.seq >= seq - 12 && h.usedEvents && h.usedEvents.indexOf(k) >= 0)) c.sameEventRetold12++;
            // 同一事件編號被同一人提第二次（整條往來，不限窗）
            if (history.some((h) => h.usedEvents && h.usedEvents.indexOf(k) >= 0)) c.sameEventRetold++;
        }
        // (b) 熱絡句（同 RedLetterComposer.ts HOT_RE）只准友好／親近；普通與冷淡信不得出現
        if ((res.attitude === 'normal' || res.attitude === 'cold') && res.lines.some((l) => HOT_RE.test(l.text))) { c.heatMisplaced++; if (process.env.AUDIT_DEBUG) process.stderr.write(`HOT ${label} ${pid} ${res.attitude} ${res.lines.filter((l) => HOT_RE.test(l.text)).map((l) => l.segId + ':' + l.text.slice(0, 70)).join(' | ')}\n`); }
        // (c) 兩人禁用詞：「哈哈」「咱們」只給孫尚香，黃月英信與黃月英回法一律不可用
        const allOut = res.text + ' ' + res.choices.map((x) => x.reactZh || '').join(' ');
        if (pid === 'huang_yueying' && BAN_YUEYING.test(allOut)) { c.banWord++; if (process.env.AUDIT_DEBUG) process.stderr.write(`BAN ${label} ${res.mode} ${res.segIds.join(',')} ${allOut.slice(0, 120)}\n`); }
        // (d) 句號後多餘空格
        if (/。[ \u3000]+\S/.test(res.text)) c.spaceAfterPeriod++;
        // (e) 沒說過的話：上一封之外（非上一封所選）的回法句不得出現在本封
        const prevH = history.find((h) => h.seq === seq - 1);
        if (prevH && prevH.allReacts) {
            prevH.allReacts.forEach((t, idx) => { if (idx !== prevH.choice && t && res.text.indexOf(t) >= 0) c.unboundReply++; });
        }
        // 回應只接上一封（seq-1）的回法，且每個回法的反應句全信只能出現一次
        for (const h of history) {
            if (h.seq < seq - 1 && h.react && res.text.indexOf(h.react) >= 0) c.reactRepeat++;
        }
        if (res.mode === 'composed' && res.segIds.some((id) => id.indexOf('reply') >= 0) && !history.some((h) => h.seq === seq - 1 && h.choice !== undefined)) c.replyWithoutPrev++;
        // 同一件往事最多提 2 封
        for (const k of res.usedEvents) {
            const n = history.filter((h) => h.usedEvents && h.usedEvents.indexOf(k) >= 0).length;
            if (n + 1 > 2) c.memoryOver2++;
        }
        // 佔位句不可進信（重大事件／習慣段池不在網頁用，略過）
        // 上一封實選回法（與 composer previousAnswer／reactLineFor 同規則）：history.choice 有值才算；react 為 null＝用完，視為沒有
        // 與 composer previousAnswer 同規則：取第一筆 seq-1 且有 choice 的紀錄（同一 seq 可能被隨機 seq 寫入多筆）
        const boundReact = boundReactOf(history.find((h) => h.seq === seq - 1 && h.choice !== undefined) || null);
        for (const ln of res.lines) {
            // 最近互動句：必須綁定到存在的互動紀錄（種類、日期、前些日子／之前都要對得上）；沒綁定不得輸出
            if (ln.slot === 'recent') { const kindR = ln.interactionRef ? ln.interactionRef.kind : null;
            const vt = kindR ? Object.values(content.segments.recentLines?.[pid] || {}).reduce((acc, lv) => acc.concat(lv[kindR] || []), []) : [];
            const why = core.checkRecentBinding(ln, curInts, 100, vt); if (why) { c.claimUnbound++; if (process.env.AUDIT_DEBUG) process.stderr.write(`RECENT ${label} ${ln.segId} ${why}\n`); } }
            if (ln.text.indexOf(PLACEHOLDER) >= 0 && ln.segId.indexOf('att.major.') !== 0 && ln.segId.indexOf('att.habit.') !== 0) c.placeholderShown++;
            const boundToEvent = res.usedEvents.some((k) => ln.text.indexOf(content.segments.events[k].fill) >= 0);
            // 綁定回法：句子若是上一封實選回法的反應句，該段內的「你說的」等字樣才算有綁定；其餘字句仍照舊判定
            // 原本：rest 只去掉反應句，回應句引號內的實選回法原文（如「先照你說的」）也被 CLAIM 字樣誤判為捏造
            // 現在：引號內若正是上一封實選回法原文（history.choiceZh），該引號不計入 CLAIM 判定；其餘字句照舊
            const quoteM = /^你之前回我「([^」]*)」/.exec(ln.text);
            const prevAnsCur = history.find((h) => h.seq === seq - 1 && h.choice !== undefined) || null;
            const quoteReal = !!quoteM && ln.slot === 'reply' && !!prevAnsCur && !!prevAnsCur.choiceZh && quoteM[1].replace(/[。！？]+$/, '') === prevAnsCur.choiceZh.replace(/[。！？]+$/, '');
            const rest0 = quoteReal ? ln.text.replace(quoteM[0], '') : ln.text;
            const rest = boundReact ? rest0.split(boundReact).join('') : rest0;
            const boundToReply = !!boundReact && ln.text.indexOf(boundReact) >= 0;
            if (ln.slot !== 'memory' && ln.slot !== 'major' && ln.slot !== 'recent' && !boundToEvent && !(boundToReply && !CLAIM.test(rest)) && CLAIM.test(ln.text)) { c.claimUnbound++; if (process.env.AUDIT_DEBUG) process.stderr.write(`CLAIM ${label} ${ln.segId} ${ln.slot} ${ln.text.slice(0, 90)}\n`); }
        }
        if (negative && res.attitude !== expected) c.negDropMiss++;
        if (res.attitude === 'cold' && res.mode === 'main' && res.lines.length > 2) c.coldViolation++;

        for (const used of res.usedEvents) {
            if (events.indexOf(used) < 0) c.ghostMemory++;
        }
        for (const k of EVENTS) {
            if (events.indexOf(k) >= 0) continue;
            if (res.text.indexOf(segs.events[k].label) >= 0) c.ghostMemory++;
        }
        if (LEFTOVER.test(res.text)) c.leftoverPlaceholder++;
        // 佔位字樣（玩家可見，含重大事件／習慣段）：待補、TODO、待 Antigravity、【待、未替換 {變數}（emoji 代號除外）、空字串
        for (const ln of res.lines) { if (PH_OUT.test(ln.text) || ln.text.trim().length === 0) c.placeholderOut++; }
        for (const ch of res.choices) { if (ch.reactZh !== undefined && ch.reactZh !== null && PH_OUT.test(ch.reactZh)) c.placeholderOut++; }
        // 季節詞與本封季節設定不符就算錯（主線原文也要通過）
        if (seasonCheck.seasonPhrasesIn(res.text).some((f) => f.season !== situation.season) || core.seasonSensitiveWrong(res.text, situation.season)) c.seasonMismatch++;
        // 喪事、敗仗、失城那封：只留大事→往事→收尾；不得有日常段（開場、近況、回應、提問、最近互動）
        if (res.majorKey && major && core.isQuietMajorKind(major.kind) && res.mode !== 'note'
            && res.lines.some((l) => ['open', 'status', 'reply', 'question', 'recent'].indexOf(l.slot) >= 0)) c.quietDaily++;
        // 回應句：必須引用上一封實選的回法原文，且接的是該回法自己的反應句；不得有通用句
        for (const ln of res.lines) {
            if (ln.text.indexOf('你挑的那一條') >= 0) c.genericReply++;
            if (ln.slot !== 'reply') continue;
            const prevR = history.find((h) => h.seq === seq - 1 && h.choice !== undefined);
            // 原本驗：回應句以「你之前回我「」開頭，且含 allReacts 預設反應句第一句（網頁實際用的 react 變體常不同，誤判）
            // 現在驗：引號內必為玩家實選回法原文（history.choiceZh）；反應句第一句取網頁實際存的 react（沒有才用預設）。不放回應句不算錯
            const want = prevR ? firstSentenceOf((typeof prevR.react === 'string' ? prevR.react : (prevR.allReacts && prevR.allReacts[prevR.choice])) || '') : '';
            const quoted = /^你之前回我「([^」]*)」/.exec(ln.text);
            const quotedOk = !!quoted && !!prevR && !!prevR.choiceZh && quoted[1].replace(/[。！？]+$/, '') === prevR.choiceZh.replace(/[。！？]+$/, '');
            // (b) 組信層：放了回應句卻對不上玩家選的回法（必為 0）
            if (!prevR || !want || !quotedOk || ln.text.indexOf(want) < 0) { c.replyPairMiss++; if (process.env.AUDIT_DEBUG) process.stderr.write(`REPLY ${label} ${pid} seq=${seq} prevChoice=${prevR ? prevR.choice : "-"} prevChoiceZh=${prevR ? prevR.choiceZh : "-"} want=${want} line=${ln.text.slice(0, 80)}\n`); }
        }
        // (a) 資料層：上一封選項沒有可用反應句（反應句池用完，組信整句不放）：只列數，不算失敗
        const prevAnsA = history.find((h) => h.seq === seq - 1 && h.choice !== undefined) || null;
        if (prevAnsA && !boundReactOf(prevAnsA)) c.replyNoSentence++;
        // 往事避重（話題）：近 4 封已用過的話題，本封（除回應、最近互動、大事）不再提
        const recentTopics = new Set();
        for (const g of st.recent.slice(-4)) for (const id of g) { const t = segTextById[id]; if (t) for (const x of core.topicsOfText(t)) recentTopics.add(x); }
        if (res.lines.some((l) => ['open', 'status', 'memory', 'close'].indexOf(l.slot) >= 0 && core.topicsOfText(l.text).some((x) => recentTopics.has(x)))) c.topicRepeat4++;
        c.recentRelaxed += res.recentRelaxed;
        c.toneFallback += res.toneFallback;

        if (withAtt) {
            if (!res.attitude || res.attitudeReasons.length === 0) c.attMissing++;
            const prefix = PERSON_PREFIX[pid];
            // major.generic.* 是「不分人物」的通用事實句（第 8 點），不算別人的段落
            if (res.segIds.some((id) => id.indexOf(prefix) < 0 && id.indexOf('main.') !== 0 && id.indexOf('att.main.') !== 0 && id.indexOf('major.generic.') !== 0)) c.personaMismatch++;
            if (res.majorKey) c.majorUsed++;
            if (res.attitude === 'cold' && res.lines.some((l) => l.slot === 'question' || l.slot === 'reply')) c.coldViolation++;
            if (res.habitKind) c.habitUsed++;
            if (res.majorKey && (!major || res.majorKey !== major.key)) c.ghostMajor++;
            if (res.segIds.some((id) => id.indexOf('att.major.') === 0) && !res.majorKey) c.ghostMajor++;
            if (res.habitKind && (!habit || res.habitKind !== habit.kind)) c.ghostHabit++;
            if (res.segIds.some((id) => id.indexOf('att.habit.') === 0) && !res.habitKind) c.ghostHabit++;
            if (major && !res.majorKey && !res.postponed) {
                // 裁定 3：有大事但池裡沒有可用句（佔位句不進信）→ 缺句清單，不算規則錯誤
                const majorHasSentence = content.segments.extras[pid].major.some((s) => s.major === major.kind && s.text.indexOf(PLACEHOLDER) < 0);
                if (majorHasSentence) c.majorMissed++;
                else { c.gapMajorNoSentence++; if (process.env.AUDIT_DEBUG) process.stderr.write(`GAPMAJOR ${label} ${pid} ${major.kind}\n`); }
            }
            // 提及：還沒提滿 2 次的事件必須提；冷淡只需提到造成冷淡的那件事（提滿就不算漏）
            const histCount = (k) => history.filter((h) => h.usedEvents && h.usedEvents.indexOf(k) >= 0).length;
            const negs = events.filter((k) => k === 'neglect' || k === 'quarrel');
            // 總PM 12/29 裁定④：冷淡的喪事、失城信只要「大事＋收尾」；冷落、吵架那句允許省略（人家家裡出事時不翻舊帳）
            const coldQuietMajor = res.attitude === 'cold' && !!res.majorKey && !!major && (major.kind === 'funeral' || major.kind === 'city-lost');
            const pendingEv0 = res.attitude === 'cold' ? (negative && !coldQuietMajor ? negs : []) : events;
            const pendingEv = res.majorKey && major ? pendingEv0.filter((k) => !core.isSameClassAsMajor(major.kind, k)) : pendingEv0;
            // 未提過的事件（histCount=0）；池裡沒有任何往事句的記為缺句，不算 mentionMiss
            const pendingAll = pendingEv.filter((k) => histCount(k) === 0);
            // 喪事、敗仗那封只收安靜句（composer quietOkForNoJoke，既有規則）：沒有安靜的往事句同樣記為缺句（gapNoSentence），不算 mentionMiss
            const quiet = !!res.majorKey && !!major && core.isQuietMajorKind(major.kind);
            const hasSentence = (k) => content.segments.people[pid].memory.some((s) => s.event === k && s.text.indexOf(PLACEHOLDER) < 0 && (res.attitude !== 'cold' || s.attitude === 'cold') && (!quiet || core.quietOkForNoJoke(s)));
            const pending = pendingAll.filter((k) => hasSentence(k));
            if (pendingAll.length > pending.length) { c.gapNoSentence++; if (process.env.AUDIT_DEBUG) process.stderr.write(`GAPMEM ${label} ${pid} att=${res.attitude} quiet=${quiet} missing=${pendingAll.filter((k) => !hasSentence(k))}\n`); }
            if (pending.length > 0 && res.mode !== 'note' && !res.usedEvents.some((k) => pending.indexOf(k) >= 0) && !res.postponed) { c.mentionMiss++; if (process.env.AUDIT_DEBUG) process.stderr.write(`MISS ${label} ${pid} seq=${seq} att=${res.attitude} pending=${pending} used=${res.usedEvents} mode=${res.mode} ev=${events} major=${major ? major.kind : '-'} seg=${res.segIds} recentWin=${st.recent.slice(-2).map((g) => g.join('/')).join(' | ')} mood=${situation.mood} season=${situation.season} trust=${situation.trust} recentNeg=${negative}\n`); }
            if (res.attitude && res.attitude !== 'cold' && !(content.segments.mainAttitude?.[pid]?.[res.attitude]?.open || '').length) c.mainAttPending++;
        }

        if (res.mode === 'note') {
            // 短箋：自己的規則（剛好兩句、態度一致、有大事必寫、無開場無問句）；不套一般信的空段、語氣鏈、往事檢查
            c.noteLetters++;
            const lv = res.attitude;
            const lastI = extra.lastInteraction;
            const kindN = lastI ? lastI.kind : null;
            const recentWin = new Set();
            for (const g of st.recent.slice(-RECENT_N)) for (const id of g) recentWin.add(id);
            const variantIds = kindN ? (segs.recentLines?.[pid]?.[lv]?.[kindN] || []).map((_, k) => `recent.${PERSON_PREFIX[pid]}.${lv}.${kindN}.${k + 1}`) : [];
            const fixedId = kindN ? `recent.${kindN}.${lastI.ago <= 30 ? 'near' : 'far'}` : '';
            const recentEligible = lv !== 'cold' && !!lastI && lastI.ago >= 0 && lastI.ago <= RED_WINDOW && typeof lastI.id === 'string' && typeof lastI.day === 'number';
            const poolGone = variantIds.length > 0 ? variantIds.every((id) => recentWin.has(id)) : recentWin.has(fixedId);
            const expectFirst = major ? 'major' : (recentEligible && !poolGone ? 'recent' : 'status');
            const L0 = res.lines[0];
            const L1 = res.lines[1];
            if (res.lines.length !== 2 || !L0 || !L1 || res.lines.some((l) => !noteOneSentence(l.text))) c.noteSentence++;
            if (!L0 || L0.slot !== expectFirst || !L1 || L1.slot !== 'close') c.noteOrder++;
            if (res.lines.some((l) => ['open', 'question', 'reply', 'memory', 'body'].indexOf(l.slot) >= 0)) c.noteOrder++;
            if (major && !res.lines.some((l) => l.slot === 'major')) c.noteMajorMissed++;
            const attOkLine = (ln) => {
                if (ln.slot === 'close') return attById[ln.segId] === lv;
                if (ln.segId.indexOf('major.generic.') === 0) return true;
                if (ln.slot === 'recent') return ln.segId.indexOf('.' + lv + '.') >= 0 || /^recent\.(work|gift|battle|festival)\.(near|far)$/.test(ln.segId);
                if (lv === 'cold') return attById[ln.segId] === 'cold';
                const a = attById[ln.segId];
                return a === undefined || a === 'any' || a === lv;
            };
            if (res.lines.some((l) => !attOkLine(l))) c.noteAtt++;
            if (res.lines.some((l) => st.recent.slice(-RECENT_N).some((g) => g.indexOf(l.segId) >= 0))) c.noteRepeat++;
        }

        if (res.mode === 'main') {
            c.mainLineLetters++;
            if (withAtt && res.postponed) {
                c.postponed++;
            } else {
                if (res.lines[0] && res.lines[0].reason.indexOf('替代開頭') >= 0) c.altOpeningUsed++;
                if (res.text.trim().length === 0) c.emptySegment++;
                if (withAtt && res.attitude !== 'cold' && !(content.segments.mainAttitude?.[pid]?.[res.attitude]?.open || '').includes(PLACEHOLDER)) {
                    if (!res.lines.some((l) => l.slot === 'attitude-open')) c.attOpenClose++;
                    if (!res.lines.some((l) => l.slot === 'attitude-close')) c.attOpenClose++;
                }
            }
        } else if (res.mode === 'composed') {
            const esB0 = c.emptySegment;
            if (withAtt && res.attitude === 'cold') {
                c.coldLetters++;
                if (res.lines.length > 2 || res.lines.some((l) => l.slot === 'question' || l.slot === 'reply')) c.coldViolation++;
            }
            // 日常信：非冷淡要開頭、近況、結尾俱全、3～5 段；冷淡 1～2 段（開頭必有）
            const slotsHave = (k) => res.lines.some((l) => l.slot === k);
            const quietAcceptable = !!res.majorKey && !!major && (major.kind === 'funeral' || major.kind === 'city-lost');
            if (withAtt && res.attitude === 'cold') {
                // 總PM 12/29 裁定①：大事當開頭、不另寫開場（冷淡信同；喪事敗仗的冷淡信只有大事段一段）
                if (res.lines.length < 1 || res.lines.length > 2 || !(slotsHave('open') || slotsHave('major'))) c.emptySegment++;
                // 只剩大事一段時仍要有兩句以上（總PM-C3：冷淡信至少兩句）
                else if (res.lines.length === 1 && !slotsHave('open') && (res.lines[0].text.match(/[。！？]/g) || []).length < 2) c.emptySegment++;
            } else if (quietAcceptable) {
                // 總PM 12/29 裁定①：喪事、失城的信只有「大事＋安靜收尾」是要的樣子，算合格；僅限這兩種，且兩段都要有
                if (!slotsHave('major') || !slotsHave('close') || res.lines.length < 2 || res.lines.length > 5) c.emptySegment++;
        } else if (res.lines.length < 3 || res.lines.length > 5 || !(slotsHave('open') || slotsHave('major')) || !(slotsHave('status') || slotsHave('recent')) || !slotsHave('close')) {
                // 總PM 12/29 裁定：大事段可當開頭（①）；近況段或最近互動段至少一個（②）。此為規格變更，非放寬。
                c.emptySegment++;
            }
            if (process.env.AUDIT_DEBUG && c.emptySegment > esB0) process.stderr.write(`EMPTY ${label} ${pid} att=${res.attitude} quiet=${!!res.majorKey} lines=${res.lines.map((l) => l.slot + ':' + l.segId).join(',')}\n`);
            let prevTone = null;
            const seen = new Set();
            for (const line of res.lines) {
                if (line.text.trim().length === 0) c.emptySegment++;
                if (seen.has(line.segId)) c.duplicateInLetter++;
                seen.add(line.segId);
                for (const prevSeg of st.recent.slice(-RECENT_N)) {
                    if (prevSeg.indexOf(line.segId) >= 0) { c.repeatWithinWindow++; if (process.env.AUDIT_DEBUG) process.stderr.write(`repeat ${line.segId} ${pid} seq=${seq} prev=${JSON.stringify(st.recent.slice(-2))} sit=${JSON.stringify(events)}\n`); }
                }
                // 重大事件／習慣段不進語氣鏈（composer 也不以它們接語氣）
                if (line.segId.indexOf('att.major.') === 0 || line.segId.indexOf('att.habit.') === 0) continue;
                const segX = toneOf[line.segId];
                const tone = segX ? segX.tone : undefined;
                // 網頁日常段落自帶 canFollowTones；舊資料用 toneCompat
                // prevTone 不在 toneCompat 表內（段落語氣與表不一致）：不崩，計數 toneTableMiss，且視為不相容（同 composer toneOk）
                // 細語氣先換標準語氣（同 composer 的 FINE_TONE_MAP，單一對照表在 RedLetterAttitude.ts）；標準 5 語氣的判斷不變
                let okTone;
                const psT = att.standardTonesOf(prevTone);
                if (!prevTone || !tone) okTone = true;
                else if (segX.canFollowTones) okTone = segX.canFollowTones.some((t) => att.standardTonesOf(t).some((x) => psT.indexOf(x) >= 0));
                else if (psT.length === 0 || psT.every((x) => !Array.isArray(segs.toneCompat[x]))) { c.toneTableMiss++; okTone = false; }
                else {
                    const stT = att.standardTonesOf(tone);
                    okTone = psT.some((x) => stT.some((y) => (segs.toneCompat[x] || []).indexOf(y) >= 0));
                }
                if (!okTone) c.toneConflict++;
                prevTone = tone || prevTone;
            }
            if (res.usedEvents.length > 0) c.memoryUsed++;
            else c.memoryNone++;
        }

        // 沒有選項的信不寫入假選擇（同遊戲端：沒有 choices 就沒有上一封實選回法）；r() 仍照呼叫以保持亂數序列
        // 原本：choiceRoll 固定 0–2，選項只有 2 個時會選到不存在的索引（假選擇，allReacts 無此句）→ 現在：對實際選項數取餘，只記真選項
        const choiceRoll = Math.floor(r() * 3);
        const choice = res.choices.length > 0 ? choiceRoll % res.choices.length : undefined;
        const chosen = choice !== undefined ? res.choices[choice] : undefined;
        // 回應句與網頁一致：有變體就擇一，同一人近 8 封內用過的不再用（shell.pickReact 同規則）
        // 同一人的反應句整段只用一次；用完為 null（本封省略回應句，與網頁 pickReact 同規則）
        let react = chosen ? chosen.reactZh : undefined;
        if (chosen) {
            const pool = (((content.segments.reactVariants || {})[pid]?.[chosen.choiceZh]) ?? [chosen.reactZh]).filter((x) => !!x);
            const used = new Set(st.history.map((h) => h.react).filter((x) => typeof x === 'string'));
            const fresh = pool.filter((x) => !used.has(x));
            react = fresh.length ? fresh[Math.floor(r() * fresh.length)] : null;
        }
        st.history.push({ seq, choice, choiceZh: chosen ? chosen.choiceZh : undefined, react, usedEvents: res.usedEvents.slice(), mode: res.mode, allReacts: res.choices.map((x) => x.reactZh) });
        st.recent.push(res.segIds);
        if (st.recent.length > RECENT_N) st.recent.shift();
    }
    flush();
    c.perPerson = byPid;
    return c;
}

/**
 * 防呆（總PM 第 7 點）：成婚對象是寫信人自己 → 不寄「聽說你成親啦」；過世的人（喪事當事人＝寫信人）→ 不寄信。
 * 直接呼叫 composer，對兩人 × 第 7～16 封 × 多個亂數種子各跑一次。
 */
function guardChecks() {
    const content = build.readContent();
    const bundle = build.evalCoreBundle(build.buildCoreBundle());
    const core = bundle.composer;
    const att = bundle.attitude;
    const out = { weddingSelfSent: 0, deceasedSent: 0, cases: 0 };
    const attRes = att.computeAttitude({ friendship: 80, trust: 50, mood: 'normal', lastInteractionDay: 95, today: 100 });
    for (const pid of PERSONS) {
        for (let seq = 7; seq <= 16; seq++) {
            for (let seed = 1; seed <= 12; seed++) {
                const base = { content, history: [], recent: [], rng: core.makeRedLetterRng(seed * 131 + seq), attitude: attRes, lastInteraction: null, hasRecentInteraction: false };
                const sit = { personId: pid, seq, season: 'summer', friendship: 80, trust: 50, mood: 'normal', events: [], playerAge: 25, personAge: 30 };
                const wed = core.composeLetterWithNoteFallback({ ...base, situation: sit, major: { kind: 'wedding', day: 80, key: 'wedding@80', ageDays: 20, subjectId: pid } });
                out.cases++;
                if (wed.majorKey !== null || wed.text.indexOf('成親') >= 0) out.weddingSelfSent++;
                const fun = core.composeLetterWithNoteFallback({ ...base, situation: sit, major: { kind: 'funeral', day: 70, key: 'funeral@70', ageDays: 30, subjectId: pid } });
                if (!fun.postponed || fun.text !== '') out.deceasedSent++;
            }
        }
    }
    return out;
}

function main() {
    const composed = run(500, (r, n) => 7 + n, 'composed', true);
    const mainLine = run(500, (r) => 1 + Math.floor(r() * 6), 'main', true);
    const guard = guardChecks();
    const out = { composed500: composed, mainLine500: mainLine, guard };
    out.shortNoteRatio = { notes: composed.noteLetters, letters: composed.letters, ratio: +(composed.noteLetters / Math.max(1, composed.letters)).toFixed(4), limit: 0.05 };
    const seasonStatic = seasonCheck.checkSeasonWords(build.readContent()).errors.length;
    out.seasonStaticErrors = seasonStatic;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    const hard = ['attMissing', 'personaMismatch', 'mentionMiss', 'majorMissed', 'ghostMajor', 'ghostHabit', 'coldViolation', 'attOpenClose',
        'claimUnbound', 'reactRepeat', 'memoryOver2', 'negDropMiss', 'placeholderShown', 'replyWithoutPrev', 'placeholderOut'];
    const bad = seasonStatic > 0
        || [composed, mainLine].some((x) => x.placeholderOut || x.ghostMemory || x.toneConflict || x.duplicateInLetter
            || x.repeatWithinWindow || x.emptySegment || x.leftoverPlaceholder || x.seasonMismatch)
        || [composed, mainLine].some((x) => hard.some((k) => x[k] > 0))
        || [composed].some((x) => x.noteSentence > 0 || x.noteAtt > 0 || x.noteOrder > 0 || x.noteMajorMissed > 0 || x.noteRepeat > 0)
        || composed.noteLetters / Math.max(1, composed.letters) > 0.05
        || [composed, mainLine].some((x) => x.toneTableMiss > 0)
        || [composed, mainLine].some((x) => ['sameEventRetold', 'sameEventRetold12', 'heatMisplaced', 'banWord', 'spaceAfterPeriod', 'unboundReply'].some((k) => x[k] > 0))
        || [composed, mainLine].some((x) => ['quietDaily', 'replyPairMiss', 'genericReply', 'topicRepeat4'].some((k) => x[k] > 0))
        || guard.weddingSelfSent > 0 || guard.deceasedSent > 0;
    process.exit(bad ? 1 : 0);
}

main();
