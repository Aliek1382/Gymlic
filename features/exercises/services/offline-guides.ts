export const GUIDE_CACHE = "gymlic-guide-images-v1";
export const GUIDE_CREDITS = "/exercise-guides/20-v1/credits.html";
const MAX_IMAGE_BYTES = 256 * 1024;

/** The built-in public WebP collection is small and served by the frontend. */
export function publicGuidePath(url: string | null | undefined): string | null {
  return url && /^\/exercise-guides\/20-v1\/[a-z0-9-]+\.webp$/.test(url) ? url : null;
}

export async function hasOfflineGuide(path: string) {
  if (!publicGuidePath(path) || typeof caches === "undefined") return false;
  return !!await caches.match(path, { cacheName: GUIDE_CACHE });
}

export async function saveGuideImages(paths: string[]) {
  const cache = await caches.open(GUIDE_CACHE);
  const saved = await Promise.allSettled(paths.filter(publicGuidePath).map(async path => {
    const request = new Request(path, { credentials: "omit", redirect: "error" });
    if (await cache.match(request)) return;
    const response = await fetch(request);
    if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "image/webp" ||
        (await response.clone().blob()).size > MAX_IMAGE_BYTES) {
      throw new Error("Guide image not available");
    }
    await cache.put(request, response);
  }));
  const count = saved.filter(result => result.status === "fulfilled").length;
  if (count && !await cache.match(GUIDE_CREDITS)) {
    await cache.add(new Request(GUIDE_CREDITS, { credentials: "omit", redirect: "error" }));
  }
  return count;
}

export async function removeGuideImages(paths: string[]) {
  if (typeof caches === "undefined") return;
  const cache = await caches.open(GUIDE_CACHE);
  await Promise.all(paths.filter(publicGuidePath).map(path => cache.delete(path)));
}
