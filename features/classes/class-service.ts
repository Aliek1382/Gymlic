import { queryOptions } from "@tanstack/react-query";

import { api, fullName, putLatest } from "@/lib/api/client";

export type ClassMember = { id: string; first_name: string | null; last_name: string | null };
export type Participant = ClassMember & { attended: boolean | null };
export type ClubClass = { id: string; title: string; starts_at: string; members: Participant[] };
export type AttendanceChange = { date: string; attended: boolean | null };

export function classMemberName(member: ClassMember) {
  return fullName(member.first_name, member.last_name, "عضو باشگاه");
}

export function todayClassesOptions(clubId: string, date: string) {
  return queryOptions({
    queryKey: ["club-classes", clubId, date],
    queryFn: () => api.get<{ date: string; items: ClubClass[] }>(`/clubs/${clubId}/classes`),
  });
}

export function attendancePath(clubId: string, sessionId: string, memberId: string) {
  return `/clubs/${clubId}/classes/${sessionId}/attendance/${memberId}`;
}

export function saveAttendance(path: string, input: AttendanceChange) {
  return putLatest(path, input, path);
}
