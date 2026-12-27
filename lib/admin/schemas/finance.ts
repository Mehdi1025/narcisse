import { z } from "zod";

export const paymentMethodSchema = z.enum(["carte", "especes", "autre"]);

export const financeAdjustmentSchema = z.object({
  kind: z.literal("ajustement").optional(),
  amount_cents: z.number().int().refine((n) => n !== 0, { message: "Montant non nul requis" }),
  payment_method: paymentMethodSchema,
  note: z.string().max(2000).optional(),
  recorded_at: z.string().datetime().optional(),
});

export const transitionPaymentSchema = z.object({
  amount_cents: z.number().int().positive(),
  payment_method: paymentMethodSchema,
});

export const financeRangeQuerySchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
});

export const reservationPatchSchema = z.object({
  status: z.string().min(1).optional(),
  assignWorkerId: z.string().uuid().optional(),
  note: z.string().max(4000).optional(),
  amount_cents: z.number().int().positive().optional(),
  payment_method: paymentMethodSchema.optional(),
});