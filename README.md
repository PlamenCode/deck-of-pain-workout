# Deck of Pain Workout

A lightweight, responsive 52-card workout. Spades: push-ups; hearts: squats; clubs: sit-ups; diamonds: burpees. Cards 2–10 use face value, J/Q/K count as 10, and aces count as 11. A full deck is 380 reps (95 per exercise).

## Run

Node.js 24 is required. No npm dependencies or frontend build step.

```sh
npm start
npm test
```

Open http://localhost:3000. Guest progress lives in browser storage. Accounts have separate server-side progress, history, and a 14-day graph. Reps count only after completion. A fresh deck archives completed reps from the previous deck. Guest workouts are not imported automatically.

Usernames are case-insensitively unique, 3–30 characters. Passwords are 10–128 characters, salted and hashed with scrypt. Sessions use random tokens (only hashes stored), HttpOnly SameSite cookies, and expire after 30 days with Remember me, or 24 hours otherwise. The latter uses a browser-session cookie. Production cookies require HTTPS. Password recovery is not provided; no email is collected.

## Configuration

`PORT=3000`, `HOST=0.0.0.0`, `DB_PATH=./data/workouts.db`, `DB_MAX_BYTES=9000000000`. Set `NODE_ENV=production` and `PUBLIC_ORIGIN=https://deckofpain.devopsplamen.work` behind HTTPS. Mutations require JSON and reject cross-origin browser requests. Authentication is rate limited by direct peer address; a shared reverse proxy therefore shares that limit. Never trust arbitrary forwarded IP headers.

SQLite has a hard page-count ceiling of 9,000,000,000 bytes. The deployment requests a 10 GiB volume, leaving room for transactional journals. Volume requests are not hard filesystem quotas on every storage provisioner; configure a backend filesystem quota if a strict aggregate disk cap is required. Full-storage writes fail without discarding existing history. Back up the SQLite file using SQLite's backup API or while the pod is stopped; do not copy a live database mid-transaction.

## Delivery

Image: `plamencode/deck-of-pain-workout:<GitHub run number>`.

GitHub Actions tests and builds on pull requests, and publishes main branch builds. Configure repository secrets `DOCKER_USERNAME`, `DOCKER_PASSWORD`, and `INFRA_REPO_TOKEN` (write access to `PlamenCode/infra-services`). Successful builds update `main/deployments/sqlite-apps/deck-of-pain/kustomization.yaml` there. Argo CD watches `main`.

The `deploy/` directory contains a standalone equivalent of the infrastructure resources. Use either the infra-services Argo deployment or this standalone copy, not both as separate owners. The ingress is included in the application's Kustomization so Argo can reconcile it. It uses the existing `devopsplamen-work-tls` secret in `services`. DNS must route `deckofpain.devopsplamen.work` to the existing ingress, and the certificate must cover that name. A single replica and Recreate strategy protect SQLite storage.

```sh
kubectl kustomize deploy
kubectl apply -k deploy
```

Tests cover deck uniqueness and values, invalid/duplicate completion, account isolation, case-insensitive usernames, authentication, session cookies, logout, history preservation, and origin protection.
