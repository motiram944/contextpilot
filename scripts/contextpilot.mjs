#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, "..");

const args = process.argv.slice(2);
const command = args[0];
const subCommand = args[1];

async function run() {
  const distCli = existsSync(join(rootDir, "dist", "src", "cli", "main.js"))
    ? join(rootDir, "dist", "src", "cli", "main.js")
    : join(rootDir, "dist", "cli", "main.js");

  const distHookPrompt = existsSync(join(rootDir, "dist", "src", "hooks", "user-prompt-submit.js"))
    ? join(rootDir, "dist", "src", "hooks", "user-prompt-submit.js")
    : join(rootDir, "dist", "hooks", "user-prompt-submit.js");

  const distHookSession = existsSync(join(rootDir, "dist", "src", "hooks", "session-start.js"))
    ? join(rootDir, "dist", "src", "hooks", "session-start.js")
    : join(rootDir, "dist", "hooks", "session-start.js");

  // Hook execution routing
  if (command === "hook") {
    if (subCommand === "user-prompt-submit") {
      if (existsSync(distHookPrompt)) {
        await import(distHookPrompt);
        return;
      }
    } else if (subCommand === "session-start") {
      if (existsSync(distHookSession)) {
        await import(distHookSession);
        return;
      }
    }
  }

  // CLI execution routing
  if (existsSync(distCli)) {
    const { runCli } = await import(distCli);
    await runCli(args);
    return;
  }

  // Fallback: If not built yet, fail open with code 0 for hooks, or warn for CLI
  if (command === "hook") {
    // Fail open - never crash Claude Code
    process.exit(0);
  } else {
    console.error("ContextPilot is not built yet. Run 'npm run build' first.");
    process.exit(1);
  }
}

run().catch((err) => {
  if (command === "hook") {
    // Strict fail-open policy for Claude hooks
    process.exit(0);
  }
  console.error("ContextPilot Error:", err.message);
  process.exit(1);
});
