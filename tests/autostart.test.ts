import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AUTOSTART_LABEL,
  formatWindowsRunValue,
  getAutostartStatus,
  launchAgentPath,
  renderLaunchAgentPlist,
  renderSystemdUnit,
  renderXdgDesktop,
} from "../src/autostart.ts";

let dir: string;
let savedXdg: string | undefined;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "earful-autostart-"));
  savedXdg = process.env.XDG_CONFIG_HOME;
  delete process.env.XDG_CONFIG_HOME;
});

afterEach(() => {
  if (savedXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = savedXdg;
  rmSync(dir, { recursive: true, force: true });
});

describe("autostart renderers", () => {
  test("renders a macOS LaunchAgent plist with escaped arguments and env", () => {
    const plist = renderLaunchAgentPlist(["/Applications/Earful & Co/earful", "tray"], {
      logPath: "/tmp/earful.log",
      earfulHome: "/tmp/home <x>",
    });
    expect(plist).toContain(`<string>${AUTOSTART_LABEL}</string>`);
    expect(plist).toContain("<string>/Applications/Earful &amp; Co/earful</string>");
    expect(plist).toContain("<string>tray</string>");
    expect(plist).toContain("<key>RunAtLoad</key>");
    expect(plist).toContain("<key>KeepAlive</key>\n  <false/>");
    expect(plist).toContain("<key>EARFUL_HOME</key>");
    expect(plist).toContain("<string>/tmp/home &lt;x&gt;</string>");
    // Valid XML structure: opening <plist> and closing tags exist.
    expect(plist).toContain('<plist version="1.0">');
    expect(plist.trim().endsWith("</plist>")).toBe(true);
  });

  test("omits EnvironmentVariables when EARFUL_HOME is not customized", () => {
    const plist = renderLaunchAgentPlist(["/usr/local/bin/earful", "tray"], { logPath: "/tmp/log" });
    expect(plist).not.toContain("EnvironmentVariables");
  });

  test("quotes Windows Run registry command lines", () => {
    expect(formatWindowsRunValue(["C:\\Program Files\\Earful\\earful.exe", "tray"])).toBe(
      '"C:\\Program Files\\Earful\\earful.exe" tray',
    );
    expect(formatWindowsRunValue(["C:\\earful.exe", "tray"])).toBe("C:\\earful.exe tray");
  });

  test("renders a Linux systemd user unit running the daemon in the foreground", () => {
    const unit = renderSystemdUnit(["/opt/earful/earful"]);
    expect(unit).toContain("ExecStart=/opt/earful/earful daemon");
    expect(unit).toContain("WantedBy=default.target");
    expect(unit).toContain("Restart=on-failure");
  });

  test("renders an XDG autostart desktop entry as fallback", () => {
    const desktop = renderXdgDesktop(["/home/me/my earful/earful"]);
    expect(desktop).toContain("Type=Application");
    expect(desktop).toContain('Exec="/home/me/my earful/earful" daemon');
    expect(desktop).toContain("X-GNOME-Autostart-enabled=true");
  });
});

describe("getAutostartStatus", () => {
  test.skipIf(process.platform !== "darwin")("reports enabled when the LaunchAgent plist exists", () => {
    const path = launchAgentPath(dir);
    mkdirSync(join(dir, "Library", "LaunchAgents"), { recursive: true });
    expect(getAutostartStatus(dir).enabled).toBe(false);
    writeFileSync(path, "<plist/>");
    const status = getAutostartStatus(dir);
    expect(status.enabled).toBe(true);
    expect(status.path).toBe(path);
  });

  test.skipIf(process.platform !== "linux")("reports enabled when an XDG autostart entry exists", () => {
    const xdg = join(dir, "xdgconfig");
    process.env.XDG_CONFIG_HOME = xdg;
    mkdirSync(join(xdg, "autostart"), { recursive: true });
    expect(getAutostartStatus(dir).enabled).toBe(false);
    writeFileSync(join(xdg, "autostart", "earful.desktop"), "[Desktop Entry]\n");
    expect(getAutostartStatus(dir).enabled).toBe(true);
  });
});
