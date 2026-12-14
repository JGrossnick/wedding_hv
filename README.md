# wedding_hv – Private Hochzeitswebsite

Passwortgeschützte Hochzeitswebsite (Next.js 16, Turso/SQLite, Vercel Blob), gehostet auf Vercel.

- Plan & Anforderungen: [`docs/PLAN.md`](docs/PLAN.md)
- Recherche: [`docs/RECHERCHE.md`](docs/RECHERCHE.md)
- Entwicklerregeln: [`CLAUDE.md`](CLAUDE.md)

## Lokal starten
```bash
npm install
cp .env.example .env.local
npm run dev
```
Lokal wird automatisch eine SQLite-Datei (`local.db`) verwendet.

## Deployment
Vercel baut bei jedem Push auf `main`. Vor dem Build werden Datenbank-Migrationen auf Turso angewendet.
Benötigte Umgebungsvariablen (Production + Preview): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BLOB_STORE_ID`, `SESSION_SECRET`, `CODE_PEPPER`.
