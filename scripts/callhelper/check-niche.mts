const file = process.argv[2];
const mod = await import(new URL(file, "file://" + process.cwd() + "/").href);
const { nicheProblems } = await import("@/lib/callhelper/niches/check");
let bad = 0;
for (const [k, v] of Object.entries(mod)) {
  if (!v || typeof v !== "object" || !("stages" in (v as object))) continue;
  const p = nicheProblems(v as never);
  console.log(p.length ? `✗ ${k}:\n  ${p.join("\n  ")}` : `✓ ${k}`);
  bad += p.length;
}
process.exit(bad ? 1 : 0);
