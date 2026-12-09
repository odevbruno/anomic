// Banco de dados da Vitrine.
//
// - Com DATABASE_URL (produção, ex.: Neon): Postgres via `pg`.
// - Sem DATABASE_URL (dev local): Postgres embutido (PGlite), gravado em
//   data/pglite/. Com VITRINE_DB=memoria (testes), fica só em memória.
//
// As duas opções falam o mesmo SQL. A interface é mínima:
//   query(sql, params) -> rows
//   one(sql, params)   -> primeira linha ou null
//   tx(async (q) => …) -> transação; q tem a mesma assinatura de query
const fs = require("fs");
const path = require("path");

let pronto = null; // Promise do banco inicializado (uma por processo)

function modo() {
  if (process.env.DATABASE_URL) return "postgres";
  return (process.env.VITRINE_DB || process.env.PONTUS_DB) === "memoria" ? "pglite-memoria" : "pglite-arquivo";
}

async function abrir() {
  const m = modo();
  if (m === "pglite-arquivo" && (process.env.VERCEL || process.env.NODE_ENV === "production")) {
    throw new Error("DATABASE_URL não configurada: em produção a Vitrine precisa de um Postgres (ex.: Neon).");
  }
  let api;
  if (m === "postgres") {
    const { Pool } = require("pg");
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number((process.env.VITRINE_DB_POOL || process.env.PONTUS_DB_POOL) || 3),
      ssl: /sslmode=disable/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
    });
    api = {
      query: async (sql, params = []) => (await pool.query(sql, params)).rows,
      exec: async (sql) => { await pool.query(sql); },
      tx: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const out = await fn(async (sql, params = []) => (await c.query(sql, params)).rows);
          await c.query("COMMIT");
          return out;
        } catch (e) {
          await c.query("ROLLBACK").catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
      fechar: () => pool.end(),
    };
  } else {
    const { PGlite } = require("@electric-sql/pglite");
    let dir;
    if (m === "pglite-arquivo") {
      dir = (process.env.VITRINE_DB_DIR || process.env.PONTUS_DB_DIR) || path.join(__dirname, "..", "data", "pglite");
      fs.mkdirSync(dir, { recursive: true });
    }
    const db = dir ? new PGlite(dir) : new PGlite();
    await db.waitReady;
    // PGlite roda num processo só: serializa transações para não intercalar.
    let fila = Promise.resolve();
    api = {
      query: async (sql, params = []) => (await db.query(sql, params)).rows,
      exec: async (sql) => { await db.exec(sql); },
      tx: (fn) => {
        const run = fila.then(() => db.transaction((t) => fn(async (sql, params = []) => (await t.query(sql, params)).rows)));
        fila = run.catch(() => {});
        return run;
      },
      fechar: () => db.close(),
    };
  }
  await api.exec(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf-8"));
  return api;
}

function db() {
  if (!pronto) {
    pronto = abrir().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

async function query(sql, params) { return (await db()).query(sql, params); }
async function one(sql, params) { return (await query(sql, params))[0] || null; }
async function tx(fn) { return (await db()).tx(fn); }
async function fechar() { if (pronto) { const d = await pronto; pronto = null; await d.fechar(); } }

module.exports = { query, one, tx, fechar, modo, iniciar: db };
