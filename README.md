# ABK Smart Ride
منصة مشاوير مغاغة والقرى والسفر.

Initial development prototype, not production-ready. Run `node server.js` (Node 22+). Open http://localhost:3000. Customer and driver demo interfaces share a local server. No real personal data should be entered before authentication, authorization and encrypted production storage are implemented.

Remote pricing and service configuration: `config.json`. Native Android packaging, verified driver onboarding, maps routing, payments, production database and deployment are pending.

## Private end-to-end ride pilot

Run `npm test` and `npm run pilot:local` with Node 22+. Open the local `/pilot` URL in three separate browser tabs. The script prints fresh test keys for rider, driver and admin and binds only to the local loopback. Use only synthetic data. Start with two pins in Maghagha, request the quote and confirm, accept in the driver tab, mark arrival, start with the rider's PIN, and complete. The rider can rate the ride and see the cash receipt. The admin can see the lifecycle and cancel a ride before pickup. The driver shares position only while assigned to an active ride; the rider can observe the latest update. A reconnect fetches the current server state on the next refresh. To exercise disk persistence locally, set `ABK_PILOT_DB` to a path outside the repository.

An explicitly configured HTTPS, OSRM-compatible `ABK_ROUTER_URL` supplies road distance and time when `ABK_PILOT_FIXTURE=0`. The synthetic mode is labeled in the UI; a missing provider in non-fixture mode causes quoting to stop rather than estimating straight-line distance. Only configure a routing service authorized to receive pickup and destination coordinates, using a protected environment for testing. Actual driver GPS requires consent and a secure browser context. Free OpenStreetMap raster tiles are for this pilot only; a production map provider and its usage policies need separate review.

The pilot requires opt-in `ABK_PILOT=1` and private keys for test accounts. Do not commit those keys or real data. `ABK_PREVIEW=1` disables the pilot page and all trip APIs; the public preview is unchanged. Never enable the pilot with real data or as a public service. Remaining work includes Android native packaging and real device testing, a private staging deployment with durable storage, account onboarding and verification, push notifications and full operational safety/support. Payments in the pilot are cash markers, not a payment gateway.
