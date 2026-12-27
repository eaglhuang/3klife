# 3KLife 自動試玩排程：移除排程（只移除排程，不刪任何資料、紀錄、state、outbox）
$ErrorActionPreference = 'Stop'
$TaskName = '3KLife-AutoPlaytest'
if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    "已移除排程 $TaskName（資料夾與紀錄都保留）"
} else {
    "沒有排程 $TaskName，不用移除"
}
