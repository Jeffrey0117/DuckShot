using System;
using System.Collections.Generic;
using System.IO;
using DuckShotDoorbell;
using Xunit;

public class DuckShotSettingsTests
{
    // Same shape as the real %LOCALAPPDATA%\Dukshot\settings.json: shortcuts is a JSON string.
    static Dictionary<string, object> Real() => new Dictionary<string, object>
    {
        ["shortcuts"] = "{\"enabled\":true,\"region\":{\"key\":\"Shift+T\",\"enabled\":true},\"fullscreen\":{\"key\":\"PrintScreen\",\"enabled\":true},\"window\":{\"key\":\"Alt+PrintScreen\",\"enabled\":true}}",
        ["saveDirectory"] = @"C:\Users\x\Pictures\DuckShot",
    };

    [Fact]
    public void ReadsStringifiedShortcuts()
    {
        var s = DuckShotSettings.From(Real());
        Assert.Equal("Shift+T", s.Region);
        Assert.Equal("PrintScreen", s.Fullscreen);
        Assert.Equal("Alt+PrintScreen", s.Window);
        Assert.True(s.HotkeysEnabled);
        Assert.Equal(@"C:\Users\x\Pictures\DuckShot", s.SaveDirectory);
    }

    [Fact]
    public void DefaultsWhenMissing()
    {
        var s = DuckShotSettings.From(new Dictionary<string, object>());
        Assert.True(s.HideCursor);
        Assert.True(s.DoorbellEnabled);
        // Same defaults as DuckShot's ShortcutManager.defaultKeys.
        Assert.Equal("Alt+A", s.Region);
        Assert.Equal("PrintScreen", s.Fullscreen);
        Assert.Equal("Alt+W", s.Window);
    }

    [Fact]
    public void DisabledShortcutIsNull()
    {
        var d = Real();
        d["shortcuts"] = "{\"enabled\":true,\"region\":{\"key\":\"Shift+T\",\"enabled\":false}}";
        d["doorbellEnabled"] = false;
        d["hideCursor"] = false;
        var s = DuckShotSettings.From(d);
        Assert.Null(s.Region);
        Assert.False(s.DoorbellEnabled);
        Assert.False(s.HideCursor);
    }
}

public class SaveFileTests
{
    [Fact]
    public void FileNameMatchesDuckShot()
    {
        var t = new DateTime(2026, 12, 12, 14, 49, 36, 123, DateTimeKind.Utc);
        Assert.Equal("Dukshot-2026-12-12T14-49-36-123Z.png", SaveFile.FileName(t));
    }

    [Fact]
    public void FallsBackWhenFolderCannotBeUsed()
    {
        var fallback = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "DuckShot");
        Assert.Equal(fallback, SaveFile.ResolveDir(@"Q:\definitely\not\here"));
        Assert.Equal(fallback, SaveFile.ResolveDir(""));
        var tmp = Path.GetTempPath().TrimEnd('\\');
        Assert.Equal(tmp, SaveFile.ResolveDir(tmp));
    }
}

public class AppLocatorTests
{
    [Fact]
    public void FindsDuckShotExeAboveResourcesFolder()
    {
        var root = Path.Combine(Path.GetTempPath(), "dl-" + Guid.NewGuid());
        var dir = Path.Combine(root, "resources", "doorbell");
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(root, "DuckShot.exe"), "");
        try
        {
            Assert.Equal(Path.Combine(root, "DuckShot.exe"), AppLocator.FindDuckShotExe(dir));
            Assert.Null(AppLocator.FindDuckShotExe(Path.GetTempPath()));
        }
        finally { Directory.Delete(root, true); }
    }
}
