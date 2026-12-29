/*
 * f2-32-2-sim.ts — 直式大街（820×1180）8 人走動/聊天量測（32-2 overlap 補丁驗證）
 *
 * 執行法（在 worktree 根目錄）：
 *   node_modules/.bin/ts-node --transpile-only -r ./tests/register-cc-test-stub.js \
 *     -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json <本檔>
 * 對照：tree 為 674c624c5 原碼；補丁：先 git apply --index --unidiff-zero 套 f2-32-1-date，再套 f2-32-2-overlap。
 *
 * 真的場景方法（從 LifeProtoScene.prototype 取，this 為 Object.create 出來的實例）：
 *   - motionField()：真的。內含 camK / isStreetPortrait / isBigHeadStreet / feetBand / streetWorldW，也都是真的
 *   - streetWorldW()：真的（用來算 layout 寬）
 * 真的純邏輯（LifeStreetMotion / LifeStreetModel）：
 *   - tickChat（選配對、走近、聊天、道別）、planStrolls（派散步）、fillViewTargets（鏡頭內 4 人）、
 *     pickStrollTarget（選散步點）、clearance、stepWalker、setWalkTarget、createWalker
 * 替身／省略（與場景 updateMotion 不同處）：
 *   - 沒跑場景的 tick 迴圈本體（stepDailyActs、tickHabit、storyHold、mail keepOut、viewSnapSec 瞬移）
 *   - scoreOf 用 undefined（場景是 pickMiniFor 的親密度分數，這裡等於「挑最近的一對」）
 *   - held / stopped 全部 false；所有人 arrived=true、directed=true（stepWalker 用 stationary）
 *   - scene 的 this.layout 用 layoutStreet(streetWorldW(), h, 真的 streetJson) 代替（場景 relayout 還有額外加工）
 *   - panX=0（不是場景的 clampPan 初始值）
 *   - Math.random 換成 mulberry32 種子亂數
 *   - 步長 DT=0.05 秒，模擬 180 秒
 * 量測定義：
 *   ① 「選不到散步點而原地不動」：某人 phase=idle、非聊天，且此刻 pickStrollTarget 選出的點
 *      對其他人的 clearance 有任一 < 0（即太擠、沒有空位）。連續這樣 ≥60 秒為一次「人次」。
 *      回報：人次（每人每段只算一次）與最長連續秒數。
 *   ② 聊天配對次數：tickChat 回傳的 kind='meet' 事件數。
 *   ③ 兩人重疊總秒數：每組 (i<j) 在某 tick 同時滿足 |dx|<W 且 |dy|<H 即算重疊 DT 秒；W=H=bigHeadSize(h)
 *      （畫出來的頭寬／頭高，不是間距 bodyW）。名牌不算。回報 Σ 組×秒。
 */
import * as path from 'path';

const ROOT = process.cwd();
const A = (p: string): string => path.join(ROOT, 'assets/scripts', p);
const { LifeProtoScene } = require(A('ui/life/cocos/LifeProtoScene'));
const Motion = require(A('ui/life/LifeStreetMotion'));
const Model = require(A('ui/life/LifeStreetModel'));
const Style = require(A('ui/life/LifeStreetStyle'));
const streetJson = require(path.join(ROOT, 'assets/resources/data/life-proto-street.json'));

const ROWS = [0.1, 0.45, 0.9];

