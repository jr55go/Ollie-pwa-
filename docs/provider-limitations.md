# Provider API Limitations

Ollie does not pretend to observe data a provider does not expose. Each connector reports a truthful platform status.

| Provider | Web / Vercel reality | What Ollie does |
| --- | --- | --- |
| Apple HealthKit | Native iOS SDK only. No public web API for HealthKit stores. | Status: `native_sdk_required`. Connect records consent. Sync imports a clearly labeled synthetic sample or user-entered manual records. |
| Android Health Connect | Native Android SDK only. | Same as HealthKit: `native_sdk_required`, synthetic or manual import. |
| Google Calendar | Requires Google OAuth client ID/secret and verified redirect URIs. | If `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are unset, status is `oauth_credentials_required`. Users can still import a sample week or paste events. |
| Spotify | Requires Spotify developer app credentials and current API access (some endpoints are restricted). | Same OAuth honesty. Sample listening history or manual import works without credentials. |
| Photo / memory import | Browser file picker can read user-selected files. Full photo-library APIs need native apps. | Users upload selected photos/metadata. No silent library scan. |
| Fitbit, Garmin, Oura, Strava, Outlook | Not in the first connector set. | Listed as planned; framework can add them later. |
| Screen Time / passive TV | Generally unavailable through public APIs. | Self-report only. |
| Financial connectors | Enhanced consent required; not enabled. | Out of scope for this release. |

## Token handling

When real OAuth is later configured, tokens belong in server-side storage, never in the browser. Disconnect deletes tokens and can delete imported rows for that source.

## Synthetic data labeling

Imported sample rows use `source_app` of the provider and `provenance.mode = "synthetic"` or `"manual"`. Insights that use them say so. They are development and demonstration records, not live observations from the user's device.
