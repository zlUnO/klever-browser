param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("validate", "bump", "diff", "pack-ui", "prep-exe", "sums")]
    [string]$Action,
    [string]$Version = ""
)

$ErrorActionPreference = "Stop"

function Normalize-Ver([string]$v) {
    return $v.Trim().TrimStart("v", "V")
}

switch ($Action) {
    "validate" {
        $v = Normalize-Ver $Version
        if ($v -notmatch "^\d+\.\d+\.\d+$") {
            Write-Host "[ERROR] Expected strict SemVer (e.g. 2.2.10), got: $Version" -ForegroundColor Red
            exit 1
        }
        Write-Output $v
        exit 0
    }

    "bump" {
        $v = Normalize-Ver $Version
        if ($v -notmatch "^\d+\.\d+\.\d+$") {
            Write-Host "[ERROR] Invalid SemVer: $Version" -ForegroundColor Red
            exit 1
        }
        $csproj = "Klever.csproj"
        if (Test-Path $csproj) {
            $c = Get-Content $csproj -Raw -Encoding UTF8
            $n = [regex]::Replace($c, "<Version>.*?</Version>", "<Version>$v</Version>")
            if ($n -ne $c) {
                [System.IO.File]::WriteAllText((Resolve-Path $csproj), $n, (New-Object System.Text.UTF8Encoding($false)))
                Write-Host "  Klever.csproj -> v$v" -ForegroundColor Green
            } else {
                Write-Host "  Klever.csproj already at v$v"
            }
        } else {
            Write-Host "[ERROR] Klever.csproj not found." -ForegroundColor Red
            exit 1
        }

        $readme = "README.md"
        if (Test-Path $readme) {
            $r = Get-Content $readme -Raw -Encoding UTF8
            $today = (Get-Date).ToString("yyyy-MM-dd")
            $r2 = [regex]::Replace($r, "(<!-- KLEVER_VERSION -->).*?(<!-- /KLEVER_VERSION -->)", "`${1}v$v`$2")
            $r2 = [regex]::Replace($r2, "(<!-- KLEVER_DATE -->).*?(<!-- /KLEVER_DATE -->)", "`${1}$today`$2")
            if ($r2 -ne $r) {
                [System.IO.File]::WriteAllText((Resolve-Path $readme), $r2, (New-Object System.Text.UTF8Encoding($false)))
                Write-Host "  README.md updated (v$v, $today)" -ForegroundColor Green
            }
        }
        exit 0
    }

    "diff" {
        $tag = ""
        try {
            $tag = (git describe --tags --abbrev=0 2>$null | Out-String).Trim()
        } catch {
            $tag = ""
        }
        $files = @()
        if ($tag) {
            $files += @(git diff --name-only "$tag..HEAD" 2>$null)
        }
        $statusLines = @(git status --porcelain 2>$null)
        foreach ($line in $statusLines) {
            if ($line -and $line.Length -gt 3) {
                $files += $line.Substring(3).Trim().Trim('"')
            }
        }
        $files = $files | Where-Object { $_ } | ForEach-Object { $_ -replace "\\", "/" } | Sort-Object -Unique

        $ui = 0
        $cs = 0
        $other = 0
        foreach ($f in $files) {
            if ($f -like "ui/*") {
                $ui = 1
            } elseif ($f -like "src/*" -or $f -eq "Klever.csproj") {
                $cs = 1
            } elseif ($f -in @("RELEASE_NOTES.md", "README.md", "realese.bat", "tools/release_helper.ps1")) {
                # docs/release scripts do not force a full EXE rebuild
            } else {
                $other = 1
            }
        }
        if (-not $tag) { $tag = "NONE" }
        Write-Output "TAG=$tag"
        Write-Output "UI=$ui"
        Write-Output "CS=$cs"
        Write-Output "OTHER=$other"
        exit 0
    }

    "pack-ui" {
        $v = Normalize-Ver $Version
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        if (-not (Test-Path "out")) { New-Item -ItemType Directory -Path "out" | Out-Null }
        Get-ChildItem "out" -Filter "klever-ui-*.zip" -ErrorAction SilentlyContinue | Remove-Item -Force
        $zip = Join-Path (Get-Location) "out\klever-ui-$v.zip"
        $tmp = Join-Path (Get-Location) "out\_ui_pkg"
        if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
        New-Item -ItemType Directory -Path $tmp | Out-Null
        Copy-Item "ui\*" $tmp -Force -Recurse
        [System.IO.File]::WriteAllText((Join-Path $tmp "version.txt"), $v, [System.Text.Encoding]::ASCII)
        [System.IO.Compression.ZipFile]::CreateFromDirectory($tmp, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
        Remove-Item $tmp -Recurse -Force
        $hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
        $sumsPath = Join-Path (Get-Location) "out\SHA256SUMS.txt"
        [System.IO.File]::WriteAllText($sumsPath, "$hash  klever-ui-$v.zip`r`n", [System.Text.Encoding]::ASCII)
        $kb = [math]::Round((Get-Item $zip).Length / 1KB, 1)
        Write-Host "  Created out\klever-ui-$v.zip ($kb KB)" -ForegroundColor Green
        Write-Host "  SHA256: $hash"
        exit 0
    }

    "prep-exe" {
        $exe = Get-ChildItem ".\out\*.exe" | Where-Object { $_.Name -ne "KleverSetup-x64.exe" -and $_.Name -ne "Klever-win-x64.exe" } | Select-Object -First 1
        if (-not $exe) {
            if (Test-Path ".\out\Klever-win-x64.exe") {
                $exe = Get-Item ".\out\Klever-win-x64.exe"
            } else {
                Write-Host "[ERROR] Published EXE not found in .\out" -ForegroundColor Red
                exit 1
            }
        }
        Copy-Item $exe.FullName ".\out\Klever-win-x64.exe" -Force
        $mb = [math]::Round((Get-Item ".\out\Klever-win-x64.exe").Length / 1MB, 2)
        Write-Host "  Prepared .\out\Klever-win-x64.exe ($mb MB)" -ForegroundColor Green
        exit 0
    }

    "sums" {
        $lines = @()
        $items = Get-ChildItem ".\out" -File | Where-Object {
            $_.Name -like "Klever-*.exe" -or
            $_.Name -like "klever-delta-*.bin" -or
            $_.Name -like "klever-ui-*.zip"
        }
        foreach ($item in $items) {
            $hash = (Get-FileHash $item.FullName -Algorithm SHA256).Hash.ToLower()
            $lines += "$hash  $($item.Name)"
            Write-Host "  SHA256 $($item.Name): $($hash.Substring(0, 12))..."
        }
        $sumsPath = Join-Path (Get-Location) "out\SHA256SUMS.txt"
        [System.IO.File]::WriteAllText($sumsPath, (($lines -join "`r`n") + "`r`n"), [System.Text.Encoding]::ASCII)
        exit 0
    }
}
