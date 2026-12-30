/**
 * run-replay-golden — 印出重演黃金檔雜湊（JSON），給 tools_node/run-replay-determinism.js 在 Node 與 Bun 各跑一次比對。
 * PROG-2-12378，SRV-14 第 8 章第 6 條、TC-SRV-BSAVE-12。
 */
import { computeReplayGolden } from './replayGoldenCases';

process.stdout.write(`${JSON.stringify(computeReplayGolden(), null, 2)}\n`);
