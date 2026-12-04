import { api, getApiBaseUrl, getToken, type ListResponse } from "@/lib/api/client";
import { useQuery } from "@tanstack/react-query";

export type CoachMediaSlot = "image" | "video";
export type CoachGuide = { path: string; slots: CoachMediaSlot[] };

export const libraryGuidePath = (exerciseId: string) => `/library/exercises/${exerciseId}/coach-media`;
export const planGuidePath = (id: string, day: string, row: string) =>
  `/plans/workout/${id}/days/${day}/exercises/${row}/coach-media`;

const textGuideBase = (id: string) => `/plans/workout/${id}/text-coach-media`;
export function textGuideName(name: string) {
  return name.normalize("NFC").trim();
}

export function textGuidePath(id: string, name: string) {
  const encoded = btoa(Array.from(new TextEncoder().encode(textGuideName(name)), (byte) => String.fromCharCode(byte)).join(""))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${textGuideBase(id)}/${encoded}`;
}

export function useTextCoachMedia(id: string | null) {
  return useQuery({
    queryKey: ["text-coach-media", id],
    enabled: !!id,
    retry: false,
    queryFn: async () => {
      const result = await api.get<ListResponse<{ move_name: string; slot: CoachMediaSlot }>>(textGuideBase(id!));
      const guides: Record<string, CoachMediaSlot[]> = Object.create(null);
      for (const { move_name, slot } of result.items) {
        (guides[move_name] ??= []).push(slot);
      }
      return guides;
    },
  });
}

export async function loadCoachMedia(path: string, signal?: AbortSignal) {
  const token = getToken();
  const response = await fetch(getApiBaseUrl() + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw new Error("دریافت فایل ممکن نشد.");
  return URL.createObjectURL(await response.blob());
}
