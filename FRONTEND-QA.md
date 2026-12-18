# Tally frontend checks

## Running locally

Use Node 24.21 or newer. Install dependencies with `npm ci`, `npm ci --prefix server` and `npm ci --prefix tests`. Run `npm test` at the project root for the UI and API suites. The tests use synthetic accounts, DOM events and simulated services. They do not contact a live user database or send messages.

Start the configured API with `npm --prefix server run dev` and the frontend with `npm run dev`. See [rollout requirements](ROLLOUT.md) for the MongoDB replica set, Redis, origins and secrets. The client expects local port 4000 for the API. The frontend uses port 5173. If the native Vite binding is missing, the development script serves the static site through the installed server dependencies without hot reload.

## Continuous checks during development

Open [the local performance summary](http://localhost:5173/__tally/status) during use. The dev process probes API health every 15 seconds. The monitor records the count, last value, maximum and latest timestamp for each observed metric on each page. Restarting the dev process resets measurements. Page measurements require an open browser using the app. No form values, full URLs, IDs, error strings or credentials are included in samples.

- Load and first contentful paint use milliseconds since navigation. Long tasks over 100 ms are recorded when supported.
- API samples measure a completed page request including retries. A failed request includes expected validation failures. Initial session restoration uses a separate fetch.
- The development terminal reports failures, browser errors, API requests over 1,500 ms and document overflow over one pixel. Error entries count events. Overflow values are CSS pixels.
- These thresholds are diagnostic defaults. The monitor does not change code or repair data automatically.

## Findings fixed

| Area | Observed problem | Change |
| --- | --- | --- |
| Startup | Missing native Vite binding stopped the frontend before serving pages | Added a local static fallback and kept Vite when available |
| Shared scripts | Sign-up, verification and password pages registered handlers twice | Removed duplicate initialization and unused mock page implementations |
| Sessions | Sign-out was inert on identity and scorecard pages. Other pages could indicate success after failures | Shared logout controls, retryable service outages and refresh on browser history restoration |
| API failures | Expired sessions and malformed success responses could look like completed writes | Explicit errors, status codes, validation feedback and bounded refresh |
| Dashboard | Creating an identity hid the buddy invitation form | Separated buddy content from the identity empty state |
| Identity | Clearing the description sent null. The close button was outside the form being searched | Sent a string, validated partial updates and wired the actual close button |
| Habits | Edits displayed undefined, bulk archive was missing, pending reads could replace current results | Used the returned habit object, exposed bulk archive, requested archived rows separately |
| Voting | A saved vote disabled its own undo action. A failed stats request could erase visible progress | Enabled undo, blocked overlapping requests for a habit and flagged stale statistics |
| History and scorecard | Slow responses could replace the latest selection. History lost Escape behavior after one key | Ignored outdated reads, restored focus and fixed retry and empty states |
| AI suggestions | Structured suggestions rendered as object text or omitted advice | Rendered title, message, habit and rationale as text. Fetch only the latest saved suggestion |
| Buddies | Missing history looked like no partnership. Invite redirects could lose the pending claim | Added retry, named the shared identity and retained pending invitation state through sign-in |
| Navigation and layout | Narrow layouts hid page links and could crowd rows or overlap the calendar | Added keyboard-accessible navigation and responsive row, sidebar and action-bar rules |

## Verification boundaries

The UI suite recreates pages against simulated API responses. It checks state after reload for identity, habit, vote and scorecard flows. Vite HTML transformation can be checked without opening a listening socket. Neither test proves durable storage or measured browser performance.

Live validation remains outstanding. Check phone widths of 320 and 390 CSS pixels plus tablet and desktop layouts. Use disposable accounts to verify changes across tabs, sign-out, sign-in and service restarts. Check invite claim and revocation from a second account, email delivery, AI generation and multi-device session expiry. Confirm the local summary while exercising real requests.
