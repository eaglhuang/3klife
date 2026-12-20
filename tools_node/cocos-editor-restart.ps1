<#
.SYNOPSIS
Restart the Cocos Creator Editor that is running a given project (unattended use).

.DESCRIPTION
1. Finds CocosCreator.exe processes whose command line contains the project path.
   Other projects' Cocos editors are never touched.
2. Closes them: CloseMainWindow, wait up to 20 seconds, Stop-Process -Force if still running.
3. Starts the editor again with --project <Project>.
   Editor path = ExecutablePath of the closed process, or the default install path.
4. Polls every 10 seconds for up to 5 minutes until
   http://localhost:7456 returns 200 and the Cocos MCP port (from settings/mcp-server.json) accepts TCP.
   Prints READY or TIMEOUT.

Exit codes: 0 = READY (or dry run finished), 1 = TIMEOUT or error.

.PARAMETER DryRun
Only print which PIDs would be closed and which commands would run. Nothing is closed or started.

.PARAMETER Project
Project root. Default: C:\Users\User\3KLife
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [string]$Project = "C:\Users\User\3KLife",
  [string]$DefaultEditor = "C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe",
  [int]$CloseTimeoutSec = 20,
  [int]$PollIntervalSec = 10,
  [int]$PollTimeoutSec = 300,
  [int]$PreviewPort = 7456
)

$ErrorActionPreference = "Stop"

function Write-Log {
  param([string]$Message)
  Write-Output ("[cocos-restart] " + $Message)
}

function Test-PreviewServer {
  param([int]$Port)
  try {
    $resp = Invoke-WebRequest -Uri ("http://localhost:" + $Port) -UseBasicParsing -TimeoutSec 3
    return ([int]$resp.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Test-TcpPortOpen {
  param([int]$Port)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
    $ok = $async.AsyncWaitHandle.WaitOne(2000)
    if ($ok -and $client.Connected) {
      $client.EndConnect($async)
      return $true
    }
    return $false
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

try {
  $projectFull = [System.IO.Path]::GetFullPath($Project).TrimEnd('\')

  # Match the project path as a whole token (avoid C:\Users\User\3KLife2 matching C:\Users\User\3KLife).
  $pathPattern = [regex]::Escape($projectFull).Replace('\\', '[\\/]')
  $cmdPattern = '(?i)' + $pathPattern + '(?=["\s]|$)'

  $matched = @(Get-CimInstance -ClassName Win32_Process -Filter "Name='CocosCreator.exe'" |
    Where-Object { $_.CommandLine -and ($_.CommandLine -match $cmdPattern) })

  $editor = $DefaultEditor
  foreach ($p in $matched) {
    if ($p.ExecutablePath) { $editor = $p.ExecutablePath; break }
  }

  # Read MCP port from the project settings (optional).
  $mcpPort = $null
  $settingsPath = Join-Path $projectFull "settings\mcp-server.json"
  if (Test-Path -LiteralPath $settingsPath) {
    try {
      $mcpPort = [int]((Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json).port)
    } catch {
      $mcpPort = $null
    }
  }

  $startArgs = '--project "' + $projectFull + '"'

  if ($DryRun) {
    Write-Log "DRY RUN - nothing will be closed or started."
    Write-Log ("Project: " + $projectFull)
    if ($matched.Count -eq 0) {
      Write-Log "No CocosCreator.exe process matches this project; nothing to close."
    } else {
      foreach ($p in $matched) {
        Write-Log ("Would close PID " + $p.ProcessId + " : " + $p.ExecutablePath)
      }
      Write-Log ("Close method: CloseMainWindow, wait " + $CloseTimeoutSec + "s, then Stop-Process -Force if still running.")
    }
    Write-Log ("Editor path: " + $editor + $(if (Test-Path -LiteralPath $editor) { " (exists)" } else { " (NOT FOUND)" }))
    Write-Log ("Would run: Start-Process -FilePath `"" + $editor + "`" -ArgumentList '" + $startArgs + "' -WorkingDirectory `"" + $projectFull + "`"")
    if ($null -ne $mcpPort) {
      Write-Log ("MCP port from settings: " + $mcpPort)
    } else {
      Write-Log "MCP port: not found in settings/mcp-server.json (MCP check will be skipped)."
    }
    Write-Log ("Would poll every " + $PollIntervalSec + "s up to " + $PollTimeoutSec + "s: http://localhost:" + $PreviewPort + " must return 200" + $(if ($null -ne $mcpPort) { " and 127.0.0.1:" + $mcpPort + " must accept TCP" } else { "" }))
    exit 0
  }

  # 1. Close only the editor(s) running this project.
  $procs = @()
  foreach ($p in $matched) {
    $proc = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if ($proc) {
      Write-Log ("Closing PID " + $p.ProcessId)
      [void]$proc.CloseMainWindow()
      $procs += $proc
    }
  }

  if ($procs.Count -gt 0) {
    $deadline = (Get-Date).AddSeconds($CloseTimeoutSec)
    while ((Get-Date) -lt $deadline) {
      $alive = @($procs | Where-Object { -not $_.HasExited })
      if ($alive.Count -eq 0) { break }
      Start-Sleep -Milliseconds 500
    }
    foreach ($proc in $procs) {
      if (-not $proc.HasExited) {
        Write-Log ("PID " + $proc.Id + " still running after " + $CloseTimeoutSec + "s; Stop-Process -Force")
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
      }
    }
  } else {
    Write-Log "No running editor for this project; starting fresh."
  }

  # 2. Start the editor again.
  if (-not (Test-Path -LiteralPath $editor)) {
    Write-Log ("ERROR: editor not found: " + $editor)
    exit 1
  }
  Write-Log ("Starting: " + $editor + " " + $startArgs)
  Start-Process -FilePath $editor -ArgumentList $startArgs -WorkingDirectory $projectFull

  # 3. Poll until ready or timeout.
  if ($null -eq $mcpPort) {
    Write-Log "MCP port not found in settings; MCP check skipped."
  }
  $deadline = (Get-Date).AddSeconds($PollTimeoutSec)
  $ready = $false
  while ($true) {
    $previewOk = Test-PreviewServer -Port $PreviewPort
    $mcpOk = $true
    if ($null -ne $mcpPort) { $mcpOk = Test-TcpPortOpen -Port $mcpPort }
    if ($previewOk -and $mcpOk) { $ready = $true; break }
    if ((Get-Date) -ge $deadline) { break }
    Start-Sleep -Seconds $PollIntervalSec
  }

  if ($ready) {
    Write-Log ("READY (preview http://localhost:" + $PreviewPort + " = 200" + $(if ($null -ne $mcpPort) { ", MCP port " + $mcpPort + " open" } else { "" }) + ")")
    exit 0
  }
  Write-Log ("TIMEOUT after " + $PollTimeoutSec + "s: preview " + $PreviewPort + " or MCP port not ready.")
  exit 1
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
}
