// Two-Stage Park Recommendation Engine
// Stage 1: Strict per-preference qualification (>= 50, or s6_raw >= 1 for amenities) -> allows 0 results
// Stage 2: Weighted score (30% base (E+S)/2 + 70% selected prefs mean) + Top-5 nearest cutoff when > 5 qualify

export function haversineMeters(lon1, lat1, lon2, lat2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function nearestEntranceDistance(origin, park) {
  if (!origin) return null;
  if (park.entrances && park.entrances.length > 0) {
    let best = Infinity;
    for (const e of park.entrances) {
      const d = haversineMeters(origin.lon, origin.lat, e.lon, e.lat);
      if (d < best) best = d;
    }
    return best;
  }
  return haversineMeters(origin.lon, origin.lat, park.lon, park.lat);
}

/**
 * Recommend parks given all 112 parks, selected preference keys, and optional origin {lon, lat}.
 * @returns {{ results: Array, totalQualified: number, trimmedToTop5: boolean, message: string }}
 */
export function recommendParks(parks, selectedKeys, origin = null) {
  const keys = Array.from(selectedKeys || []);

  // Stage 1: Filter qualified parks
  const qualified = [];
  for (const park of parks) {
    const baseScore = (park.e_score + park.s_score) / 2.0;
    let passes = true;
    let prefSum = 0;

    for (const k of keys) {
      const val = Number(park.prefs?.[k] ?? 0);
      if (k === "amenities") {
        // Must actually have at least 1 toilet/water amenity OR score >= 50
        if ((park.s6_raw || 0) < 1 && val < 50) {
          passes = false;
          break;
        }
      } else if (val < 50.0) {
        passes = false;
        break;
      }
      prefSum += val;
    }

    if (!passes) continue;

    const matchScore =
      keys.length === 0
        ? baseScore
        : 0.3 * baseScore + 0.7 * (prefSum / keys.length);

    const distM = origin ? nearestEntranceDistance(origin, park) : null;
    qualified.push({
      park,
      matchScore: Number(matchScore.toFixed(1)),
      distM,
    });
  }

  if (qualified.length === 0) {
    return {
      results: [],
      totalQualified: 0,
      trimmedToTop5: false,
      message:
        "No parks satisfy all selected preferences simultaneously. Try unselecting 1–2 criteria to broaden your search.",
    };
  }

  let results = qualified;
  let trimmedToTop5 = false;

  // Stage 2: If > 5 qualify, keep Top-5 nearest to origin (or Top-5 highest score if no origin)
  if (qualified.length > 5) {
    trimmedToTop5 = true;
    if (origin) {
      qualified.sort((a, b) => a.distM - b.distM || b.matchScore - a.matchScore);
      results = qualified.slice(0, 5);
    } else {
      qualified.sort((a, b) => b.matchScore - a.matchScore);
      results = qualified.slice(0, 5);
    }
  } else {
    if (origin) {
      qualified.sort((a, b) => a.distM - b.distM || b.matchScore - a.matchScore);
    } else {
      qualified.sort((a, b) => b.matchScore - a.matchScore);
    }
    results = qualified;
  }

  const msg = trimmedToTop5
    ? origin
      ? `${qualified.length} parks matched — showing the 5 nearest to your origin.`
      : `${qualified.length} parks matched — showing Top 5 by weighted score (select an origin to rank by proximity).`
    : `${results.length} park${results.length > 1 ? "s" : ""} matched your criteria.`;

  return {
    results,
    totalQualified: qualified.length,
    trimmedToTop5,
    message: msg,
  };
}
