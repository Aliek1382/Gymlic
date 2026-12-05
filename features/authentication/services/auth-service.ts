import { api, setToken } from "@/lib/api/client";
import { isViewAsTab } from "@/lib/view-as";
import { endViewAs } from "@/features/view-as/services/view-as-service";
import { removeCurrentDeviceSubscription } from "@/features/push/services/push-service";
import { isAndroidApp } from "@/lib/native-session";
import type { AccountType, InvitationRole } from "@/types/database.types";

import type { Profile } from "../types/auth-types";

interface ProfileRow {
  id: string;
  phone: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  birth_date: string | null;
  account_type: AccountType | null;
  is_platform_admin: boolean;
  notify_sms?: boolean;
  notify_email?: boolean;
  daily_calorie_goal?: number | null;
  protein_percent?: number | null;
  carbs_percent?: number | null;
  fat_percent?: number | null;
}

interface SessionResponse {
  token: string;
  user: ProfileRow;
}

/** The second step an admin gets when two-step login is on. */
export interface TwoFactorChallenge {
  challengeId: string;
  phoneHint: string;
  /** Seconds the code stays valid, and before a new one can be asked for. */
  expiresIn: number;
  resendAfter: number;
}

interface TwoFactorResponse {
  two_factor: {
    challenge_id: string;
    phone_hint: string;
    expires_in: number;
    resend_after: number;
  };
}

/**
 * Signs in, or — for an admin with two-step login on — returns the code
 * challenge instead; verifyLoginCode then finishes the login.
 */
export async function signInWithPassword(
  email: string,
  password: string
): Promise<{ twoFactor: TwoFactorChallenge | null }> {
  const data = await api.post<SessionResponse | TwoFactorResponse>("/auth/login", {
    email: email.trim(),
    password,
  });
  if ("two_factor" in data) {
    return {
      twoFactor: {
        challengeId: data.two_factor.challenge_id,
        phoneHint: data.two_factor.phone_hint,
        expiresIn: data.two_factor.expires_in,
        resendAfter: data.two_factor.resend_after,
      },
    };
  }
  await setToken(data.token);
  return { twoFactor: null };
}

export async function verifyLoginCode(challengeId: string, code: string): Promise<void> {
  const data = await api.post<SessionResponse>("/auth/login/verify", {
    challenge_id: challengeId,
    code: code.trim(),
  });
  await setToken(data.token);
}

export async function resendLoginCode(challengeId: string): Promise<void> {
  await api.post("/auth/login/resend", { challenge_id: challengeId });
}

export async function signUpWithPassword(
  name: string,
  email: string,
  password: string
): Promise<{ hasSession: boolean }> {
  const data = await api.post<SessionResponse>("/auth/signup", {
    email: email.trim(),
    password,
    first_name: name,
  });
  await setToken(data.token);

  // Signup always returns a live session — there is no email-confirmation
  // step to wait on the way the Supabase project had.
  return { hasSession: true };
}

export async function getMyProfile(): Promise<Profile | null> {
  try {
    const data = await api.get<{ user: ProfileRow }>("/auth/me");
    return mapProfile(data.user);
  } catch {
    return null;
  }
}

export async function chooseRole(role: AccountType) {
  await api.post("/auth/choose-role", { account_type: role });
}

export async function createClub(values: Record<string, string | boolean | null | undefined>) {
  const data = await api.post<{ club_id: string }>("/clubs", values);
  return data.club_id;
}

export async function hasClub(): Promise<boolean> {
  const data = await api.get<{ membership: unknown | null }>("/auth/me");
  return data.membership !== null;
}

export async function hasTrainer(): Promise<boolean> {
  const data = await api.get<{ trainer: unknown | null }>("/auth/me");
  return data.trainer !== null;
}

/**
 * Accepts an invite for the signed-in user from a code they typed in. The
 * code alone doesn't say which kind of invite it is, so the public preview
 * resolves the role first.
 */
export async function acceptInvitation(code: string) {
  const trimmed = code.trim();
  const preview = await getInvitationRole(trimmed);
  if (!preview) throw new Error("کد دعوت پیدا نشد یا منقضی شده است.");

  await acceptInvitationForCurrentUser(trimmed, preview);
}

/**
 * Completes the invitation for the signed-in user. Each endpoint commits the
 * whole hand-off in one transaction rather than several separate calls:
 * role, club membership, trainer link, measurements and any plans
 * pre-assigned to the invitation for an athlete; role, membership and the
 * trainer's existing athletes for a trainer joining a club.
 */
export async function acceptInvitationForCurrentUser(
  code: string,
  invitedRole: InvitationRole
): Promise<void> {
  await api.post(
    invitedRole === "athlete"
      ? "/invitations/accept-athlete"
      : "/invitations/accept-club",
    { code: code.trim() }
  );
}

/**
 * Completes an invite for a brand-new account — an athlete invited by a
 * trainer or a club, or a trainer invited by a club. The invitee only ever
 * provides an email + password here; role, club membership, trainer link,
 * name and measurements all come from the invitation whoever invited them
 * already filled in.
 */
export async function joinViaInvitation(
  code: string,
  email: string,
  password: string
): Promise<{ hasSession: boolean }> {
  const trimmedCode = code.trim();

  const invitedRole = await getInvitationRole(trimmedCode);
  if (!invitedRole) throw new Error("این لینک دعوت معتبر نیست یا منقضی شده است.");

  await api.post<SessionResponse>("/auth/signup", {
    email: email.trim(),
    password,
    // Lets the invitee in even while the admin has closed open sign-up.
    invitation_code: trimmedCode,
  }).then((data) => setToken(data.token));

  await acceptInvitationForCurrentUser(trimmedCode, invitedRole);

  return { hasSession: true };
}

export async function signOut() {
  // Leaving a view of a user's panel: end that session only. This browser's
  // push subscription belongs to the admin and stays.
  if (isViewAsTab()) {
    await endViewAs();
    return;
  }
  if (isAndroidApp()) {
    // Capture the current bearer on this request before clearing the vault.
    void api.post("/auth/logout").catch(() => undefined);
    await setToken(null);
    return;
  }
  // Before the token goes: this browser must stop receiving the signed-out
  // user's notifications (the next person to sign in here would see them).
  await removeCurrentDeviceSubscription();
  try {
    await api.post("/auth/logout");
  } finally {
    // The local token goes either way: a failed logout call must not leave
    // the browser believing it is still signed in.
    await setToken(null);
  }
}

async function getInvitationRole(code: string): Promise<InvitationRole | null> {
  try {
    const preview = await api.get<{ invited_role: InvitationRole }>(
      `/invitations/preview?code=${encodeURIComponent(code)}`
    );
    return preview.invited_role;
  } catch {
    return null;
  }
}

function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    phone: row.phone,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    avatarUrl: row.avatar_url,
    birthDate: row.birth_date,
    accountType: row.account_type,
    isPlatformAdmin: row.is_platform_admin,
    notifySms: row.notify_sms ?? false,
    notifyEmail: row.notify_email ?? false,
    dailyCalorieGoal: row.daily_calorie_goal ?? null,
    proteinPercent: row.protein_percent ?? null,
    carbsPercent: row.carbs_percent ?? null,
    fatPercent: row.fat_percent ?? null,
  };
}
