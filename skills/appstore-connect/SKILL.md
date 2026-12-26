---
name: appstore-connect
description: Workflows for querying App Store Connect apps, versions, TestFlight builds, customer reviews, ASO localizations, subscriptions, and review replies.
---

# App Store Connect MCP Workflows

1. Call `list_accounts` and `list_apps` to identify the target profile and `app_id`.
2. Call `list_app_versions` and `list_builds` to inspect App Store release state and TestFlight builds.
3. Call `list_customer_reviews` to spot low ratings or unanswered reviews; draft responses and ask the user for approval before calling `reply_to_review`.
4. Call `list_localizations` and `list_subscriptions` to audit ASO metadata and subscription groups.
