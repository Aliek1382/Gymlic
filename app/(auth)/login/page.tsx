import { AuthSplitCard } from "@/features/authentication/components/auth-split-card";
import { LoginRedirectGuard } from "@/features/authentication/components/login-redirect-guard";

export const metadata = { title: "ورود | جیم‌لیک" };

export default function LoginPage() {
  return (
    <>
      <LoginRedirectGuard />
      <AuthSplitCard />
    </>
  );
}
