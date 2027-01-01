# Runs one build or test command at below-normal priority with the Microsoft C++ tools ready.
#
#   powershell -File scripts\quiet-build.ps1 <log file> <command...>
#
# PATH is cleaned for this process only: one stray quotation mark in it stops VsDevCmd.bat and
# hides every program listed after it. The exit code is the command's own.
# $args rather than param(): the command's own --flags must pass through untouched.
if ($args.Count -lt 2) { 'usage: quiet-build.ps1 <log file> <command...>'; exit 2 }
$Log = $args[0]
$Command = $args[1..($args.Count - 1)]
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$env:Path = (($env:Path -replace '"', '') -split ';' | Where-Object { $_ }) -join ';'
$env:Path = "$env:Path;${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer"
if (-not $env:CARGO_BUILD_JOBS) { $env:CARGO_BUILD_JOBS = '6' }
$env:CARGO_TERM_COLOR = 'never'
# Children inherit this, so the compilers it starts stay out of the way too.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
Set-Location $root
$line = ($Command -join ' ')
cmd.exe /d /c "$line > `"$Log`" 2>&1"
$code = $LASTEXITCODE
Get-Content $Log -Tail 30
"exit code: $code"
exit $code