function mulberry(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function run(seed: number, W = 820, H = 1180, SIM = 180, DT = 0.05) {
    const rnd = mulberry(seed);
    Math.random = rnd;
    const probe = mulberry(seed * 7 + 1);

    const scene: any = Object.create(LifeProtoScene.prototype);
    scene.opts = { visit: {} };
    scene.practiceSceneId = 'mkt_street';
    scene.cfg = streetJson;
    scene.w = W;
    scene.h = H;
    scene.panX = 0;
    scene.camY = 0;
    const ww: number = scene.streetWorldW();
    scene.layout = Model.layoutStreet(ww, H, streetJson);
    const field = scene.motionField();
    const L = scene.layout;
    const cw = streetJson.walk;
    const headW: number = Style.bigHeadSize(H);
    const yardAll = { x: L.ground.x, y: L.ground.y, w: L.ground.w, h: L.ground.h };

    const people: any[] = [];
    for (let i = 0; i < 8; i++) {
        const x = field.viewL + (field.viewR - field.viewL) * rnd();
        const y = field.y0 + (field.y1 - field.y0) * ROWS[Math.floor(rnd() * 3)];
        const w = Model.createWalker(Math.max(field.x0, Math.min(field.x1, x)), y);
        w.idleLeft = cw.idleMinSec + (cw.idleMaxSec - cw.idleMinSec) * rnd();
        people.push({ id: `p${i}`, walker: w, held: false, stopped: false });
    }
    const claim = (p: any) => (p.walker.phase === 'walk' && !p.stopped ? { x: p.walker.tx, y: p.walker.ty } : { x: p.walker.x, y: p.walker.y });

    const state = Motion.createMotionState();
    let meets = 0, ends = 0, aborted = 0;
    const runCur: Record<string, number> = {};
    const runMax: Record<string, number> = {};
    let n60 = 0;
    const over60: Record<string, boolean> = {};
    let overlapSec = 0, overlapEp = 0;
    const prevOv: Record<string, boolean> = {};
    const steps = Math.round(SIM / DT);

    for (let s = 0; s < steps; s++) {
        const chatting = (p: any) => !!state.chat && (p.id === state.chat.aId || p.id === state.chat.bId);
        // 聊天配對／推進（真的）
        const step = Motion.tickChat(state, field, people, DT, {
            blocked: false, walkSpeed: cw.speedPxPerSec, rnd, scoreOf: undefined, hold: false,
        });
        for (const e of step.events) {
            if (e.kind === 'meet') meets++;
            if (e.kind === 'end') { ends++; if (e.aborted) aborted++; }
        }
        // 派散步（真的）
        Motion.planStrolls(state, field, people, DT, rnd);
        // 鏡頭內至少 4 人（真的 fillViewTargets）
        const movable = people.map((p: any) => (chatting(p) ? { ...p, held: true } : p));
        for (const m of Motion.fillViewTargets(field, movable, rnd)) {
            const p = people.find((x: any) => x.id === m.id);
            Model.setWalkTarget(p.walker, m.x, m.y);
            step.speeds[m.id] = cw.speedPxPerSec * 2;
        }
        // ① 探針：idle 且非聊天時，現在挑得到無重疊的點嗎（真的 pickStrollTarget，用獨立亂數不影響主流程）
        for (const p of people) {
            const idle = p.walker.phase === 'idle' && !chatting(p);
            let fail = false;
            if (idle) {
                const c = Motion.pickStrollTarget(field, p, people, probe);
                fail = people.some((o: any) => o.id !== p.id && Motion.clearance(field, c.x, c.y, claim(o).x, claim(o).y) < 0);
            }
            if (idle && fail) {
                runCur[p.id] = (runCur[p.id] ?? 0) + DT;
                runMax[p.id] = Math.max(runMax[p.id] ?? 0, runCur[p.id]);
                if (runCur[p.id] >= 60 && !over60[p.id]) { over60[p.id] = true; n60++; }
            } else {
                runCur[p.id] = 0;
                over60[p.id] = false;
            }
        }
        // 走路（真的 stepWalker；所有人 directed → stationary）
        for (const p of people) {
            Model.stepWalker(p.walker, DT, {
                speed: step.speeds[p.id] ?? cw.speedPxPerSec, idleMinSec: cw.idleMinSec, idleMaxSec: cw.idleMaxSec,
                stationary: true, yard: yardAll, headH: L.headH, wanderPx: 0, seed: p.id,
            });
        }
        // ③ 重疊（畫出來的頭寬／高）
        for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
            const a = people[i].walker, b = people[j].walker;
            const key = `${i}-${j}`;
            const ov = Math.abs(a.x - b.x) < headW && Math.abs(a.y - b.y) < headW;
            if (ov) { overlapSec += DT; if (!prevOv[key]) overlapEp++; }
            prevOv[key] = ov;
        }
    }
    const maxRun = Math.max(0, ...Object.values(runMax));
    return {
        seed, depth: field.depth ?? null, bodyW: +field.bodyW(field.y0).toFixed(1), headW: +headW.toFixed(1),
        c1_episodes: n60, c1_maxRunSec: +maxRun.toFixed(1),
        c2_meets: meets, ends: ends, aborted: aborted,
        c3_pairOverlapSec: +overlapSec.toFixed(1), c3_episodes: overlapEp,
    };
}

const seeds = [1, 2, 3];
for (const sd of seeds) console.log('RESULT ' + JSON.stringify(run(sd)));
