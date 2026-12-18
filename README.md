# Location Finder Lagos (first version)

A small website that gives first-time visitors walking directions in Lagos.

## What's inside

| File | What it is |
|---|---|
| `index.html` | The page visitors see. They type a place code or arrive by scanning a QR code. |
| `qr.html` | Your page for making and printing QR codes, and for adding new places. |
| `places.js` | The list of places and their short codes. Edit this to add places. |
| `app.js`, `style.css`, `vendor/` | The workings. No need to touch these. |

## How a visitor uses it

1. They scan the QR code with their phone camera, or open the site and type a code such as `FPARK`.
2. The phone asks to share their location. They tap Allow.
3. A yellow walking route appears on the map, with the distance, the time, and each turn.
4. The blue dot moves as they walk. If they go the wrong way, a new route is found. When they reach the place, it says "You have arrived".
5. If anything fails, an "Open in Google Maps" button is always there as a backup.

## Adding a place

1. Open `qr.html` on your site.
2. Tap the map on the entrance (or stand there and press "Use where I am"), then type the name.
3. The QR code appears straight away and already works. You can save it as a picture or print it.
4. If you also want a short code people can type, fill in "Short code" and add the line it gives you to `places.js`, then upload the files again.

## Free services it uses (no accounts or keys needed)

- Map pictures: OpenStreetMap
- Walking routes: the free OSRM server run by FOSSGIS (routing.openstreetmap.de). It's meant for light use, so if the site gets very popular we should move to our own or a paid route service.

## Putting it online

The site is plain files, so any free static host works. The easiest is Netlify Drop (app.netlify.com/drop): drag this folder (or the zip) onto the page. A free Netlify account keeps it online permanently and gives you an address like `your-name.netlify.app`. The site must be on an `https://` address, or phones won't share their location.

Important: print QR codes only after the site has its final address, because each QR code contains that address.

The seven sample places in `places.js` use approximate positions. Check each pin before printing.
