[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $DataDir,

    [Parameter(Mandatory)]
    [ValidateRange(1, 65535)]
    [int] $Port,

    [Parameter(Mandatory)]
    [uri] $PublicUrl,

    [Parameter(Mandatory)]
    [ValidateSet('local', 'smtp', 'resend')]
    [string] $MailProvider,

    [string] $SmtpHost,
    [ValidateRange(1, 65535)]
    [int] $SmtpPort = 587,
    [ValidateSet('starttls', 'implicit')]
    [string] $SmtpTls = 'starttls',
    [string] $SmtpUser,
    [string] $FromAddress,
    [string] $FromName = 'QualiChain',
    [string] $LocalMailDir
)

$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path

function Get-WorkspacePath([string] $InputPath) {
    if ([IO.Path]::IsPathRooted($InputPath)) { return [IO.Path]::GetFullPath($InputPath) }
    return [IO.Path]::GetFullPath((Join-Path $workspace $InputPath))
}

if (-not $PublicUrl.IsAbsoluteUri -or $PublicUrl.Scheme -notin @('http', 'https') -or $PublicUrl.UserInfo -or
    $PublicUrl.AbsolutePath -ne '/' -or $PublicUrl.Query -or $PublicUrl.Fragment) {
    throw 'APP_PUBLIC_URL doit contenir une origine HTTP ou HTTPS, sans identifiants ni chemin.'
}

$variables = [ordered]@{
    PGLITE_DATA_DIR = Get-WorkspacePath $DataDir
    APP_PUBLIC_URL = $PublicUrl.GetLeftPart([UriPartial]::Authority)
    MAIL_PROVIDER = $MailProvider
}

if ($LocalMailDir) {
    $variables.MAIL_LOCAL_DIR = Get-WorkspacePath $LocalMailDir
}

if ($MailProvider -eq 'smtp') {
    if (-not ($SmtpHost -and $SmtpUser -and $FromAddress)) {
        throw 'Indiquez -SmtpHost, -SmtpUser et -FromAddress.'
    }
    if ($SmtpPort -eq 587 -and $SmtpTls -ne 'starttls') {
        throw 'Le port 587 exige STARTTLS.'
    }
    $variables.MAIL_SMTP_HOST = $SmtpHost
    $variables.MAIL_SMTP_PORT = [string]$SmtpPort
    $variables.MAIL_SMTP_TLS = $SmtpTls
    $variables.MAIL_SMTP_USER = $SmtpUser
    $variables.MAIL_FROM_ADDRESS = $FromAddress
    $variables.MAIL_FROM_NAME = $FromName
    if (-not $env:MAIL_SMTP_PASSWORD) {
        $smtpSecret = Read-Host "Mot de passe d'application SMTP" -AsSecureString
        if ($smtpSecret.Length -eq 0) { throw 'Aucun mot de passe SMTP saisi.' }
        $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($smtpSecret)
        try {
            $variables.MAIL_SMTP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
        }
        finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
            $smtpSecret.Dispose()
        }
    }
}

$prior = @{}
Push-Location -LiteralPath $workspace
try {
    foreach ($variable in $variables.GetEnumerator()) {
        $prior[$variable.Key] = [Environment]::GetEnvironmentVariable($variable.Key, 'Process')
        [Environment]::SetEnvironmentVariable($variable.Key, $variable.Value, 'Process')
    }
    Write-Host "QualiChain $($variables.APP_PUBLIC_URL) | $($variables.PGLITE_DATA_DIR) | $MailProvider"
    & pnpm.cmd --filter '@qualichain/web' dev --hostname localhost --port $Port
    if ($LASTEXITCODE -ne 0) { throw "Le serveur a retourne le code $LASTEXITCODE." }
}
finally {
    foreach ($variableName in $prior.Keys) {
        [Environment]::SetEnvironmentVariable($variableName, $prior[$variableName], 'Process')
    }
    $variables.Clear()
    Pop-Location
}
