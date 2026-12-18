# Taskbar-ის აღდგენა (გამოიყენება საიდუმლო გასასვლელისას ან ხელით, თუ რამე ჩაიჭედა):
#   powershell -ExecutionPolicy Bypass -File restore-taskbar.ps1
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class AltaTaskbar {
  [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  public static void Show() {
    IntPtr t = FindWindow("Shell_TrayWnd", null); if (t != IntPtr.Zero) ShowWindow(t, 5);
    IntPtr s = IntPtr.Zero;
    while ((s = FindWindowEx(IntPtr.Zero, s, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) ShowWindow(s, 5);
    IntPtr b = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Button", "Start"); if (b != IntPtr.Zero) ShowWindow(b, 5);
  }
}
"@
[AltaTaskbar]::Show()
