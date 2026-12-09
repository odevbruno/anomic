// Utilitários dos testes: sobe a Vitrine numa porta livre com banco em memória.
process.env.VITRINE_DB = "memoria";
process.env.VITRINE_PERMITIR_REDE_LOCAL = "1"; // a API de exemplo roda em localhost nos testes
const { criarServidor } = require("../server.js");

async function subir() {
  const srv = criarServidor();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, fechar: () => new Promise((r) => srv.close(r)) };
}

// Cliente HTTP com cookie de sessão (como o navegador do painel).
function cliente(base) {
  let cookie = "";
  async function req(metodo, caminho, corpo, extra = {}) {
    const headers = { ...(extra.headers || {}) };
    if (cookie) headers.cookie = cookie;
    if (corpo !== undefined && !headers["content-type"]) headers["content-type"] = "application/json";
    const r = await fetch(base + caminho, {
      method: metodo, headers, redirect: "manual",
      body: corpo === undefined ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    });
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    const texto = await r.text();
    let json = null;
    try { json = JSON.parse(texto); } catch (e) { /* html */ }
    return { status: r.status, json, texto, headers: r.headers };
  }
  return {
    get: (c, e) => req("GET", c, undefined, e),
    post: (c, b, e) => req("POST", c, b === undefined ? {} : b, e),
    del: (c) => req("DELETE", c, {}),
    sair: () => { cookie = ""; },
  };
}

// ---------- OAuth + MCP (simula o que o Muse faz) ----------
const crypto = require("crypto");

// Abre a tela de autorização, confere que é da Vitrine e clica em "Autorizar".
async function consentir(authorizeUrl, { nome = "", telefone = "", decisao = "autorizar" } = {}) {
  const tela = await fetch(authorizeUrl, { redirect: "manual" });
  const htmlTela = await tela.text();
  if (tela.status !== 200) throw new Error(`tela de autorização respondeu ${tela.status}: ${htmlTela.slice(0, 200)}`);
  const campos = {};
  for (const m of htmlTela.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)) {
    campos[m[1]] = m[2].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  }
  const r = await fetch(authorizeUrl, {
    method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...campos, cliente_nome: nome, cliente_telefone: telefone, decisao }).toString(),
  });
  const loc = r.headers.get("location");
  if (r.status !== 302 || !loc) throw new Error(`autorização não redirecionou (${r.status})`);
  return { tela: htmlTela, redirect: new URL(loc) };
}

// Fluxo OAuth completo "à mão", seguindo só a descoberta (sem URL fixa).
async function conectarOAuth(mcpUrl, dados = {}) {
  const r401 = await fetch(mcpUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
  const wa = r401.headers.get("www-authenticate") || "";
  const metaUrl = (wa.match(/resource_metadata="([^"]+)"/) || [])[1];
  if (r401.status !== 401 || !metaUrl) throw new Error("MCP sem token não devolveu 401 com resource_metadata");
  const recurso = await (await fetch(metaUrl)).json();
  const issuer = new URL(recurso.authorization_servers[0]);
  const as = await (await fetch(`${issuer.origin}/.well-known/oauth-authorization-server${issuer.pathname.replace(/\/$/, "")}`)).json();
  const redirectUri = "https://assistente.exemplo/callback";
  const reg = await (await fetch(as.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Muse (teste)", redirect_uris: [redirectUri] }) })).json();
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const au = new URL(as.authorization_endpoint);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: reg.client_id, redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: recurso.resource, scope: "catalogo pedidos" })) au.searchParams.set(k, v);
  const { redirect } = await consentir(au.toString(), dados);
  if (redirect.searchParams.get("state") !== "xyz") throw new Error("state não voltou");
  const tok = await (await fetch(as.token_endpoint, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: redirect.searchParams.get("code"), redirect_uri: redirectUri, client_id: reg.client_id, code_verifier: verifier }).toString(),
  })).json();
  if (!tok.access_token) throw new Error("token não emitido: " + JSON.stringify(tok));
  return { ...tok, client_id: reg.client_id, redirectUri, as, recurso };
}

// JSON-RPC direto no MCP com um token.
function mcpRpc(mcpUrl, token) {
  let id = 0;
  return async (method, params) => {
    const r = await fetch(mcpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    return { status: r.status, ...(await r.json()) };
  };
}

// Cliente MCP oficial (SDK) com OAuth automático: valida interoperabilidade.
async function clienteSdk(mcpUrl, dados = {}) {
  const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const { UnauthorizedError } = require("@modelcontextprotocol/sdk/client/auth.js");
  const mem = {};
  let codigo = null;
  const provider = {
    get redirectUrl() { return "http://localhost:9999/callback"; },
    get clientMetadata() { return { client_name: "Cliente MCP oficial (SDK)", redirect_uris: ["http://localhost:9999/callback"], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }; },
    clientInformation: () => mem.client,
    saveClientInformation: (c) => { mem.client = c; },
    tokens: () => mem.tokens,
    saveTokens: (t) => { mem.tokens = t; },
    saveCodeVerifier: (v) => { mem.verifier = v; },
    codeVerifier: () => mem.verifier,
    redirectToAuthorization: async (url) => { const { redirect } = await consentir(url.toString(), dados); codigo = redirect.searchParams.get("code"); },
  };
  const novo = () => new StreamableHTTPClientTransport(new URL(mcpUrl), { authProvider: provider });
  let transport = novo();
  let client = new Client({ name: "teste-vitrine", version: "1.0.0" });
  try {
    await client.connect(transport);
  } catch (e) {
    if (!(e instanceof UnauthorizedError) || !codigo) throw e;
    await transport.finishAuth(codigo);
    transport = novo();
    client = new Client({ name: "teste-vitrine", version: "1.0.0" });
    await client.connect(transport);
  }
  return { client, provider, fechar: () => client.close() };
}

module.exports = { subir, cliente, consentir, conectarOAuth, mcpRpc, clienteSdk };
