'use strict';
// Musique en cours, telle que Windows la connaît (celle du panneau de volume) : Spotify, Deezer, navigateur…
// Aucun compte et aucune connexion : tout passe par Windows, et rien n'est enregistré.
const { spawn } = require('node:child_process');

const EVERY = 1000;
const MAX_ART = 4e6;

// Un seul PowerShell reste ouvert et répond ligne par ligne. Il s'arrête de lui-même quand Monolith ferme son entrée.
// MONO_MEDIA_ONLY : réservé aux essais, pour ne viser qu'un programme.
const SCRIPT = `
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as=([WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$rd=[IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 }
function Wait-Op($op,$type){ $k=$as.MakeGenericMethod($type).Invoke($null,@($op)); if($k.Wait(3000)){ $k.Result } }
$tManager=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$tProps=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$tStream=[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
if(-not $tManager){ exit 3 }
$mgr=Wait-Op ($tManager::RequestAsync()) $tManager
if(-not $mgr){ exit 3 }
$out=[Console]::Out
$last=''; $song=''; $artAt=@(); $artSize=-1; $s=$null
# [Console]::In bloquerait la boucle : son ReadLineAsync attend vraiment la ligne.
$stdin=New-Object IO.StreamReader ([Console]::OpenStandardInput())
$line=$stdin.ReadLineAsync()
while($true){
  $all=@($mgr.GetSessions() | Where-Object { -not $env:MONO_MEDIA_ONLY -or $_.SourceAppUserModelId -like $env:MONO_MEDIA_ONLY })
  $cur=$mgr.GetCurrentSession()
  $s=$all | Where-Object { $_.SourceAppUserModelId -eq $cur.SourceAppUserModelId } | Select-Object -First 1
  if(-not $s -or "$($s.GetPlaybackInfo().PlaybackStatus)" -ne 'Playing'){
    $play=$all | Where-Object { "$($_.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing' } | Select-Object -First 1
    if($play){ $s=$play } elseif(-not $s){ $s=$all | Select-Object -First 1 }
  }
  $p=$null
  if($s){ $p=Wait-Op ($s.TryGetMediaPropertiesAsync()) $tProps }
  if($p -and $p.Title){
    $i=$s.GetPlaybackInfo(); $c=$i.Controls; $t=$s.GetTimelineProperties()
    $playing="$($i.PlaybackStatus)" -eq 'Playing'
    $pos=$t.Position.TotalSeconds
    $id="$($s.SourceAppUserModelId)|$($p.Title)|$($p.Artist)|$($p.AlbumTitle)"
    if($playing -and $t.LastUpdatedTime.Year -gt 2000){ $pos+=([DateTimeOffset]::UtcNow-$t.LastUpdatedTime).TotalSeconds; $still=$pos; $raw=$t.Position.Ticks }
    # En pause, certains lecteurs laissent une position périmée : on garde la dernière calculée.
    elseif($id -eq $song -and $null -ne $still -and $t.Position.Ticks -eq $raw){ $pos=$still }
    $o=[ordered]@{ type='music'; app=[string]$s.SourceAppUserModelId; title=[string]$p.Title; artist=[string]$p.Artist; album=[string]$p.AlbumTitle; playing=$playing
      length=[math]::Round($t.EndTime.TotalSeconds-$t.StartTime.TotalSeconds,1); shuffle=[bool]$i.IsShuffleActive; repeat=[string]$i.AutoRepeatMode
      can=@{ toggle=[bool]($c.IsPlayPauseToggleEnabled -or $c.IsPauseEnabled -or $c.IsPlayEnabled); next=[bool]$c.IsNextEnabled; prev=[bool]$c.IsPreviousEnabled; seek=[bool]$c.IsPlaybackPositionEnabled; shuffle=[bool]$c.IsShuffleEnabled; repeat=[bool]$c.IsRepeatEnabled } }
    $same=ConvertTo-Json -Compress $o
    $now=[DateTime]::UtcNow
    # La position avance toute seule dans l'interface : on ne la renvoie que si elle a sauté.
    $guess=if($playing){ $at+($now-$atTime).TotalSeconds } else { $at }
    if($same -ne $last -or [math]::Abs($pos-$guess) -gt 1.5){
      $last=$same; $at=$pos; $atTime=$now
      $o.position=[math]::Round([math]::Max([double]0,$pos),1)
      $out.WriteLine((ConvertTo-Json -Compress $o)); $out.Flush()
    }
    # La pochette arrive parfois après le titre : on la relit une et trois secondes plus tard.
    if($id -ne $song){ $song=$id; $artSize=-1; $artAt=@($now,$now.AddSeconds(1),$now.AddSeconds(3)) }
    if($artAt.Count -and $now -ge $artAt[0]){
      $artAt=@($artAt | Select-Object -Skip 1)
      $b=[byte[]]@()
      if($p.Thumbnail){ $st=Wait-Op ($p.Thumbnail.OpenReadAsync()) $tStream; if($st){ $ms=New-Object IO.MemoryStream; $in=$rd.Invoke($null,@($st)); $in.CopyTo($ms); $in.Dispose(); $b=$ms.ToArray() } }
      if($b.Length -ne $artSize -and $b.Length -lt ${MAX_ART}){ $artSize=$b.Length; $out.WriteLine((ConvertTo-Json -Compress @{ type='art'; data=[Convert]::ToBase64String($b) })); $out.Flush() }
    }
  } elseif($last -ne 'none'){ $last='none'; $song=''; $out.WriteLine('{"type":"none"}'); $out.Flush() }
  if($line.Wait($(if($hurry){ $hurry=$false; 250 } else { ${EVERY} }))){
    $w=$line.Result
    if($null -eq $w){ exit 0 }
    $line=$stdin.ReadLineAsync()
    if($s){
      $a=$w.Split(' ')
      $null=switch($a[0]){
        'toggle'{ $s.TryTogglePlayPauseAsync() }
        'next'{ $s.TrySkipNextAsync() }
        'prev'{ $s.TrySkipPreviousAsync() }
        'seek'{ $s.TryChangePlaybackPositionAsync([long]([double]::Parse($a[1],[Globalization.CultureInfo]::InvariantCulture)*1e7)) }
        'shuffle'{ $s.TryChangeShuffleActiveAsync($a[1] -eq 'true') }
        'repeat'{ $s.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode,Windows.Media,ContentType=WindowsRuntime]::($a[1])) }
      }
      $hurry=$true
      Start-Sleep -Milliseconds 120
    }
  }
}
`;

