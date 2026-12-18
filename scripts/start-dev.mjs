import http from "node:http";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { existsSync, openSync, closeSync, readFileSync, writeFileSync, rmSync, constants as fsConstants } from "node:fs";

const lockPath = resolve(".smartprinter-start.lock");

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireStartupLock() {
  if (existsSync(lockPath)) {
    try {
      const pid = Number.parseInt(readFileSync(lockPath, "utf8"), 10);
      if (pid && isRunning(pid)) {
        return false;
      }
    } catch {}
    rmSync(lockPath, { force: true });
  }

  try {
    const descriptor = openSync(lockPath, fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_WRONLY, 0o600);
    writeFileSync(descriptor, String(process.pid), "utf8");
    closeSync(descriptor);
    return true;
  } catch {
    return false;
  }
}

if (!acquireStartupLock()) {
  console.log("SmartPrinter startup is already in progress or another launcher owns the process lock.");
  process.exit(0);
}

const removeStartupLock = () => {
  rmSync(lockPath, { force: true });
};
process.once("exit", removeStartupLock);

function probe(url, timeout = 750) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      response.resume();
      resolve(response.statusCode >= 200 && response.statusCode < 500);
    });
    request.setTimeout(timeout, () => {
      request.destroy();
      resolve(false);
    });
    request.on("error", () => resolve(false));
  });
}

function probeBackend(timeout = 750) {
  return new Promise((resolve) => {
    const request = http.get("http://localhost:5000/api/health", (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try {
          const health = JSON.parse(body);
          resolve(response.statusCode === 200 && health.database === "connected");
        } catch {
          resolve(false);
        }
      });
    });
    request.setTimeout(timeout, () => {
      request.destroy();
      resolve(false);
    });
    request.on("error", () => resolve(false));
  });
}

async function main() {
  const backend = await probeBackend();
  const frontend = await probe("http://localhost:5173/");

  if (backend && frontend) {
    console.log("SmartPrinter is already running on ports 5000 and 5173.");
    return;
  }
  if (backend) console.log("Backend already running. Starting frontend only.");
  else if (frontend) console.log("Frontend already running. Starting backend only.");

  let command;
  let args;
  if (backend) {
    command = process.platform === "win32" ? "npm.cmd" : "npm";
    args = ["run", "dev", "--prefix", "client"];
  } else if (frontend) {
    command = process.platform === "win32" ? "npm.cmd" : "npm";
    args = ["run", "dev", "--prefix", "server"];
  } else {
    command = process.platform === "win32"
      ? process.execPath
      : process.execPath;
    args = [
      resolve("node_modules/concurrently/dist/bin/index.js"),
      "--kill-others-on-fail",
      "--names",
      "backend,frontend",
      "--prefix-colors",
      "blue,green",
      "npm run dev --prefix server",
      "npm run dev --prefix client",
    ];
  }

  const child = spawn(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    shell: false,
  });

  const forward = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.once("SIGINT", () => forward("SIGINT"));
  process.once("SIGTERM", () => forward("SIGTERM"));
  child.once("exit", (code) => {
    process.exitCode = code ?? 0;
  });
}

await main();
