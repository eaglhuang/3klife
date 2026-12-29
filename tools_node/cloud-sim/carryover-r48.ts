/* eslint-disable */
// 複製到工作樹 tests/zzCarryOverR48.ts 直接執行（由 r47-acceptance.sh 段 6 呼叫）。
// 同一程序內判定：(a) 塞待領離隊禮與「玩家拿掉主將」旗標；(b) 同一局、拿掉 npcPlayerId 的快照 applySnapshot → 保留；(c) 明確不同 npcPlayerId → 清掉。
// 欄位 _pendingPartingClaims／_vacantLeadChecked 為 GameSession 的一般 private 欄位（執行期可寫），未用其他注入。
// 結束碼：全綠→0；任一紅或例外→1。
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const lines: string[] = [];
let red = 0;
function judge(ok: boolean, label: string): void {
    if (!ok) red += 1;
    lines.push(`${ok ? '綠' : '紅'} ${label}`);
}

function fill(session: GameSession): void {
    const raw = session as any;
    raw._pendingPartingClaims = [{ bundleId: 'r48-bundle', grantKey: 'r48-key', source: {} }];
    raw._vacantLeadChecked = true;
}

async function main(): Promise<void> {
    const session = new GameSession(4826);
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    const raw = session as any;

    // (a) 先塞待領離隊禮與拿掉主將旗標
    fill(session);
    judge(raw._pendingPartingClaims.length === 1 && raw._vacantLeadChecked === true, '(a) 預置：待領離隊禮 1 筆、缺主將旗標 true');

    // (b) 同一局：拿掉 npcPlayerId 的快照（incoming 為 null → 同一局）
    const stripped: any = JSON.parse(JSON.stringify(session.createSnapshot()));
    delete stripped.npcPlayerId;
    judge(!('npcPlayerId' in stripped), '(b) 前置：快照已拿掉 npcPlayerId');
    await session.applySnapshot(stripped);
    judge(raw._pendingPartingClaims.length === 1, '(b) 同一局拿掉 npcPlayerId 重讀：待領離隊禮保留');
    judge(raw._vacantLeadChecked === true, '(b) 同一局拿掉 npcPlayerId 重讀：缺主將旗標保留');

    // (c) 明確不同 npcPlayerId → 清掉
    const prevId = session.npcPlayerId;
    const otherId = 'npc-r48-other-save';
    judge(prevId !== otherId, '(c) 前置：目標 npcPlayerId 與目前不同');
    fill(session);
    const other: any = JSON.parse(JSON.stringify(session.createSnapshot()));
    other.npcPlayerId = otherId;
    await session.applySnapshot(other);
    judge(raw._pendingPartingClaims.length === 0, '(c) 明確不同 npcPlayerId：待領離隊禮清空');
    judge(raw._vacantLeadChecked === false, '(c) 明確不同 npcPlayerId：缺主將旗標回 false');
}

main().then(
    () => {
        for (const l of lines) process.stdout.write(l + '\n');
        process.stdout.write(`r48 段6 同程序判定：紅 ${red} 項\n`);
        process.exit(red === 0 ? 0 : 1);
    },
    (e) => {
        for (const l of lines) process.stdout.write(l + '\n');
        process.stdout.write('紅 例外：' + String(e && (e as Error).stack || e).slice(0, 800) + '\n');
        process.exit(1);
    },
);
