param(
    [switch]$Open
)

$ErrorActionPreference = 'Stop'

Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
    $npmArguments = @('run', 'dev')
    if ($Open) {
        $npmArguments += @('--', '--open')
    }

    & npm.cmd @npmArguments
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
