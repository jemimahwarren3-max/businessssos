// POS and business-management screens that sit behind the optional
// "Business tools" switch. Routes stay reachable for businesses that switch
// them on; this only decides what the navigation shows.
export const BUSINESS_TOOL_PATHS = [
  "/sales",
  "/sale-history",
  "/lay-by",
  "/suppliers",
  "/purchase-orders",
  "/invoices",
  "/recurring-invoices",
  "/expenses",
  "/branches",
  "/cash-drawer",
  "/time-clock",
  "/commission",
] as const;

const TOOL_PATHS = new Set<string>(BUSINESS_TOOL_PATHS);

export function isBusinessToolPath(path: string): boolean {
  return TOOL_PATHS.has(path);
}

/**
 * Unknown (column not migrated yet, workspace still loading) counts as on,
 * so a merchant never loses a screen because of a missing column.
 */
export function businessToolsEnabled(value: unknown): boolean {
  return value === false ? false : true;
}

export function withoutBusinessTools<T extends { to: string }>(items: T[], enabled: boolean): T[] {
  return enabled ? items : items.filter((item) => !isBusinessToolPath(item.to));
}
