// The list of places that have a short code.
// To add a place: copy one line, change the code, name, area and the two numbers
// (latitude and longitude). The "Make QR codes" page can give you a ready-made line.
// Codes are not case sensitive: visitors can type FPARK or fpark.
// These are SAMPLE places. Check each pin on the map before printing a QR code.
const PLACES = [
  { code: "FPARK",   name: "Freedom Park",                area: "Broad Street, Lagos Island", lat: 6.4489, lng: 3.3965 },
  { code: "TBSQ",    name: "Tafawa Balewa Square",        area: "Lagos Island",               lat: 6.4475, lng: 3.4005 },
  { code: "BALOGUN", name: "Balogun Market",              area: "Lagos Island",               lat: 6.4560, lng: 3.3895 },
  { code: "NTHEATRE",name: "National Theatre",            area: "Iganmu",                     lat: 6.4746, lng: 3.3714 },
  { code: "UNILAG",  name: "University of Lagos (main gate)", area: "Akoka, Yaba",            lat: 6.5158, lng: 3.3896 },
  { code: "ICMALL",  name: "Ikeja City Mall",             area: "Obafemi Awolowo Way, Ikeja", lat: 6.6139, lng: 3.3580 },
  { code: "LEKKICC", name: "Lekki Conservation Centre",   area: "Lekki",                      lat: 6.4413, lng: 3.5359 }
];
