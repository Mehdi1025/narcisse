import { z } from "zod";

export const statementMonthSchema = z.string().regex(/^\d{4}-\d{2}$/);

export const statementBuildSchema = z.object({
  worker_id: z.string().min(1),
  month: statementMonthSchema,
});

export const statementPaySchema = z.object({
  payment_reference: z.string().max(200).optional(),
});