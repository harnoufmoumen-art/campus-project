# Setup guide (Windows)

This guide takes you from an empty PC to the full platform running: the API, the web dashboard and the mobile app on your phone. Run every command in **PowerShell**, from the project folder.

Your PC currently has Git, winget and WSL. It is **missing Node.js and Docker**, so start with part 1.

---

## Part 1 — Install the tools (one time, about 15 minutes)

1. **Node.js 20 LTS** (runs the code):
   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
2. **Docker Desktop** (runs the database, Redis and file storage):
   ```powershell
   winget install Docker.DockerDesktop
   ```
3. **Restart the PC.** Docker needs a restart the first time.
4. Open **Docker Desktop** from the Start menu. Accept the terms and wait until the bottom-left corner shows **"Engine running"**.
5. Open a **new** PowerShell window and check that both tools are there:
   ```powershell
   node -v
   ```
   ```powershell
   docker -v
   ```

> Your PC has 8 GB of RAM. Close heavy programs while Docker runs. In Docker Desktop → Settings → Resources you can limit Docker to 3–4 GB.

---

## Part 2 — Set up the project (one command, 5–10 minutes)

In the project folder:
```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```
The script:
- checks that Node and Docker are ready;
- creates the settings files:
  - `apps/api/.env` with a random secret key,
  - `apps/web/.env.local`,
  - `apps/mobile/.env` with your PC's Wi-Fi address;
- starts PostgreSQL, Redis, SeaweedFS (S3-compatible file storage) and Mailpit (test email inbox) in Docker;
- installs all packages and builds the shared code;
- creates the database tables and loads the demo data.

You can run it again at any time. It skips the steps that are already done.

---

## Part 3 — Start the API and web dashboard (every day)

```powershell
npm run dev
```
| What | Address | Login |
|---|---|---|
| Web dashboard | http://localhost:3001 | `supervisor@campus.local` / `Passw0rd!` |
| API documentation | http://localhost:3000/docs | — |
| Test email inbox | http://localhost:8025 | — |
| File storage browser | http://localhost:8888 | — |

Other demo accounts (same password `Passw0rd!`): `admin@`, `superadmin@`, `tech.electric@`, `tech.plumbing@`, `tech.hvac@`, `reporter@`, `reporter.fr@` (all `@campus.local`).

Stop with `Ctrl + C`. The Docker containers keep running in the background. To stop them too:
```powershell
docker compose stop
```

---

## Part 4 — Mobile app on your Android phone

The app uses native features (camera, video compression, maps), so it cannot run in **Expo Go**. You build a "development build" once, in the cloud, for free.

1. Create a free account at https://expo.dev/signup
2. Install the EAS tool and log in:
   ```powershell
   npm install -g eas-cli
   ```
   ```powershell
   eas login
   ```
3. Link the app to your account. This writes the project ID that push notifications need:
   ```powershell
   cd apps/mobile; eas init
   ```
   Copy the project ID it prints into **two places**:
   - `apps/mobile/.env` → `EAS_PROJECT_ID=...` (used on your PC);
   - `apps/mobile/eas.json` → inside `"base": { "env": { ... } }`, add `"EAS_PROJECT_ID": "..."` (used by the cloud builds, which don't read `.env`).
4. Build the Android development app. It builds in the cloud and takes about 15 minutes. When it finishes you get a link or QR code to install the APK on your phone.
   ```powershell
   eas build --profile development --platform android
   ```
5. Start the app server on your PC. Your phone and PC must be on the **same Wi-Fi**.
   ```powershell
   npm run dev:mobile
   ```
   Open the installed app on the phone and scan the QR code shown in PowerShell.
6. **Let the phone reach your PC.** The first time, Windows Firewall asks whether to allow Node.js; choose **Private networks → Allow**. If the phone still cannot connect, run this in PowerShell **as Administrator**:
   ```powershell
   New-NetFirewallRule -DisplayName "Campus dev" -Direction Inbound -Protocol TCP -LocalPort 3000,8081,9000 -Action Allow -Profile Private
   ```
7. Log in on the phone with `reporter@campus.local` or `tech.electric@campus.local` (password `Passw0rd!`). If your PC's Wi-Fi address changes, enter the new address under **Advanced → Server address** on the login screen.

**iPhone:** iOS builds need a paid Apple Developer account ($99/year):
```powershell
eas build --profile development --platform ios
```

**Builds for testers and the stores:**
```powershell
eas build --profile preview --platform android
```
```powershell
eas build --profile production --platform all
```

---

## Part 5 — Print QR labels and try the full flow

1. Dashboard → **Locations & assets** → pick a building → **Print all labels of this building**.
2. On the phone, as the reporter: **Report a problem** → scan a label → take photos → submit.
3. Watch the ticket appear live on the dashboard (**Overview** → Latest tickets).
4. On the phone, as `tech.electric@`: accept → start → resolve with an "after" photo.
5. As the reporter: open the ticket → **Check the fix** → confirm → rate.

The full test checklist for Arabic/RTL and French/English is in `README.md` → "Device test checklist".

---

## Common problems

| Problem | Fix |
|---|---|
| `node` or `docker` is "not recognized" | Close PowerShell and open a new one. If that doesn't help, restart the PC. |
| Setup script says Docker is not running | Open Docker Desktop and wait for "Engine running". |
| Port 5432, 3000 or 3001 already in use | Another program uses that port. Close it, or restart the PC. |
| Phone: "Network request failed" | Check that the phone is on the same Wi-Fi and that the firewall rule is in place (Part 4, step 6). Check the address in `apps/mobile/.env`. |
| Photos don't load on the phone | The phone must reach the PC on port 9000. Check `S3_PUBLIC_ENDPOINT` in `apps/api/.env`. |
| No push notifications | Push only works on a real phone, and only after `eas init` (Part 4, step 3). |
| Start over with clean demo data | `npm run db:seed` |
