const ACCOUNT_PROP = {
  type: "string",
  description:
    'Optional named account profile (matches macOS Keychain account under service "rudderdeck.appstore-connect" or ASC_*_<ACCOUNT>). Defaults to "default".',
};

const APP_ID_PROP = {
  type: "string",
  description: "Numeric App Store Connect app ID (discover via list_apps).",
};

const TOOLS = [
  {
    name: "list_accounts",
    description:
      "List configured App Store Connect issuer profiles detected from environment variables or macOS Keychain (rudderdeck.appstore-connect). Never exposes private keys or JWTs.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_apps",
    description: "List apps, bundle IDs, SKUs, and primary locales in App Store Connect.",
    inputSchema: {
      type: "object",
      properties: {
        bundle_id: { type: "string", description: "Optional filter by exact bundle ID." },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        account: ACCOUNT_PROP,
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_app_versions",
    description: "Inspect App Store versions, review states, and release types for an app.",
    inputSchema: {
      type: "object",
      properties: {
        app_id: APP_ID_PROP,
        platform: { type: "string", enum: ["IOS", "MAC_OS", "TV_OS", "VISION_OS"] },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        account: ACCOUNT_PROP,
      },
      required: ["app_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_builds",
    description: "List TestFlight builds, processing states, and expiration dates for an app.",
    inputSchema: {
      type: "object",
      properties: {
        app_id: APP_ID_PROP,
        processing_state: { type: "string", enum: ["PROCESSING", "FAILED", "INVALID", "VALID"] },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        account: ACCOUNT_PROP,
      },
      required: ["app_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_customer_reviews",
    description: "Fetch App Store customer ratings and reviews filtered by territory, rating, or sort order.",
    inputSchema: {
      type: "object",
      properties: {
        app_id: APP_ID_PROP,
        rating: { type: "integer", minimum: 1, maximum: 5 },
        territory: { type: "string", description: "Optional 3-letter territory code (e.g. USA, GBR, JPN)." },
        sort: { type: "string", enum: ["-createdDate", "createdDate", "-rating", "rating"] },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        account: ACCOUNT_PROP,
      },
      required: ["app_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_localizations",
    description: "Inspect ASO titles, descriptions, keywords, promotional text, and What's New copy for an App Store version.",
    inputSchema: {
      type: "object",
      properties: {
        version_id: {
          type: "string",
          description: "App Store version ID (discover via list_app_versions).",
        },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        account: ACCOUNT_PROP,
      },
      required: ["version_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_subscriptions",
    description: "List subscription groups and auto-renewable subscriptions configured for an app.",
    inputSchema: {
      type: "object",
      properties: {
        app_id: APP_ID_PROP,
        limit: { type: "integer", minimum: 1, maximum: 200 },
        account: ACCOUNT_PROP,
      },
      required: ["app_id"],
      additionalProperties: false,
    },
  },
  {
    name: "reply_to_review",
    description: "Publish an official developer response to an App Store customer review (Write action — confirm wording with the user first).",
    inputSchema: {
      type: "object",
      properties: {
        review_id: {
          type: "string",
          description: "Customer review ID (discover via list_customer_reviews).",
        },
        response_body: {
          type: "string",
          description: "Developer reply text to publish publicly on the App Store.",
        },
        account: ACCOUNT_PROP,
      },
      required: ["review_id", "response_body"],
      additionalProperties: false,
    },
  },
];

function requireString(args, key) {
  const val = args?.[key];
  if (typeof val !== "string" || val.trim() === "") {
    throw new Error(`Missing required string argument "${key}".`);
  }
  return val.trim();
}

export function getToolList() {
  return TOOLS;
}

export async function callTool(name, args = {}, client) {
  const account = typeof args?.account === "string" ? args.account.trim() : undefined;

  switch (name) {
    case "list_accounts":
      return client.listAccounts();

    case "list_apps":
      return client.request("/apps", {
        account,
        query: {
          "filter[bundleId]": args.bundle_id,
          limit: args.limit ?? 50,
        },
      });

    case "list_app_versions":
      return client.request(`/apps/${encodeURIComponent(requireString(args, "app_id"))}/appStoreVersions`, {
        account,
        query: {
          "filter[platform]": args.platform,
          limit: args.limit ?? 20,
        },
      });

    case "list_builds":
      return client.request("/builds", {
        account,
        query: {
          "filter[app]": requireString(args, "app_id"),
          "filter[processingState]": args.processing_state,
          sort: "-uploadedDate",
          limit: args.limit ?? 20,
        },
      });

    case "list_customer_reviews":
      return client.request(`/apps/${encodeURIComponent(requireString(args, "app_id"))}/customerReviews`, {
        account,
        query: {
          "filter[rating]": args.rating,
          "filter[territory]": args.territory,
          sort: args.sort ?? "-createdDate",
          limit: args.limit ?? 50,
        },
      });

    case "list_localizations":
      return client.request(
        `/appStoreVersions/${encodeURIComponent(requireString(args, "version_id"))}/appStoreVersionLocalizations`,
        {
          account,
          query: { limit: args.limit ?? 50 },
        }
      );

    case "list_subscriptions":
      return client.request(`/apps/${encodeURIComponent(requireString(args, "app_id"))}/subscriptionGroups`, {
        account,
        query: {
          include: "subscriptions",
          limit: args.limit ?? 50,
        },
      });

    case "reply_to_review": {
      const reviewId = requireString(args, "review_id");
      const responseBody = requireString(args, "response_body");
      return client.request("/customerReviewResponses", {
        method: "POST",
        account,
        body: {
          data: {
            type: "customerReviewResponses",
            attributes: { responseBody },
            relationships: {
              review: {
                data: { type: "customerReviews", id: reviewId },
              },
            },
          },
        },
      });
    }

    default: {
      const err = new Error(`Unknown tool: ${name}`);
      err.code = "UNKNOWN_TOOL";
      throw err;
    }
  }
}
