# Dependencies

## Backend

- Pin transitive vulns via `overrides` in `backend/package.json`. Current overrides include `path-to-regexp` (express + router), `follow-redirects`, `@xmldom/xmldom`, `socket.io-parser`, `yauzl`, and `unzipper` (^0.12.5, GHSA-2756-j7rr-9464; exceljs asks for ^0.10 but only its streaming reader uses unzipper, and `xlsx.load()` reads through JSZip).
- The desktop app (`electron/package.json`) overrides `tar` (^8.1.12), `plist` (^5.0.1) and `semver` under `app-builder-lib` and `electron-updater` (^7.8.6) for electron-builder's advisories; electron-builder 26.18.0 is the newest release and still asks for the vulnerable ranges.
- No mobile push dependency: `firebase-admin` (Android push) was removed with the Android app, and `apn` (iOS) earlier because its `node-forge` dependency has an unpatched high-severity advisory. The `device_push_tokens` table and `/api/v1/push-tokens` route remain for a future mobile client, but nothing sends pushes.
- Always check the GH advisory DB before adding a new dependency.
- After any package.json change, regenerate the lockfile and run `npm audit --audit-level=moderate` (must exit 0).

## Frontend

- TypeScript is at v6; openapi-typescript@7 has a peer-dep conflict resolved by `frontend/.npmrc` (`legacy-peer-deps=true`).
- ESLint is at v10; `eslint-config-next@^16.2.4` (Next.js 16) supports ESLint 10. `legacy-peer-deps=true` in `.npmrc` handles any residual peer-dep conflicts.
