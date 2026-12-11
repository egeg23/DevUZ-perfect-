// Standalone one-shot, not runner.mjs. No service restart or live intake.
import { scoutHostSmoke } from "@/lib/scout/host-smoke";
if (process.argv.length !== 3 || process.argv[2] !== "--synthetic-only") {
  console.error("scout host smoke: explicit --synthetic-only required");
  process.exitCode = 1;
} else {
  const result = await scoutHostSmoke({
    env: process.env,
    async readKey() {
      // The legacy secret helper may log raw database errors. In this isolated
      // process suppress that diagnostic, and report only a fixed failure code.
      const original = console.error;
      try {
        console.error = () => {};
        const { appSecret } = await import("@/lib/secrets");
        return await appSecret("OPENAI_API_KEY");
      } finally { console.error = original; }
    },
  });
  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}
