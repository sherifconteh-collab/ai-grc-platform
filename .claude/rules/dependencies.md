# Dependencies

## Backend

- Pin transitive vulns via `overrides` in `backend/package.json`. Current overrides include `path-to-regexp` (express + router), `follow-redirects`, `@xmldom/xmldom`, `socket.io-parser`, `yauzl`.
- `@xmldom/xmldom` stays on the patched 0.8 line (`>=0.8.15 <0.9.0`). Its only consumer is mammoth, which calls `DOMParser.parseFromString` without a MIME type; 0.9 rejects that, so forcing 0.9 makes every Word document fail to parse.
- No mobile push dependency: `firebase-admin` (Android push) was removed with the Android app, and `apn` (iOS) earlier because its `node-forge` dependency has an unpatched high-severity advisory. The `device_push_tokens` table and `/api/v1/push-tokens` route remain for a future mobile client, but nothing sends pushes.
- Always check the GH advisory DB before adding a new dependency.
- After any package.json change, regenerate the lockfile and run `npm audit --audit-level=moderate` (must exit 0).

## Frontend

- TypeScript is at v6; openapi-typescript@7 has a peer-dep conflict resolved by `frontend/.npmrc` (`legacy-peer-deps=true`).
- ESLint is at v10; `eslint-config-next@^16.2.4` (Next.js 16) supports ESLint 10. `legacy-peer-deps=true` in `.npmrc` handles any residual peer-dep conflicts.
