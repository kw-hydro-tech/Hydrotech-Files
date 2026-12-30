# Irrigation Hub: Design (install designer + site mapper)

The salesman types an address and frames the lot on satellite view (Esri World Imagery, or Google if you use a Google key instead). The site mapper then:

1. sets the drawing background and scale automatically
2. pulls the property line (Regrid, optional)
3. pulls the house outline (OpenStreetMap)
4. reads free government aerial photos (USDA NAIP, including infrared) to find the driveway, walks and trees
5. adds foundation beds around the house (depth is adjustable; 0 turns them off)
6. outlines the lawn

The salesman checks the outlines, marks the POC, backflow, controller and rain sensor, and runs **Auto layout**. The outputs (schematic, ServiceTitan import, pick list, requisition, summary, equipment CSV) are the same as before.

If there's no property line source, the salesman traces the lot with the **Property line** tool and mapping continues on its own.

## Files

| Path | What it is |
|---|---|
| `server.js` | Small Node server with no dependencies. Serves the page, handles sign-in, holds the keys and fetches map data. |
| `store.js` | Users, sign-in sessions, company settings and saved jobs, stored as files on the volume. |
| `public/login.html` | The sign-in and first-time setup page. |
| `public/index.html` | The built app. **Don't edit by hand**: run `node build.js`. |
| `src/app.template.html` | The designer (layout engine, pricing, outputs). |
| `src/mapper.js` | Map picker and automatic outlining. |
| `src/account.js` | Settings page, users, Save job and Open job. |
| `src/system.js` | Engineering checks: hydraulics, coverage, wiring, water budget, materials and job cost, design check, customer quote. |
| `src/pb.json`, `src/sample.json` | Embedded pricebook and sample job. |
| `build.js` | Puts the pieces from `src/` together into `public/index.html`. |

After changing anything in `src/`, run `node build.js` and commit `public/index.html` too.

## Deploy on Railway (separate from the backflow site)

1. In Railway, open your project and choose **New → GitHub Repo → kw-hydro-tech/Hydrotech-Files**.
2. In the new service, go to **Settings**, set **Root Directory** to `utilities` and leave the start command as `npm start`.
3. **Add a volume.** Right-click the service (or use the command palette), choose **Attach Volume**, and set the mount path to `/data`. Users, company settings and saved jobs live there. Without a volume they are erased on every redeploy.
4. Under **Variables**, add:
   - `ESRI_API_KEY`: see below.
   - `APP_PASSWORD`: the one-time **setup code** for creating the first admin account.
   - `REGRID_TOKEN`: optional, for automatic property lines.
5. Under **Settings → Networking**, choose **Generate Domain**. To use a domain of your own, add something like `utilities.htiva.com`.

The package pages in this repo keep running on GitHub Pages as before.

## Sign-in, users and saved jobs

- **First visit:** the sign-in page asks for the setup code (`APP_PASSWORD`), then creates the first **admin** account.
- **Forgot your password?** Users: an admin resets it in **Settings → Users**. Admins: on the sign-in page click **Forgot your password?**, enter the setup code (`APP_PASSWORD` in Railway → your service → Variables), your username and a new password. Keep `APP_PASSWORD` private; changing it in Railway changes the code.
- **Activity log** (admins, **Settings → Activity log**): *Sign-ins* lists every sign-in, failed attempt, lockout, sign-out, password reset and office choice with the IP address and browser; *Changes* lists users added, updated or removed, company settings changes (old → new value), and jobs saved, overwritten or deleted. Filter by person, date range or failures, search, and download as CSV. It is stored in `audit.jsonl` on the volume and keeps the newest 20,000 events.
- **Choosing an office:** after signing in, everyone picks the office they're working for (Hydro-Tech Irrigation, Quality Irrigation, Pro Outdoor or Ecosystems). New jobs belong to that office and use its company settings; each office will get its own pricebook and packages. **Switch office** at the top changes it. People with access to only one office skip this step.
- **Adding people:** an admin goes to **Settings → Users**, enters a name, username, temporary password, role and the offices they can work for, and gives that person their sign-in. Admins can also reset passwords, disable or remove users, and change roles.
- **Roles:** *Users* design, save and open jobs. *Admins* can also manage users and change company settings.
- **Changing your password:** under **Settings → My account**.
- **Company settings** (name, phone, address, ServiceTitan business unit, inventory location) are in **Settings** and shared by everyone. Only admins can change them.
- **Save job** stores the job on the server; **Open job…** lists the saved jobs for the current office (tick *All offices* to see every office); opening another office's job offers to switch to that office. Ctrl+S (Cmd+S) also saves. If two people save the same job, the second is warned before replacing the first one's changes. Only the person who created a job, or an admin, can delete it.
- Sign-ins last 30 days. Disabling a user or changing a password signs that person out everywhere.

## Esri map key

At **developers.arcgis.com**, sign in with your Esri account (ArcGIS Location Platform):

1. Go to **Content → New item → Developer credentials → API key credentials**.
2. Under **Privileges**, turn on **Basemaps** and **Geocoding (not stored)**.
3. Under **Referrer URLs**, add your Railway address, for example `https://your-app.up.railway.app`.
4. Create the key and copy it. It's shown only once, so paste it straight into Railway as `ESRI_API_KEY`.

