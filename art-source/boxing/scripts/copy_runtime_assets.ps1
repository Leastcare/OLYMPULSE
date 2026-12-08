$src = 'C:\OLYMPULSE\art-source\boxing\source'
$aud = 'C:\OLYMPULSE\src\client\assets\audio\boxing'
$mdl = 'C:\OLYMPULSE\src\client\assets\models\boxing'
New-Item -ItemType Directory -Force $aud | Out-Null
$names = 'announcer_fight','bell_strike_single_a','bell_strike_single_b','round_warning_signal','announcer_winner','swing_jab_cloth','swing_fast_cloth','swing_heavy_cloth','punch_jab_light','punch_jab_heavy','punch_straight_cross','punch_hook_left','punch_hook_right','punch_uppercut','punch_body','punch_glancing','block_high_guard','punch_on_glove_guard','block_glove_to_glove','footwork_step_a','footwork_step_b','footwork_step_c','vocal_exertion_grunts_male','vocal_grunt_pain_short','vocal_heavy_breathing','crowd_applause_hall','crowd_applause_burst_a','ui_menu_confirm'
$all = Get-ChildItem "$src\06_AUDIO_ASSETS" -Recurse -File
$pairs = @()
foreach ($n in $names) { $f = $all | Where-Object { $_.BaseName -eq $n } | Select-Object -First 1; $pairs += ,@($f.FullName, (Join-Path $aud $f.Name)) }
$pairs += ,@("$src\01_Boxing_Ring\black-and-red-boxing-ring-v1.glb", "$mdl\ring.glb")
$ok = 0; $bytes = 0
foreach ($p in $pairs) {
  if (Test-Path $p[1]) { Write-Output "EXISTS $($p[1])"; continue }
  Copy-Item -LiteralPath $p[0] -Destination $p[1]
  if ((Get-FileHash $p[0]).Hash -eq (Get-FileHash $p[1]).Hash) { $ok++ } else { Write-Output "MISMATCH $($p[1])" }
}
$a = Get-ChildItem $aud -File
Write-Output ("copied+verified {0}/{1}; audio files {2}, {3:N0} bytes" -f $ok, $pairs.Count, $a.Count, ($a | Measure-Object Length -Sum).Sum)
