# WalkToShop

It was first called Location Finder Lagos, so the repository and the Cloudflare project, database and file store still use `location-finder`. Don't rename those in `wrangler.jsonc`: the site would lose its connection to the saved businesses.

A small website that gives first-time visitors walking directions in Lagos.

## What's inside

| File | What it is |
|---|---|
| `index.html` | The page visitors see. They type a place code or arrive by scanning a QR code. |
| `create.html` | The page hosts and shop owners use to pin their spot and get a code, link and QR code. |
| `code.js` | Turns a spot into an 8-character place code and back. |
| `places.js` | The list of places and their short codes. Edit this to add places. |
| `business.html`, `business.js` | The host's form for a business profile: photos, video, price list, opening hours. |
| `approve.html` | Where the site owner approves businesses. Needs the approval password. |
| `boards.html`, `boards.js` | The public map of shop signboards. |
| `profile.js` | What the business pages share, including how a profile looks to customers. |
| `worker/index.js`, `wrangler.jsonc`, `.assetsignore` | The storage part, which runs on Cloudflare. |
| `app.js`, `style.css`, `vendor/` | The workings. No need to touch these. |

## How a visitor uses it

1. They scan the QR code with their phone camera, or open the site and type a code such as `FPARK`.
2. The phone asks to share their location. They tap Allow.
3. A yellow walking route appears on the map, with the distance, the time, and each turn.
4. The blue dot moves as they walk. If they go the wrong way, a new route is found. When they reach the place, it says "You have arrived".
5. If anything fails, an "Open in Google Maps" button is always there as a backup.

## How a host makes a code

1. Open `create.html` on a phone. It finds you straight away (blue dot) and puts the pin on you. A bubble above the pin shows the street, e.g. "You are currently on Olaiya Crescent, Ikeja, Lagos".
2. Move the map so the pin sits on the gate or building, then press "Use this spot".
3. Not at the venue? Search the event centre or street (suggestions appear as you type), paste a location, or use "Ask someone who is there" to send a link to someone at the venue, who makes the code and sends it back.
4. "Check your pin": the page compares your phone's location with the pin (when you're at the venue), lists named places near the pin, can show a guest's route from the nearest main road, and points to the street name and Street View. The code only appears after "Yes, this is my place".
5. Optionally mark the entrance, and add a name, address and extra directions.
6. An 8-character code like `9GY6-TCY9` appears, with a link, a QR code and a WhatsApp button.

The code itself holds the exact spot (to within about half a metre), so directions work on any phone with no database and no sign-up. It only works inside Lagos State. A typed code gives the spot only; the link and QR code also carry the name and directions.

## Business profiles

A host can add a business to a place code: photos, one short video, a price list and opening hours. Customers see it before the directions, whether they scan, open the link or type the code. If there is no approved business, or the storage can't be reached, the directions open as before.

- **Adding one:** press "Add my business" on the home page, pin the shop, then fill in the form (or press the same button after making a code). The host then gets their code, link and QR code. The host gets a private edit link; anyone with it can change the profile.
- **Approval:** new businesses, and changes to the name, description, address, photos or video, wait for approval at `/approve`. Prices, item names and hours of an approved business change straight away.
- **Limits:** 6 photos, 1 video (60 seconds, 25 MB), 100 price list items.
- **Where it works:** only on the Cloudflare address. On the old `github.io` address the feature is switched off.

## Signboards

`boards.html` is a public map where each business with a signboard is a pin with a small billboard: photo or video, advert line, three products with prices, "Get directions" and "See the shop". Customers can swipe through the signboards, choose a category, or sort by "Near me" (their location stays on their phone).

- **Hosts choose it:** a business is listed only if its host ticks "Put up my signboard" in the form. The form warns that anyone can then see where the business is. Businesses added before this feature are not listed.
- **Approval:** a new signboard, and changes to its advert line, category or product names, wait at `/approve`. Prices change straight away.
- **Taking it down:** the host unticks the box and saves, and it goes at once. The site owner can take down only the signboard, or the whole business.

## Setting it up on Cloudflare

1. Turn on R2 storage in the Cloudflare account.
2. In Workers & Pages, create a Worker from this GitHub repository with the deploy command `npx wrangler deploy`. The file store is made on the first deploy. The database already exists; its ID is in `wrangler.jsonc`.
3. In the Worker's settings, add a secret called `ADMIN_KEY`: a password of at least 16 characters. Never put it in this repository.

To try it on a computer: put `ADMIN_KEY=...` in a file called `.dev.vars` and run `npx wrangler dev`.

## How it avoids wrong pins and long detours

- **Host pins:** the phone keeps listening until GPS is accurate (about 30 m or better). A shaded circle shows how sure it is, and the host must confirm the pin on the satellite photo (or drag it onto the gate) before a code is made.
- **Rough guest location:** a "Finding your exact location" notice shows until GPS is accurate to 20 m. No route is drawn until GPS is accurate to 25 m (or 20 seconds pass), and the route is redrawn when the location gets noticeably more exact.
- **Already there:** when the guest is within the combined GPS error of the place (30 to 60 m), no route is shown, just "You're at or very near the place" and the arrow.
- **Walking vs driving:** both routes are drawn. Yellow is walking (footpaths allowed, one-way streets ignored). Blue is driving (follows one-way streets). Tap either one to get its turn-by-turn directions.
- **More accurate host pin:** GPS readings are averaged over several seconds, and the host is asked to check the pin against their roof on the satellite photo (indoors, GPS is often 10 to 30 m off).
- **Street check:** when the pin is placed, the page looks up the street and area (free OpenStreetMap lookup) so the host can tell if the pin is on the right street, and fills in an address the host can correct (house numbers usually have to be typed). A "See the street here" button opens Google Street View at the pin.
- **Entrance:** the host can mark the gate guests should use. The code points to the entrance; the link and QR code also show the building behind it.
- **Route choices:** up to three routes are shown. The quickest is labelled "Best route"; tap another to follow it.
- **Close range:** within 200 m, a big arrow points straight at the place, because small paths in markets and estates are often missing from the map.
- **Bad routes:** if the walking route is more than 3 times the straight distance, the app warns that the map is probably missing a shortcut and shows the arrow.

## Search

`search.js` tidies what the host types (drops house numbers, "Lagos", filler words; expands St/Rd/Ave), tries several variations on Photon while typing, and on Search/Enter also tries Nominatim. If the street still isn't found, it offers the area (e.g. "Obadore") so the host can move the pin by hand. Missing street names can only be fixed by adding them to OpenStreetMap (planned for later) or by a paid service such as Google.

## Free services it uses (no accounts or keys needed)

- Map pictures: OpenStreetMap
- Satellite view: Esri World Imagery (free to show with its credit line; if the site becomes a big business, Esri may ask for a free developer account)
- Nearby places for the pin check: Overpass API (OpenStreetMap data)
- Walking routes: the free OSRM server run by FOSSGIS (routing.openstreetmap.de). It's meant for light use, so if the site gets very popular we should move to our own or a paid route service.

## Putting it online

The site is plain files, so any free static host works. The easiest is Netlify Drop (app.netlify.com/drop): drag this folder (or the zip) onto the page. A free Netlify account keeps it online permanently and gives you an address like `your-name.netlify.app`. The site must be on an `https://` address, or phones won't share their location.

Important: print QR codes only after the site has its final address, because each QR code contains that address.

The seven sample places in `places.js` use approximate positions. Check each pin before printing.