**Address search** runs on the server. It tries Esri with this key first, then falls back to the free US Census geocoder, so search still works if the key has a problem. When Esri refuses, the message under the search box shows Esri's reason, for example `Invalid Token (498)` (wrong, expired or deleted key) or `403` (Geocoding privilege not turned on). The server log shows the same reason.

The free tier includes a monthly allowance of map tiles and address searches that should cover normal sales volume. Check current limits on Esri's pricing page.

Saved schematics show the outlines, heads and pipe on a white background, with no aerial photo. Automatic detection still reads the public-domain USDA NAIP photos, never the Esri or Google imagery.

**Google instead (optional):** set `GOOGLE_MAPS_KEY` and leave `ESRI_API_KEY` blank. The key needs three APIs turned on: Maps JavaScript API, Geocoding API and Maps Static API. Restrict it to your site's address. If both keys are set, Esri is used.

## System report (Design page)

Each change to the drawing re-runs the engineering checks. The **System check** panel on the right shows a score out of 100 with a letter grade and the top problems. **Open the full report** scrolls to the report under the drawing, which has these tabs:

- **Design check.** Pass, warning or problem for completeness, hydraulics, coverage, wiring and water use, with a score for each area.
- **Zones & pressure.** Flow, pressure at the valve, and the pressure range at the heads for each zone. Click a zone to see a chart of pressure along the pipe to its farthest head, and where the pressure goes (meter, copper, backflow, mainline, valve, laterals).
- **Pipes.** Every lateral section with its size, length, flow, water speed, friction loss and pressure at the end. Also water hammer on the mainline and drip flushing flow.
- **Coverage.** Uniformity (DU and CU), dry spots, overspray and water into beds, for each zone and overall. The **Coverage** button under the drawing paints it on the lawn.
- **Wiring.** Wire run and voltage at each solenoid, the wire size needed, cable and connectors. Auto layout draws a wire route; you can also draw one with the **Wire route** tool.
- **Water budget.** Monthly water use and cost for April to October, plus a peak-season schedule with run times and cycle-and-soak.
- **Materials.** Quantities and unit costs including pipe by size, fittings, wire and connectors, plus job cost and margin. The same list appears on the Estimate page.

**Pressures** under the drawing labels each head with its pressure and each pipe with its size. **Print report** prints all the tabs.

Lateral pipe is sized automatically: the smallest size that keeps water speed at or under 5 ft/s, then larger on the path to the weakest head until every head has enough pressure and rotors vary 20% or less. If the pressure at the valve is already too low, the check says so instead of oversizing pipe.

**Design parameters** (right panel) holds the site numbers: static pressure (assumed 60 psi until you tick *Measured on site*), meter size, copper and mainline size, rise to the highest head, soil, turf type and the water price.

Assumptions: Hazen-Williams friction (C 150 for PVC Class 200, 130 for copper) plus 10% for fittings; typical published losses for meters, Wilkins PVB/RPZ and the Hunter PGV; PGP Ultra and PRS40 heads at 40 psi minimum; PGV solenoids at 0.35 A inrush, 0.20 A holding, 20 V minimum; typical reference ET and rainfall for VA, NE, MO and NJ. These give sound design numbers, but they are not a substitute for a pressure reading on site.

**Customer quote.** Outputs has a *Customer quote* PDF: the system, its designed performance, water use, price, deposit and balance, signature lines and the layout. Internal numbers such as the score and pressure readings aren't on it.

**Material costs.** Admins set unit costs for each office in Settings → Material costs. Blank boxes use the defaults. Changes are written to the activity log.

## Limits to know

- **Photo age.** NAIP photos are 1 to 3 years old, and OpenStreetMap doesn't always have new houses. On brand-new construction the salesman may need to draw the house and driveway.
- **Resolution.** NAIP is about 2 ft per pixel, so outlines are a first draft, not survey-grade.
- **Free data servers.** The USGS imagery server and the public OpenStreetMap server are free and occasionally slow. Results are cached for 6 hours.

## Moving to Irrigation Hub

Design now also runs inside Irrigation Hub (the backflow-submit repo, at `/design/`), with one sign-in for every tool. This site stays up until everyone has moved:

- `GET /api/export` (admins only) gives Irrigation Hub everything it needs: settings, saved jobs, the activity log and the list of users (no passwords). The hub's **Design → Settings → Bring in the old Design site** uses it.
- Set `HUB_URL` when you're ready to switch; this site's pages then send people to the hub.

## Settings (environment variables)

| Variable | Default |
|---|---|
| `ESRI_API_KEY` | none (without a map key, the salesman enters coordinates and sees the NAIP photo) |
| `GOOGLE_MAPS_KEY` | none (used only if there's no Esri key) |
| `REGRID_TOKEN` | none (the salesman traces the property line) |
| `APP_PASSWORD` | none (needed once, as the setup code for the first admin) |
| `DATA_DIR` | the Railway volume path, or `./data` |
| `HUB_URL` | none. After the move to Irrigation Hub, set it to the hub's address and every page here sends people to Design in the hub (the API stays up for the data copy) |
| `NAIP_URL` | `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer` |
| `OVERPASS_URL` | `https://overpass-api.de/api/interpreter` |

Run it locally with `npm start`, then open http://localhost:3000.
