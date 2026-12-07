// Compat: o runtime do Vercel expõe res.status().json(), mas o servidor local
// (Node puro) não. Este shim garante os dois jeitos em qualquer ambiente.
function withHelpers(res) {
  if (typeof res.status !== "function") {
    res.status = (code) => { res.statusCode = code; return res; };
  }
  if (typeof res.json !== "function") {
    res.json = (obj) => {
      if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(obj));
      return res;
    };
  }
  return res;
}

module.exports = { withHelpers };
