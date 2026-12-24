/** Real travel time from distance and time of day. Same numbers as backend/lib/traffic.py. */
export function driveMinutes(km: number, leaves: Date, mapMinutes = 0): number {
  const hour = new Date(leaves.getTime() + 330 * 60_000).getUTCHours(); // India time
  const [city, highway] = (hour >= 8 && hour < 11) || (hour >= 17 && hour < 21) ? [23, 45] : hour >= 22 || hour < 6 ? [38, 55] : [28, 50];
  const minutes = (Math.min(km, 35) / city) * 60 + (Math.max(0, km - 35) / highway) * 60;
  return Math.max(5, Math.round(Math.max(minutes, mapMinutes) / 5) * 5);
}
