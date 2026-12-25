'use strict';
// Interroge Windows (registre, disques, jeux Xbox) en un seul appel PowerShell.
const { execFile } = require('node:child_process');

const SCRIPT = `
$ErrorActionPreference='SilentlyContinue'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false
$drives=@(Get-CimInstance Win32_LogicalDisk | Where-Object { ($_.DriveType -eq 3 -or $_.DriveType -eq 2) -and $_.Size } | ForEach-Object { @{ id=$_.DeviceID; name=$_.VolumeName; removable=($_.DriveType -eq 2); size=$_.Size; free=$_.FreeSpace } })
$steam=(Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam').SteamPath
$gog=@(Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games' | ForEach-Object { @{ id=$_.PSChildName; name=$_.GetValue('gameName'); path=$_.GetValue('path'); exe=$_.GetValue('exe'); dependsOn=$_.GetValue('dependsOn') } })
$ubi=@(Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs' | ForEach-Object { @{ id=$_.PSChildName; path=$_.GetValue('InstallDir') } })
$un=@('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | ForEach-Object { Get-ItemProperty $_ } | Where-Object { $_.DisplayName } | ForEach-Object { @{ key=$_.PSChildName; name=[string]$_.DisplayName; publisher=[string]$_.Publisher; path=[string]$_.InstallLocation; uninstall=[string]$_.UninstallString } })
$apps=@{}; Get-StartApps | ForEach-Object { $apps[$_.AppID]=$_.Name }
$xbox=@(Get-AppxPackage | Where-Object { $_.InstallLocation -and (Test-Path -LiteralPath (Join-Path $_.InstallLocation 'MicrosoftGame.config')) } | ForEach-Object {
  $p=$_; foreach($a in @((Get-AppxPackageManifest $p).Package.Applications.Application)){
    $aumid=$p.PackageFamilyName+'!'+$a.Id
    if($apps.ContainsKey($aumid)){ @{ aumid=$aumid; name=$apps[$aumid]; pkg=$p.Name; path=$p.InstallLocation; exe=[string]$a.Executable } } } })
$ua=Get-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count'
$runs=@(foreach($p in $ua.Property){ $b=$ua.GetValue($p); if($b.Length -ge 68){ $ft=[BitConverter]::ToInt64($b,60); if($ft -gt 0){ @{ path=$p; last=([DateTimeOffset][DateTime]::FromFileTimeUtc($ft)).ToUnixTimeMilliseconds() } } } })
@{ runs=$runs; drives=$drives; steam=$steam; gog=$gog; ubisoft=$ubi; uninstall=$un; xbox=$xbox } | ConvertTo-Json -Depth 5 -Compress
`;

function systemInfo() {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => {
        try {
          resolve(JSON.parse(stdout.replace(/^\uFEFF/, '')));
        } catch (e) {
          reject(err || e);
        }
      },
    );
  });
}

module.exports = { systemInfo };
