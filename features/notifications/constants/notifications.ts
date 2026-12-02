import {
  Apple,
  CalendarClock,
  Dumbbell,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Pill,
  Ruler,
  Sparkles,
  Ticket,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { NotificationType } from "@/types/database.types";

export const NOTIFICATION_ICON: Record<NotificationType, LucideIcon> = {
  invitation_accepted: UserPlus,
  workout_assigned: Dumbbell,
  nutrition_assigned: Apple,
  workout_completed: Dumbbell,
  nutrition_completed: Apple,
  measurement_recorded: Ruler,
  member_joined: Users,
  complete_profile: Sparkles,
  broadcast: Megaphone,
  calendar_reminder: CalendarClock,
  supplement_assigned: Pill,
  supplement_reminder: Pill,
  // Written by plan_comments' trigger until 0036; historical rows only.
  plan_comment: MessageSquare,
  message: MessageCircle,
  ticket: Ticket,
};

export function notificationActionLabel(type: NotificationType, link: string | null): string | null {
  if (!link) return null;
  if (type === "measurement_recorded" && link.startsWith("/athletes/profile?")) return "مشاهدهٔ اندازه‌گیری";
  if ((type === "workout_completed" || type === "nutrition_completed")
      && (link.startsWith("/workout-programs?") || link.startsWith("/nutrition-programs?"))) return "مشاهدهٔ برنامه";
  if (link.startsWith("/athletes/profile?")
      && (type === "invitation_accepted" || type === "workout_completed" || type === "nutrition_completed")) return "مشاهدهٔ پرونده";
  if ((type === "member_joined" || type === "invitation_accepted") && link.startsWith("/members/profile?")) return "مشاهدهٔ پروندهٔ عضو";
  if (type === "broadcast" && link === "/finance?tab=subscription") return "مشاهدهٔ اشتراک";
  if (type === "broadcast" && link.startsWith("/member-payments?payment=")) return "بررسی پرداخت";
  if (type === "broadcast" && link === "/member-payments") return "مشاهدهٔ پرداخت‌های اعضا";
  return null;
}
