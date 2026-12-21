// One de-identified case via stdin, no DB credentials or message transports.
import { salesShadow } from "../lib/admin/sales-shadow.ts";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== "--openai")) {
  console.error("Expected no arguments (offline) or --openai");
  process.exitCode = 2;
} else {
  try {
    const raw = readFileSync(0, "utf8");
    if (raw.length > 32000) throw new Error();
    const snapshot = JSON.parse(raw);
    const plan = await salesShadow(snapshot, args.length ? process.env : {});
    console.log(JSON.stringify(plan));
  } catch {
    // Do not echo data or stack traces to the logs.
    console.error("Cannot read a single sales snapshot");
    process.exitCode = 1;
  }
}
