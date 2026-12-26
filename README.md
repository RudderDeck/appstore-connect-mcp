# App Store Connect MCP Server

Zero-dependency **Model Context Protocol (MCP)** server and Antigravity plugin for the **App Store Connect API**. Query apps, versions, TestFlight builds, customer reviews, ASO localizations, and subscription groups — and publish review replies — from Claude, Cursor, Claude Code, or Antigravity using local `.p8` ES256 JWT signing.

**Documentation:** [rudderdeck.com/mcp/appstore-connect](https://rudderdeck.com/mcp/appstore-connect?ref=github-asc)

## Features

- **Zero runtime dependencies** — pure Node.js >= 18 ESM (`node:crypto` ES256 JWT signing, `fetch`, `node:readline`, `node:test`).
- **Local `.p8` key signing** — private keys never leave your Mac; short-lived JWTs (15 min) are cached in memory per profile.
- **Multi-account macOS Keychain support** — manage multiple App Store Connect developer teams cleanly.
- **Safe review replies** — 7 read tools plus explicit confirmation guidance for `reply_to_review`.

## Prerequisites

- **Node.js >= 18.0.0**
- An App Store Connect API Key (**Key ID**, **Issuer ID**, and **`AuthKey_<KEYID>.p8`** file) from **Users and Access → Integrations → App Store Connect API**.

## Quick Install

### Antigravity

```bash
git clone https://github.com/RudderDeck/appstore-connect-mcp.git
agy plugin install ./appstore-connect-mcp
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "appstore-connect": {
      "command": "node",
      "args": ["/path/to/appstore-connect-mcp/server/index.mjs"],
      "env": {
        "ASC_KEY_ID": "YOUR_KEY_ID",
        "ASC_ISSUER_ID": "YOUR_ISSUER_ID",
        "ASC_PRIVATE_KEY_PATH": "/Users/you/.appstoreconnect/private_keys/AuthKey_YOUR_KEY_ID.p8"
      }
    }
  }
}
```

### Cursor

Add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "appstore-connect": {
      "command": "node",
      "args": ["/path/to/appstore-connect-mcp/server/index.mjs"],
      "env": {
        "ASC_KEY_ID": "YOUR_KEY_ID",
        "ASC_ISSUER_ID": "YOUR_ISSUER_ID",
        "ASC_PRIVATE_KEY_PATH": "/Users/you/.appstoreconnect/private_keys/AuthKey_YOUR_KEY_ID.p8"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add appstore-connect \
  -e ASC_KEY_ID=YOUR_KEY_ID \
  -e ASC_ISSUER_ID=YOUR_ISSUER_ID \
  -e ASC_PRIVATE_KEY_PATH=/Users/you/.appstoreconnect/private_keys/AuthKey_YOUR_KEY_ID.p8 \
  -- node /path/to/appstore-connect-mcp/server/index.mjs
```

## Multi-Account macOS Keychain Setup

Store issuer profile JSON locally under service `rudderdeck.appstore-connect`:

```bash
security add-generic-password -U -s rudderdeck.appstore-connect -a default \
  -w '{"keyId":"XXXXXXXXXX","issuerId":"uuid-here","privateKeyPath":"~/.appstoreconnect/private_keys/AuthKey_XXXXXXXXXX.p8"}'
```

Pass `account: "<profile>"` to any tool call to switch teams, or set `ASC_KEY_ID_<ACCOUNT>`, `ASC_ISSUER_ID_<ACCOUNT>`, and `ASC_PRIVATE_KEY_PATH_<ACCOUNT>`.

## Tools (8)

| Tool | Description | Access |
| --- | --- | --- |
| `list_accounts` | List configured App Store Connect issuer profiles (never exposes keys) | Read |
| `list_apps` | List apps, bundle IDs, SKUs, and primary locales | Read |
| `list_app_versions` | Inspect App Store versions, review states, and release types | Read |
| `list_builds` | List TestFlight builds, processing states, and expiration dates | Read |
| `list_customer_reviews` | Fetch ratings and reviews filtered by territory, score, or date | Read |
| `list_localizations` | Inspect ASO titles, descriptions, keywords, and What's New text | Read |
| `list_subscriptions` | List subscription groups and auto-renewable subscriptions | Read |
| `reply_to_review` | Publish an official developer response to a customer review | Write |

## Environment Variables

| Variable | Description |
| --- | --- |
| `ASC_KEY_ID` | 10-character App Store Connect API Key ID. |
| `ASC_ISSUER_ID` | UUID Issuer ID from App Store Connect. |
| `ASC_PRIVATE_KEY_PATH` | Path to your local `AuthKey_<KEYID>.p8` file. |
| `ASC_PRIVATE_KEY` | Optional inline PEM content if not using a file path. |
| `ASC_DEFAULT_ACCOUNT` | Default account profile name (default: `default`). |
| `ASC_API_BASE_URL` | Optional API base URL override (default: `https://api.appstoreconnect.apple.com/v1`). |

## Local Development & Testing

```bash
npm test
```

## License

[MIT](./LICENSE)

<p><sub>Independent open-source project by <a href="https://rudderdeck.com/mcp/appstore-connect?ref=github-asc">RudderDeck</a>. Not affiliated with, endorsed by, or sponsored by Apple Inc. App Store Connect and TestFlight are trademarks of Apple Inc.</sub></p>
