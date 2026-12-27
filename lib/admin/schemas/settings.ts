import { z } from "zod";

export const reservationSettingsPatchSchema = z
  .object({
    minLeadMinutes: z.number().int().min(0).max(24 * 60).optional(),
    horizonDays: z.number().int().min(1).max(365).optional(),
    cancelMinHours: z.number().int().min(0).max(168).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, { message: "Aucun champ" });

const hourRowSchema = z.object({
  dow: z.number().int().min(0).max(6),
  open_time: z.string().nullable(),
  close_time: z.string().nullable(),
  closed: z.boolean(),
});

export const openingHoursPatchSchema = z
  .object({
    hours: z.array(hourRowSchema).length(7),
  })
  .superRefine((data, ctx) => {
    data.hours.forEach((h, i) => {
      if (!h.closed && (!h.open_time || !h.close_time)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Horaires requis si ouvert", path: ["hours", i] });
      }
    });
  });

export const closurePostSchema = z.object({
  startAt: z.string().min(1),
  endAt: z.string().min(1),
  reason: z.string().max(500).optional(),
  reassign: z.boolean().optional(),
});

export const servicePatchSchema = z
  .object({
    name: z.string().min(1).optional(),
    pole: z.enum(["mentale", "physique", "sociale"]).optional(),
    duration_minutes: z.number().int().min(15).optional(),
    price_cents: z.number().int().min(0).nullable().optional(),
    active: z.boolean().optional(),
    bookable_online: z.boolean().optional(),
    description: z.string().max(4000).optional(),
    sort_order: z.number().int().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, { message: "Aucun champ" });