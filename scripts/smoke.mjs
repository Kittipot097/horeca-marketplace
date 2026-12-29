// Checks a running stack from the outside, through the web server, the way a browser reaches it.
// Usage: node scripts/smoke.mjs [base URL]
const base = process.argv[2] ?? "http://localhost:4300";
let failed = 0;

async function check(name, run) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

const get = (path) => fetch(base + path, { signal: AbortSignal.timeout(10_000) });

await check("web serves the app", async () => {
  const response = await get("/");
  if (!response.ok || !(await response.text()).includes('id="root"')) throw new Error(`HTTP ${response.status}`);
});

for (const service of ["catalog", "ordering"]) {
  await check(`${service} is ready`, async () => {
    const response = await get(`/api/${service}/health/ready`);
    const body = await response.text();
    if (response.status !== 200 || JSON.parse(body).service !== service) throw new Error(`HTTP ${response.status} ${body}`);
  });
}

process.exitCode = failed ? 1 : 0;