const IMAGES = [
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]],
  ['image/bmp', [0x42, 0x4d]],
];
// Image utilisable directement par la page, ou null : le type est lu dans le contenu, pas annoncé par le programme.
function artUrl(base64) {
  const head = Buffer.from(String(base64 || '').slice(0, 16), 'base64');
  const type = IMAGES.find(([, magic]) => magic.every((b, i) => head[i] === b))?.[0];
  return type ? `data:${type};base64,${base64}` : null;
}

// Commande envoyée au PowerShell, ou null si elle n'est pas prévue.
function commandLine(name, value) {
  if (['toggle', 'next', 'prev'].includes(name)) return name;
  if (name === 'seek' && Number.isFinite(value) && value >= 0) return `seek ${value.toFixed(1)}`;
  if (name === 'shuffle') return `shuffle ${value === true}`;
  if (name === 'repeat' && ['None', 'Track', 'List'].includes(value)) return `repeat ${value}`;
  return null;
}

class Music {
  constructor(onChange, run = spawn) {
    this.onChange = onChange;
    this.run = run;
    this.current = { music: null, art: null };
    this.failures = [];
  }

  start() {
    if (this.child || this.unsupported) return;
    const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
    const child = this.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.child = child;
    let rest = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => {
      if (child !== this.child) return;
      const lines = (rest + text).split(/\r?\n/);
      rest = lines.pop();
      lines.forEach((l) => this.read(l));
    });
    child.stdin.on('error', () => {});
    child.on('error', () => this.ended(child, 3));
    child.on('exit', (code) => this.ended(child, code));
  }

  read(line) {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.type === 'art') this.current.art = artUrl(m.data);
    else if (m.type === 'none') this.current = { music: null, art: null };
    else if (m.type === 'music') {
      const { type, ...music } = m;
      const before = this.current.music;
      // La pochette du morceau précédent ne doit pas rester sous le nouveau titre.
      if (!before || before.title !== music.title || before.artist !== music.artist || before.album !== music.album)
        this.current.art = null;
      this.current.music = { ...music, at: Date.now() };
    } else return;
    this.onChange(this.current);
  }

  ended(child, code) {
    if (child !== this.child) return;
    this.child = null;
    // 3 : ce Windows est trop ancien pour partager la musique en cours.
    if (code === 3) this.unsupported = true;
    this.current = { music: null, art: null };
    this.onChange(this.current);
    const now = Date.now();
    this.failures = [...this.failures.filter((t) => now - t < 60000), now];
    if (!this.unsupported && this.failures.length < 4) this.timer = setTimeout(() => this.start(), 3000);
  }

  // Le dernier morceau connu reste affiché : il sera remis à jour à la reprise.
  stop() {
    clearTimeout(this.timer);
    const { child } = this;
    this.child = null;
    if (!child) return;
    child.stdin.end();
    setTimeout(() => child.kill(), 2500).unref();
  }

  send(name, value) {
    const line = commandLine(name, value);
    if (line && this.child) this.child.stdin.write(`${line}\n`);
  }
}

module.exports = { Music, artUrl, commandLine };
