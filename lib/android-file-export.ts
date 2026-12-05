import { registerPlugin } from "@capacitor/core";

export const AndroidFileExport = registerPlugin<{
  saveCsv(options: { filename: string; content: string }): Promise<{ saved: boolean }>;
  saveReceipt(options: { format: "pdf" | "jpg"; content: string }): Promise<{ saved: boolean }>;
}>("GymlicFileExport");

export async function saveAndroidReceipt(blob: Blob, format: "pdf" | "jpg"): Promise<boolean> {
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const encoded = String(reader.result);
      resolve(encoded.slice(encoded.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
  return (await AndroidFileExport.saveReceipt({ format, content })).saved;
}
