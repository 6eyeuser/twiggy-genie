export interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface EtaInput {
  prepMinutes: number;
  restaurant: LatLng;
  userLocation?: LatLng | null;
  cityCentroid?: LatLng | null;
  speedKmh?: number;
}

export interface EtaResult {
  distanceKm: number;
  travelMinutes: number;
  etaMinutes: number;
  usedCentroid: boolean;
}

/** ETA = prep time + haversine distance / speed. Uses the city centroid when the user has no coordinates. */
export function estimateEta(input: EtaInput): EtaResult {
  const speedKmh = input.speedKmh && input.speedKmh > 0 ? input.speedKmh : 20;
  const hasCoords =
    input.userLocation &&
    Number.isFinite(input.userLocation.lat) &&
    Number.isFinite(input.userLocation.lng);
  const target = hasCoords
    ? (input.userLocation as LatLng)
    : input.cityCentroid && Number.isFinite(input.cityCentroid.lat)
      ? input.cityCentroid
      : null;
  const usedCentroid = !hasCoords && target !== null;
  const distanceKm = target ? haversineKm(input.restaurant, target) : 0;
  const travelMinutes = Math.ceil((distanceKm / speedKmh) * 60);
  const prep = Math.max(0, Math.ceil(input.prepMinutes || 0));
  return { distanceKm: Math.round(distanceKm * 100) / 100, travelMinutes, etaMinutes: prep + travelMinutes, usedCentroid };
}
