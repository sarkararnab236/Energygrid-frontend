export type AssetType = 'Solar' | 'Wind' | 'Hydro' | 'Battery' | 'Meter';
export type AssetStatus = 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE' | 'RETIRED';

/**
 * The asset-service entity uses @JsonProperty("Name") and friends, so
 * responses arrive in PascalCase. But not every environment / build
 * agrees — older fixtures and a few mock servers have shipped lower-
 * case keys instead. We tolerate both shapes by declaring optional
 * mirrors and reading via a helper at render time.
 */
export interface Asset {
  AssetID: number;
  Name?: string | null;
  Type: AssetType | string;
  Location: string;
  CapacityKW: number;
  CommissionedAt: string | null;
  Status: string;

  // Tolerated alternate spellings
  assetId?: number;
  name?: string | null;
  asset_name?: string | null;
  type?: string;
  location?: string;
  capacityKW?: number;
  capacity_kw?: number;
  status?: string;
}

export interface AssetRequest {
  Name?: string | null;
  Type: AssetType | string;
  Location: string;
  CapacityKW: number;
  CommissionedAt?: string | null;
  Status: string;
}

export function assetId(a: Asset): number {
  return a.AssetID ?? a.assetId ?? 0;
}
export function assetName(a: Asset): string {
  return (a.Name ?? a.name ?? a.asset_name ?? '').toString();
}
export function assetType(a: Asset): string {
  return (a.Type ?? a.type ?? '').toString();
}
export function assetLocation(a: Asset): string {
  return (a.Location ?? a.location ?? '').toString();
}
export function assetCapacity(a: Asset): number {
  return Number(a.CapacityKW ?? a.capacityKW ?? a.capacity_kw ?? 0);
}
export function assetStatus(a: Asset): string {
  return (a.Status ?? a.status ?? '').toString();
}

/** Render-ready label. If the row has a name, show it; otherwise fall
 *  back to "{Type} #{ID}" so the column never reads as a literal dash.
 *  Centralised here so every page (table, dropdown, dashboard) renders
 *  the same string for the same row. */
export function assetDisplayName(a: Asset): string {
  const n = assetName(a).trim();
  if (n) return n;
  const t = assetType(a) || 'Asset';
  const id = assetId(a) || '?';
  return `${t} #${id}`;
}

/** "Name — Type" / "Type #ID" — used by the schedule page and other
 *  cross-reference views. */
export function assetNameWithType(a: Asset): string {
  const n = assetName(a).trim();
  const t = assetType(a) || 'Asset';
  if (n) return `${n} — ${t}`;
  return `${t} #${assetId(a) || '?'}`;
}
