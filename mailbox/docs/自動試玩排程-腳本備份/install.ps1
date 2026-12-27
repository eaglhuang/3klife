# 3KLife 自動試玩排程：安裝（可重複執行，會覆蓋同名排程）
# 排程名稱 3KLife-AutoPlaytest；每 1 小時；目前登入的使用者、一般權限、只在登入時執行（不存密碼）；
# 視窗隱藏；已在執行就不開新的；低優先權；執行上限 90 分鐘；不喚醒電腦。
$ErrorActionPreference = 'Stop'
$TaskName = '3KLife-AutoPlaytest'
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Script = Join-Path $Dir 'check-and-play.js'
if (-not (Test-Path $Script)) { throw "找不到 $Script" }

$node = (Get-Command node.exe -ErrorAction Stop).Source   # 用完整路徑
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

# 用 conhost --headless 包住 node，避免跳出黑色主控台視窗（Windows 11 支援）
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$action = New-ScheduledTaskAction -Execute $conhost `
    -Argument ('--headless "{0}" "{1}"' -f $node, $Script) `
    -WorkingDirectory $Dir

# 登入時跑一次，之後每小時一次
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) `
    -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$triggers = @($logon, $hourly)

# 一般權限、只在使用者登入時執行，不存密碼
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet `
    -Hidden `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 90) `
    -DontStopIfGoingOnBatteries `
    -AllowStartIfOnBatteries `
    -DontStopOnIdleEnd
$settings.WakeToRun = $false
$settings.Priority = 7   # 低於一般（數字越大優先權越低）

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers `
    -Principal $principal -Settings $settings `
    -Description '3KLife 自動試玩：每小時看線上版本，有新版就試玩並寄信到 mailbox。維護說明見 mailbox/docs/自動試玩排程-維護說明.md。' `
    -Force | Out-Null

$t = Get-ScheduledTask -TaskName $TaskName
$i = Get-ScheduledTaskInfo -TaskName $TaskName
"已安裝：$($t.TaskName)｜狀態 $($t.State)｜執行身分 $($t.Principal.UserId)｜上次結果碼 $($i.LastTaskResult)｜下次 $($i.NextRunTime)"
