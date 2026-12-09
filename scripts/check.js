// "Build" da Vitrine: o projeto não tem etapa de compilação, então checamos a
// sintaxe de todos os .js e se os módulos do servidor carregam.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const raiz = path.join(__dirname, "..");
const pastas = [".", "api", "lib", "scripts", "test"];
let n = 0;
for (const p of pastas) {
  const dir = path.join(raiz, p);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".js")) continue;
    execFileSync(process.execPath, ["--check", path.join(dir, f)], { stdio: "inherit" });
    n++;
  }
}
require(path.join(raiz, "api", "router.js"));
console.log(`check ok: ${n} arquivos .js sem erro de sintaxe; módulos do servidor carregam.`);
