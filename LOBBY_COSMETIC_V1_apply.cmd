@echo off
chcp 65001 >nul
title BRAND lobby cosmetic V1 patch
setlocal
set "LC_ROOT=%~dp0"
set "LC_SELF=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText($env:LC_SELF,[Text.Encoding]::UTF8); $m1='#LC_PS'+'_BEGIN'; $m2='#LC_PS'+'_END'; $a=$t.IndexOf($m1)+$m1.Length; $b=$t.IndexOf($m2); & ([ScriptBlock]::Create($t.Substring($a,$b-$a)))"
echo.
pause
exit /b
#LC_PS_BEGIN
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$root = $env:LC_ROOT.TrimEnd('\')
$marker = 'LOBBY_COSMETIC_QUERY_V1_20261218'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$ord = [StringComparison]::Ordinal
function Ask($msg) { $a = Read-Host "$msg (Y/N)"; return ($a -eq 'Y' -or $a -eq 'y') }

Write-Host ''
Write-Host '=== 레이드 로비 렉 개선 패치 (LOBBY_COSMETIC_V1) ===' -ForegroundColor Yellow
Set-Location $root
if (-not (Test-Path (Join-Path $root 'package.json')) -or -not (Test-Path (Join-Path $root '.git'))) {
  Write-Host '[중지] 이 파일을 brand_2.0 폴더(package.json이 있는 곳)에 넣고 실행해 주세요.' -ForegroundColor Red
  exit 1
}

$self = [IO.File]::ReadAllText($env:LC_SELF, [Text.Encoding]::UTF8)
$mark = '#LC_' + 'PAYLOAD:'
$i = $self.IndexOf($mark, $ord)
if ($i -lt 0) { throw '패치 데이터를 찾지 못했어요.' }
$b64 = ($self.Substring($i + $mark.Length) -split "`r?`n")[0].Trim()
$patch = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)) | ConvertFrom-Json

# 1) 기존 코드 확인 (여기까지는 아무 파일도 바꾸지 않는다)
Write-Host '[1/4] 기존 코드가 예상과 같은지 확인'
$texts = @{}
$crlf = @{}
$problems = @()
$already = 0
foreach ($e in $patch.edits) {
  $f = [string]$e.file
  $path = Join-Path $root $f
  if (-not $texts.ContainsKey($f)) {
    if (-not (Test-Path $path)) { $problems += "$f : 파일이 없어요."; continue }
    $raw = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
    $crlf[$f] = $raw.Contains("`r`n")
    $texts[$f] = $raw.Replace("`r`n", "`n")
    if ($texts[$f].Contains($marker)) { $already++ }
  }
  $old = [string]$e.old
  $first = $texts[$f].IndexOf($old, $ord)
  if ($first -lt 0) { $problems += "$f : '$($e.name)'이 예상한 코드와 달라요."; continue }
  if ($texts[$f].IndexOf($old, $first + $old.Length, $ord) -ge 0) { $problems += "$f : '$($e.name)'이 두 군데 이상 있어요."; continue }
  $texts[$f] = $texts[$f].Replace($old, [string]$e.new)
}
if ($already -eq 3) {
  Write-Host '      이미 적용한 패치예요. 아무것도 바꾸지 않았어요.' -ForegroundColor Green
  exit 0
}
foreach ($n in $patch.new) {
  if (Test-Path (Join-Path $root ([string]$n.file))) { $problems += "$($n.file) : 새로 만들 파일이 이미 있어요." }
}
if ($problems.Count -gt 0) {
  Write-Host '[중지] 아래 부분 때문에 적용하지 않았어요. 아무 파일도 바뀌지 않았어요.' -ForegroundColor Red
  $problems | ForEach-Object { Write-Host "        - $_" -ForegroundColor Yellow }
  Write-Host '      이 화면을 Claude에게 보여 주세요.'
  exit 1
}
Write-Host '      모두 예상과 같아요.' -ForegroundColor Green

# 2) 백업
$ts = Get-Date -Format 'yyyyMMdd_HHmmss'
$backup = Join-Path $root "patch_backups\lobby_cosmetic_v1_$ts"
foreach ($f in $texts.Keys) {
  $dst = Join-Path $backup $f
  New-Item -ItemType Directory -Force -Path (Split-Path $dst) | Out-Null
  Copy-Item (Join-Path $root $f) $dst -Force
}
Write-Host "[2/4] 기존 파일 $($texts.Count) 개를 백업했어요: patch_backups\lobby_cosmetic_v1_$ts"

