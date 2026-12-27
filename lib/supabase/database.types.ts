export type AppRole = "admin" | "employee";

export type ProfileRow = {
  id: string;
  role: AppRole;
  worker_id: string | null;
  username: string;
  display_name: string;
  created_at: string;
};

export type ProductUniverse = "skincare" | "art-de-vivre" | "developpement" | "editions";

export type ProductTableRow = {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string;
  universe: ProductUniverse;
  price_cents: number | null;
  image_url: string | null;
  featured: boolean;
  published: boolean;
  sort_order: number;
  stock_on_hand?: number;
  stock_reserved?: number;
  stock_alert_threshold?: number;
  archived_at?: string | null;
  cost_cents: number | null;
  created_at: string;
  updated_at: string;
};

export type ShopOrderStatus =
  | "pending_payment"
  | "paid"
  | "preparing"
  | "ready_pickup"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded";

export type ShopPaymentStatus = "pending" | "paid" | "refunding" | "failed" | "refunded";

export type FulfillmentType = "pickup" | "shipping";

export type ShopOrderTableRow = {
  id: string;
  order_number: string;
  status: ShopOrderStatus;
  payment_status: ShopPaymentStatus;
  fulfillment: FulfillmentType;
  customer_email: string;
  customer_name: string;
  customer_phone: string;
  shipping_line1: string | null;
  shipping_line2: string | null;
  shipping_postal_code: string | null;
  shipping_city: string | null;
  shipping_country: string;
  shipping_cost_cents: number;
  subtotal_cents: number;
  total_cents: number;
  currency: string;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  tracking_token: string;
  paid_at: string | null;
  admin_note: string | null;
  shipping_note: string | null;
  stock_issue: boolean;
  cgv_version: string | null;
  cgv_accepted_at: string | null;
  confirmation_email_sent_at: string | null;
  pickup_ready_email_sent_at: string | null;
  shipped_email_sent_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ShopOrderLineTableRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_slug: string;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
};

export type WorkshopTableRow = {
  id: string;
  proposed_by: string | null;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  location: string;
  price_cents: number;
  status: string;
  admin_note: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkshopRegistrationTableRow = {
  id: string;
  workshop_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: string;
  waitlist_position: number | null;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  paid_at: string | null;
  amount_paid_cents: number | null;
  refunded_at: string | null;
  confirmation_email_sent_at: string | null;
  reminder_email_sent_at: string | null;
  created_at: string;
};

export type SalonServiceTableRow = {
  id: string;
  name: string;
  pole: string;
  duration_minutes: number;
  price_cents: number | null;
  active: boolean;
  bookable_online: boolean;
  description: string;
  sort_order: number;
  consumables_cost_cents: number | null;
  updated_at: string;
};

export type SalonOpeningHourTableRow = {
  dow: number;
  open_time: string | null;
  close_time: string | null;
  closed: boolean;
};

export type SalonClosureTableRow = {
  id: string;
  start_at: string;
  end_at: string;
  reason: string;
  created_at: string;
};

export type FinanceEntryTableRow = {
  id: string;
  kind: string;
  amount_cents: number;
  currency: string;
  reservation_id: string | null;
  payment_method: string;
  note: string;
  recorded_at: string;
  created_at: string;
};

export type RecurringChargeTableRow = {
  id: string;
  label: string;
  category: string;
  amount_cents: number;
  frequency: string;
  due_day: number;
  start_date: string;
  end_date: string | null;
  active: boolean;
  created_at: string;
};

export type ExpenseTableRow = {
  id: string;
  spent_on: string;
  label: string;
  category: string;
  amount_cents: number;
  supplier: string;
  payment_method: string;
  recurring_charge_id: string | null;
  receipt_path: string | null;
  note: string;
  created_at: string;
  prestataire_statement_id?: string | null;
};

export type FinanceEntryAllRow = {
  id: string;
  channel: string;
  pole: string;
  kind: string;
  amount_cents: number;
  payment_method: string;
  recorded_at: string;
  ref_id: string | null;
  ref_type: string;
  label: string;
};

export type SalonClientTableRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  notes: string;
  marketing_consent: boolean;
  anonymized_at: string | null;
  updated_at: string;
  created_at: string;
};

