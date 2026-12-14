// Vite's dev server, started with the vite command as users do.

import { spawn } from "node:child_process";
import net from "node:net";
import { viteBin } from "./site.mjs";

export async function serve(site, base) {
  const port = await freePort();
  const args = ["--host", "127.0.0.1", "--port", String(port), "--strictPort", "--base", base];
  const child = spawn(process.execPath, [viteBin(site), ...args], {
    cwd: site,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const origin = `http://127.0.0.1:${port}`;

  const server = {
    origin,
    base,
    output: () => output,
    async get(url) {
      const res = await fetch(new URL(url, origin));
      const body = Buffer.from(await res.arrayBuffer());
      return {
        status: res.status,
        type: res.headers.get("content-type") ?? "",
        body,
        text: String(body),
      };
    },
    // Retries check until it stops throwing, for changes the server has to notice.
    async until(check, seconds = 10) {
      const end = Date.now() + seconds * 1000;
      for (;;) {
        try {
          return await check();
        } catch (error) {
          if (Date.now() > end) throw error;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
    },
    // Resolves once the server has exited, so its files can be removed.
    stop: () =>
      new Promise((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) return resolve();
        child.once("exit", resolve);
        child.kill();
      }),
  };

  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`The dev server stopped:\n${output}`);
    try {
      await fetch(origin + base);
      return server;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  child.kill();
  throw new Error(`The dev server didn't start:\n${output}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
    probe.on("error", reject);
  });
}
