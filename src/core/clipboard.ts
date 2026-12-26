import { runCaptureSync } from "./proc.ts";

/** Read text from the system clipboard on macOS, Windows or Linux. */
export function readClipboard(): string | null {
  const attempts: Array<[string, string[]]> = [];

  if (process.platform === "darwin") {
    attempts.push(["pbpaste", []]);
  } else if (process.platform === "win32") {
    attempts.push([
      "powershell",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw",
      ],
    ]);
  } else {
    attempts.push(["wl-paste", ["--no-newline"]]);
    attempts.push(["xclip", ["-selection", "clipboard", "-o"]]);
    attempts.push(["xsel", ["--clipboard", "--output"]]);
  }

  for (const [cmd, args] of attempts) {
    const res = runCaptureSync(cmd, args, 2500);
    if (!res.error && res.code === 0) return res.stdout;
  }
  return null;
}
