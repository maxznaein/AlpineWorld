# Downloads the CC0 Poly Haven assets Max approved (about 875 MB) into SourceArt\Vento\Scanned.
param([string]$Dest = 'C:\AlpineWorld\Unreal\SourceArt\Vento\Scanned')
$ErrorActionPreference = 'Stop'
$h = @{ 'User-Agent' = 'asset-download' }
$tex = 'snow_02','snow_field_aerial','marble_cliff_03','rock_face_03','rustic_stone_wall_02','pine_bark','oak_veneer_01'
$models = 'fir_tree_01','mountainside'
$hdr = 'horn-koppe_snow','passendorf_snow','alps_field','snowy_hillside'
$log = New-Object System.Collections.Generic.List[string]

function Get-One($url, $path, $expected) {
  New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
  if ((Test-Path $path) -and (Get-Item $path).Length -eq $expected) { return }
  for ($i = 1; $i -le 3; $i++) {
    try { Invoke-WebRequest $url -Headers $h -OutFile $path -UseBasicParsing; break }
    catch { if ($i -eq 3) { throw } ; Start-Sleep 3 }
  }
  $got = (Get-Item $path).Length
  if ($expected -and $got -ne $expected) { throw "size mismatch $path got=$got expected=$expected" }
}

foreach ($t in $tex) {
  $f = Invoke-RestMethod "https://api.polyhaven.com/files/$t" -Headers $h
  foreach ($m in 'Diffuse','nor_dx','Rough','AO','Displacement') {
    if (-not $f.$m) { continue }
    $e = $f.$m.'4k'.jpg
    Get-One $e.url (Join-Path $Dest "Textures\$t\$(Split-Path $e.url -Leaf)") $e.size
  }
  $log.Add("texture $t https://polyhaven.com/a/$t")
}
foreach ($t in $models) {
  $g = (Invoke-RestMethod "https://api.polyhaven.com/files/$t" -Headers $h).gltf.'2k'.gltf
  $dir = Join-Path $Dest "Models\$t"
  Get-One $g.url (Join-Path $dir (Split-Path $g.url -Leaf)) $g.size
  if ($g.include) { $g.include.PSObject.Properties | ForEach-Object { Get-One $_.Value.url (Join-Path $dir ($_.Name -replace '/','\')) $_.Value.size } }
  $log.Add("model $t https://polyhaven.com/a/$t")
}
foreach ($t in $hdr) {
  $e = (Invoke-RestMethod "https://api.polyhaven.com/files/$t" -Headers $h).hdri.'4k'.hdr
  Get-One $e.url (Join-Path $Dest "HDRI\$(Split-Path $e.url -Leaf)") $e.size
  $log.Add("hdri $t https://polyhaven.com/a/$t")
}
$readme = @('Poly Haven assets, licence CC0 1.0 (public domain): https://polyhaven.com/license', 'Downloaded ' + (Get-Date -Format 'yyyy-MM-dd HH:mm') + ' with Max''s OK (about 875 MB).', '') + $log
Set-Content -Path (Join-Path $Dest 'SOURCES.txt') -Value $readme -Encoding utf8
$total = (Get-ChildItem $Dest -Recurse -File | Measure-Object Length -Sum).Sum
"POLYHAVEN_OK files=$((Get-ChildItem $Dest -Recurse -File).Count) total_mb=$([math]::Round($total/1MB,1))"
