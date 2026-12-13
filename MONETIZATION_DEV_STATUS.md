# Monetization dev verification

December 13, 2026

The isolated free Render web service is live at https://zombie-train-monetization-dev.onrender.com. It deploys dev/monetization. The dedicated Neon development database has migration db/001_reader_checkout.sql applied.

## Verified

- Opened the cinematic landing page in a browser, followed Start Story, opened Chapter 3, and confirmed that Next chapter opened the purchase dialog.
- The anonymous story payload includes three chapters with text and 12 locked placeholders. Direct paid narration and artwork requests returned 403, and the raw transcript returned 404. Free narration supported HTTP byte ranges.
- Registered and signed out of a temporary account. An unpaid session received 403 for Chapter 4 audio.
- Granted a controlled entitlement to the temporary account directly in the dev database and signed in again. All 15 chapter texts and authenticated Chapter 4 audio/art were accessible. The same direct requests without a session returned 403. Removed the temporary account and entitlement after verification.
- Checked capture validation for a completed payment and rejection of pending, wrong-order, wrong-reference, wrong-amount, and wrong-currency responses.

## Blocker

Set PAYPAL_SANDBOX_CLIENT_ID and PAYPAL_SANDBOX_CLIENT_SECRET from a PayPal Sandbox REST app in the dev Render service's Environment settings. APP_ORIGIN, DATABASE_URL, and a USD 1.00 sandbox price are configured. Use a sandbox buyer to complete provider approval and verify canceled checkout, retry, duplicate capture, and access restored after a fresh login. The controlled entitlement test did not contact PayPal. Mobile playback still needs a browser or device test.
