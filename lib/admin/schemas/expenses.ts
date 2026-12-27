import { z } from "zod";

export const expenseCategorySchema = z.enum([
  "loyer",
  "energie",
  "assurances",
  "logiciels_abonnements",
  "produits_fournitures",
  "marketing",
  "honoraires",
  "banque",
  "impots_taxes",
  "commissions_prestataires",
  "autres",
]);

export const expensePaymentMethodSchema = z.enum(["carte", "virement", "prelevement", "especes", "autre"]);

export const recurringFrequencySchema = z.enum(["mensuelle", "trimestrielle", "annuelle"]);

export const monthQuerySchema = z.string().regex(/^\d{4}-\d{2}$/);

export const categoryQuerySchema = expenseCategorySchema.optional();

export const recurringChargeCreateSchema = z.object({
  label: z.string().min(1).max(200),
  category: expenseCategorySchema,
  amount_cents: z.number().int().positive(),
  frequency: recurringFrequencySchema,
  due_day: z.number().int().min(1).max(28),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  active: z.boolean().optional(),
});

export const recurringChargePatchSchema = recurringChargeCreateSchema.partial().refine((o) => Object.keys(o).length > 0);

export const pointerChargeSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const expenseCreateSchema = z.object({
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  label: z.string().min(1).max(200),
  category: expenseCategorySchema,
  amount_cents: z.number().int().positive(),
  supplier: z.string().max(200).optional(),
  payment_method: expensePaymentMethodSchema,
  note: z.string().max(2000).optional(),
});

export const expensePatchSchema = expenseCreateSchema.partial().refine((o) => Object.keys(o).length > 0);

export const receiptExtensionSchema = z.enum(["pdf", "jpg", "jpeg", "png", "heic"]);