"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { loginDestination } from "../utils-login-destination";

import { useAuthContext } from "../hooks/use-auth-context";

/**
 * /login is the one public path a signed-in visitor gets bounced off, which
 * the middleware used to do before the page was ever rendered.
 */
export function LoginRedirectGuard() {
  const router = useRouter();
  const { data: context, isPending } = useAuthContext();

  useEffect(() => {
    if (!isPending && context) router.replace(loginDestination());
  }, [context, isPending, router]);

  return null;
}
