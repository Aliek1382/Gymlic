export const MAX_COACH_UPLOAD = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 4 * 1024 * 1024;
const MAX_SECONDS = 30;

function videoDimensions(video: HTMLVideoElement) {
  const { videoWidth, videoHeight } = video;
  const scale = Math.min(1, 1280 / Math.max(videoWidth, videoHeight), 720 / Math.min(videoWidth, videoHeight));
  return [Math.max(2, Math.floor(videoWidth * scale / 2) * 2), Math.max(2, Math.floor(videoHeight * scale / 2) * 2)];
}

function recordingMime() {
  if (typeof MediaRecorder === "undefined") return undefined;
  return [
    "video/mp4;codecs=avc1.42001f,mp4a.40.2",
    "video/webm;codecs=vp8,opus",
    "video/mp4",
    "video/webm",
  ].find((mime) => MediaRecorder.isTypeSupported(mime));
}

async function recordVideo(video: HTMLVideoElement, audio: AudioContext, width: number, height: number, videoBitrate: number) {
  const canvas = document.createElement("canvas");
  const mime = recordingMime();
  const ctx = canvas.getContext("2d");
  if (!mime || !ctx || !canvas.captureStream) {
    throw new Error("مرورگر نمی‌تواند این ویدئو را فشرده کند. یک فایل MP4 یا WebM تا ۴ مگابایت انتخاب کنید.");
  }
  canvas.width = width;
  canvas.height = height;
  const audioOutput = audio.createMediaStreamDestination();
  audio.createMediaElementSource(video).connect(audioOutput);
  const stream = canvas.captureStream(24);
  audioOutput.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
  const chunks: Blob[] = [];
  let timer = 0;
  let frame = 0;
  let recorder: MediaRecorder | undefined;
  try {
    const activeRecorder = recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: videoBitrate,
      audioBitsPerSecond: 64_000,
    });
    return await new Promise<Blob>((resolve, reject) => {
      activeRecorder.ondataavailable = ({ data }) => { if (data.size > 0) chunks.push(data); };
      activeRecorder.onerror = () => reject(new Error("فشرده‌سازی ویدئو انجام نشد."));
      activeRecorder.onstop = () => resolve(new Blob(chunks, { type: activeRecorder.mimeType.split(";")[0] }));
      video.onended = () => { if (activeRecorder.state === "recording") activeRecorder.stop(); };
      video.onerror = () => reject(new Error("خواندن ویدئو هنگام فشرده‌سازی ممکن نشد."));
      function draw() {
        ctx!.drawImage(video, 0, 0, width, height);
        frame = window.requestAnimationFrame(draw);
      }
      timer = window.setTimeout(() => reject(new Error("فشرده‌سازی طول کشید. صفحه را باز نگه دارید و دوباره تلاش کنید.")), 45_000);
      void video.play().then(() => {
        draw();
        activeRecorder.start(500);
      }).catch(() => reject(new Error("پخش فایل برای فشرده‌سازی ممکن نشد.")));
    });
  } finally {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (recorder?.state === "recording") recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
  }
}

export async function prepareCoachVideo(file: File, hostLimit: Promise<number>, onCompression: () => void) {
  if (file.size > MAX_COACH_UPLOAD) throw new Error("حجم فایل باید حداکثر ۲۰ مگابایت باشد.");
  // Start with the file pick gesture so later audio processing can run on mobile.
  const audio = typeof AudioContext === "undefined" ? null : new AudioContext();
  const audioReady = audio?.resume().then(() => true, () => false);
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  const url = URL.createObjectURL(file);
  try {
    const metadata = new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("مرورگر نمی‌تواند این فایل را بخواند. فایل MP4 یا WebM انتخاب کنید."));
      video.src = url;
    });
    const [, uploadBytes] = await Promise.all([metadata, hostLimit]);
    const maxBytes = Math.min(uploadBytes, MAX_VIDEO_BYTES);
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > MAX_SECONDS || !video.videoWidth || !video.videoHeight) {
      throw new Error("مدت ویدئو باید حداکثر ۳۰ ثانیه باشد.");
    }
    const [width, height] = videoDimensions(video);
    if (file.size <= maxBytes && width >= video.videoWidth - 1 && height >= video.videoHeight - 1 &&
        /^(video\/(mp4|webm))$/i.test(file.type)) {
      return file;
    }
    onCompression();
    if (!audio || !await audioReady) throw new Error("فشرده‌سازی روی این مرورگر در دسترس نیست. یک فایل آمادهٔ حداکثر ۴ مگابایت انتخاب کنید.");
    const bitrate = Math.min(900_000, Math.floor(maxBytes * 8 * 0.82 / video.duration) - 64_000);
    if (bitrate < 160_000) throw new Error("سقف آپلود هاست پایین است. یک کلیپ کوتاه‌تر انتخاب کنید.");
    const scale = bitrate < 450_000 ? Math.min(1, 480 / Math.min(width, height)) : 1;
    const output = await recordVideo(video, audio, Math.max(2, Math.floor(width * scale / 2) * 2),
      Math.max(2, Math.floor(height * scale / 2) * 2), bitrate);
    if (!output.size || output.size > maxBytes) {
      throw new Error("ویدئوی فشرده باید حداکثر ۴ مگابایت باشد. کلیپ کوتاه‌تری انتخاب کنید.");
    }
    return new File([output], output.type === "video/mp4" ? "lesson.mp4" : "lesson.webm", { type: output.type });
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
    void audio?.close().catch(() => undefined);
  }
}
