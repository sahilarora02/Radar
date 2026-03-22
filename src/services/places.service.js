import fetch from "node-fetch";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function categoryFromTags(tags) {
  const a = tags?.amenity || "";
  const t = tags?.tourism || "";
  const l = tags?.leisure || "";
  if (["restaurant", "cafe", "fast_food", "food_court", "ice_cream"].includes(a)) return "food";
  if (["bar", "pub", "biergarten"].includes(a)) return "food";
  if (["attraction", "museum", "gallery", "zoo", "theme_park", "viewpoint"].includes(t)) return "fun";
  if (["park", "bowling_alley", "cinema", "amusement_arcade", "stadium", "nightclub"].includes(l))
    return "fun";
  if (a) return "food";
  if (t || l) return "fun";
  return "spot";
}

function labelForCategory(cat) {
  if (cat === "food") return "Eat & drink";
  if (cat === "fun") return "Fun";
  return "Place";
}

function normalizeHttpToHttps(u) {
  if (!u || typeof u !== "string") return u;
  const s = u.trim();
  if (s.startsWith("http://upload.wikimedia.org/")) return `https://${s.slice(7)}`;
  if (s.startsWith("http://commons.wikimedia.org/")) return `https://${s.slice(7)}`;
  return s;
}

/**
 * OSM-only: real image URLs from tags (no Wikipedia guessing).
 */
function freeImageUrlFromOsmTags(tags) {
  if (!tags || typeof tags !== "object") return null;

  const rawImg = typeof tags.image === "string" ? tags.image.trim() : "";
  if (/^https?:\/\//i.test(rawImg)) {
    return normalizeHttpToHttps(rawImg);
  }

  const commons = typeof tags.wikimedia_commons === "string" ? tags.wikimedia_commons.trim() : "";
  if (commons) {
    if (/^https?:\/\//i.test(commons)) return normalizeHttpToHttps(commons);
    if (!/^category:/i.test(commons)) {
      const u = wikimediaCommonsFileUrl(commons);
      if (u) return u;
    }
  }

  if (rawImg && /^file:/i.test(rawImg)) {
    const u = wikimediaCommonsFileUrl(rawImg);
    return u ? normalizeHttpToHttps(u) : null;
  }

  return null;
}

function wikimediaCommonsFileUrl(value) {
  const v = value.replace(/^file:/i, "").trim();
  if (!v || /^category:/i.test(v)) return null;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(v)}`;
}

async function fetchOverpassPlaces(lat, lng, radiusM) {
  const q = `
    [out:json][timeout:25];
    (
      node["amenity"~"restaurant|cafe|fast_food|food_court|ice_cream|bar|pub"](around:${radiusM},${lat},${lng});
      node["tourism"~"attraction|museum|gallery|zoo|theme_park|viewpoint"](around:${radiusM},${lat},${lng});
      node["leisure"~"park|bowling_alley|cinema|amusement_arcade|nightclub|stadium"](around:${radiusM},${lat},${lng});
    );
    out body 45;
  `;
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `data=${encodeURIComponent(q)}`,
  });
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
  const json = await res.json();
  const seen = new Set();
  const places = [];
  for (const el of json.elements || []) {
    if (el.type !== "node" || !el.lat || !el.lon) continue;
    const name = el.tags?.name;
    if (!name) continue;
    const key = `${name}:${el.lat.toFixed(5)}:${el.lon.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cat = categoryFromTags(el.tags);
    const dist = Math.round(haversineM(lat, lng, el.lat, el.lon));
    const imageUrl = freeImageUrlFromOsmTags(el.tags);
    places.push({
      id: `osm-${el.id}`,
      name,
      category: cat,
      categoryLabel: labelForCategory(cat),
      distanceM: dist,
      lat: el.lat,
      lng: el.lon,
      photoRef: null,
      imageUrl,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${el.lat},${el.lon}`)}`,
    });
  }
  places.sort((a, b) => a.distanceM - b.distanceM);
  return places.slice(0, 20);
}

/** Nearby Search sometimes omits photos — fetch Place Details for a few (uses same API key / quota). */
async function fillMissingGooglePhotoRefs(places, apiKey, max = 14) {
  const targets = places.filter((p) => !p.photoRef).slice(0, max);
  for (const p of targets) {
    try {
      const u = new URL("https://maps.googleapis.com/maps/api/place/details/json");
      u.searchParams.set("place_id", p.id);
      u.searchParams.set("fields", "photo");
      u.searchParams.set("key", apiKey);
      const res = await fetch(u.toString());
      const json = await res.json();
      if (json.status !== "OK") continue;
      const ref = json.result?.photos?.[0]?.photo_reference;
      if (ref) p.photoRef = ref;
    } catch {
      /* noop */
    }
    await sleep(40);
  }
}

async function fetchGooglePlaces(lat, lng, radiusM, apiKey) {
  const types = ["restaurant", "cafe", "bar", "tourist_attraction", "movie_theater", "bowling_alley"];
  const seen = new Set();
  const raw = [];
  for (const t of types) {
    const url = new URL("https://maps.googleapis.com/maps/api/place/nearbysearch/json");
    url.searchParams.set("location", `${lat},${lng}`);
    url.searchParams.set("radius", String(Math.min(radiusM, 2000)));
    url.searchParams.set("type", t);
    url.searchParams.set("key", apiKey);
    const res = await fetch(url);
    const json = await res.json();
    if (json.status !== "OK" && json.status !== "ZERO_RESULTS") continue;
    for (const p of json.results || []) {
      if (seen.has(p.place_id)) continue;
      seen.add(p.place_id);
      raw.push(p);
    }
  }
  const places = raw.map((p) => {
    const loc = p.geometry?.location || p.location;
    const plat = loc?.lat;
    const plng = loc?.lng;
    const dist = plat != null ? Math.round(haversineM(lat, lng, plat, plng)) : 0;
    let cat = "food";
    if (/(tourist|movie|bowling|amusement|park|spa|gym)/i.test(JSON.stringify(p.types || [])))
      cat = "fun";
    return {
      id: p.place_id,
      name: p.name,
      category: cat,
      categoryLabel: labelForCategory(cat),
      distanceM: dist,
      lat: plat,
      lng: plng,
      photoRef: p.photos?.[0]?.photo_reference ?? null,
      imageUrl: null,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${p.place_id}`,
    };
  });
  places.sort((a, b) => a.distanceM - b.distanceM);
  const top = places.slice(0, 20);
  await fillMissingGooglePhotoRefs(top, apiKey, 14);
  return top;
}

export async function getNearbyPlaces(lat, lng, radiusM = 2000) {
  const la = Number(lat);
  const lo = Number(lng);
  const r = Math.min(Math.max(Number(radiusM) || 2000, 200), 2000);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) {
    const err = new Error("Invalid coordinates");
    err.status = 400;
    throw err;
  }

  const googleKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (googleKey) {
    try {
      return await fetchGooglePlaces(la, lo, r, googleKey);
    } catch (e) {
      console.warn("Google Places failed, falling back to OSM:", e.message);
    }
  }
  return fetchOverpassPlaces(la, lo, r);
}
