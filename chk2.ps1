$token=(Get-Content "$PSScriptRoot\deploy-token.txt" -Raw).Trim()
$headers=@{'Authorization'="token $token";'User-Agent'='chk';'Accept'='application/vnd.github+json'}
$r=Invoke-RestMethod -Uri "https://api.github.com/repos/micai7757734527/my-dungeon/contents/README.md" -Headers $headers
"REMOTE_SHA=$($r.sha)"
$b=[IO.File]::ReadAllBytes("$PSScriptRoot\README.md")
$nul=[char]0
$hdr=[Text.Encoding]::ASCII.GetBytes("blob $($b.Length)$nul")
$ms=New-Object IO.MemoryStream
$ms.Write($hdr,0,$hdr.Length); $ms.Write($b,0,$b.Length)
$sha=[Security.Cryptography.SHA1]::Create()
$hash=$sha.ComputeHash($ms)
($hash | ForEach-Object { $_.ToString('x2') }) -join ''
"LEN=$($b.Length)"
"=== empty sha test ==="
$ms2=New-Object IO.MemoryStream; $h2=[Text.Encoding]::ASCII.GetBytes("blob 0$nul"); $ms2.Write($h2,0,$h2.Length); (([Security.Cryptography.SHA1]::Create().ComputeHash($ms2))|%{$_.ToString('x2')}) -join ''
