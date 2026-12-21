import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const root = "/usr/lib/postgresql";
const version = existsSync(root) && readdirSync(root).sort((a,b) => Number(b) - Number(a))
  .find(x => /^\d+$/.test(x) && Number(x) >= 14 && existsSync(join(root, x, "bin/initdb")));
const sql = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// Пустой одноразовый PostgreSQL. Никаких внешних адресов, переменных подключения
// приложения или сетевого порта. На машинах без postgres этот тест можно пропустить.
test("PostgreSQL проверяет полномочия и атомарность ручного подтверждения", (t) => {
  if (!version || process.getuid?.() === 0) return t.skip("Нужен локальный PostgreSQL 14+ от обычного пользователя");
  const bin = join(root, version, "bin");
  const dir = mkdtempSync(join(tmpdir(), "devuz-review-"));
  const data = join(dir, "cluster");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "test", PATH: "/usr/bin:/bin", LC_ALL: "C" };
  let running = false;
  try {
    execFileSync(join(bin,"initdb"), ["-D",data,"-U","fixture","--no-sync","--auth-local=trust","--auth-host=reject","-E","UTF8"], { env });
    execFileSync(join(bin,"pg_ctl"), ["-D",data,"-l",join(dir,"log"),"-o",`-k ${dir} -c listen_addresses='' -F`,"-w","start"], { env });
    running = true;
    const apply = (input: string) => execFileSync(join(bin,"psql"),
      ["-X","-v","ON_ERROR_STOP=1","-h",dir,"-U","fixture","-d","postgres","-q"],
      { env, input, timeout: 15000 });
    apply(sql("tests/review-fixture.sql"));
    apply(sql("supabase/migrations/0216_confirm_manual_review.sql"));
    apply(sql("tests/review-check.sql"));
    const recovery = "supabase/migrations/0215_task_recovery.sql";
    if (existsSync(new URL("../" + recovery, import.meta.url))) {
      apply(sql(recovery));
      apply(sql("tests/recovery-check.sql"));
    }
  } finally {
    if (running) execFileSync(join(bin,"pg_ctl"), ["-D",data,"-m","immediate","-w","stop"], { env });
    rmSync(dir, { recursive:true, force:true });
  }
});
