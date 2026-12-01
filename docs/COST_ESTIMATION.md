# Cost estimation

`GET /api/usage` sums Gemini token metadata and APS processing seconds reported by WorkItems in this local store. It estimates Flex tokens as `(processing seconds / 60) / APS_MINUTES_PER_TOKEN` and paid-tier equivalent INR as `tokens × APS_FLEX_TOKEN_PRICE_INR`. Defaults are 12 minutes/token and ₹295/token, supplied as configurable planning references. `APS_FREE_MONTHLY_MINUTES=300` is also a reference value. The app cannot verify the account's remaining free quota and reports it as `null`.

Mock Gemini usage is zero because no provider request occurs. Live Gemini usage metadata is recorded, but its API cost is not calculated from a published per-model price table here. The independent DXF viewer has zero translation requests. The persistent live-job counter counts reserved submission attempts conservatively, including ambiguous outcomes.

Autodesk's [business model update](https://aps.autodesk.com/blog/aps-business-model-evolution) describes Free and Paid tiers and account-specific availability; current pricing can change. Confirm the exact engine rate and account balance in the APS developer hub before Phase 3. These numbers are estimates, not invoices or an official quota report.
