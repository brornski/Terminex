# Run hidden at launch. Match the exact target so a different installation keeps its icon.
$ErrorActionPreference = 'Stop'
$directory = $env:TERMINEX_ICON_DIR
$name = 'Terminex-' + $env:TERMINEX_ICON_COLOR + '.ico'
$icon = Join-Path $directory $name
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $directory $env:TERMINEX_ICON_PACK))
try {
    $entry = $archive.GetEntry('Windows/' + $name)
    if (!$entry -or $entry.Length -gt 1MB) { throw 'Invalid icon in Terminex pack.' }
    if (!(Test-Path -LiteralPath $icon) -or (Get-Item -LiteralPath $icon).Length -ne $entry.Length) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $icon, $true)
    }
} finally { $archive.Dispose() }

$shell = New-Object -ComObject WScript.Shell
$folders = @(
    [Environment]::GetFolderPath('DesktopDirectory')
    [Environment]::GetFolderPath('Programs')
    [Environment]::GetFolderPath('Startup')
    (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar')
)
$changed = $false
foreach ($folder in $folders) {
    if (!$folder -or !(Test-Path -LiteralPath $folder)) { continue }
    foreach ($file in Get-ChildItem -LiteralPath $folder -Filter '*.lnk' -File) {
        $link = $shell.CreateShortcut($file.FullName)
        if ($link.TargetPath -eq $env:TERMINEX_ICON_TARGET -and $link.IconLocation -ne ($icon + ',0')) {
            $link.IconLocation = $icon + ',0'
            $link.Save()
            $changed = $true
        }
    }
}
if ($changed) { Write-Output "changed" }
