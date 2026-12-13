using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Windows.Forms;
using Doorbell.Core;
using Doorbell.Region;

namespace DuckShotDoorbell
{
    /// <summary>
    /// DuckShot's doorbell: stays resident (a few MB), owns the capture hotkeys, does freeze + select + copy/save itself,
    /// and wakes DuckShot (Electron) only for upload, OCR, the sort toast, the main window and settings.
    /// </summary>
    static class Program
    {
        const string AppId = "duckshot";
        static readonly string DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Dukshot");

        static JsonSettingsFile settingsFile;
        static DuckShotSettings settings;
        static HotkeyWindow hotkeys;
        static Waker waker;
        static NotifyIcon tray;
        static RegionOverlay overlay;
        static DateTime lastOverlayClosed = DateTime.UtcNow;
        // The last screenshot that went to the clipboard, so one key can put it back after something else replaced it.
        static Bitmap lastShot;
        static string copyDetail = "";
        static ClipboardWatcher clipboardWatcher;
        static readonly ClipboardGuard clipboardGuard = new ClipboardGuard(TimeSpan.FromSeconds(60));
        static Control ui;

        [STAThread]
        static int Main(string[] args)
        {
            if (Array.IndexOf(args, "--ping") >= 0) return SingleInstance.Ping(AppId);
            Log.Path = Path.Combine(DataDir, "doorbell.log");
            if (!SingleInstance.TryAcquire(AppId)) return 0;

            settingsFile = new JsonSettingsFile(Path.Combine(DataDir, "settings.json"));
            settings = DuckShotSettings.From(settingsFile.Current);
            if (!settings.DoorbellEnabled) { Log.Write("doorbellEnabled=false, exiting"); return 0; }

            SelfRestart.Install(AppId);
            Application.EnableVisualStyles();
            ui = new Control();
            ui.CreateControl();
            var exe = AppLocator.FindDuckShotExe(AppDomain.CurrentDomain.BaseDirectory);
            waker = new Waker(exe);
            Log.Write($"start (DuckShot: {exe ?? "not found"})");

            hotkeys = new HotkeyWindow();
            RegisterHotkeys();
            settingsFile.Changed += () => ui.BeginInvoke((Action)OnSettingsChanged);
            EnableAutostartOnce();
            tray = CreateTray();
            clipboardWatcher = new ClipboardWatcher();
            clipboardWatcher.Changed += OnClipboardChanged;
            if (Array.IndexOf(args, "--self-test") >= 0) SelfTest();
            else Prewarm();
            Application.Run();
            tray.Visible = false;
            return 0;
        }

