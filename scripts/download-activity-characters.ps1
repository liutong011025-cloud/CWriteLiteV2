$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\outputs\activity-20261024'))
$manifest = Get-Content -LiteralPath (Join-Path $taskRoot 'character-manifest.json') -Raw | ConvertFrom-Json
$imageDir = Join-Path $taskRoot 'characters'
New-Item -ItemType Directory -Path $imageDir -Force | Out-Null
$results = @()
$counter = 0
foreach ($item in $manifest.savedCharacters) {
  $counter++
  $uri = [uri]$item.imageUrl
  if ($uri.Scheme -ne 'https' -or $uri.Host -notmatch '(^|\.)fal\.media$') { throw 'Unexpected image host in manifest' }
  $extension = [IO.Path]::GetExtension($uri.AbsolutePath)
  if ($extension -notin @('.webp','.png','.jpg','.jpeg')) { throw 'Unexpected image extension' }
  $filename = ('{0:D2}-{1}{2}' -f $counter, ($item.username -replace '[^A-Za-z0-9_-]', '_'), $extension)
  $destination = Join-Path $imageDir $filename
  $state = 'downloaded'
  try {
    if (-not (Test-Path -LiteralPath $destination)) {
      Invoke-WebRequest -Uri $uri.AbsoluteUri -OutFile $destination -TimeoutSec 40
    }
    if ((Get-Item -LiteralPath $destination).Length -lt 100) { throw 'Image response too small' }
  } catch { $state = 'failed' }
  $results += [pscustomobject]@{username=$item.username;characterId=$item.characterId;characterName=$item.characterName;imageUrl=$item.imageUrl;spriteUrl=$item.spriteUrl;localPath=$destination;relativePath=('characters/'+$filename);status=$state;observedAtBeijing=$item.observedAtBeijing}
  if ($counter % 10 -eq 0) { Write-Output ('Images processed: '+$counter) }
}
$results | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $taskRoot 'downloaded-characters.json') -Encoding utf8
Write-Output ('Images downloaded: '+@($results | Where-Object status -eq 'downloaded').Count+' / '+$results.Count)
