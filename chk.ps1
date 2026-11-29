$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$token=(Get-Content "$root\deploy-token.txt" -Raw).Trim()
$headers=@{'Authorization'="token $token";'User-Agent'='chk';'Accept'='application/vnd.github+json'}
$api="https://api.github.com"; $repoUri="$api/repos/micai7757734527/my-dungeon"
$exclDir='\\(备份-[^\\]*|\.qa|\.screenshots|\.trae[^\\]*|\.zwork|godot|unreal|tests|docs|art_gen|node_modules|_voice_raw)(\\|$)'
$exclFile='(\.bak|\.diff_|^_|_probe\.html$|_verify\.html$|^预览-|^动画预览|^deploy-token\.txt$|^deploy-mydungeon\.ps1$)'
$files=Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object { $_.FullName -notmatch $exclDir -and $_.Name -notmatch $exclFile }
$nul=[char]0
function BlobSha([byte[]]$b){$sha=[Security.Cryptography.SHA1]::Create();$h=[Text.Encoding]::ASCII.GetBytes("blob $($b.Length)$nul");$ms=New-Object IO.MemoryStream;$ms.Write($h,0,$h.Length);$ms.Write($b,0,$b.Length);($sha.ComputeHash($ms)|%{$_.ToString('x2')}) -join ''}
$ref=Invoke-RestMethod -Uri "$repoUri/git/ref/heads/main" -Headers $headers
$head=Invoke-RestMethod -Uri "$repoUri/git/commits/$($ref.object.sha)" -Headers $headers
$tree=Invoke-RestMethod -Uri "$repoUri/git/trees/$($head.tree.sha)?recursive=1" -Headers $headers
$remote=@{}; foreach($t in $tree.tree){ if($t.type -eq 'blob'){$remote[$t.path]=$t.sha} }
$local=@{}; $diff=@()
foreach($f in $files){ $rel=$f.FullName.Substring($root.Length).TrimStart('\','/') -replace '\\','/'; $local[$rel]=$true; $sha=BlobSha ([IO.File]::ReadAllBytes($f.FullName)); if(-not $remote.ContainsKey($rel) -or $remote[$rel] -ne $sha){ $diff += $rel } }
$del=@($remote.Keys | Where-Object { -not $local.ContainsKey($_) -and $_ -ne '.nojekyll' })
"LOCALFILES=$($files.Count) REMOTEFILES=$($remote.Count) DIFF=$($diff.Count) DEL=$($del.Count)"
"HEAD=$($ref.object.sha.Substring(0,8)) DATE=$($head.committer.date)"
$diff | Select-Object -First 40
if($del.Count){"---DEL---"; $del}