        /// <summary>
        /// First run of an installed doorbell turns on start-with-Windows once; after that the tray checkbox decides.
        /// Not for builds run from the repo (the Run entry would point into the source tree).
        /// </summary>
        static void EnableAutostartOnce()
        {
            var marker = Path.Combine(DataDir, "doorbell-autostart-set");
            if (File.Exists(marker) || !Application.ExecutablePath.Contains(@"\resources\doorbell\")) return;
            try
            {
                Autostart.Set(AppId, Application.ExecutablePath, true);
                File.WriteAllText(marker, DateTime.Now.ToString("o"));
            }
            catch (Exception e) { Log.Write("autostart failed: " + e.Message); }
        }

        static void OnSettingsChanged()
        {
            settings = DuckShotSettings.From(settingsFile.Current);
            if (!settings.DoorbellEnabled) { Log.Write("doorbellEnabled turned off"); Application.Exit(); return; }
            RegisterHotkeys();
        }

        static void RegisterHotkeys()
        {
            hotkeys.UnregisterAll();
            if (!settings.HotkeysEnabled) return;
            Bind(settings.Region, StartRegion);
            Bind(settings.Fullscreen, CaptureFullscreen);
            Bind(settings.Window, CaptureWindow);
            Bind(settings.Recopy, RecopyLastShot);
        }

        static void Bind(string accel, Action action)
        {
            if (accel == null) return;
            if (!Hotkey.TryParse(accel, out var hk)) { Log.Write($"hotkey not understood, skipped: {accel}"); return; }
            if (!hotkeys.Register(hk, action)) Log.Write($"hotkey taken by another program: {accel}");
        }

        // ---------- capture ----------

        static void StartRegion()
        {
            if (overlay != null && !overlay.IsDisposed) return;
            var sw = Stopwatch.StartNew();
            var bounds = ScreenGrab.ScreenUnderCursor();
            var findMs = sw.ElapsedMilliseconds;
            var frozen = ScreenGrab.Capture(bounds, !settings.HideCursor);
            var grabMs = sw.ElapsedMilliseconds;
            // Rare 3-4 s stalls were seen inside the grab (2026-12-13): log its parts and how long ago the last overlay closed.
            var detail = $"screen {findMs} + {ScreenGrab.LastTimings}, {(DateTime.UtcNow - lastOverlayClosed).TotalSeconds:0.0}s since last overlay";
            overlay = new RegionOverlay(frozen, bounds, OnRegionAction);
            overlay.Shown += (s, e) => Log.Write($"[perf] key->visible {sw.ElapsedMilliseconds}ms (grab {grabMs}ms = {detail}, {bounds.Width}x{bounds.Height})");
            overlay.FormClosed += (s, e) => { overlay = null; lastOverlayClosed = DateTime.UtcNow; waker.Flush(); };
            overlay.Show();
        }

        static void OnRegionAction(RegionAction act, Bitmap crop, Rectangle screenRect)
        {
            if (crop == null) return; // cancel
            // The overlay stays frozen on screen until this returns, so a slow copy or save feels like a hang: time it.
            var sw = Stopwatch.StartNew();
            copyDetail = "";
            using (crop)
            {
                try
                {
                    switch (act)
                    {
                        case RegionAction.Copy: CopyImage(crop); break;
                        case RegionAction.Save: SaveAndCopy(crop); break;
                        case RegionAction.Continue:
                            // Refreeze even if saving failed, or the overlay stays busy and cannot be closed.
                            // The overlay is excluded from capture (WDA_EXCLUDEFROMCAPTURE), so this grabs the desktop.
                            try { SaveAndCopy(crop); }
                            finally { overlay.Refreeze(ScreenGrab.Capture(overlay.Bounds, !settings.HideCursor)); }
                            break;
                        case RegionAction.Upload:
                            waker.Queue("upload", WriteTemp(crop));
                            break;
                        case RegionAction.Ocr:
                            waker.Queue("ocr", WriteTemp(crop), screenRect.X.ToString(), screenRect.Y.ToString(), screenRect.Width.ToString(), screenRect.Height.ToString());
                            break;
                    }
                }
                catch (Exception e) { Log.Write($"{act} failed: {e}"); }
                Log.Write($"[perf] action {act} {sw.ElapsedMilliseconds}ms ({copyDetail}{crop.Width}x{crop.Height})");
            }
        }

        static void CaptureFullscreen() => CaptureAndSave(ScreenGrab.ScreenUnderCursor());
        static void CaptureWindow() => CaptureAndSave(ScreenGrab.ForegroundWindowBounds());

        static void CaptureAndSave(Rectangle bounds)
        {
            try
            {
                using (var bmp = ScreenGrab.Capture(bounds, !settings.HideCursor)) SaveAndCopy(bmp);
                waker.Flush();
            }
            catch (Exception e) { Log.Write("capture failed: " + e); }
        }

        static void SaveAndCopy(Bitmap bmp)
        {
            var dir = SaveFile.ResolveDir(settings.SaveDirectory);
            Directory.CreateDirectory(dir);
            var path = Path.Combine(dir, SaveFile.FileName(DateTime.UtcNow));
            var sw = Stopwatch.StartNew();
            bmp.Save(path, ImageFormat.Png);
            var fileMs = sw.ElapsedMilliseconds;
            CopyImage(bmp);
            copyDetail = $"file {fileMs} + " + copyDetail;
            waker.Queue("saved", path);
        }

        static void CopyImage(Bitmap bmp)
        {
            PutOnClipboard(bmp);
            var keep = new Bitmap(bmp);
            lastShot?.Dispose();
            lastShot = keep;
        }

        static void PutOnClipboard(Bitmap bmp)
        {
            var sw = Stopwatch.StartNew();
            var data = new DataObject();
            var png = new MemoryStream();
            bmp.Save(png, ImageFormat.Png);
            var encodeMs = sw.ElapsedMilliseconds;
            data.SetData("PNG", false, png);
            data.SetData(DataFormats.Bitmap, true, bmp);
            Clipboard.SetDataObject(data, true, 5, 50);
            copyDetail = $"encode {encodeMs} + clipboard {sw.ElapsedMilliseconds - encodeMs}, ";
            clipboardGuard.MarkOwn(ClipboardWatcher.Sequence, DateTime.UtcNow);
        }

        /// <summary>Hotkey / tray: the last screenshot goes back on the clipboard (after something else replaced it).</summary>
        static void RecopyLastShot()
        {
            if (lastShot == null) { Notify("還沒有截圖可以放回"); return; }
            try
            {
                PutOnClipboard(lastShot);
                Log.Write("recopy: last screenshot back on the clipboard");
                Notify("上一張截圖已放回剪貼簿");
            }
            catch (Exception e)
            {
                Log.Write("recopy failed: " + e.Message);
                Notify("放回失敗，剪貼簿被別的程式佔用");
            }
        }

        static void Notify(string text)
        {
            try { tray.ShowBalloonTip(1500, "DuckShot", text, ToolTipIcon.None); } catch { }
        }

        /// <summary>Evidence for "I copied a screenshot but pasted text": who replaced it, how soon, with what kind of thing.</summary>
        static void OnClipboardChanged()
        {
            var after = clipboardGuard.Overwritten(ClipboardWatcher.Sequence, DateTime.UtcNow);
            if (after == null) return;
            Log.Write($"clipboard: screenshot replaced after {after:0.0}s by {ClipboardWatcher.OwnerProcess()} (foreground {ClipboardWatcher.ForegroundProcess()}), now {ClipboardWatcher.Kind()}");
        }

        static string WriteTemp(Bitmap bmp)
        {
            var dir = Path.Combine(Path.GetTempPath(), "duckshot-doorbell");
            Directory.CreateDirectory(dir);
            foreach (var old in Directory.GetFiles(dir, "*.png"))
                try { if (File.GetCreationTimeUtc(old) < DateTime.UtcNow.AddHours(-1)) File.Delete(old); } catch { }
            var path = Path.Combine(dir, Guid.NewGuid().ToString("N") + ".png");
            bmp.Save(path, ImageFormat.Png);
            return path;
        }

        /// <summary>
        /// The first press after start was 205 ms vs 62 ms warm (JIT). Build and paint one throwaway overlay
        /// off-screen two seconds after start so the first real press is warm too.
        /// </summary>
        static void Prewarm()
        {
            var t = new Timer { Interval = 2000 };
            t.Tick += (s, e) =>
            {
                t.Stop();
                t.Dispose();
                try
                {
                    var bounds = new Rectangle(-32000, -32000, 64, 64);
                    // A blank bitmap, not a screen grab: capture fails while the screen is off or the session is
                    // disconnected ("handle is invalid"), and prewarm must not depend on that.
                    using (var o = new RegionOverlay(new Bitmap(64, 64, PixelFormat.Format32bppRgb), bounds, (a, b, r) => { }))
                    using (var bmp = new Bitmap(64, 64))
                    {
                        o.SetSelectionForTest(new Rectangle(4, 4, 40, 40));
                        o.DrawToBitmap(bmp, new Rectangle(0, 0, 64, 64));
                    }
                    using (var png = new MemoryStream()) TinyPng(png);
                }
                catch (Exception ex) { Log.Write("prewarm failed: " + ex.Message); }
            };
            t.Start();
        }

        static void TinyPng(Stream s)
        {
            using (var b = new Bitmap(4, 4)) b.Save(s, ImageFormat.Png);
        }

        /// <summary>
        /// `--self-test`: open the overlay as if the hotkey was pressed, draw a selection, render the overlay
        /// to %TEMP%\duckshot-doorbell-selftest.png, then quit. Used to check the overlay without a person.
        /// </summary>
        static void SelfTest()
        {
            // Same as a real start: prewarm, then the first "press" three seconds later.
            Prewarm();
            var press = new Timer { Interval = 3000 };
            press.Tick += (s0, e0) => { press.Stop(); StartRegion(); };
            press.Start();
            var t = new Timer { Interval = 3700 };
            t.Tick += (s, e) =>
            {
                t.Stop();
                overlay.SetSelectionForTest(new Rectangle(200, 150, 640, 360));
                overlay.Update();
                using (var bmp = new Bitmap(overlay.ClientSize.Width, overlay.ClientSize.Height))
                {
                    overlay.DrawToBitmap(bmp, new Rectangle(Point.Empty, bmp.Size));
                    bmp.Save(Path.Combine(Path.GetTempPath(), "duckshot-doorbell-selftest.png"), ImageFormat.Png);
                }
                overlay.Close();
                Application.Exit();
            };
            t.Start();
        }

        // ---------- tray ----------

        static NotifyIcon CreateTray()
        {
            Icon icon;
            using (var s = typeof(Program).Assembly.GetManifestResourceStream("app.ico")) icon = s != null ? new Icon(s) : SystemIcons.Application;
            var menu = new ContextMenuStrip();
            menu.Items.Add("開啟 DuckShot", null, (s, e) => waker.Send("show"));
            menu.Items.Add("開始區域截圖", null, (s, e) => ui.BeginInvoke((Action)StartRegion));
            menu.Items.Add("上一張截圖放回剪貼簿", null, (s, e) => ui.BeginInvoke((Action)RecopyLastShot));
            menu.Items.Add("設定", null, (s, e) => waker.Send("settings"));
            var auto = new ToolStripMenuItem("開機自動啟動") { Checked = Autostart.IsOn(AppId) };
            auto.Click += (s, e) => { auto.Checked = !auto.Checked; Autostart.Set(AppId, Application.ExecutablePath, auto.Checked); };
            menu.Items.Add(auto);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("結束 DuckShot", null, (s, e) =>
            {
                // Only tell DuckShot to quit when it is running; Send would otherwise start it.
                if (Process.GetProcessesByName("DuckShot").Length > 0) waker.Send("quit");
                Application.Exit();
            });
            var t = new NotifyIcon { Icon = icon, Text = "DuckShot", ContextMenuStrip = menu, Visible = true };
            t.DoubleClick += (s, e) => waker.Send("show");
            return t;
        }
    }
}