export type SalonReservationTableRow = {
  id: string;
  client_id: string;
  service_id: string;
  start_at: string;
  end_at: string;
  worker_id: string | null;
  preference: string | null;
  status: string;
  source: string;
  note: string | null;
  confirmation_email_sent_at: string | null;
  reminder_email_sent_at: string | null;
  cancellation_email_sent_at: string | null;
  management_token_hash: string;
  cancelled_worker_id: string | null;
  created_at: string;
};

export type SalonWorkerTableRow = {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  active: boolean;
  bookable_online: boolean;
  email: string | null;
  phone: string | null;
  color: string | null;
  deactivated_at: string | null;
  initials: string;
  work_days: number[];
  hours_start: number;
  hours_end: number;
  service_ids: string[];
  skills: string[];
  commission_rate: number | null;
};

export type PrestataireStatementRow = {
  id: string;
  worker_id: string;
  period_month: string;
  status: "brouillon" | "valide" | "paye";
  total_base_cents: number;
  total_commission_cents: number;
  validated_at: string | null;
  paid_at: string | null;
  payment_reference: string | null;
  created_at: string;
};

export type PrestataireStatementLineRow = {
  id: string;
  statement_id: string;
  reservation_id: string;
  performed_at: string;
  service_name: string;
  base_cents: number;
  rate: number;
  commission_cents: number;
};

export type UnavailabilityStatus = "en_attente" | "validee" | "refusee";

export type UnavailabilityTableRow = {
  id: string;
  worker_id: string;
  start_at: string;
  end_at: string;
  reason: string;
  status: UnavailabilityStatus;
  created_at: string;
};

export type NotificationTableRow = {
  id: string;
  recipient: AppRole;
  recipient_worker_id: string | null;
  body: string;
  at: string;
  read: boolean;
};

