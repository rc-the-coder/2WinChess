import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";
export default async function setup() {
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3412",
    ],
    { stdio: "inherit" },
  );
  const close = () => {
    server.kill();
  };
  for (let attempt = 0; attempt < 100; attempt++) {
    await setTimeout(150);
    if (server.exitCode !== null) break;
    if (
      await fetch("http://127.0.0.1:3412")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return close;
  }
  close();
  throw Error("Could not start production server");
}
