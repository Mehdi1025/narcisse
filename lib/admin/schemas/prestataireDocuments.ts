import { z } from "zod";
import { docExtensionSchema } from "@/lib/prestataire/documentStorage";

export const prestataireDocTypeSchema = z.enum([
  "siret",
  "rc_pro",
  "diplome",
  "contrat",
  "piece_identite",
  "autre",
]);

export const prestataireDocCreateSchema = z.object({
  doc_type: prestataireDocTypeSchema,
  label: z.string().max(200).optional(),
  expires_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  extension: docExtensionSchema,
});

export const prestataireDocUploadBySchema = z.enum(["admin", "prestataire"]);