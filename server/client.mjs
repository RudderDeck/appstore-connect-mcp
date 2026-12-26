import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_BASE_URL = "https://api.appstoreconnect.apple.com/v1";
const KEYCHAIN_SERVICE = "rudderdeck.appstore-connect";
const JWT_TTL_SECONDS = 15 * 60;

function normalizeEnvValue(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || /^\$\{[A-Z0-9_]+\}$/.test(trimmed)) return "";
  return trimmed;
}

function accountToEnvSuffix(account) {
  return account.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function expandPath(filePath) {
  const cleaned = filePath.trim().replace(/^["']|["']$/g, "");
  if (cleaned === "~") return os.homedir();
  if (cleaned.startsWith("~/")) return path.join(os.homedir(), cleaned.slice(2));
  return cleaned;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function createAscJwt({ keyId, issuerId, privateKeyPem, nowSeconds = Math.floor(Date.now() / 1000) }) {
  const header = base64UrlEncode(JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: issuerId,
      iat: nowSeconds,
      exp: nowSeconds + JWT_TTL_SECONDS,
      aud: "appstoreconnect-v1",
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign("sha256", Buffer.from(signingInput, "utf8"), {
    key: privateKeyPem,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function redactSecrets(message, token) {
  let text = String(message ?? "");
  if (token && token.length >= 10) {
    text = text.split(token).join("[REDACTED]");
  }
  text = text.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_KEY]");
  text = text.replace(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
  return text;
}

function defaultKeychainLookup(service, account) {
  if (process.platform !== "darwin") return "";
  try {
    return execFileSync(
      "security",
      ["find-generic-password", "-s", service, "-a", account, "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    ).trim();
  } catch {
    return "";
  }
}

function defaultListKeychainAccounts(service) {
  if (process.platform !== "darwin") return [];
  try {
    const out = execFileSync("security", ["dump-keychain"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const accounts = new Set();
    for (const block of out.split("keychain:")) {
      if (!block.includes(`"svce"<blob>="${service}"`)) continue;
      const match = block.match(/"acct"<blob>="([^"]+)"/);
      if (match && match[1]) accounts.add(match[1]);
    }
    return [...accounts].sort();
  } catch {
    return [];
  }
}

function parseProfileJson(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const keyId = normalizeEnvValue(parsed?.keyId ?? parsed?.key_id ?? "");
    const issuerId = normalizeEnvValue(parsed?.issuerId ?? parsed?.issuer_id ?? "");
    const privateKeyPath = normalizeEnvValue(parsed?.privateKeyPath ?? parsed?.private_key_path ?? "");
    const privateKey = normalizeEnvValue(parsed?.privateKey ?? parsed?.private_key ?? "");
    if (keyId && issuerId && (privateKeyPath || privateKey)) {
      return { keyId, issuerId, privateKeyPath, privateKey };
    }
  } catch {
    return null;
  }
  return null;
}

export class AppStoreConnectClient {
  constructor(options = {}) {
    this.env = options.env ?? process.env;
    this.baseUrl = (normalizeEnvValue(options.baseUrl ?? this.env.ASC_API_BASE_URL) || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.defaultAccount = normalizeEnvValue(options.defaultAccount ?? this.env.ASC_DEFAULT_ACCOUNT) || "default";
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.keychainService = options.keychainService ?? KEYCHAIN_SERVICE;
    this.keychainLookup = options.keychainLookup ?? defaultKeychainLookup;
    this.listKeychainAccounts = options.listKeychainAccounts ?? defaultListKeychainAccounts;
    this.nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
    this.tokenCache = new Map();
  }

  resolveCredentials(account) {
    const target = (account || this.defaultAccount).trim();
    const suffix = accountToEnvSuffix(target);

    if (suffix && suffix !== "DEFAULT") {
      const keyId = normalizeEnvValue(this.env[`ASC_KEY_ID_${suffix}`]);
      const issuerId = normalizeEnvValue(this.env[`ASC_ISSUER_ID_${suffix}`]);
      const privateKeyPath = normalizeEnvValue(this.env[`ASC_PRIVATE_KEY_PATH_${suffix}`]);
      const privateKey = normalizeEnvValue(this.env[`ASC_PRIVATE_KEY_${suffix}`]);
      if (keyId && issuerId && (privateKeyPath || privateKey)) {
        return { keyId, issuerId, privateKeyPath, privateKey, source: `env:ASC_*_${suffix}`, account: target };
      }
    }

    const kcParsed = parseProfileJson(this.keychainLookup(this.keychainService, target));
    if (kcParsed) {
      return { ...kcParsed, source: `keychain:${this.keychainService}:${target}`, account: target };
    }

    if (target === this.defaultAccount || target === "default") {
      const keyId = normalizeEnvValue(this.env.ASC_KEY_ID);
      const issuerId = normalizeEnvValue(this.env.ASC_ISSUER_ID);
      const privateKeyPath = normalizeEnvValue(this.env.ASC_PRIVATE_KEY_PATH);
      const privateKey = normalizeEnvValue(this.env.ASC_PRIVATE_KEY);
      if (keyId && issuerId && (privateKeyPath || privateKey)) {
        return { keyId, issuerId, privateKeyPath, privateKey, source: "env:ASC_*", account: target };
      }
    }

    throw new Error(
      `No App Store Connect credentials found for account "${target}". ` +
        `Set ASC_KEY_ID, ASC_ISSUER_ID, and ASC_PRIVATE_KEY_PATH (or ASC_PRIVATE_KEY), or store JSON ` +
        `{"keyId":"...","issuerId":"...","privateKeyPath":"~/.appstoreconnect/private_keys/AuthKey_XXX.p8"} ` +
        `in macOS Keychain under service "${this.keychainService}" account "${target}".`
    );
  }

  getToken(creds) {
    const now = this.nowSeconds();
    const cached = this.tokenCache.get(creds.account);
    if (cached && cached.exp - 60 > now) {
      return cached.token;
    }

    let pem = creds.privateKey || "";
    if (!pem && creds.privateKeyPath) {
      const fullPath = expandPath(creds.privateKeyPath);
      if (!fs.existsSync(fullPath)) {
        throw new Error(`App Store Connect .p8 key file not found for account "${creds.account}".`);
      }
      pem = fs.readFileSync(fullPath, "utf8");
    }

    pem = pem.replace(/\\n/g, "\n").trim();
    const token = createAscJwt({
      keyId: creds.keyId,
      issuerId: creds.issuerId,
      privateKeyPem: pem,
      nowSeconds: now,
    });
    this.tokenCache.set(creds.account, { token, exp: now + JWT_TTL_SECONDS });
    return token;
  }

  listAccounts() {
    const found = new Map();
    if (
      normalizeEnvValue(this.env.ASC_KEY_ID) &&
      normalizeEnvValue(this.env.ASC_ISSUER_ID) &&
      (normalizeEnvValue(this.env.ASC_PRIVATE_KEY_PATH) || normalizeEnvValue(this.env.ASC_PRIVATE_KEY))
    ) {
      found.set("default", { account: "default", source: "env:ASC_*" });
    }
    for (const key of Object.keys(this.env)) {
      if (!key.startsWith("ASC_KEY_ID_")) continue;
      const suffix = key.slice("ASC_KEY_ID_".length);
      if (
        normalizeEnvValue(this.env[key]) &&
        normalizeEnvValue(this.env[`ASC_ISSUER_ID_${suffix}`]) &&
        (normalizeEnvValue(this.env[`ASC_PRIVATE_KEY_PATH_${suffix}`]) ||
          normalizeEnvValue(this.env[`ASC_PRIVATE_KEY_${suffix}`]))
      ) {
        const name = suffix.toLowerCase();
        found.set(name, { account: name, source: `env:ASC_*_${suffix}` });
      }
    }
    for (const acct of this.listKeychainAccounts(this.keychainService)) {
      found.set(acct, { account: acct, source: `keychain:${this.keychainService}:${acct}` });
    }
    return {
      keychainService: this.keychainService,
      defaultAccount: this.defaultAccount,
      accounts: [...found.values()],
    };
  }

  async request(apiPath, { method = "GET", query, body, account } = {}) {
    const creds = this.resolveCredentials(account);
    const token = this.getToken(creds);
    const url = new URL(`${this.baseUrl}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`);
    if (query && typeof query === "object") {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== "") {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    const fetchOpts = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      fetchOpts.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await this.fetchImpl(url.toString(), fetchOpts);
    } catch (err) {
      throw new Error(
        `App Store Connect request failed for account "${creds.account}": ${redactSecrets(
          err instanceof Error ? err.message : String(err),
          token
        )}`
      );
    }

    const rawText = await response.text();
    let parsed;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = rawText;
    }

    if (!response.ok) {
      const apiMsg =
        parsed && typeof parsed === "object" && Array.isArray(parsed.errors) && parsed.errors[0]
          ? `${parsed.errors[0].title ?? "Error"}: ${parsed.errors[0].detail ?? ""}`.trim()
          : typeof parsed === "string" && parsed.trim()
            ? parsed.trim().slice(0, 300)
            : response.statusText;
      throw new Error(
        `App Store Connect API HTTP ${response.status} (account "${creds.account}"): ${redactSecrets(apiMsg, token)}`
      );
    }

    return parsed;
  }
}
