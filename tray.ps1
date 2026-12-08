# Applis de la zone de notification (la flèche « ^ ») qui tournent en ce moment.
# Windows garde la liste dans le registre, avec une image PNG de chaque icône.
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$kf = @{
  '{6D809377-6AF0-444B-8957-A3773F02200E}' = $env:ProgramFiles
  '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}' = ${env:ProgramFiles(x86)}
  '{F38BF404-1D43-42F2-9305-67DE0B28FC23}' = $env:windir
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}' = "$env:windir\System32"
  '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}' = "$env:windir\SysWOW64"
}
$procs = @{}
foreach ($p in Get-Process) {
  try { if ($p.Path) { $procs[$p.Path.ToLower()] = $p.Id; $procs['n:' + [IO.Path]::GetFileName($p.Path).ToLower()] = $p.Id } } catch {}
}
$out = @(); $seen = @{}
foreach ($k in Get-ChildItem 'HKCU:\Control Panel\NotifyIconSettings' -ErrorAction SilentlyContinue) {
  $v = Get-ItemProperty $k.PSPath
  $exe = [string]$v.ExecutablePath
  if (-not $exe) { continue }
  foreach ($g in $kf.Keys) { if ($exe.StartsWith($g)) { $exe = $kf[$g] + $exe.Substring($g.Length) } }
  $low = $exe.ToLower(); $name = [IO.Path]::GetFileName($low)
  $procId = $procs[$low]
  if (-not $procId) { $procId = $procs['n:' + $name] }
  if (-not $procId -or $seen[$name] -or $name -match '^(explorer|liquid taskbar|electron)\.exe$') { continue }
  $seen[$name] = 1
  $desc = ''
  try { $desc = (Get-Item -LiteralPath $exe -ErrorAction Stop).VersionInfo.FileDescription } catch {}
  if (-not $desc) { $desc = [string]$v.InitialTooltip }
  if (-not $desc) { $desc = [IO.Path]::GetFileNameWithoutExtension($exe) }
  $img = ''
  if ($v.IconSnapshot) { $img = [Convert]::ToBase64String([byte[]]$v.IconSnapshot) }
  $out += [pscustomobject]@{ exe = $exe; name = $desc.Trim(); pid = $procId; icon = $img }
}
ConvertTo-Json @($out) -Compress
