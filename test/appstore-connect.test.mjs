import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { AppStoreConnectClient, createAscJwt } from "../server/client.mjs";
import { createMcpServer } from "../server/mcp.mjs";
import { callTool, getToolList } from "../server/tools.mjs";

const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const TEST_PRIVATE_PEM = privateKey.export({ type: "pkcs8", format: "pem" });

describe("appstore-connect-mcp", () => {
  it("signs valid ES256 JWT tokens verifiable with P-256 public key", () => {
    const token = createAscJwt({
      keyId: "ABCDE12345",
      issuerId: "11111111-2222-3333-4444-555555555555",
      privateKeyPem: TEST_PRIVATE_PEM,
      nowSeconds: 1766700000,
    });
    const [headerB64, payloadB64, sigB64] = token.split(".");
    assert.ok(headerB64 && payloadB64 && sigB64);

    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    assert.equal(header.alg, "ES256");
    assert.equal(header.kid, "ABCDE12345");
    assert.equal(payload.iss, "11111111-2222-3333-4444-555555555555");
    assert.equal(payload.aud, "appstoreconnect-v1");
    assert.equal(payload.exp - payload.iat, 900);

    const ok = crypto.verify(
      "sha256",
      Buffer.from(`${headerB64}.${payloadB64}`, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(sigB64, "base64url")
    );
    assert.equal(ok, true);
  });

  it("exposes 8 tools and routes read + reply_to_review calls properly", async () => {
    const tools = getToolList();
    assert.equal(tools.length, 8);
    const server = createMcpServer({
      name: "appstore-connect-mcp",
      version: "1.0.0",
      tools,
      onCallTool: () => Promise.resolve({}),
    });
    const list = await server.handleMessage(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    );
    assert.equal(list.result.tools.length, 8);

    const calls = [];
    const client = new AppStoreConnectClient({
      env: {
        ASC_KEY_ID: "ABCDE12345",
        ASC_ISSUER_ID: "11111111-2222-3333-4444-555555555555",
        ASC_PRIVATE_KEY: TEST_PRIVATE_PEM,
      },
      keychainLookup: () => "",
      listKeychainAccounts: () => [],
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      },
    });

    await callTool("list_apps", { bundle_id: "com.example.app" }, client);
    await callTool("list_builds", { app_id: "123456", processing_state: "VALID" }, client);
    await callTool("list_customer_reviews", { app_id: "123456", rating: 1 }, client);
    await callTool("list_subscriptions", { app_id: "123456" }, client);
    await callTool(
      "reply_to_review",
      { review_id: "rev_99", response_body: "Thanks for reporting! Fixed in v1.2." },
      client
    );

    assert.ok(calls[0].url.includes("/apps?filter%5BbundleId%5D=com.example.app"));
    assert.ok(calls[1].url.includes("/builds?filter%5Bapp%5D=123456&filter%5BprocessingState%5D=VALID"));
    assert.ok(calls[2].url.includes("/apps/123456/customerReviews?filter%5Brating%5D=1"));
    assert.ok(calls[3].url.includes("/apps/123456/subscriptionGroups?include=subscriptions"));
    assert.equal(calls[4].init.method, "POST");
    assert.ok(calls[4].url.endsWith("/customerReviewResponses"));
    const postBody = JSON.parse(calls[4].init.body);
    assert.equal(postBody.data.attributes.responseBody, "Thanks for reporting! Fixed in v1.2.");
    assert.equal(postBody.data.relationships.review.data.id, "rev_99");
  });

  it("redacts JWT tokens in HTTP errors", async () => {
    const client = new AppStoreConnectClient({
      env: {
        ASC_KEY_ID: "ABCDE12345",
        ASC_ISSUER_ID: "11111111-2222-3333-4444-555555555555",
        ASC_PRIVATE_KEY: TEST_PRIVATE_PEM,
      },
      keychainLookup: () => "",
      listKeychainAccounts: () => [],
      fetchImpl: async (_url, init) => {
        const jwt = init.headers.Authorization.replace("Bearer ", "");
        return new Response(
          JSON.stringify({ errors: [{ title: "Unauthorized", detail: `Bad ${jwt}` }] }),
          { status: 401 }
        );
      },
    });

    await assert.rejects(
      () => callTool("list_apps", {}, client),
      (err) => {
        assert.ok(err.message.includes("HTTP 401"));
        assert.ok(err.message.includes("[REDACTED]"));
        assert.ok(!err.message.includes("eyJ"));
        return true;
      }
    );
  });
});
