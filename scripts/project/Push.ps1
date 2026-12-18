param(
    [switch]$DryRun,
    [string]$Message
)

$ErrorActionPreference = 'Stop'

Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
    $branch = & git branch --show-current
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    if (-not $branch) {
        throw 'HEAD est detache. Bascule sur une branche locale avant de pousser.'
    }

    if (-not $DryRun) {
        $changesToCommit = & git --no-optional-locks status --porcelain=v1 --untracked-files=all
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }

        if ($changesToCommit) {
            $unmergedFiles = & git ls-files --unmerged
            if ($LASTEXITCODE -ne 0) {
                exit $LASTEXITCODE
            }

            if ($unmergedFiles) {
                throw 'Des fichiers sont en conflit. Resous les conflits avant de relancer Push.'
            }

            Write-Host "Commit sur $branch"
            $changesToCommit | Write-Host
            if ([string]::IsNullOrWhiteSpace($Message)) {
                $Message = Read-Host 'Message du commit (laisser vide pour annuler)'
                if ([string]::IsNullOrWhiteSpace($Message)) {
                    return
                }
            }

            & git add --all
            if ($LASTEXITCODE -ne 0) {
                exit $LASTEXITCODE
            }

            $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
            $Message | & git commit --file=-
            if ($LASTEXITCODE -ne 0) {
                exit $LASTEXITCODE
            }
        }
    }

    $pushArguments = @('push', '--set-upstream')
    if ($DryRun) {
        $pushArguments += '--dry-run'
    }

    $pushArguments += @('origin', "HEAD:refs/heads/$branch")
    & git @pushArguments
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
