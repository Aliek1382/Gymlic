import { Camera, MediaTypeSelection } from "@capacitor/camera";

const uploadOptions = { quality: 78, targetWidth: 1600, targetHeight: 1600, correctOrientation: true };
const supportedMime = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function selectAndroidProgressPhoto(source: "camera" | "gallery"): Promise<File | null> {
  try {
    const photo = source === "camera"
      ? await Camera.takePhoto({ ...uploadOptions, saveToGallery: false })
      : (await Camera.chooseFromGallery({ ...uploadOptions, mediaType: MediaTypeSelection.Photo })).results[0];
    if (!photo?.webPath) return null;
    const url = new URL(photo.webPath);
    if (url.origin !== window.location.origin) throw new Error("دریافت عکس از دستگاه انجام نشد.");
    const response = await fetch(url);
    if (!response.ok) throw new Error("دریافت عکس از دستگاه انجام نشد.");
    const blob = await response.blob();
    if (blob.size === 0 || !supportedMime.has(blob.type)) {
      throw new Error("عکس باید با فرمت JPEG، PNG یا WebP باشد.");
    }
    return new File([blob], `progress.${blob.type.split("/")[1]}`, { type: blob.type });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? "";
    if (/cancel/i.test(code) || (error instanceof Error && /cancel/i.test(error.message))) return null;
    throw error;
  }
}
