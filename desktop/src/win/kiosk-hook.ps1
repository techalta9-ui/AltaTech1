# AltaKiosk — Windows Low-Level Keyboard Hook
# - ბლოკავს კლავიატურის ყველა ღილაკს სისტემის დონეზე (Win, Alt+Tab, Alt+Esc, Ctrl+Esc,
#   Alt+F4, Ctrl+Shift+Esc და ა.შ.), სანამ კიოსკი მუშაობს.
# - მალავს Taskbar-ს (ყველა მონიტორზე) და პერიოდულად ამოწმებს, რომ ისევ დამალულია.
# - საიდუმლო კომბინაციაზე წერს "EXIT"-ს stdout-ში, აღადგენს Taskbar-ს და ითიშება.
# - Electron-ის პროცესი თუ მოკვდა, ან stdin-ში მოვიდა "QUIT", Taskbar აღდგება და hook ითიშება.
# შენიშვნა: Ctrl+Alt+Del Windows-ის დონეზე დაცულია და მისი დაბლოკვა hook-ით შეუძლებელია.
param(
  [int]$ParentPid = 0,
  [int]$ComboCtrl = 1,
  [int]$ComboShift = 1,
  [int]$ComboAlt = 1,
  [int]$ComboVk = 0x51,  # Q
  [int]$UpdCtrl = 1,
  [int]$UpdShift = 1,
  [int]$UpdAlt = 1,
  [int]$UpdVk = 0x55     # U — ქლაუდის ხელით შემოწმება
)

$ErrorActionPreference = 'Stop'

$code = @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class AltaKioskHook {
    const int WH_KEYBOARD_LL = 13;
    const int WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_SYSKEYDOWN = 0x0104, WM_SYSKEYUP = 0x0105;
    const int SW_HIDE = 0, SW_SHOW = 5;

    delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    struct KBDLLHOOKSTRUCT { public uint vkCode; public uint scanCode; public uint flags; public uint time; public IntPtr dwExtraInfo; }

    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc fn, IntPtr hMod, uint threadId);
    [DllImport("user32.dll", SetLastError = true)] static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Auto)] static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);

    static LowLevelKeyboardProc proc = HookCallback;   // GC-სგან დაცვა
    static IntPtr hookId = IntPtr.Zero;
    static bool ctrl, shift, alt;
    static bool needCtrl, needShift, needAlt;
    static uint comboVk;
    static bool updCtrl, updShift, updAlt;
    static uint updVk;
    static int exiting = 0;
    static System.Windows.Forms.Timer reHide;

    public static void Run(int parentPid, bool c, bool s, bool a, int vk, bool uc, bool us, bool ua, int uvk) {
        needCtrl = c; needShift = s; needAlt = a; comboVk = (uint)vk;
        updCtrl = uc; updShift = us; updAlt = ua; updVk = (uint)uvk;

        SetTaskbar(false);
        using (Process cur = Process.GetCurrentProcess())
        using (ProcessModule mod = cur.MainModule) {
            hookId = SetWindowsHookEx(WH_KEYBOARD_LL, proc, GetModuleHandle(mod.ModuleName), 0);
        }
        if (hookId == IntPtr.Zero) { Console.Error.WriteLine("SetWindowsHookEx failed: " + Marshal.GetLastWin32Error()); }

        reHide = new System.Windows.Forms.Timer();
        reHide.Interval = 2000;              // explorer.exe-ს რესტარტის შემდეგაც დამალულად დარჩეს
        reHide.Tick += (o, e) => SetTaskbar(false);
        reHide.Start();

        // stdin: "QUIT" → გათიშვა
        new Thread(() => {
            try {
                string line;
                while ((line = Console.In.ReadLine()) != null) {
                    if (line.Trim().ToUpperInvariant() == "QUIT") break;
                }
            } catch {}
            Shutdown();
        }) { IsBackground = true }.Start();

        // მშობელი პროცესის მონიტორინგი
        if (parentPid > 0) {
            new Thread(() => {
                while (true) {
                    Thread.Sleep(1000);
                    try { using (var p = Process.GetProcessById(parentPid)) { if (p.HasExited) break; } }
                    catch { break; }
                }
                Shutdown();
            }) { IsBackground = true }.Start();
        }

        Application.Run();   // message loop — LL hook-ს სჭირდება
        Cleanup();
    }

    static void Shutdown() {
        if (Interlocked.Exchange(ref exiting, 1) == 1) return;
        Cleanup();
        Environment.Exit(0);
    }

    static void Cleanup() {
        try { if (hookId != IntPtr.Zero) { UnhookWindowsHookEx(hookId); hookId = IntPtr.Zero; } } catch {}
        SetTaskbar(true);
    }

    public static void SetTaskbar(bool visible) {
        int cmd = visible ? SW_SHOW : SW_HIDE;
        IntPtr tray = FindWindow("Shell_TrayWnd", null);
        if (tray != IntPtr.Zero) ShowWindow(tray, cmd);
        IntPtr sec = IntPtr.Zero;
        while ((sec = FindWindowEx(IntPtr.Zero, sec, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) ShowWindow(sec, cmd);
        IntPtr start = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Button", "Start");   // Windows 7/10-ის Start ღილაკი
        if (start != IntPtr.Zero) ShowWindow(start, cmd);
    }

    static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode < 0) return CallNextHookEx(hookId, nCode, wParam, lParam);

        int msg = wParam.ToInt32();
        KBDLLHOOKSTRUCT k = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
        bool down = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
        bool up = (msg == WM_KEYUP || msg == WM_SYSKEYUP);
        uint vk = k.vkCode;

        // მოდიფიკატორების საკუთარი აღრიცხვა (დაბლოკილი ღილაკები GetKeyState-ში არ ჩანს)
        if (vk == 0x11 || vk == 0xA2 || vk == 0xA3) { if (down) ctrl = true; else if (up) ctrl = false; }
        else if (vk == 0x10 || vk == 0xA0 || vk == 0xA1) { if (down) shift = true; else if (up) shift = false; }
        else if (vk == 0x12 || vk == 0xA4 || vk == 0xA5) { if (down) alt = true; else if (up) alt = false; }
        else if (down && vk == comboVk && ctrl == needCtrl && shift == needShift && alt == needAlt) {
            Console.Out.WriteLine("EXIT");
            Console.Out.Flush();
            new Thread(() => { Thread.Sleep(200); Shutdown(); }) { IsBackground = true }.Start();
            return (IntPtr)1;
        }
        else if (down && vk == updVk && ctrl == updCtrl && shift == updShift && alt == updAlt) {
            Console.Out.WriteLine("CHECK");
            Console.Out.Flush();
            return (IntPtr)1;
        }

        // ყველაფერი დანარჩენი — იბლოკება (Win, Alt+Tab, Alt+Esc, Ctrl+Esc, Alt+F4, Ctrl+Shift+Esc, F11, Esc, Space...)
        return (IntPtr)1;
    }
}
"@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms
[AltaKioskHook]::Run($ParentPid, [bool]$ComboCtrl, [bool]$ComboShift, [bool]$ComboAlt, $ComboVk, [bool]$UpdCtrl, [bool]$UpdShift, [bool]$UpdAlt, $UpdVk)
