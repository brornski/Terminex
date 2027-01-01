# Run after the Windows x64 release build. Only these files belong in the portable download.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
& node (Join-Path $PSScriptRoot 'check-terminex-icon.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Terminex icon check failed.' }
$out = Join-Path $root 'artifacts'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$destination = Join-Path $out 'Terminex-Windows-x64.zip'
$temporary = Join-Path $out ([guid]::NewGuid().ToString() + '.zip')
$payload = [ordered]@{
    'termexo.exe' = 'src-tauri/target/release/termexo.exe'
    'conpty.dll' = 'src-tauri/vendor/conpty/conpty.dll'
    'OpenConsole.exe' = 'src-tauri/vendor/conpty/OpenConsole.exe'
    'icons/128x128.png' = 'src-tauri/icons/128x128.png'
    'Terminex-12-Icons.zip' = 'src-tauri/icons/Terminex-12-Icons.zip'
    'Terminex-Circle-Icons.zip' = 'src-tauri/icons/Terminex-Circle-Icons.zip'
    'Terminex-Colors.zip' = 'src-tauri/icons/Terminex-Colors.zip'
    'LICENSE' = 'LICENSE'
    'ConPTY.md' = 'src-tauri/vendor/conpty/README.md'
    'Third-party-licenses.txt' = 'apps/desktop-ui/dist/desktop-ui/3rdpartylicenses.txt'
}
try {
    $zip = [IO.Compression.ZipFile]::Open($temporary, 'Create')
    try {
        foreach ($item in $payload.GetEnumerator()) {
            $file = Join-Path $root $item.Value
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, $item.Key) | Out-Null
        }
    } finally { $zip.Dispose() }

    $zip = [IO.Compression.ZipFile]::OpenRead($temporary)
    try {
        foreach ($item in $payload.GetEnumerator()) {
            $entry = $zip.GetEntry($item.Key)
            $stream = $entry.Open()
            try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($hash -ne (Get-FileHash -LiteralPath (Join-Path $root $item.Value)).Hash) {
                throw "Packaged file differs from the build: $($item.Key)"
            }
        }
    } finally { $zip.Dispose() }
    Move-Item -LiteralPath $temporary -Destination $destination -Force
    Get-FileHash -LiteralPath $destination
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}
