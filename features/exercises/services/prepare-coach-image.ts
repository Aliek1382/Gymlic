export async function prepareCoachImage(file: File, hostLimit: Promise<number>) {
  const limit = await hostLimit;
  if (file.size <= limit) return file;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("تصویر باید JPEG، PNG یا WebP باشد.");
  }

  const image = await createImageBitmap(file);
  try {
    if (image.width * image.height > 24_000_000) throw new Error("تصویر باید حداکثر ۲۴ مگاپیکسل باشد.");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("پردازش تصویر در این مرورگر ممکن نیست.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.65, 0.45, 0.25]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= limit) return new File([blob], "lesson.jpg", { type: "image/jpeg" });
    }
    throw new Error("فشرده‌سازی تا سقف آپلود هاست ممکن نشد.");
  } finally {
    image.close();
  }
}
