const express = require("express");
const crypto = require("crypto");
const http = require("http");
const path = require("path");
const WebSocket = require("ws");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// ===== ENV =====
const CLIENT_ID = process.env.01KM0PBAQJ7S1E9DXG6JT1TVH6;
const CLIENT_SECRET = process.env.06fcf29388f82bb33ad6306cb9ad253c2e9aa306b37061bf5a459d84de5b0527;
const REDIRECT_URI = process.env.KICK_REDIRECT_URI;

// ===== PKCE =====
function base64url(buffer) {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const codeVerifier = base64url(crypto.randomBytes(32));
const codeChallenge = base64url(
  crypto.createHash("sha256").update(codeVerifier).digest()
);

// ===== HTTP + WS SERVER =====
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const clients = new Set();

wss.on("connection", (ws) => {
  clients.add(ws);
  console.log("WS client connected");

  ws.on("close", () => {
    clients.delete(ws);
    console.log("WS client disconnected");
  });
});

function broadcast(data) {
  const msg = JSON.stringify(data);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

// ===== STATIC FILES =====
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.send("Kick overlay server bezi");
});

app.get("/overlay", (req, res) => {
  res.sendFile(path.join(__dirname, "kick.html"));
});

// ===== OAUTH LOGIN =====
app.get("/login", (req, res) => {
  const url =
    `https://id.kick.com/oauth/authorize` +
    `?response_type=code` +
    `&client_id=${CLIENT_ID}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&scope=events:subscribe` +
    `&code_challenge=${codeChallenge}` +
    `&code_challenge_method=S256` +
    `&state=abc123`;

  res.redirect(url);
});

// ===== OAUTH CALLBACK =====
app.get("/callback", async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send("No code");

  try {
    const tokenRes = await fetch("https://id.kick.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        code,
        code_verifier: codeVerifier,
      }),
    });

    const data = await tokenRes.json();
    console.log("TOKEN:", data);

    res.send("OAuth hotovo. Token je v logs.");
  } catch (err) {
    console.error("OAuth callback error:", err);
    res.status(500).send("OAuth callback error");
  }
});

// ===== WEBHOOK =====
app.post("/webhook", (req, res) => {
  console.log("EVENT:", JSON.stringify(req.body, null, 2));

  const amount =
    req.body?.data?.gift?.amount ??
    req.body?.gift?.amount ??
    req.body?.data?.amount ??
    1;

  const eventName =
    req.body?.name ??
    req.body?.event ??
    req.body?.type ??
    "unknown";

  // jen KICKy
  if (
    eventName === "kicks.gifted" ||
    req.body?.data?.gift?.amount ||
    req.body?.gift?.amount
  ) {
    broadcast({
      type: "kick_drop",
      amount,
    });
  }

  res.sendStatus(200);
});

// ===== TEST =====
app.get("/test/:amount", (req, res) => {
  const amount = Math.max(1, Number(req.params.amount) || 1);

  broadcast({
    type: "kick_drop",
    amount,
  });

  res.send(`OK: poslano ${amount}`);
});

server.listen(PORT, () => {
  console.log(`Server bezi na portu ${PORT}`);
});