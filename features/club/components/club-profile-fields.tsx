"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const CLUB_FIELDS = [
  ["name", "نام باشگاه", 255],
  ["manager_name", "نام و نام خانوادگی مسئول حساب", 160],
  ["manager_phone", "موبایل مسئول حساب", 32],
  ["city", "شهر", 100],
  ["phone", "شمارهٔ تماس باشگاه", 32],
  ["address", "آدرس", 500],
  ["working_hours", "ساعت کاری", 500],
  ["activities", "رشته‌های ورزشی", 300],
  ["facilities", "امکانات باشگاه", 500],
  ["legal_name", "عنوان ثبتی", 160],
  ["national_id", "شناسهٔ ملی", 30],
  ["license_number", "شمارهٔ مجوز", 100],
] as const;

export type ClubField = typeof CLUB_FIELDS[number][0];
export type ClubValues = Partial<Record<ClubField, string | null>>;
export const LEGACY_CLUB_FIELDS: ClubField[] = ["name", "address", "phone", "working_hours"];

export function ClubFields({ values, visible, required = [], onChange, readOnly }: {
  values: ClubValues;
  visible: readonly ClubField[];
  required?: readonly string[];
  onChange: (field: ClubField, value: string) => void;
  readOnly?: boolean;
}) {
  const id = useId();
  return <div className="grid gap-3 sm:grid-cols-2">
    {CLUB_FIELDS.filter(([field]) => visible.includes(field)).map(([field, label, maxLength]) => {
      const phone = field === "phone" || field === "manager_phone";
      return <div key={field} className="space-y-1.5">
        <Label htmlFor={`${id}-${field}`}>{label}{required.includes(field) && " (ضروری)"}</Label>
        <Input id={`${id}-${field}`} value={values[field] ?? ""} maxLength={maxLength}
          minLength={field === "name" ? 2 : undefined} required={required.includes(field)}
          inputMode={phone ? "tel" : undefined} dir={phone || field === "national_id" ? "ltr" : undefined}
          readOnly={readOnly} onChange={(event) => onChange(field, event.target.value)} />
      </div>;
    })}
  </div>;
}
