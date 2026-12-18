param(
    [switch]$Preview,
    [switch]$Open
)

$ErrorActionPreference = 'Stop'

Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    if ($Preview) {
        $npmArguments = @('run', 'preview')
        if ($Open) {
            $npmArguments += @('--', '--open')
        }

        & npm.cmd @npmArguments
        exit $LASTEXITCODE
    }
}
finally {
    Pop-Location
}
