"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getPendingCount } from "@/lib/offline-queue";
import { isAndroidApp } from "@/lib/native-session";

import { signOut } from "../services/auth-service";

export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (isAndroidApp() && getPendingCount() > 0 && !window.confirm(
        "ثبت‌های تمرینی در انتظار ارسال با خروج از حساب از این گوشی پاک می‌شوند. خارج می‌شوید؟"
      )) return false;
      await signOut();
      return true;
    },
    onSuccess: (signedOut) => {
      if (!signedOut) return;
      // Drop the signed-out user's data rather than leaving it for whoever
      // signs in next on this browser.
      queryClient.clear();
      router.replace("/login");
      router.refresh();
    },
  });
}