# 3) 적용
foreach ($f in $texts.Keys) {
  $t = $texts[$f]
  if ($crlf[$f]) { $t = $t.Replace("`n", "`r`n") }
  [IO.File]::WriteAllText((Join-Path $root $f), $t, $utf8)
}
foreach ($n in $patch.new) {
  $to = Join-Path $root ([string]$n.file)
  New-Item -ItemType Directory -Force -Path (Split-Path $to) | Out-Null
  [IO.File]::WriteAllText($to, ([string]$n.content).Replace("`n", "`r`n"), $utf8)
}
Write-Host "[3/4] 적용했어요. (수정 $($texts.Count) 개 + 새 파일 $(@($patch.new).Count) 개)" -ForegroundColor Green

# 4) 빌드
Write-Host '[4/4] npm run build 실행 중...'
cmd /c 'npm run build'
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host '[빌드 실패] 위 오류 메시지를 Claude에게 보여 주세요.' -ForegroundColor Red
  if (Ask '      이번 패치를 적용하기 전 상태로 되돌릴까요?') {
    foreach ($f in $texts.Keys) { Copy-Item (Join-Path $backup $f) (Join-Path $root $f) -Force }
    foreach ($n in $patch.new) { Remove-Item (Join-Path $root ([string]$n.file)) -Force }
    Write-Host '      되돌렸어요.' -ForegroundColor Green
  }
  exit 1
}
Write-Host ''
Write-Host '완료! 빌드 성공.' -ForegroundColor Green
Write-Host '다음 순서: GitHub Desktop으로 commit / push' -ForegroundColor Yellow
exit 0

