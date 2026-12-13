# Last Train monetization implementation plan

1. Make the cinematic opener the root of the isolated dev service. Connect Start Story to the existing reader and preserve mobile layout, audio, scene timing, and bookmarks.
2. Separate public chapters 1–3 from chapters 4–15. Serve paid text, audio, and illustrations from authenticated server routes or private storage. Omit premium payloads from static scripts, transcripts, and public build output. Put the unlock prompt at Chapter 4 and enforce the same access across all reader entry points.
3. Use account-based entitlements in a dedicated dev database. Create and capture one-time orders server-side using PayPal Sandbox. Bind each order to the signed-in account. Verify capture state, amount, currency, and order ownership before recording a unique capture and granting access transactionally. Keep the price configurable and use a clearly labeled sandbox-only test price until the sales price is decided.
4. Deploy from dev/monetization to a separate Render service using sandbox resources. Use managed secret settings. Test free reading and listening, logged-out and unpaid direct asset requests, cancel and retry, duplicate capture, successful unlock, and returning customer access on desktop and mobile. Report the preview URL and verified results.

Completion means the deployed dev flow passes a real PayPal Sandbox purchase and persists access on a fresh session.
