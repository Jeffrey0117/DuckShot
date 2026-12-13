using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Doorbell.Core;

namespace DuckShotDoorbell
{
    /// <summary>The parts of DuckShot's settings.json (electron-store) the doorbell needs.</summary>
    public sealed class DuckShotSettings
    {
        public string Region, Fullscreen, Window, Recopy;   // null = that hotkey is off
        public bool HotkeysEnabled = true;
        public string SaveDirectory;
        public bool HideCursor = true;
        public bool DoorbellEnabled = true;

        public static DuckShotSettings From(IReadOnlyDictionary<string, object> d)
        {
            var s = new DuckShotSettings
            {
                SaveDirectory = Get(d, "saveDirectory") as string,
                HideCursor = !(Get(d, "hideCursor") is bool hc) || hc,
                DoorbellEnabled = !(Get(d, "doorbellEnabled") is bool de) || de,
            };
            var sc = JsonSettingsFile.ParseObject(Get(d, "shortcuts"));
            if (sc != null && sc.TryGetValue("enabled", out var en) && en is bool b) s.HotkeysEnabled = b;
            s.Region = Key(sc, "region", "Alt+A");
            s.Fullscreen = Key(sc, "fullscreen", "PrintScreen");
            s.Window = Key(sc, "window", "Alt+W");
            // Put the last screenshot back on the clipboard. A top-level key, not under "shortcuts":
            // the settings window rebuilds "shortcuts" with only its three capture keys. "" turns it off.
            s.Recopy = Get(d, "recopyShortcut") is string rc ? (rc.Trim().Length > 0 ? rc.Trim() : null) : "Ctrl+Alt+V";
            return s;
        }

        static object Get(IReadOnlyDictionary<string, object> d, string k) => d.TryGetValue(k, out var v) ? v : null;

        static string Key(Dictionary<string, object> sc, string name, string fallback)
        {
            if (sc == null || !sc.TryGetValue(name, out var v) || !(v is Dictionary<string, object> o)) return fallback;
            if (o.TryGetValue("enabled", out var e) && e is bool on && !on) return null;
            return o.TryGetValue("key", out var k) && k is string ks && ks.Length > 0 ? ks : fallback;
        }
    }

    public static class SaveFile
    {
        /// <summary>Same name as DuckShot's writeScreenshotFile: ISO time with ':' and '.' turned into '-'.</summary>
        public static string FileName(DateTime utc) =>
            "Dukshot-" + utc.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ").Replace(':', '-').Replace('.', '-') + ".png";

        public static string Fallback => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "DuckShot");

        /// <summary>The configured folder when it exists (or can be created) and is writable; otherwise Pictures\DuckShot.</summary>
        public static string ResolveDir(string configured)
        {
            if (!string.IsNullOrWhiteSpace(configured) && Usable(configured)) return configured;
            return Fallback;
        }

        static bool Usable(string dir)
        {
            try
            {
                var root = Path.GetPathRoot(dir);
                if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) return false;
                Directory.CreateDirectory(dir);
                var probe = Path.Combine(dir, ".doorbell-probe");
                File.WriteAllText(probe, "");
                File.Delete(probe);
                return true;
            }
            catch { return false; }
        }
    }

    public static class AppLocator
    {
        /// <summary>The doorbell ships in &lt;app&gt;\resources\doorbell\; look up to three folders up for DuckShot.exe.</summary>
        public static string FindDuckShotExe(string doorbellDir)
        {
            var dir = new DirectoryInfo(doorbellDir);
            for (int i = 0; i < 3 && dir != null; i++, dir = dir.Parent)
            {
                var exe = Path.Combine(dir.FullName, "DuckShot.exe");
                if (File.Exists(exe)) return exe;
            }
            return null;
        }
    }
}