#LC_PS_END
#LC_PAYLOAD:eyJlZGl0cyI6IFt7ImZpbGUiOiAic3JjL2hvb2tzL3VzZU5hbWVwbGF0ZUVmZmVjdHMudHMiLCAibmFtZSI6ICJpbXBvcnQg67aA67aEIiwgIm9sZCI6ICJpbXBvcnQgeyBzdXBhYmFzZSB9IGZyb20gJ0AvbGliL3N1cGFiYXNlL2NsaWVudCc7XG4iLCAibmV3IjogImltcG9ydCB7IGZldGNoRXF1aXBwZWROYW1lQ29zbWV0aWNzIH0gZnJvbSAnQC9ob29rcy9lcXVpcHBlZE5hbWVDb3NtZXRpY3MnOyAvLyBMT0JCWV9DT1NNRVRJQ19RVUVSWV9WMV8yMDI2MTIxOFxuaW1wb3J0IHsgc3VwYWJhc2UgfSBmcm9tICdAL2xpYi9zdXBhYmFzZS9jbGllbnQnO1xuIn0sIHsiZmlsZSI6ICJzcmMvaG9va3MvdXNlTmFtZXBsYXRlRWZmZWN0cy50cyIsICJuYW1lIjogIuyhsO2ajCDqsrDqs7zrpbwg7KCV66as7ZWY64qUIOu2gOu2hCIsICJvbGQiOiAiICBpZiAoZXJyb3IpIHRocm93IG5ldyBFcnJvcihgW05hbWVwbGF0ZSBlZmZlY3RzXSAke2Vycm9yLm1lc3NhZ2V9YCk7XG5cbiAgcmV0dXJuIChkYXRhID8/IFtdKS5mbGF0TWFwKChyb3c6IGFueSkgPT4ge1xuIiwgIm5ldyI6ICIgIGlmIChlcnJvcikgdGhyb3cgbmV3IEVycm9yKGBbTmFtZXBsYXRlIGVmZmVjdHNdICR7ZXJyb3IubWVzc2FnZX1gKTtcblxuICByZXR1cm4gdG9OYW1lcGxhdGVFZmZlY3RzKGRhdGEgPz8gW10pO1xufVxuXG5mdW5jdGlvbiB0b05hbWVwbGF0ZUVmZmVjdHMocm93czogYW55W10pOiBPd25lZE5hbWVwbGF0ZUVmZmVjdFtdIHtcbiAgcmV0dXJuIHJvd3MuZmxhdE1hcCgocm93OiBhbnkpID0+IHtcbiJ9LCB7ImZpbGUiOiAic3JjL2hvb2tzL3VzZU5hbWVwbGF0ZUVmZmVjdHMudHMiLCAibmFtZSI6ICLsnqXssKkg66qF7YyoIOyhsO2ajCDrtoDrtoQiLCAib2xkIjogIiAgICBxdWVyeUZuOiAoKSA9PiBmZXRjaE5hbWVwbGF0ZUVmZmVjdHMoaWRzLCB0cnVlKSxcbiIsICJuZXciOiAiICAgIHF1ZXJ5Rm46IGFzeW5jICgpID0+IHRvTmFtZXBsYXRlRWZmZWN0cyhhd2FpdCBmZXRjaEVxdWlwcGVkTmFtZUNvc21ldGljcyhpZHMsIE5BTUVQTEFURV9FRkZFQ1RfQ0FURUdPUlkpKSxcbiJ9LCB7ImZpbGUiOiAic3JjL2hvb2tzL3VzZVByZXN0aWdlQm9yZGVycy50cyIsICJuYW1lIjogImltcG9ydCDrtoDrtoQiLCAib2xkIjogImltcG9ydCB7IHN1cGFiYXNlIH0gZnJvbSAnQC9saWIvc3VwYWJhc2UvY2xpZW50JztcbiIsICJuZXciOiAiaW1wb3J0IHsgZmV0Y2hFcXVpcHBlZE5hbWVDb3NtZXRpY3MgfSBmcm9tICdAL2hvb2tzL2VxdWlwcGVkTmFtZUNvc21ldGljcyc7IC8vIExPQkJZX0NPU01FVElDX1FVRVJZX1YxXzIwMjYxMjE4XG5pbXBvcnQgeyBzdXBhYmFzZSB9IGZyb20gJ0AvbGliL3N1cGFiYXNlL2NsaWVudCc7XG4ifSwgeyJmaWxlIjogInNyYy9ob29rcy91c2VQcmVzdGlnZUJvcmRlcnMudHMiLCAibmFtZSI6ICLsobDtmowg6rKw6rO866W8IOygleumrO2VmOuKlCDrtoDrtoQiLCAib2xkIjogIiAgaWYgKGVycm9yKSB0aHJvdyBuZXcgRXJyb3IoYFtQcmVzdGlnZSBib3JkZXJzXSAke2Vycm9yLm1lc3NhZ2V9YCk7XG5cbiAgcmV0dXJuIChkYXRhID8/IFtdKS5mbGF0TWFwKChyb3c6IGFueSkgPT4ge1xuIiwgIm5ldyI6ICIgIGlmIChlcnJvcikgdGhyb3cgbmV3IEVycm9yKGBbUHJlc3RpZ2UgYm9yZGVyc10gJHtlcnJvci5tZXNzYWdlfWApO1xuXG4gIHJldHVybiB0b1ByZXN0aWdlQm9yZGVycyhkYXRhID8/IFtdKTtcbn1cblxuZnVuY3Rpb24gdG9QcmVzdGlnZUJvcmRlcnMocm93czogYW55W10pOiBPd25lZFByZXN0aWdlQm9yZGVyW10ge1xuICByZXR1cm4gcm93cy5mbGF0TWFwKChyb3c6IGFueSkgPT4ge1xuIn0sIHsiZmlsZSI6ICJzcmMvaG9va3MvdXNlUHJlc3RpZ2VCb3JkZXJzLnRzIiwgIm5hbWUiOiAi7J6l7LCpIO2FjOuRkOumrCDsobDtmowg67aA67aEIiwgIm9sZCI6ICIgICAgcXVlcnlGbjogKCkgPT4gZmV0Y2hCb3JkZXJzKGlkcywgdHJ1ZSksXG4iLCAibmV3IjogIiAgICBxdWVyeUZuOiBhc3luYyAoKSA9PiB0b1ByZXN0aWdlQm9yZGVycyhhd2FpdCBmZXRjaEVxdWlwcGVkTmFtZUNvc21ldGljcyhpZHMsIFBSRVNUSUdFX0JPUkRFUl9DQVRFR09SWSkpLFxuIn0sIHsiZmlsZSI6ICJzcmMvZmVhdHVyZXMvcmFpZC9SYWlkTG9iYnlQYWdlLnRzeCIsICJuYW1lIjogIuuhnOu5hCDtlZnsg50g7Lm065Oc7J2YIO2FjOuRkOumrMK366qF7YyoIOyhsO2ajCDrtoDrtoQiLCAib2xkIjogIiAgY29uc3QgeyBieVN0dWRlbnRJZDogcHJlc3RpZ2VCb3JkZXJzIH0gPSB1c2VFcXVpcHBlZFByZXN0aWdlQm9yZGVycyhkaXNwbGF5UGxheWVycy5tYXAoKHBsYXllcikgPT4gcGxheWVyLnN0dWRlbnRfaWQpKTtcbiAgY29uc3QgeyBieVN0dWRlbnRJZDogbmFtZXBsYXRlRWZmZWN0cyB9ID0gdXNlRXF1aXBwZWROYW1lcGxhdGVFZmZlY3RzKGRpc3BsYXlQbGF5ZXJzLm1hcCgocGxheWVyKSA9PiBwbGF5ZXIuc3R1ZGVudF9pZCkpO1xuIiwgIm5ldyI6ICIgIC8vIExPQkJZX0NPU01FVElDX1FVRVJZX1YxXzIwMjYxMjE4OiDsoJHsho3snpAg66qp66Gd7J20IOyVhOuLiOudvCDtlZnquIkg66qF64uoKOqzoOyglSnsnLzroZwg7KGw7ZqM7ZWc64ukLlxuICAvLyDsoJHsho3snpAg66qp66Gd7Jy866GcIOyhsO2ajO2VmOuptCDtlZwg66qF7J20IOuTnOuCmOuTpCDrlYzrp4jri6Qg66qo65OgIO2ZlOuptOydtCDsoITssrTrpbwg64uk7IucIOyhsO2ajO2VmOqyjCDrkJzri6QuXG4gIGNvbnN0IHJvc3RlclN0dWRlbnRJZHMgPSB1c2VNZW1vKFxuICAgICgpID0+IChzbmFwc2hvdD8ucm9zdGVyID8/IFtdKS5tYXAoKHN0dWRlbnQpID0+IHN0dWRlbnQuc3R1ZGVudF9pZCksXG4gICAgW3NuYXBzaG90Py5yb3N0ZXJdLFxuICApO1xuICBjb25zdCB7IGJ5U3R1ZGVudElkOiBwcmVzdGlnZUJvcmRlcnMgfSA9IHVzZUVxdWlwcGVkUHJlc3RpZ2VCb3JkZXJzKHJvc3RlclN0dWRlbnRJZHMpO1xuICBjb25zdCB7IGJ5U3R1ZGVudElkOiBuYW1lcGxhdGVFZmZlY3RzIH0gPSB1c2VFcXVpcHBlZE5hbWVwbGF0ZUVmZmVjdHMocm9zdGVyU3R1ZGVudElkcyk7XG4ifV0sICJuZXciOiBbeyJmaWxlIjogInNyYy9ob29rcy9lcXVpcHBlZE5hbWVDb3NtZXRpY3MudHMiLCAiY29udGVudCI6ICJpbXBvcnQgeyBzdXBhYmFzZSB9IGZyb20gJ0AvbGliL3N1cGFiYXNlL2NsaWVudCc7XG5cbi8vIExPQkJZX0NPU01FVElDX1FVRVJZX1YxXzIwMjYxMjE4XG4vLyDsnbTrpoQg7Lm065OcIO2FjOuRkOumrOyZgCDrqoXtjKgg7Zqo6rO864qUIOuKmCDqsJnsnYAg7ZmU66m07JeQ7IScIOqwmeydgCDtlZnsg50g66qp66Gd7Jy866GcIO2VqOq7mCDsobDtmozrkJzri6QuXG4vLyDqsJnsnYAg7Iic6rCE7JeQIOuTpOyWtOyYqCDrkZAg7JqU7LKt7J2EIOyEnOuyhCDsobDtmowg7ZWcIOuyiOycvOuhnCDtlansuZzri6QuXG5jb25zdCBOQU1FX0NPU01FVElDX0NBVEVHT1JJRVMgPSBbJ3ByZXN0aWdlX2JvcmRlcicsICduYW1lcGxhdGVfZWZmZWN0J107XG5cbi8vIOyepeywqeydhCDrsJTqvrwg7KeB7ZuE7J2YIOyDiOuhnOqzoOy5qOydtCDqt7gg7J207KCE7JeQIOyLnOyekeuQnCDsobDtmowg6rKw6rO866W8IOuwm+yngCDslYrrj4TroZ0g7Ken6rKM66eMIOqzteycoO2VnOuLpC5cbmNvbnN0IFNIQVJFX1dJTkRPV19NUyA9IDEwMDtcblxuY29uc3QgaW5GbGlnaHQgPSBuZXcgTWFwPHN0cmluZywgeyBzdGFydGVkQXQ6IG51bWJlcjsgcHJvbWlzZTogUHJvbWlzZTxhbnlbXT4gfT4oKTtcblxuYXN5bmMgZnVuY3Rpb24gcmVxdWVzdEVxdWlwcGVkKHN0dWRlbnRJZHM6IG51bWJlcltdKTogUHJvbWlzZTxhbnlbXT4ge1xuICBjb25zdCB7IGRhdGEsIGVycm9yIH0gPSBhd2FpdCBzdXBhYmFzZVxuICAgIC5mcm9tKCdzdHVkZW50X2Nvc21ldGljX293bmVyc2hpcHMnKVxuICAgIC5zZWxlY3QoJ2lkLHN0dWRlbnRfaWQsaXRlbV9pZCxpc19lcXVpcHBlZCxpdGVtOmNvc21ldGljX2l0ZW1zIWlubmVyKGl0ZW1fdWlkLG5hbWUsY2F0ZWdvcnkscmVzb3VyY2VfdXJsLGlzX2FjdGl2ZSknKVxuICAgIC5pbignc3R1ZGVudF9pZCcsIHN0dWRlbnRJZHMpXG4gICAgLmluKCdpdGVtLmNhdGVnb3J5JywgTkFNRV9DT1NNRVRJQ19DQVRFR09SSUVTKVxuICAgIC5lcSgnaXRlbS5pc19hY3RpdmUnLCB0cnVlKVxuICAgIC5lcSgnaXNfZXF1aXBwZWQnLCB0cnVlKTtcbiAgaWYgKGVycm9yKSB0aHJvdyBuZXcgRXJyb3IoYFtFcXVpcHBlZCBuYW1lIGNvc21ldGljc10gJHtlcnJvci5tZXNzYWdlfWApO1xuICByZXR1cm4gZGF0YSA/PyBbXTtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGZldGNoRXF1aXBwZWROYW1lQ29zbWV0aWNzKHN0dWRlbnRJZHM6IG51bWJlcltdLCBjYXRlZ29yeTogc3RyaW5nKTogUHJvbWlzZTxhbnlbXT4ge1xuICBpZiAoc3R1ZGVudElkcy5sZW5ndGggPT09IDApIHJldHVybiBbXTtcblxuICBjb25zdCBrZXkgPSBzdHVkZW50SWRzLmpvaW4oJywnKTtcbiAgY29uc3Qgbm93ID0gRGF0ZS5ub3coKTtcbiAgbGV0IGVudHJ5ID0gaW5GbGlnaHQuZ2V0KGtleSk7XG4gIGlmICghZW50cnkgfHwgbm93IC0gZW50cnkuc3RhcnRlZEF0ID4gU0hBUkVfV0lORE9XX01TKSB7XG4gICAgY29uc3QgY3JlYXRlZCA9IHsgc3RhcnRlZEF0OiBub3csIHByb21pc2U6IHJlcXVlc3RFcXVpcHBlZChzdHVkZW50SWRzKSB9O1xuICAgIGNvbnN0IHJlbGVhc2UgPSAoKSA9PiB7XG4gICAgICBpZiAoaW5GbGlnaHQuZ2V0KGtleSkgPT09IGNyZWF0ZWQpIGluRmxpZ2h0LmRlbGV0ZShrZXkpO1xuICAgIH07XG4gICAgY3JlYXRlZC5wcm9taXNlLnRoZW4ocmVsZWFzZSwgcmVsZWFzZSk7XG4gICAgaW5GbGlnaHQuc2V0KGtleSwgY3JlYXRlZCk7XG4gICAgZW50cnkgPSBjcmVhdGVkO1xuICB9XG5cbiAgY29uc3Qgcm93cyA9IGF3YWl0IGVudHJ5LnByb21pc2U7XG4gIHJldHVybiByb3dzLmZpbHRlcigocm93OiBhbnkpID0+IHtcbiAgICBjb25zdCBpdGVtID0gQXJyYXkuaXNBcnJheShyb3cuaXRlbSkgPyByb3cuaXRlbVswXSA6IHJvdy5pdGVtO1xuICAgIHJldHVybiBpdGVtPy5jYXRlZ29yeSA9PT0gY2F0ZWdvcnk7XG4gIH0pO1xufVxuIn0sIHsiZmlsZSI6ICJzdXBhYmFzZS9BUFBMWV9MT0JCWV9DT1NNRVRJQ19STFNfVjEuc3FsIiwgImNvbnRlbnQiOiAiLS0gTE9CQllfQ09TTUVUSUNfUVVFUllfVjFfMjAyNjEyMThcbi0tIOugiOydtOuTnCDroZzruYQg6r6466+46riwIOyhsO2ajOqwgCDripDrprAg7JuQ7J24OiDsoJHqt7wg6rec7LmZ7J2YIOyLoOu2hCDtmZXsnbgg7ZWo7IiY6rCAIO2WieuniOuLpCDrsJjrs7Ug7Iuk7ZaJ65CoLlxuLS0g7ZWo7IiY66W8IChTRUxFQ1QgLi4uKeuhnCDqsJDsi7gg7KGw7ZqM64u5IO2VnCDrsojrp4wg7Iuk7ZaJ65CY6rKMIO2VnOuLpC4g67O8IOyImCDsnojripQg67KU7JyE64qUIOq3uOuMgOuhnOuLpC5cbkFMVEVSIFBPTElDWSBvd25lcnNoaXBzX3NlbGVjdCBPTiBwdWJsaWMuc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzXG5VU0lORyAoXG4gIHN0dWRlbnRfaWQgPSAoU0VMRUNUIHB1YmxpYy5jdXJyZW50X3N0dWRlbnRfaWQoKSlcbiAgT1IgKFNFTEVDVCBwdWJsaWMuaXNfdGVhY2hlcl9vcl9hZG1pbigpKVxuICBPUiBFWElTVFMgKFxuICAgIFNFTEVDVCAxIEZST00gcHVibGljLnN0dWRlbnRzIHNcbiAgICBXSEVSRSBzLmlkID0gc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzLnN0dWRlbnRfaWRcbiAgICAgIEFORCBwdWJsaWMuaXNfY2xhc3Nyb29tX21lbWJlcihzLmNsYXNzcm9vbV9pZClcbiAgKVxuKTtcblxuLS0g7ZmV7J24OiDqsrDqs7zsl5AgXCJTRUxFQ1QgY3VycmVudF9zdHVkZW50X2lkKClcIiDqsIAg67O07J2066m0IOyggeyaqeuQnCDqsoNcblNFTEVDVCBwb2xpY3luYW1lLCBxdWFsIEZST00gcGdfcG9saWNpZXNcbldIRVJFIHNjaGVtYW5hbWUgPSAncHVibGljJyBBTkQgdGFibGVuYW1lID0gJ3N0dWRlbnRfY29zbWV0aWNfb3duZXJzaGlwcycgQU5EIHBvbGljeW5hbWUgPSAnb3duZXJzaGlwc19zZWxlY3QnO1xuXG4tLSDrkJjrj4zrpqzquLAgKOusuOygnOqwgCDsnojsnYQg65WM66eMIOyVhOuemCDso7zshJ3snYQg7ZKA7Ja0IOyLpO2WiSlcbi0tIEFMVEVSIFBPTElDWSBvd25lcnNoaXBzX3NlbGVjdCBPTiBwdWJsaWMuc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzXG4tLSBVU0lORyAoXG4tLSAgIHN0dWRlbnRfaWQgPSBwdWJsaWMuY3VycmVudF9zdHVkZW50X2lkKClcbi0tICAgT1IgcHVibGljLmlzX3RlYWNoZXJfb3JfYWRtaW4oKVxuLS0gICBPUiBFWElTVFMgKFxuLS0gICAgIFNFTEVDVCAxIEZST00gcHVibGljLnN0dWRlbnRzIHNcbi0tICAgICBXSEVSRSBzLmlkID0gc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzLnN0dWRlbnRfaWRcbi0tICAgICAgIEFORCBwdWJsaWMuaXNfY2xhc3Nyb29tX21lbWJlcihzLmNsYXNzcm9vbV9pZClcbi0tICAgKVxuLS0gKTtcbiJ9LCB7ImZpbGUiOiAic3VwYWJhc2UvbWlncmF0aW9ucy8yMDI2MTIxOF8wMl9sb2JieV9jb3NtZXRpY19ybHNfaW5pdHBsYW4uc3FsIiwgImNvbnRlbnQiOiAiLS0gTE9CQllfQ09TTUVUSUNfUVVFUllfVjFfMjAyNjEyMThcbi0tIOugiOydtOuTnCDroZzruYQg6r6466+46riwIOyhsO2ajOqwgCDripDrprAg7JuQ7J24OiDsoJHqt7wg6rec7LmZ7J2YIOyLoOu2hCDtmZXsnbgg7ZWo7IiY6rCAIO2WieuniOuLpCDrsJjrs7Ug7Iuk7ZaJ65CoLlxuLS0g7ZWo7IiY66W8IChTRUxFQ1QgLi4uKeuhnCDqsJDsi7gg7KGw7ZqM64u5IO2VnCDrsojrp4wg7Iuk7ZaJ65CY6rKMIO2VnOuLpC4g67O8IOyImCDsnojripQg67KU7JyE64qUIOq3uOuMgOuhnOuLpC5cbkFMVEVSIFBPTElDWSBvd25lcnNoaXBzX3NlbGVjdCBPTiBwdWJsaWMuc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzXG5VU0lORyAoXG4gIHN0dWRlbnRfaWQgPSAoU0VMRUNUIHB1YmxpYy5jdXJyZW50X3N0dWRlbnRfaWQoKSlcbiAgT1IgKFNFTEVDVCBwdWJsaWMuaXNfdGVhY2hlcl9vcl9hZG1pbigpKVxuICBPUiBFWElTVFMgKFxuICAgIFNFTEVDVCAxIEZST00gcHVibGljLnN0dWRlbnRzIHNcbiAgICBXSEVSRSBzLmlkID0gc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzLnN0dWRlbnRfaWRcbiAgICAgIEFORCBwdWJsaWMuaXNfY2xhc3Nyb29tX21lbWJlcihzLmNsYXNzcm9vbV9pZClcbiAgKVxuKTtcblxuLS0g7ZmV7J24OiDqsrDqs7zsl5AgXCJTRUxFQ1QgY3VycmVudF9zdHVkZW50X2lkKClcIiDqsIAg67O07J2066m0IOyggeyaqeuQnCDqsoNcblNFTEVDVCBwb2xpY3luYW1lLCBxdWFsIEZST00gcGdfcG9saWNpZXNcbldIRVJFIHNjaGVtYW5hbWUgPSAncHVibGljJyBBTkQgdGFibGVuYW1lID0gJ3N0dWRlbnRfY29zbWV0aWNfb3duZXJzaGlwcycgQU5EIHBvbGljeW5hbWUgPSAnb3duZXJzaGlwc19zZWxlY3QnO1xuXG4tLSDrkJjrj4zrpqzquLAgKOusuOygnOqwgCDsnojsnYQg65WM66eMIOyVhOuemCDso7zshJ3snYQg7ZKA7Ja0IOyLpO2WiSlcbi0tIEFMVEVSIFBPTElDWSBvd25lcnNoaXBzX3NlbGVjdCBPTiBwdWJsaWMuc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzXG4tLSBVU0lORyAoXG4tLSAgIHN0dWRlbnRfaWQgPSBwdWJsaWMuY3VycmVudF9zdHVkZW50X2lkKClcbi0tICAgT1IgcHVibGljLmlzX3RlYWNoZXJfb3JfYWRtaW4oKVxuLS0gICBPUiBFWElTVFMgKFxuLS0gICAgIFNFTEVDVCAxIEZST00gcHVibGljLnN0dWRlbnRzIHNcbi0tICAgICBXSEVSRSBzLmlkID0gc3R1ZGVudF9jb3NtZXRpY19vd25lcnNoaXBzLnN0dWRlbnRfaWRcbi0tICAgICAgIEFORCBwdWJsaWMuaXNfY2xhc3Nyb29tX21lbWJlcihzLmNsYXNzcm9vbV9pZClcbi0tICAgKVxuLS0gKTtcbiJ9XX0=
