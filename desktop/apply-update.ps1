$ErrorActionPreference = 'Stop'
$exe = $data.executable
$suffix = [guid]::NewGuid().ToString('N')
$candidate = "$exe.$suffix.new"
$backup = "$exe.$suffix.bak"
$replaced = $false
$started = $false

try {
    Write-Output 'ready'
    $running = Get-Process -Id $data.pid -ErrorAction SilentlyContinue
    if ($running -and -not $running.WaitForExit(30000)) { throw 'Mo3en is still running' }
    [IO.File]::Copy($data.installer, $candidate)
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($candidate)
    try {
        $digest = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '')
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
    if ($digest -ine $data.sha256) {
        throw 'Invalid update checksum'
    }
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        try {
            [IO.File]::Replace($candidate, $exe, $backup)
            $replaced = $true
            break
        } catch [IO.IOException] {
            if ($attempt -eq 39) { throw }
            Start-Sleep -Milliseconds 500
        }
    }
    Start-Process -FilePath $exe -ArgumentList $data.skipArgument -ErrorAction Stop
    $started = $true
} catch {
    Remove-Item -LiteralPath $data.manifest -Force -ErrorAction SilentlyContinue
    if ($replaced) {
        try {
            [IO.File]::Replace($backup, $exe, $null)
            $replaced = $false
        } catch {
            # Preserve the backup if rollback fails.
        }
    }
    if (-not (Get-Process -Id $data.pid -ErrorAction SilentlyContinue)) {
        Start-Process -FilePath $exe -ArgumentList $data.skipArgument -ErrorAction SilentlyContinue
    }
} finally {
    Remove-Item -LiteralPath $candidate -Force -ErrorAction SilentlyContinue
    if ($started -or -not $replaced) {
        Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
    }
    if ($started) {
        Remove-Item -LiteralPath $data.manifest, $data.installer -Force -ErrorAction SilentlyContinue
    }
}
