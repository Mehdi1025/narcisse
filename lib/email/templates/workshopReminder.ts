import { escapeHtml } from "@/lib/email/escapeHtml";
import { LEGAL, legalLinks } from "@/content/legal";
import { legalField } from "@/lib/legal/display";
import { siteOrigin } from "@/lib/shop/config";

export type WorkshopReminderEmailInput = {
  full_name: string;
  workshop: {
    title: string;
    starts_at: string;
    ends_at: string;
    location: string;
  };
};

function formatWhen(starts_at: string, ends_at: string): string {
  const start = new Date(starts_at);
  const end = new Date(ends_at);
  const date = start.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" });
  const endTime = end.toLocaleTimeString("fr-FR", { timeStyle: "short" });
  if (start.toDateString() === end.toDateString()) {
    return `${date} — fin vers ${endTime}`;
  }
  return `${date} — jusqu’au ${end.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`;
}

export function buildWorkshopReminderEmail(
  input: WorkshopReminderEmailInput,
): { subject: string; html: string; text: string } {
  const w = input.workshop;
  const origin = siteOrigin().replace(/\/$/, "");
  const when = formatWhen(w.starts_at, w.ends_at);

  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f7f4ef;font-family:Arial,sans-serif;color:#2e3b57;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e8e4df;border-radius:16px;">
<tr><td style="padding:28px 24px;">
<p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9e3a4a;">${escapeHtml(LEGAL.nomCommercial)} — Atelier</p>
<h1 style="margin:16px 0;font-family:Georgia,serif;font-size:24px;">Rappel — demain</h1>
<p style="font-size:14px;line-height:1.55;">Bonjour ${escapeHtml(input.full_name)}, nous vous attendons demain pour l'atelier <strong>${escapeHtml(w.title)}</strong>.</p>
<p style="margin:16px 0 0;font-size:14px;line-height:1.55;"><strong>Date :</strong> ${escapeHtml(when)}<br/>
<strong>Lieu :</strong> ${escapeHtml(w.location)}</p>
<p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:#5a6270;">En cas d'empêchement, contactez-nous dès que possible : ${escapeHtml(legalField(LEGAL.exploitant.email))} · ${escapeHtml(legalField(LEGAL.exploitant.telephone))}</p>
<p style="margin:20px 0 0;"><a href="${origin}/ateliers" style="display:inline-block;padding:12px 20px;background:#2e3b57;color:#f7f4ef;text-decoration:none;border-radius:999px;font-size:13px;">Voir les ateliers</a></p>
<p style="margin:16px 0 0;font-size:12px;color:#5a6270;"><a href="${origin}${legalLinks.privacy}">Politique de confidentialité</a></p>
</td></tr></table></body></html>`;

  const text = `${LEGAL.nomCommercial} — Rappel atelier demain

Bonjour ${input.full_name},

Atelier : ${w.title}
Date : ${when}
Lieu : ${w.location}

Contact : ${legalField(LEGAL.exploitant.email)} · ${legalField(LEGAL.exploitant.telephone)}

${origin}/ateliers`;

  const subject = `Rappel — ${w.title} demain`;

  return { subject, html, text };
}