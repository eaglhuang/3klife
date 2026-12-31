'use strict';

// PROG-2-12822: read-only helpers for the stale-lock listing and conflict hints.
// Nothing here releases or modifies a lock.

const STALE_HOURS = 24;

function formatStaleLocks(rows) {
  const lines = [];
  if (!rows || rows.length === 0) {
    lines.push(`✅ 沒有超過 ${STALE_HOURS} 小時的鎖`);
  } else {
    lines.push(`⏳ 超過 ${STALE_HOURS} 小時的鎖（${rows.length} 個）：`);
    lines.push('  任務 | 持有者 | 鎖齡(小時) | 鎖檔 | 鎖檔存在 | 工作目錄');
    for (const row of rows) {
      const worktree = row.worktree || '未知';
      const exists = row.lockFileExists ? '是' : '否';
      const reservation = row.reservationOnly ? ' (reservation-only)' : '';
      lines.push(`  ${row.taskId}${reservation} | ${row.agentName || '未知'} | ${row.ageHours} | ${row.lockFile} | ${exists} | ${worktree}`);
    }
  }
  lines.push('※ 此清單只供檢視，不會自動解鎖。解鎖須由持有者本人或經協調者決定。');
  return lines.join('\n');
}

function conflictNextStep() {
  return '下一步：先聯絡持有者，或改做別的工作。';
}

module.exports = { STALE_HOURS, formatStaleLocks, conflictNextStep };
