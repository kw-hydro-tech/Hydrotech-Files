# Hydro-Tech Utilities: Install Designer + Site Mapper

The salesman types an address and frames the lot on Google satellite view. The site mapper then:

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
| `server.js` | Small Node server with no dependencies. Serves the page, holds the keys and fetches map data. |
| `public/index.html` | The built app. **Don't edit by hand**: run `node build.js`. |
| `src/app.template.html` | The designer (layout engine, pricing, outputs). |
| `src/mapper.js` | Map picker and automatic outlining. |
| `src/pb.json`, `src/sample.json` | Embedded pricebook and sample job. |
| `build.js` | Puts the pieces from `src/` together into `public/index.html`. |

After changing anything in `src/`, run `node build.js` and commit `public/index.html` too.

## Deploy on Railway (separate from the backflow site)

1. In Railway, open your project and choose **New → GitHub Repo → kw-hydro-tech/Hydrotech-Files**.
2. In the new service, go to **Settings**, set **Root Directory** to `utilities` and leave the start command as `npm start`.
3. Under **Variables**, add:
   - `GOOGLE_MAPS_KEY`: see below.
   - `APP_PASSWORD`: a site password. Recommended, because the map keys cost money per use. Any user name works.
   - `REGRID_TOKEN`: optional, for automatic property lines.
4. Under **Settings → Networking**, choose **Generate Domain**. To use a domain of your own, add something like `utilities.htiva.com`.

The package pages in this repo keep running on GitHub Pages as before.

## Google Maps key

In Google Cloud Console:

1. Create or choose a project with billing on.
2. Enable four APIs: **Maps JavaScript API**, **Places API (New)**, **Geocoding API** and **Maps Static API**.
3. Create an API key. Under **Application restrictions**, choose *Websites* and add your Railway address, for example `https://your-app.up.railway.app/*`. Under **API restrictions**, allow only the four APIs above.
4. Set a budget alert under **Billing → Budgets**.

Google's terms allow showing its imagery but not tracing it with software. That's why automatic detection reads the public-domain USDA NAIP photos and Google is only for viewing. Printed schematics use the NAIP photo as the background.

## Limits to know

- **Photo age.** NAIP photos are 1 to 3 years old, and OpenStreetMap doesn't always have new houses. On brand-new construction the salesman may need to draw the house and driveway.
- **Resolution.** NAIP is about 2 ft per pixel, so outlines are a first draft, not survey-grade.
- **Free data servers.** The USGS imagery server and the public OpenStreetMap server are free and occasionally slow. Results are cached for 6 hours.

## Settings (environment variables)

| Variable | Default |
|---|---|
| `GOOGLE_MAPS_KEY` | none (without it, the salesman enters coordinates and sees the NAIP photo) |
| `REGRID_TOKEN` | none (the salesman traces the property line) |
| `APP_PASSWORD` | none (site is open) |
| `NAIP_URL` | `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer` |
| `OVERPASS_URL` | `https://overpass-api.de/api/interpreter` |

Run it locally with `npm start`, then open http://localhost:3000.
