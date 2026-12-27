const ASSET_PATH = /^(fonts|letterheads)\/[A-Za-z0-9_.-]+$/;

export function isSafeDocAssetPath(path: string | null | undefined): path is string {
  return typeof path === "string" && ASSET_PATH.test(path) && !path.includes("..");
}

/** Session route for a private doc-assets object. */
export function docAssetHref(path: string): string {
  return `/api/rh/doc-asset?p=${encodeURIComponent(path)}`;
}

/** Turns a stored public URL, or a storage path, into the private app route. */
export function docAssetDisplayUrl(stored: string | null | undefined, storagePath?: string | null): string {
  if (isSafeDocAssetPath(storagePath)) return docAssetHref(storagePath);
  const value = (stored ?? "").trim();
  const marker = "/doc-assets/";
  const at = value.indexOf(marker);
  if (at >= 0) {
    const path = decodeURIComponent(value.slice(at + marker.length).split("?")[0] ?? "");
    if (isSafeDocAssetPath(path)) return docAssetHref(path);
  }
  if (value.startsWith("/api/rh/doc-asset?")) return value;
  return value;
}
