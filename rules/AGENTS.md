# App Store Connect MCP Plugin Guidelines

- Call `list_accounts` first when multiple App Store Connect issuer profiles exist, then pass `account` explicitly.
- Call `list_apps` first when the numeric `app_id` is unknown.
- Always ask for explicit user confirmation before calling `reply_to_review`, because it publishes a public developer response on the App Store.
- Never print, log, or echo `.p8` private key contents or signed JWT tokens.