export type Database = {
  public: {
    Tables: {
      workers: {
        Row: SalonWorkerTableRow;
        Insert: Omit<SalonWorkerTableRow, "id" | "deactivated_at" | "commission_rate"> & {
          id?: string;
          deactivated_at?: string | null;
          commission_rate?: number | null;
        };
        Update: Partial<SalonWorkerTableRow>;
        Relationships: [];
      };
      services: {
        Row: SalonServiceTableRow;
        Insert: Omit<SalonServiceTableRow, "updated_at"> & { updated_at?: string };
        Update: Partial<SalonServiceTableRow>;
        Relationships: [];
      };
      salon_opening_hours: {
        Row: SalonOpeningHourTableRow;
        Insert: SalonOpeningHourTableRow;
        Update: Partial<SalonOpeningHourTableRow>;
        Relationships: [];
      };
      salon_closures: {
        Row: SalonClosureTableRow;
        Insert: Omit<SalonClosureTableRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<SalonClosureTableRow>;
        Relationships: [];
      };
      finance_entries: {
        Row: FinanceEntryTableRow;
        Insert: Omit<FinanceEntryTableRow, "id" | "created_at" | "recorded_at"> & {
          id?: string;
          created_at?: string;
          recorded_at?: string;
        };
        Update: Partial<FinanceEntryTableRow>;
        Relationships: [];
      };
      finance_entries_all: {
        Row: FinanceEntryAllRow;
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      recurring_charges: {
        Row: RecurringChargeTableRow;
        Insert: Omit<RecurringChargeTableRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<RecurringChargeTableRow>;
        Relationships: [];
      };
      prestataire_statements: {
        Row: PrestataireStatementRow;
        Insert: Omit<PrestataireStatementRow, "id" | "created_at" | "validated_at" | "paid_at" | "payment_reference"> & {
          id?: string;
          created_at?: string;
          validated_at?: string | null;
          paid_at?: string | null;
          payment_reference?: string | null;
        };
        Update: Partial<PrestataireStatementRow>;
        Relationships: [];
      };
      prestataire_statement_lines: {
        Row: PrestataireStatementLineRow;
        Insert: Omit<PrestataireStatementLineRow, "id"> & { id?: string };
        Update: Partial<PrestataireStatementLineRow>;
        Relationships: [];
      };
      worker_service_rates: {
        Row: { worker_id: string; service_id: string; rate: number };
        Insert: { worker_id: string; service_id: string; rate: number };
        Update: Partial<{ worker_id: string; service_id: string; rate: number }>;
        Relationships: [];
      };
      prestataire_documents: {
        Row: {
          id: string;
          worker_id: string;
          doc_type: string;
          label: string;
          file_path: string | null;
          expires_at: string | null;
          uploaded_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          worker_id: string;
          doc_type: string;
          label?: string;
          file_path?: string | null;
          expires_at?: string | null;
          uploaded_by: string;
          created_at?: string;
        };
        Update: Partial<{
          id: string;
          worker_id: string;
          doc_type: string;
          label: string;
          file_path: string | null;
          expires_at: string | null;
          uploaded_by: string;
          created_at: string;
        }>;
        Relationships: [];
      };
      obligations: {
        Row: {
          id: string;
          label: string;
          category: string;
          due_date: string;
          recurrence: string;
          remind_days_before: number;
          done_at: string | null;
          note: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          label: string;
          category: string;
          due_date: string;
          recurrence?: string;
          remind_days_before?: number;
          done_at?: string | null;
          note?: string;
          created_at?: string;
        };
        Update: Partial<{
          id: string;
          label: string;
          category: string;
          due_date: string;
          recurrence: string;
          remind_days_before: number;
          done_at: string | null;
          note: string;
          created_at: string;
        }>;
        Relationships: [];
      };
      cron_alert_sent: {
        Row: { alert_key: string; sent_at: string };
        Insert: { alert_key: string; sent_at?: string };
        Update: Partial<Database["public"]["Tables"]["cron_alert_sent"]["Row"]>;
        Relationships: [];
      };
      expenses: {
        Row: ExpenseTableRow;
        Insert: Omit<
          ExpenseTableRow,
          "id" | "created_at" | "receipt_path" | "prestataire_statement_id" | "recurring_charge_id"
        > & {
          id?: string;
          created_at?: string;
          receipt_path?: string | null;
          recurring_charge_id?: string | null;
          prestataire_statement_id?: string | null;
        };
        Update: Partial<ExpenseTableRow>;
        Relationships: [];
      };
      clients: {
        Row: SalonClientTableRow;
        Insert: Omit<SalonClientTableRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<SalonClientTableRow>;
        Relationships: [];
      };
      reservations: {
        Row: SalonReservationTableRow;
        Insert: Omit<
          SalonReservationTableRow,
          "id" | "created_at" | "confirmation_email_sent_at" | "reminder_email_sent_at" | "cancellation_email_sent_at"
        > & {
          id?: string;
          confirmation_email_sent_at?: string | null;
          reminder_email_sent_at?: string | null;
          cancellation_email_sent_at?: string | null;
          created_at?: string;
        };
        Update: Partial<SalonReservationTableRow>;
        Relationships: [];
      };
      unavailabilities: {
        Row: UnavailabilityTableRow;
        Insert: Omit<UnavailabilityTableRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<UnavailabilityTableRow>;
        Relationships: [];
      };
      notifications: {
        Row: NotificationTableRow;
        Insert: Omit<NotificationTableRow, "id" | "at" | "read" | "recipient_worker_id"> & {
          id?: string;
          at?: string;
          read?: boolean;
          recipient_worker_id?: string | null;
        };
        Update: Partial<NotificationTableRow>;
        Relationships: [];
      };
      workshops: {
        Row: WorkshopTableRow;
        Insert: Omit<WorkshopTableRow, "id" | "created_at" | "updated_at" | "published_at" | "admin_note"> & {
          id?: string;
          status?: string;
          admin_note?: string | null;
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["workshops"]["Insert"]>;
        Relationships: [];
      };
      workshop_registrations: {
        Row: WorkshopRegistrationTableRow;
        Insert: Omit<WorkshopRegistrationTableRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["workshop_registrations"]["Insert"]>;
        Relationships: [];
      };
      products: {
        Row: ProductTableRow;
        Insert: {
          id?: string;
          name: string;
          slug: string;
          tagline?: string | null;
          description?: string;
          universe: ProductUniverse;
          price_cents?: number | null;
          image_url?: string | null;
          featured?: boolean;
          published?: boolean;
          sort_order?: number;
          stock_on_hand?: number;
          stock_reserved?: number;
          stock_alert_threshold?: number;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["products"]["Insert"]>;
        Relationships: [];
      };
      shop_orders: {
        Row: ShopOrderTableRow;
        Insert: Omit<
          ShopOrderTableRow,
          | "id"
          | "created_at"
          | "updated_at"
          | "paid_at"
          | "stripe_checkout_session_id"
          | "stripe_payment_intent_id"
          | "admin_note"
          | "shipping_note"
          | "stock_issue"
          | "cgv_version"
          | "cgv_accepted_at"
          | "confirmation_email_sent_at"
          | "pickup_ready_email_sent_at"
          | "shipped_email_sent_at"
          | "refunded_at"
        > & {
          id?: string;
          tracking_token?: string;
          stock_issue?: boolean;
          cgv_version?: string | null;
          cgv_accepted_at?: string | null;
          confirmation_email_sent_at?: string | null;
          pickup_ready_email_sent_at?: string | null;
          shipped_email_sent_at?: string | null;
          refunded_at?: string | null;
          created_at?: string;
          updated_at?: string;
          paid_at?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          admin_note?: string | null;
          shipping_note?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["shop_orders"]["Insert"]>;
        Relationships: [];
      };
      shop_order_lines: {
        Row: ShopOrderLineTableRow;
        Insert: Omit<ShopOrderLineTableRow, "id"> & { id?: string };
        Update: Partial<Database["public"]["Tables"]["shop_order_lines"]["Insert"]>;
        Relationships: [];
      };
      shop_settings: {
        Row: { key: string; value: unknown; updated_at: string };
        Insert: { key: string; value: unknown; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["shop_settings"]["Insert"]>;
        Relationships: [];
      };
      stock_movements: {
        Row: {
          id: string;
          product_id: string;
          delta: number;
          reason: string;
          order_id: string | null;
          note: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["stock_movements"]["Row"], "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["stock_movements"]["Insert"]>;
        Relationships: [];
      };
      profiles: {
        Row: ProfileRow;
        Insert: {
          id: string;
          role: AppRole;
          worker_id?: string | null;
          username: string;
          display_name: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_my_profile: {
        Args: Record<string, never>;
        Returns: { role: AppRole; worker_id: string | null }[];
      };
      is_prestataire: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      register_for_workshop: {
        Args: { p_workshop_id: string; p_full_name: string; p_email: string; p_phone?: string | null };
        Returns: Record<string, unknown>;
      };
      start_paid_workshop_registration: {
        Args: { p_workshop_id: string; p_full_name: string; p_email: string; p_phone?: string | null };
        Returns: Record<string, unknown>;
      };
      confirm_workshop_registration_payment: {
        Args: {
          p_registration_id: string;
          p_stripe_session_id?: string | null;
          p_stripe_payment_intent_id?: string | null;
          p_amount_cents?: number | null;
        };
        Returns: Record<string, unknown>;
      };
      cancel_workshop_registration_pending: {
        Args: { p_registration_id: string };
        Returns: void;
      };
      promote_workshop_waitlist: {
        Args: { p_workshop_id: string };
        Returns: string | null;
      };
      renumber_workshop_waitlist: {
        Args: { p_workshop_id: string };
        Returns: void;
      };
      list_workshop_reminder_registration_ids: {
        Args: Record<string, never>;
        Returns: string[];
      };
      admin_list_workshops: {
        Args: Record<string, never>;
        Returns: WorkshopTableRow[];
      };
      admin_review_workshop: {
        Args: { p_workshop_id: string; p_action: string; p_note: string | null };
        Returns: WorkshopTableRow;
      };
      generate_shop_order_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      complete_shop_order_payment: {
        Args: {
          p_order_id: string;
          p_stripe_session_id?: string | null;
          p_stripe_payment_intent_id?: string | null;
        };
        Returns: ShopOrderTableRow;
      };
      get_shop_order_by_tracking_token: {
        Args: { p_token: string };
        Returns: Record<string, unknown> | null;
      };
      reserve_stock_for_order: {
        Args: { p_order_id: string; p_minutes?: number | null };
        Returns: void;
      };
      commit_reserved_stock_for_order: {
        Args: { p_order_id: string };
        Returns: void;
      };
      release_stock_reservation_for_order: {
        Args: { p_order_id: string; p_note?: string | null };
        Returns: void;
      };
      release_expired_stock_reservations: {
        Args: Record<string, never>;
        Returns: number;
      };
      adjust_product_stock: {
        Args: { p_product_id: string; p_delta: number; p_reason: string; p_note?: string | null };
        Returns: void;
      };
      has_boutique_skill: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      employee_list_shop_orders: {
        Args: Record<string, never>;
        Returns: ShopOrderTableRow[];
      };
      employee_transition_shop_order: {
        Args: {
          p_order_id: string;
          p_status: ShopOrderStatus;
          p_confirm_name?: string | null;
          p_shipping_note?: string | null;
        };
        Returns: ShopOrderTableRow;
      };
      employee_pickup_by_order_number: {
        Args: { p_order_number: string; p_confirm_name: string };
        Returns: ShopOrderTableRow;
      };
      set_product_stock: {
        Args: { p_product_id: string; p_target: number; p_note?: string | null };
        Returns: void;
      };
      restore_stock_for_paid_order: {
        Args: { p_order_id: string; p_note?: string | null };
        Returns: void;
      };
      create_salon_reservation: {
        Args: {
          p_client_name: string;
          p_client_phone: string;
          p_client_email: string;
          p_service_id: string;
          p_start_at: string;
          p_preference?: string | null;
          p_source?: string;
        };
        Returns: Record<string, unknown>;
      };
      assign_salon_reservation: {
        Args: { p_reservation_id: string; p_worker_id: string };
        Returns: Record<string, unknown>;
      };
      salon_pick_auto_worker: {
        Args: { p_service_id: string; p_start: string; p_end: string };
        Returns: string | null;
      };
      merge_clients: {
        Args: { p_source: string; p_into: string };
        Returns: void;
      };
      get_salon_reservation_by_management_token: {
        Args: { p_token: string };
        Returns: Record<string, unknown> | null;
      };
      cancel_salon_reservation_by_management_token: {
        Args: { p_token: string };
        Returns: Record<string, unknown>;
      };
      transition_salon_reservation: {
        Args: {
          p_id: string;
          p_status: string;
          p_note?: string | null;
          p_amount_cents?: number | null;
          p_payment_method?: string | null;
        };
        Returns: Record<string, unknown>;
      };
      pointer_recurring_charge: {
        Args: { p_charge_id: string; p_month: string };
        Returns: string;
      };
      build_prestataire_statement: {
        Args: { p_worker_id: string; p_period_month: string };
        Returns: string;
      };
      validate_prestataire_statement: {
        Args: { p_statement_id: string };
        Returns: undefined;
      };
      pay_prestataire_statement: {
        Args: { p_statement_id: string; p_payment_reference: string };
        Returns: undefined;
      };
      apply_reservation_ajustement: {
        Args: {
          p_reservation_id: string;
          p_amount_cents: number;
          p_payment_method: string;
          p_note?: string;
        };
        Returns: string;
      };
      complete_obligation: {
        Args: { p_obligation_id: string };
        Returns: string | null;
      };
      anonymize_client: {
        Args: { p_client_id: string };
        Returns: void;
      };
      list_salon_reminder_reservation_ids: {
        Args: Record<string, never>;
        Returns: string[];
      };
      check_rate_limit: {
        Args: { p_bucket: string; p_max_hits: number; p_window_seconds?: number };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
  };
};