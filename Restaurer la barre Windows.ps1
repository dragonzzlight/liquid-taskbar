# A lancer si la barre Windows d'origine reste cachee (ex. apres un plantage de Liquid Taskbar)
Get-Process electron, media-helper -ErrorAction SilentlyContinue | Stop-Process -Force
Add-Type -Name AB -Namespace LT -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
[StructLayout(LayoutKind.Sequential)] public struct APPBARDATA { public int cbSize; public System.IntPtr hWnd; public uint cb; public uint edge; public RECT rc; public System.IntPtr lParam; }
[DllImport("shell32.dll")] public static extern System.UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA d);
[DllImport("user32.dll")] public static extern System.IntPtr FindWindow(string c, string n);
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);
'@
$tray = [LT.AB]::FindWindow('Shell_TrayWnd', $null)
$d = New-Object LT.AB+APPBARDATA
$d.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($d)
$d.hWnd = $tray
$d.lParam = [System.IntPtr]2   # toujours visible (desactive le masquage automatique)
[void][LT.AB]::SHAppBarMessage(10, [ref]$d)
[void][LT.AB]::ShowWindow($tray, 5)
Remove-Item "$env:APPDATA\liquid-taskbar\taskbar-state.json" -ErrorAction SilentlyContinue
Write-Host "Barre Windows restauree."
