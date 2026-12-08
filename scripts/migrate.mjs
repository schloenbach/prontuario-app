// Aplica as migrações do banco antes de o servidor subir (usado na imagem de produção).
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL não definida");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
for (let attempt = 1; ; attempt++) {
  try {
    await pool.query("select 1");
    break;
  } catch (e) {
    if (attempt >= 30) throw e;
    console.log(`aguardando o banco (${attempt})…`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
await migrate(drizzle(pool), { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
await pool.end();
console.log("migrações aplicadas");
