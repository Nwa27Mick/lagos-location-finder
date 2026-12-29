# WalkToShop

It was first called Location Finder Lagos, so the repository and the Cloudflare project, database and file store still use `location-finder`. Don't rename those in `wrangler.jsonc`: the site would lose its connection to the saved businesses.

A small website that gives first-time visitors walking directions in Lagos.

## What's inside

| File | What it is |
|---|---|
| `index.html`, `app.js` | The home page, a shop's own page and the directions. |
| `shops.html`, `shops.js`, `finder.js` | The shop search: a map of shop signs and a list. `finder.js` holds the search words for each kind of shop. |
| `scan.html`, `scan.js` | The QR code scanner. |
| `my.html`, `my.js` | "My shop": add a shop, change it, get its QR code. |
| `create.html` | Pinning a spot on the map: step 1 of adding a shop, and place codes for events. |
| `business.html`, `business.js` | Steps 2 and 3 of adding a shop, and changing it later. |
| `approve.html` | Where the site owner approves shops. Needs the approval password. |
| `profile.js` | What the shop pages share, including how a shop's page looks to customers. |
| `code.js` | Turns a spot into an 8-character place code and back. |
| `places.js` | The list of places and their short codes. Edit this to add places. |
| `worker/index.js`, `wrangler.jsonc`, `.assetsignore` | The storage part, which runs on Cloudflare. |
| `worker/demo.js` | Sample shops, shown only in Cloudflare's previews of drafts, which have no storage. |
| `style.css`, `maplayers.js`, `search.js`, `vendor/` | The look, the maps, the street search, and other people's code. |

## How a visitor uses it

1. They search for a shop ("clothes store"), scan its QR code, or type a code such as `FPARK`. A shop's page shows first; they press "Walk there".
2. The phone asks to share their location. They tap Allow.
3. A green walking route appears on the map, with the time, the distance and the next turn.
4. The blue dot moves as they walk. If they go the wrong way, a new route is found. When they reach the place, it says "You have arrived".
5. If anything fails, a "Use Google Maps" link is always there as a backup.

## How a host makes a code

1. Open `create.html` on a phone. It finds you straight away (blue dot) and puts the pin on you. A bubble above the pin shows the street, e.g. "You are currently on Olaiya Crescent, Ikeja, Lagos".
2. Move the map so the pin sits on the gate or building, then press "Use this spot".
3. Not at the venue? Search the event centre or street (suggestions appear as you type), paste a location, or use "Ask someone who is there" to send a link to someone at the venue, who makes the code and sends it back.
4. "Check your pin": the page compares your phone's location with the pin (when you're at the venue), lists named places near the pin, can show a guest's route from the nearest main road, and points to the street name and Street View. The code only appears after "Yes, this is my place".
5. Optionally mark the entrance, and add a name, address and extra directions.
6. An 8-character code like `9GY6-TCY9` appears, with a link, a QR code and a WhatsApp button.

The code itself holds the exact spot (to within about half a metre), so directions work on any phone with no database and no sign-up. It only works inside Lagos State. A typed code gives the spot only; the link and QR code also carry the name and directions.

## Shop pages

A shop owner can add photos, a logo, one short video, prices, opening hours and a WhatsApp number. Customers see the page before the directions. If there is no approved shop at a code, or the storage can't be reached, the directions open as before.

- **Adding one:** "My shop", then "Add my shop": pin the door, describe the shop, add photos, prices and hours. The owner gets a code, link and QR code, and a private edit link; anyone with that link can change the page. "My shop" remembers the shops added on that phone.
- **Approval:** new shops wait for approval at `/approve`, and so do changes to anything except prices, item names and hours.
- **Limits:** 6 photos, 1 logo, 1 video (60 seconds, 25 MB), 100 items.
- **Where it works:** only on the Cloudflare address. On the old `github.io` address the feature is switched off.

## Shop search

- **Owners choose it:** a shop is in the search and on the map only if its owner ticks "Put my sign on the map" and it is approved. The form warns that anyone can then see where the shop is. Shops added before this feature are not listed; "My shop" asks their owners.
- **Taking it off:** the owner unticks the box and saves, and it goes at once. The site owner can take a shop off the map only, or take down its whole page.
- **How it searches:** by the shop's name, what it sells, its first 30 items, and common words for its kind of shop. A customer's location stays on their phone.

## Setting it up on Cloudflare

1. Turn on R2 storage in the Cloudflare account.
2. In Workers & Pages, create a Worker from this GitHub repository with the deploy command `npx wrangler deploy`. The file store is made on the first deploy. The database already exists; its ID is in `wrangler.jsonc`.
3. In the Worker's settings, add a secret called `ADMIN_KEY`: a password of at least 16 characters. Never put it in this repository.

To try it on a computer: put `ADMIN_KEY=...` in a file called `.dev.vars` and run `npx wrangler dev`.

## How it avoids wrong pins and long detours

- **Host pins:** the phone keeps listening until GPS is accurate (about 30 m or better). A shaded circle shows how sure it is, and the host must confirm the pin on the satellite photo (or drag it onto the gate) before a code is made.
- **Rough guest location:** a "Finding your exact location" notice shows until GPS is accurate to 20 m. No route is drawn until GPS is accurate to 25 m (or 20 seconds pass), and the route is redrawn when the location gets noticeably more exact.
- **Already there:** when the guest is within the combined GPS error of the place (30 to 60 m), no route is shown, just "You're at or very near the place" and the arrow.
- **Walking vs driving:** both routes are drawn. Green is walking (footpaths allowed, one-way streets ignored). Blue is driving (follows one-way streets). Tap either one to get its turn-by-turn directions.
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
