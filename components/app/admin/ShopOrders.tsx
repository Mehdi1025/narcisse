"use client";

import { useCallback, useEffect, useState } from "react";
import type { FulfillmentType, ShopOrderStatus } from "@/lib/shop/types";
import { ORDER_STATUS_LABEL } from "@/lib/shop/orderLabels";
import { canTransition } from "@/lib/shop/transitions";
import { siteOrigin } from "@/lib/shop/config";
import { formatPrice } from "@/lib/boutique/format";
import { useToast } from "@/lib/app/store";
import { Button, Card, Empty, Modal, cx } from "../ui";

type OrderLine = {
  id: string;
  product_name: string;
  quantity: number;
  line_total_cents: number;
};

type Order = {
  id: string;
  order_number: string;
  status: ShopOrderStatus;
  payment_status: string;
  fulfillment: FulfillmentType;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_line1: string | null;
  shipping_city: string | null;
  shipping_postal_code: string | null;
  total_cents: number;
  created_at: string;
  tracking_token?: string;
  stock_issue?: boolean;
  admin_note?: string | null;
  shipping_note?: string | null;
  cgv_version?: string | null;
  cgv_accepted_at?: string | null;
  confirmation_email_sent_at?: string | null;
  shipped_email_sent_at?: string | null;
  shop_order_lines: OrderLine[];
};

