// Starts a separate stack with fixed CPU shares and a history of 100,000 orders, then puts load on it.
//
//   pnpm load 20 60                      these arrival rates, in orders per second
//   COMPARE=main ROUNDS=3 pnpm load 60   takes turns between that commit and the working copy
//
// Numbers from a laptop doing other things are useless for comparing: the same build used between 3
// and 50 ms of CPU per order on one. The "Load test" workflow runs this on a quiet machine.
// Never point it at the online demo: it would use up the free quotas.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";

const rates = process.argv.slice(2).map(Number);
if (rates.length === 0) rates.push(20, 60);
const { COMPARE, ROUNDS = "1", DURATION = "20s" } = process.env;
const K6 = "grafana/k6:2.4.0";
const SERVICES = ["ordering", "catalog", "postgres"];

const compose = (version, args, options = {}) =>
  execFileSync("docker", ["compose", "--progress", "quiet", "-f", "compose.yaml", "-f", "tests/load/compose.yaml", ...args], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, VERSION: version },
    ...options,
  }).toString();

const load = (rate, duration) =>
  spawnSync(
    "docker",
    ["run", "--rm", "--network", "horeca-load_default", "-v", `${process.cwd()}/tests/load:/load:ro`, "-e", "BASE=http://web:8080",
      "-e", `RATE=${rate}`, "-e", `DURATION=${duration}`, K6, "run", "--quiet", "/load/load.js"],
    { encoding: "utf8" },
  );

function measure(version, rate) {
  const sql = (database, input) => compose(version, ["exec", "-T", "postgres", "psql", "-qv", "ON_ERROR_STOP=1", "-U", "postgres", database], { input });
  const cpuMicros = (service) => Number(/usage_usec (\d+)/.exec(compose(version, ["exec", "-T", service, "cat", "/sys/fs/cgroup/cpu.stat"]))?.[1]);
  try {
    // A new database each time, so neither a migration nor earlier load favours one version.
    compose(version, ["up", "--no-build", "--wait"]);
    sql("ordering", readFileSync("tests/load/history-ordering.sql", "utf8"));
    sql("catalog", "update products set stock = 100000000");
    load(rate, "10s"); // the first seconds measure Node compiling, not the design

    const before = SERVICES.map(cpuMicros);
    const { status, stdout, stderr } = load(rate, DURATION);
    const orders = Number(/^decision +(\d+)/m.exec(stdout)?.[1] ?? 0);
    const cpu = SERVICES.map((service, i) => `${service} ${((cpuMicros(service) - before[i]) / orders / 1000).toFixed(2)}`);
    const errors = stderr.split("\n").filter((line) => line.includes("level=error") && !line.includes("thresholds")).slice(0, 5).join("\n");
    if (errors) console.log(`${errors}\n${compose(version, ["logs", "--no-color", "ordering", "catalog"]).split("\n").filter((line) => /WARN|ERROR/.test(line)).slice(0, 20).join("\n")}`);
    console.log(`[${version}] ${stdout}CPU ms per order: ${cpu.join("   ")}\n${status === 0 ? "limits met" : "LIMITS EXCEEDED"}\n`);
    return status === 0;
  } finally {
    compose(version, ["down", "-v"]);
  }
}

const build = (version, folder) =>
  ["catalog", "ordering"].forEach((service) =>
    execFileSync("docker", ["build", "-q", "--target", "service", "--build-arg", `SERVICE=${service}`, "-t", `horeca-load-${service}:${version}`, folder]),
  );

compose("new", ["build", "web"]);
build("new", ".");
if (COMPARE) {
  const folder = mkdtempSync(join(tmpdir(), "horeca-"));
  try {
    execFileSync("git", ["worktree", "add", "--detach", folder, COMPARE], { stdio: "pipe" });
    build("old", folder);
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", folder]);
    rmSync(folder, { recursive: true, force: true });
  }
}

console.log(`${cpus().length} x ${cpus()[0]?.model}, Node ${process.version}\n`);
let ok = true;
for (const rate of rates) {
  for (let round = 0; round < Number(ROUNDS); round += 1) {
    if (COMPARE) measure("old", rate);
    ok = measure("new", rate) && ok;
  }
}
process.exitCode = ok ? 0 : 1;
