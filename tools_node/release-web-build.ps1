# release-web-build.ps1
# Web playtest build one-shot wrapper. Real logic: tools_node/release-web-build.js
# (kept in a UTF-8 JS file because Windows PowerShell 5.1 misreads BOM-less UTF-8 Chinese).
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools_node/release-web-build.ps1 -Ref origin/master -Tag 1207-a -DryRun
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools_node/release-web-build.ps1 -Ref origin/master -Tag 1207-a
#
# Options: -Owner <name>  -KeepWorktree  -TimeoutMinutes <n>  -DryRun
# See docs/web-release-build.md for the full flow and safety rules.

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string]$Ref,
    [Parameter(Mandatory = $true)] [string]$Tag,
    [string]$Owner = 'ClaudeCode_claude-haiku-5-5',
    [int]$TimeoutMinutes = 40,
    [switch]$DryRun,
    [switch]$KeepWorktree
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$script = Join-Path $root 'release-web-build.js'

$nodeArgs = @($script, '--ref', $Ref, '--tag', $Tag, '--owner', $Owner, '--timeout-minutes', "$TimeoutMinutes")
if ($DryRun) { $nodeArgs += '--dry-run' }
if ($KeepWorktree) { $nodeArgs += '--keep-worktree' }

& node @nodeArgs
exit $LASTEXITCODE