export default function ShopOrders() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Order | null>(null);
  const [stockOnly, setStockOnly] = useState(false);
  const [shippingNote, setShippingNote] = useState("");
  const [refundConfirm, setRefundConfirm] = useState<Order | null>(null);
  const [restoreStockOnRefund, setRestoreStockOnRefund] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [pendingCancelConfirm, setPendingCancelConfirm] = useState<Order | null>(null);
  const [pickupNumber, setPickupNumber] = useState("");
  const [pickupName, setPickupName] = useState("");
  const [pickupBusy, setPickupBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/orders", { credentials: "same-origin" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Erreur");
      setOrders(json.orders ?? []);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const resendEmail = async (order: Order) => {
    const res = await fetch(`/api/admin/orders/${order.id}/resend-confirmation`, {
      method: "POST",
      credentials: "same-origin",
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error ?? "Envoi impossible");
      return;
    }
    toast("E-mail de confirmation renvoyé");
    await load();
    if (detail?.id === order.id) {
      const refreshed = (await fetch("/api/admin/orders", { credentials: "same-origin" }).then((r) => r.json())).orders?.find(
        (o: Order) => o.id === order.id,
      );
      if (refreshed) setDetail(refreshed);
    }
  };

  const setStatus = async (order: Order, status: ShopOrderStatus, shipClientNote?: string) => {
    const payload =
      status === "shipped"
        ? {
            status,
            ...(shipClientNote !== undefined ? { shipping_note: shipClientNote.trim() || null } : {}),
          }
        : { status };
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error ?? "Mise à jour impossible");
      return;
    }
    toast("Commande mise à jour");
    setDetail(json.order as Order);
    if (status === "shipped") setShippingNote("");
    await load();
  };

  const actionFor = (o: Order) => {
    const ctx = { payment_status: o.payment_status, fulfillment: o.fulfillment };
    const candidates: { status: ShopOrderStatus; label: string }[] = [];
    if (o.status === "preparing" && o.fulfillment === "shipping") {
      candidates.push({ status: "shipped", label: "Marquer expédiée" });
    }
    if (o.status === "preparing" && o.fulfillment === "pickup") {
      candidates.push({ status: "ready_pickup", label: "Prête au retrait" });
    }
    if (o.status === "ready_pickup") candidates.push({ status: "delivered", label: "Retirée / remise" });
    if (o.status === "shipped") candidates.push({ status: "delivered", label: "Marquer livrée" });
    if (o.status === "paid") candidates.push({ status: "preparing", label: "Préparer la commande" });
    for (const c of candidates) {
      if (canTransition(o.status, c.status, ctx).ok) return c;
    }
    return null;
  };

  const shown = stockOnly ? orders.filter((o) => o.stock_issue) : orders;

  const suggestRestoreStock = (o: Order) => ["paid", "preparing", "ready_pickup"].includes(o.status);

  const openRefundConfirm = (order: Order) => {
    setRefundConfirm(order);
    setRestoreStockOnRefund(suggestRestoreStock(order));
    setRefundReason("");
  };

  const submitRefund = async () => {
    if (!refundConfirm) return;
    const reason = refundReason.trim();
    if (!reason) {
      toast("Indiquez un motif de remboursement.");
      return;
    }
    setRefundBusy(true);
    try {
      const res = await fetch(`/api/admin/orders/${refundConfirm.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "refunded",
          restoreStock: restoreStockOnRefund,
          reason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error ?? "Remboursement impossible");
        return;
      }
      toast("Remboursement effectué");
      setRefundConfirm(null);
      setDetail(null);
      await load();
    } finally {
      setRefundBusy(false);
    }
  };

  const submitPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickupNumber.trim() || !pickupName.trim()) return;
    setPickupBusy(true);
    try {
      const res = await fetch("/api/admin/orders/pickup", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber: pickupNumber.trim(), confirmName: pickupName.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Retrait impossible");
      toast("Retrait confirmé");
      setPickupNumber("");
      setPickupName("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erreur", "warn");
    } finally {
      setPickupBusy(false);
    }
  };

  return (
  <>
      <Card title="Valider un retrait" eyebrow="Comptoir">
        <p className="mb-4 text-[13px] text-encre/60">Numéro de commande et nom indiqué au paiement.</p>
        <form onSubmit={submitPickup} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-[12px] text-encre/55">
            N° commande
            <input value={pickupNumber} onChange={(e) => setPickupNumber(e.target.value)} className="app-input" autoComplete="off" />
          </label>
          <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-[12px] text-encre/55">
            Nom de la cliente
            <input value={pickupName} onChange={(e) => setPickupName(e.target.value)} className="app-input" autoComplete="name" />
          </label>
          <Button type="submit" disabled={pickupBusy} className="w-full sm:w-auto">
            Confirmer le retrait
          </Button>
        </form>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStockOnly(false)}
          className={cx("h-9 rounded-full px-4 text-[13px]", !stockOnly ? "bg-encre text-ivoire" : "bg-encre/[0.06]")}
        >
          Toutes
        </button>
        <button
          type="button"
          onClick={() => setStockOnly(true)}
          className={cx("h-9 rounded-full px-4 text-[13px]", stockOnly ? "bg-bordeaux text-papier" : "bg-encre/[0.06]")}
        >
          Stock à vérifier ({orders.filter((o) => o.stock_issue).length})
        </button>
      </div>
      <Card className="!p-0 overflow-hidden">
        {loading ? (
          <p className="p-6 text-[13px] text-encre/50">Chargement des commandes…</p>
        ) : shown.length === 0 ? (
          <div className="p-6">
            <Empty>Aucune commande pour le moment.</Empty>
          </div>
        ) : (
          <ul className="divide-y divide-encre/[0.06]">
            {shown.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    setDetail(o);
                    setShippingNote(o.shipping_note ?? "");
                  }}
                  className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left hover:bg-encre/[0.02]"
                >
                  <div>
                    <p className="font-medium">
                      {o.order_number}
                      {o.stock_issue && (
                        <span className="ml-2 rounded-full bg-bordeaux/15 px-2 py-0.5 text-[10px] font-medium text-bordeaux">
                          Stock à vérifier
                        </span>
                      )}
                    </p>
                    <p className="mt-1 text-[12.5px] text-encre/55">
                      {o.customer_name} · {o.fulfillment === "shipping" ? "Livraison" : "Retrait"} · {formatPrice(o.total_cents)}
                    </p>
                  </div>
                  <span className="text-[12px] text-encre/50">{ORDER_STATUS_LABEL[o.status] ?? o.status}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {detail && (
        <Modal open wide title={detail.order_number} onClose={() => setDetail(null)}>
          <p className="text-[14px] text-encre/70">
            {detail.customer_name} — <a href={`mailto:${detail.customer_email}`} className="text-bordeaux">{detail.customer_email}</a>
            {detail.customer_phone && ` · ${detail.customer_phone}`}
          </p>
          <p className="mt-2 text-[13px] text-encre/55">
            {detail.fulfillment === "shipping" ? (
              <>
                Livraison : {detail.shipping_line1}, {detail.shipping_postal_code} {detail.shipping_city}
              </>
            ) : (
              <>Retrait sur place</>
            )}
          </p>
          <ul className="mt-6 divide-y divide-encre/10 text-[13px]">
            {detail.shop_order_lines?.map((l) => (
              <li key={l.id} className="flex justify-between py-2">
                <span>
                  {l.product_name} × {l.quantity}
                </span>
                <span>{formatPrice(l.line_total_cents)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 font-serif text-xl">{formatPrice(detail.total_cents)}</p>
          <p className="mt-2 text-[12px] text-encre/50">{ORDER_STATUS_LABEL[detail.status]}</p>
          {detail.cgv_version && (
            <p className="mt-2 text-[12px] text-encre/55">
              CGV acceptées (version {detail.cgv_version}
              {detail.cgv_accepted_at
                ? ` — ${new Date(detail.cgv_accepted_at).toLocaleString("fr-FR")}`
                : ""}
              )
            </p>
          )}
          {detail.confirmation_email_sent_at ? (
            <p className="mt-2 text-[12px] text-encre/55">
              E-mail de confirmation envoyé le {new Date(detail.confirmation_email_sent_at).toLocaleString("fr-FR")}
            </p>
          ) : (
            detail.payment_status === "paid" && (
              <p className="mt-2 text-[12px] text-encre/55">E-mail de confirmation : pas encore enregistré comme envoyé.</p>
            )
          )}
          {detail.admin_note && (
            <p className="mt-3 rounded-xl border border-encre/10 bg-encre/[0.03] px-4 py-3 text-[12px] text-encre/70">
              <span className="font-medium text-encre">Note interne (jamais envoyée à la cliente)</span>
              <span className="mt-1 block whitespace-pre-wrap">{detail.admin_note}</span>
            </p>
          )}
          {detail.fulfillment === "shipping" && detail.shipping_note && (
            <p className="mt-2 text-[12px] text-encre/55">
              Note expédition (e-mail cliente) : {detail.shipping_note}
            </p>
          )}
          {detail.fulfillment === "shipping" && detail.shipped_email_sent_at && (
            <p className="mt-2 text-[12px] text-encre/55">
              E-mail d&apos;expédition envoyé le {new Date(detail.shipped_email_sent_at).toLocaleString("fr-FR")}
            </p>
          )}
          {detail.tracking_token && (
            <p className="mt-3 text-[12px] text-encre/55 break-all">
              Suivi cliente :{" "}
              <a
                href={`${siteOrigin().replace(/\/$/, "")}/boutique/suivi/${encodeURIComponent(detail.tracking_token)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-bordeaux underline-offset-2 hover:underline"
              >
                ouvrir le lien
              </a>
            </p>
          )}
          {detail.fulfillment === "shipping" && detail.status === "preparing" && actionFor(detail)?.status === "shipped" && (
            <label className="mt-4 flex flex-col gap-1 text-[12px] text-encre/55">
              Note expédition (optionnel — lien transporteur, affichée dans l&apos;e-mail)
              <input
                value={shippingNote}
                onChange={(e) => setShippingNote(e.target.value)}
                placeholder="Ex. Colissimo — suivi 8X…"
                className="h-11 rounded-xl border border-encre/10 bg-papier px-3 text-[14px] text-encre"
              />
            </label>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            {actionFor(detail) && (
              <Button
                onClick={() => {
                  const next = actionFor(detail)!.status;
                  setStatus(detail, next, next === "shipped" ? shippingNote : undefined);
                }}
              >
                {actionFor(detail)!.label}
              </Button>
            )}
            {detail.payment_status === "paid" && (
              <Button variant="soft" onClick={() => resendEmail(detail)}>
                Renvoyer l&apos;e-mail
              </Button>
            )}
            {detail.status === "pending_payment" && detail.payment_status === "pending" && (
              <Button variant="danger" onClick={() => setPendingCancelConfirm(detail)}>
                Annuler (paiement en attente)
              </Button>
            )}
            {detail.payment_status === "paid" &&
              detail.status !== "cancelled" &&
              detail.status !== "refunded" && (
                <Button variant="danger" onClick={() => openRefundConfirm(detail)}>
                  Rembourser…
                </Button>
              )}
          </div>
        </Modal>
      )}

      {pendingCancelConfirm && (
        <Modal
          open
          title="Annuler la commande ?"
          onClose={() => setPendingCancelConfirm(null)}
        >
          <p className="text-[14px] leading-relaxed text-encre/70">
            <strong>{pendingCancelConfirm.order_number}</strong> — la session Stripe sera fermée et le stock réservé sera libéré.
            Aucun paiement ne sera possible après confirmation.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="soft" onClick={() => setPendingCancelConfirm(null)}>
              Revenir
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                const o = pendingCancelConfirm;
                setPendingCancelConfirm(null);
                await setStatus(o, "cancelled");
              }}
            >
              Confirmer l&apos;annulation
            </Button>
          </div>
        </Modal>
      )}

      {refundConfirm && (
        <Modal open title="Confirmer le remboursement" onClose={() => !refundBusy && setRefundConfirm(null)} wide>
          <p className="text-[14px] text-encre/70">
            Commande <strong>{refundConfirm.order_number}</strong> — {refundConfirm.customer_name}
          </p>
          <p className="mt-4 font-serif text-3xl text-bordeaux">{formatPrice(refundConfirm.total_cents)}</p>
          <p className="mt-2 text-[13px] text-encre/55">
            Un remboursement Stripe sera déclenché pour ce montant. Cette action est irréversible.
          </p>
          {["delivered", "shipped", "ready_pickup"].includes(refundConfirm.status) && (
            <p className="mt-3 rounded-xl border border-bordeaux/20 bg-bordeaux/5 px-4 py-3 text-[13px] text-bordeaux">
              La commande est déjà remise, expédiée ou prête au retrait — vérifiez que les produits ne sont plus chez la cliente avant de remettre du stock.
            </p>
          )}
          <label className="mt-4 flex flex-col gap-1 text-[13px] text-encre/80">
            Motif (obligatoire — journal interne)
            <textarea
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              rows={3}
              className="rounded-xl border border-encre/10 bg-papier px-3 py-2 text-[14px] text-encre"
              placeholder="Ex. double commande, produit défectueux…"
            />
          </label>
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-[13px] text-encre/80">
            <input
              type="checkbox"
              className="mt-1"
              checked={restoreStockOnRefund}
              onChange={(e) => setRestoreStockOnRefund(e.target.checked)}
            />
            <span>Remettre les articles en stock en ligne après le remboursement</span>
          </label>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="soft" disabled={refundBusy} onClick={() => setRefundConfirm(null)}>
              Retour
            </Button>
            <Button variant="danger" disabled={refundBusy} onClick={submitRefund}>
              {refundBusy ? "Remboursement…" : `Confirmer le remboursement de ${formatPrice(refundConfirm.total_cents)}`}
            </Button>
          </div>
        </Modal>
      )}
  </>
  );
}