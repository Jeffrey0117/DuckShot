// Build the C# doorbell (doorbell/DuckShotDoorbell) into doorbell/bin before packaging.
// Needs the .NET 8 SDK (on PATH, or the per-user install in %LOCALAPPDATA%\Microsoft\dotnet) and
// doorbell-kit cloned next to this repo (Desktop\code\doorbell-kit).
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const kit = path.join(root, "..", "doorbell-kit", "dotnet");
if (!fs.existsSync(kit)) {
  console.error(`doorbell-kit not found at ${kit} — clone Jeffrey0117/doorbell-kit next to this repo`);
  process.exit(1);
}

const userDotnet = path.join(process.env.LOCALAPPDATA || "", "Microsoft", "dotnet", "dotnet.exe");
const dotnet = fs.existsSync(userDotnet) ? userDotnet : "dotnet";
const out = path.join(root, "doorbell", "bin");
const r = spawnSync(dotnet, ["build", path.join(root, "doorbell", "DuckShotDoorbell"), "-c", "Release", "-o", out, "--nologo"], {
  stdio: "inherit",
  env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: "1" },
});
if (r.status !== 0) process.exit(r.status || 1);
if (!fs.existsSync(path.join(out, "DuckShotDoorbell.exe"))) {
  console.error("build finished but DuckShotDoorbell.exe is missing");
  process.exit(1);
}
console.log("doorbell built:", out);
