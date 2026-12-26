# Windows: registers the agent as the Native Messaging host for the bedside
# extension in Chrome, Edge and Brave (current user only). Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1 C:\path\to\bedside-agent.exe
param([Parameter(Mandatory = $true)][string]$Agent)
$ErrorActionPreference = 'Stop'
$ExtId = if ($env:BEDSIDE_EXTENSION_ID) { $env:BEDSIDE_EXTENSION_ID } else { 'bealmpllgnaialbgagbpdhkheeanjifi' }
$Agent = (Resolve-Path $Agent).Path
$Dir = Join-Path $env:LOCALAPPDATA 'bedside'
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$Json = Join-Path $Dir 'com.bedside.agent.json'
@{
  name = 'com.bedside.agent'
  description = 'bedside agent bridge'
  path = $Agent
  type = 'stdio'
  allowed_origins = @("chrome-extension://$ExtId/")
} | ConvertTo-Json | Set-Content -Encoding UTF8 $Json
foreach ($Key in @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.bedside.agent',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.bedside.agent',
  'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\com.bedside.agent'
)) {
  New-Item -Force -Path $Key | Out-Null
  Set-ItemProperty -Path $Key -Name '(default)' -Value $Json
  Write-Host "registered $Key"
}
