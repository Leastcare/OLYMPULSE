$b = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
$a = "C:\OLYMPULSE\src\client\assets\models\boxing\boxer-anims-stage1.glb"
$alt = "C:\OLYMPULSE\art-source\boxing\work\boxer-anims-alternates.glb"
$o = "C:\OLYMPULSE\art-source\boxing\qa\contact"
$s = Join-Path $PSScriptRoot "contact_sheets.py"
foreach ($w in @('red', 'blue')) {
  & $b --background --factory-startup --python $s -- $w $a "$o\clips_$w" *> "$o\..\cs_$w.log"
  & $b --background --factory-startup --python $s -- $w $alt "$o\alternates_$w" *> "$o\..\cs_alt_$w.log"
}
Select-String -Path "$o\..\cs_*.log" -Pattern "CS_DONE|Error|Traceback" | ForEach-Object { $_.Filename + ' ' + $_.Line }
Get-ChildItem $o | Select-Object Name, Length
