Add-Type @"
using System; using System.Runtime.InteropServices;
public class W2 { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int c); [DllImport("user32.dll")] public static extern void keybd_event(byte b,byte s,uint f,UIntPtr e); }
"@
$ids = (Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*scratchpad\pw\chrome-profile*' }).ProcessId
$h = (Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle
if ($h) { [W2]::keybd_event(0x12,0,0,[UIntPtr]::Zero); [W2]::ShowWindow($h,3) | Out-Null; $r=[W2]::SetForegroundWindow($h); [W2]::keybd_event(0x12,0,2,[UIntPtr]::Zero); "front $r" } else { "no window" }
