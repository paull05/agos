# AGOS — Client Handover Checklist

Use this checklist before signing off on a client deployment or capstone turnover:

- [ ] **Environment Configured:** `.env` created from `.env.example` with `NODE_ENV=production`, `AGOS_DEMO_MODE=false`, and a unique `AGOS_SENSOR_KEY` (≥ 16 chars).
- [ ] **Production Build Verified:** `npm run lint`, `npm test`, `npm run test:engine`, and `npm run build` all pass with zero errors.
- [ ] **Default Credentials Replaced:** Admin password changed from `Admin1234!`; demo `operator@agos.local` and `crew@agos.local` accounts disabled or replaced with real staff accounts.
- [ ] **White-Label Branding Applied:** Organization/LGU Name, System Title, Hotline, and Contact Email saved in **System & IoT**.
- [ ] **HTTPS Active:** Reverse proxy (Nginx / Caddy / Cloudflare Tunnel) verified with valid TLS certificate.
- [ ] **Backup & Restore Tested:** At least one atomic SQLite backup created via **System & IoT → Create SQLite Backup** and verified in `data/backups/`.
- [ ] **Data Export Verified:** Full JSON export downloaded and inspected by the client administrator.
- [ ] **Print SitRep Verified:** Executive Situation Report printed/saved to PDF with client branding header and dark-on-white legibility.
- [ ] **Scope & Limitations Reviewed:** Client has read and acknowledged `docs/KNOWN_LIMITATIONS.md`.
- [ ] **Documentation Handed Over:** `README.md` and all files in `docs/` delivered to the client team.
