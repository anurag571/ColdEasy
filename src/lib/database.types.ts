export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      admin_users: {
        Row: {
          access_expires_at: string | null;
          access_reason: string | null;
          created_at: string;
          deactivated_at: string | null;
          email: string | null;
          full_name: string;
          id: string;
          invited_at: string | null;
          is_active: boolean;
          last_sign_in_at: string | null;
          locales: string[];
          role: Database['public']['Enums']['admin_role'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          access_expires_at?: string | null;
          created_at?: string;
          full_name: string;
          id: string;
          is_active?: boolean;
          locales?: string[];
          role: Database['public']['Enums']['admin_role'];
          updated_at?: string;
        };
        Update: {
          access_expires_at?: string | null;
          created_at?: string;
          full_name?: string;
          id?: string;
          is_active?: boolean;
          locales?: string[];
          role?: Database['public']['Enums']['admin_role'];
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_role: string | null;
          after: Json | null;
          at: string;
          before: Json | null;
          id: number;
          reason: string | null;
          request_id: string | null;
          row_id: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_role?: string | null;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          id?: never;
          reason?: string | null;
          request_id?: string | null;
          row_id: string;
          table_name: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_role?: string | null;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          id?: never;
          reason?: string | null;
          request_id?: string | null;
          row_id?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      // hand-added, replace with gen types after db push
      alert_digests: {
        Row: {
          counts: Json;
          created_at: string;
          digest_date: string;
          sent_at: string | null;
          status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Insert: {
          counts?: Json;
          created_at?: string;
          digest_date: string;
          sent_at?: string | null;
          status?: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Update: {
          counts?: Json;
          created_at?: string;
          digest_date?: string;
          sent_at?: string | null;
          status?: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Relationships: [];
      };
      alert_recipients: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          is_active: boolean;
          label: string | null;
          route: 'sales' | 'partners' | 'escalation';
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          route: 'sales' | 'partners' | 'escalation';
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          route?: 'sales' | 'partners' | 'escalation';
          updated_at?: string;
        };
        Relationships: [];
      };
      lead_alerts: {
        Row: {
          attempts: number;
          channel: string;
          claimed_at: string | null;
          created_at: string;
          id: string;
          last_http_status: number | null;
          lead_id: string;
          provider_message_id: string | null;
          route: 'sales' | 'partners' | 'escalation';
          sent_at: string | null;
          status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Insert: {
          attempts?: number;
          channel?: string;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          last_http_status?: number | null;
          lead_id: string;
          provider_message_id?: string | null;
          route: 'sales' | 'partners' | 'escalation';
          sent_at?: string | null;
          status?: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Update: {
          attempts?: number;
          channel?: string;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          last_http_status?: number | null;
          lead_id?: string;
          provider_message_id?: string | null;
          route?: 'sales' | 'partners' | 'escalation';
          sent_at?: string | null;
          status?: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Relationships: [];
      };
      consents: {
        Row: {
          captured_at: string;
          contact_id: string;
          evidence: NonNullable<Json>;
          granted: boolean;
          id: string;
          notice_version: string;
          purpose: string;
          source_page: string | null;
        };
        ComputedFields: never;
        Insert: {
          captured_at?: string;
          contact_id: string;
          evidence?: NonNullable<Json>;
          granted: boolean;
          id?: string;
          notice_version: string;
          purpose: string;
          source_page?: string | null;
        };
        Update: {
          captured_at?: string;
          contact_id?: string;
          evidence?: NonNullable<Json>;
          granted?: boolean;
          id?: string;
          notice_version?: string;
          purpose?: string;
          source_page?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'consents_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
        ];
      };
      contacts: {
        Row: {
          created_at: string;
          email: string | null;
          gstin: string | null;
          id: string;
          erased_at: string | null;
          mobile_e164: string | null;
          name: string | null;
          persona: string | null;
          pincode: string | null;
          updated_at: string;
          zoho_contact_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          gstin?: string | null;
          id?: string;
          mobile_e164: string;
          name?: string | null;
          persona?: string | null;
          pincode?: string | null;
          updated_at?: string;
          zoho_contact_id?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          gstin?: string | null;
          id?: string;
          mobile_e164?: string;
          name?: string | null;
          persona?: string | null;
          pincode?: string | null;
          updated_at?: string;
          zoho_contact_id?: string | null;
        };
        Relationships: [];
      };
      faqs: {
        Row: {
          answer: string;
          claim_id: string | null;
          created_at: string;
          id: string;
          is_published: boolean;
          locale: string;
          product_id: string | null;
          question: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answer: string;
          claim_id?: string | null;
          created_at?: string;
          id?: string;
          is_published?: boolean;
          locale?: string;
          product_id?: string | null;
          question: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          answer?: string;
          claim_id?: string | null;
          created_at?: string;
          id?: string;
          is_published?: boolean;
          locale?: string;
          product_id?: string | null;
          question?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'faqs_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      leads: {
        Row: {
          answers: NonNullable<Json>;
          contact_id: string;
          created_at: string;
          district: string | null;
          id: string;
          last_contacted_at: string | null;
          lost_reason: string | null;
          message: string | null;
          next_follow_up_at: string | null;
          organisation: string | null;
          owner_id: string | null;
          product_id: string | null;
          quantity: number | null;
          ref_no: string;
          source_page: string | null;
          state: string | null;
          status: Database['public']['Enums']['lead_status'];
          type: Database['public']['Enums']['lead_type'];
          updated_at: string;
          utm: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          answers?: NonNullable<Json>;
          contact_id: string;
          created_at?: string;
          district?: string | null;
          id?: string;
          message?: string | null;
          organisation?: string | null;
          owner_id?: string | null;
          product_id?: string | null;
          quantity?: number | null;
          ref_no?: string;
          source_page?: string | null;
          state?: string | null;
          status?: Database['public']['Enums']['lead_status'];
          type: Database['public']['Enums']['lead_type'];
          updated_at?: string;
          utm?: NonNullable<Json>;
        };
        Update: {
          answers?: NonNullable<Json>;
          contact_id?: string;
          created_at?: string;
          district?: string | null;
          id?: string;
          message?: string | null;
          organisation?: string | null;
          owner_id?: string | null;
          product_id?: string | null;
          quantity?: number | null;
          ref_no?: string;
          source_page?: string | null;
          state?: string | null;
          status?: Database['public']['Enums']['lead_status'];
          type?: Database['public']['Enums']['lead_type'];
          updated_at?: string;
          utm?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'leads_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      order_items: {
        Row: {
          gst_rate_bps: number;
          hsn_code: string;
          id: string;
          line_total_paise: number;
          name: string;
          order_id: string;
          qty: number;
          sku: string;
          unit_price_paise: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          gst_rate_bps: number;
          hsn_code: string;
          id?: string;
          line_total_paise: number;
          name: string;
          order_id: string;
          qty: number;
          sku: string;
          unit_price_paise: number;
          variant_id: string;
        };
        Update: {
          gst_rate_bps?: number;
          hsn_code?: string;
          id?: string;
          line_total_paise?: number;
          name?: string;
          order_id?: string;
          qty?: number;
          sku?: string;
          unit_price_paise?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
        ];
      };
      order_events: {
        Row: {
          actor_id: string | null;
          body: string | null;
          created_at: string;
          from_status: Database['public']['Enums']['order_status'] | null;
          id: number;
          kind: string;
          order_id: string;
          to_status: Database['public']['Enums']['order_status'] | null;
          visible_to_customer: boolean;
        };
        Insert: {
          actor_id?: string | null;
          body?: string | null;
          created_at?: string;
          from_status?: Database['public']['Enums']['order_status'] | null;
          id?: number;
          kind: string;
          order_id: string;
          to_status?: Database['public']['Enums']['order_status'] | null;
          visible_to_customer?: boolean;
        };
        Update: {
          actor_id?: string | null;
          body?: string | null;
          created_at?: string;
          from_status?: Database['public']['Enums']['order_status'] | null;
          id?: number;
          kind?: string;
          order_id?: string;
          to_status?: Database['public']['Enums']['order_status'] | null;
          visible_to_customer?: boolean;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          accounting_status: string;
          channel: string;
          contact_id: string;
          courier: string | null;
          created_at: string;
          expires_at: string | null;
          gstin: string | null;
          id: string;
          order_no: string;
          paid_at: string | null;
          public_token: string;
          razorpay_order_id: string | null;
          ship_city: string;
          ship_landmark: string | null;
          ship_line1: string;
          ship_line2: string | null;
          ship_name: string;
          ship_pincode: string;
          ship_state: string;
          shipping_paise: number;
          status: Database['public']['Enums']['order_status'];
          subtotal_paise: number;
          total_paise: number;
          tracking_no: string | null;
          updated_at: string;
          utm: NonNullable<Json>;
          zoho_invoice_id: string | null;
          zoho_invoice_no: string | null;
          zoho_payment_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          accounting_status?: string;
          channel?: string;
          contact_id: string;
          courier?: string | null;
          created_at?: string;
          expires_at?: string | null;
          gstin?: string | null;
          id?: string;
          order_no?: string;
          paid_at?: string | null;
          public_token?: string;
          razorpay_order_id?: string | null;
          ship_city: string;
          ship_landmark?: string | null;
          ship_line1: string;
          ship_line2?: string | null;
          ship_name: string;
          ship_pincode: string;
          ship_state: string;
          shipping_paise?: number;
          status?: Database['public']['Enums']['order_status'];
          subtotal_paise: number;
          total_paise: number;
          tracking_no?: string | null;
          updated_at?: string;
          utm?: NonNullable<Json>;
          zoho_invoice_id?: string | null;
          zoho_invoice_no?: string | null;
          zoho_payment_id?: string | null;
        };
        Update: {
          accounting_status?: string;
          channel?: string;
          contact_id?: string;
          courier?: string | null;
          created_at?: string;
          expires_at?: string | null;
          gstin?: string | null;
          id?: string;
          order_no?: string;
          paid_at?: string | null;
          public_token?: string;
          razorpay_order_id?: string | null;
          ship_city?: string;
          ship_landmark?: string | null;
          ship_line1?: string;
          ship_line2?: string | null;
          ship_name?: string;
          ship_pincode?: string;
          ship_state?: string;
          shipping_paise?: number;
          status?: Database['public']['Enums']['order_status'];
          subtotal_paise?: number;
          total_paise?: number;
          tracking_no?: string | null;
          updated_at?: string;
          utm?: NonNullable<Json>;
          zoho_invoice_id?: string | null;
          zoho_invoice_no?: string | null;
          zoho_payment_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'orders_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
        ];
      };
      product_highlights: {
        Row: {
          claim_id: string | null;
          created_at: string;
          id: string;
          product_id: string;
          sort_order: number;
          text: string;
          updated_at: string;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          claim_id?: string | null;
          created_at?: string;
          id?: string;
          product_id: string;
          sort_order?: number;
          text: string;
          updated_at?: string;
          variant_id?: string | null;
        };
        Update: {
          claim_id?: string | null;
          created_at?: string;
          id?: string;
          product_id?: string;
          sort_order?: number;
          text?: string;
          updated_at?: string;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'product_highlights_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_highlights_variant_id_product_id_fkey';
            columns: ['variant_id', 'product_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id', 'product_id'];
          },
        ];
      };
      product_specs: {
        Row: {
          created_at: string;
          id: string;
          label: string;
          product_id: string;
          section: string;
          sort_order: number;
          updated_at: string;
          value: string;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          label: string;
          product_id: string;
          section: string;
          sort_order?: number;
          updated_at?: string;
          value: string;
          variant_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          label?: string;
          product_id?: string;
          section?: string;
          sort_order?: number;
          updated_at?: string;
          value?: string;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'product_specs_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_specs_variant_id_product_id_fkey';
            columns: ['variant_id', 'product_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id', 'product_id'];
          },
        ];
      };
      product_variants: {
        Row: {
          archived_at: string | null;
          created_at: string;
          emi_eligible: boolean;
          price_floor_paise: number | null;
          gst_rate_bps: number | null;
          height_mm: number | null;
          hsn_code: string | null;
          id: string;
          is_default: boolean;
          length_mm: number | null;
          low_stock_at: number;
          mrp_paise: number | null;
          price_paise: number | null;
          product_id: string;
          sku: string;
          sort_order: number;
          status: Database['public']['Enums']['stock_status'];
          stock_qty: number;
          updated_at: string;
          variant_key: string;
          variant_label: string | null;
          weight_g: number | null;
          width_mm: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emi_eligible?: boolean;
          gst_rate_bps?: number | null;
          height_mm?: number | null;
          hsn_code?: string | null;
          id?: string;
          is_default?: boolean;
          length_mm?: number | null;
          low_stock_at?: number;
          mrp_paise?: number | null;
          price_paise?: number | null;
          product_id: string;
          sku: string;
          sort_order?: number;
          status?: Database['public']['Enums']['stock_status'];
          stock_qty?: number;
          updated_at?: string;
          variant_key?: string;
          variant_label?: string | null;
          weight_g?: number | null;
          width_mm?: number | null;
        };
        Update: {
          created_at?: string;
          emi_eligible?: boolean;
          gst_rate_bps?: number | null;
          height_mm?: number | null;
          hsn_code?: string | null;
          id?: string;
          is_default?: boolean;
          length_mm?: number | null;
          low_stock_at?: number;
          mrp_paise?: number | null;
          price_paise?: number | null;
          product_id?: string;
          sku?: string;
          sort_order?: number;
          status?: Database['public']['Enums']['stock_status'];
          stock_qty?: number;
          updated_at?: string;
          variant_key?: string;
          variant_label?: string | null;
          weight_g?: number | null;
          width_mm?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'product_variants_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      payments: {
        Row: {
          amount_paise: number;
          created_at: string;
          error_code: string | null;
          error_description: string | null;
          id: string;
          method: string | null;
          order_id: string;
          razorpay_order_id: string;
          razorpay_payment_id: string;
          refunded_paise: number;
          status: string;
          updated_at: string;
        };
        Insert: {
          amount_paise: number;
          created_at?: string;
          error_code?: string | null;
          error_description?: string | null;
          id?: string;
          method?: string | null;
          order_id: string;
          razorpay_order_id: string;
          razorpay_payment_id: string;
          refunded_paise?: number;
          status: string;
          updated_at?: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          error_code?: string | null;
          error_description?: string | null;
          id?: string;
          method?: string | null;
          order_id?: string;
          razorpay_order_id?: string;
          razorpay_payment_id?: string;
          refunded_paise?: number;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_refunds: {
        Row: {
          amount_paise: number;
          created_at: string;
          payment_id: string;
          razorpay_refund_id: string;
        };
        Insert: {
          amount_paise: number;
          created_at?: string;
          payment_id: string;
          razorpay_refund_id: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          payment_id?: string;
          razorpay_refund_id?: string;
        };
        Relationships: [];
      };
      webhook_events: {
        Row: {
          error: string | null;
          event: string;
          id: string;
          outcome: string | null;
          payload: Json;
          processed_at: string | null;
          received_at: string;
        };
        Insert: {
          error?: string | null;
          event: string;
          id: string;
          outcome?: string | null;
          payload: Json;
          processed_at?: string | null;
          received_at?: string;
        };
        Update: {
          error?: string | null;
          event?: string;
          id?: string;
          outcome?: string | null;
          payload?: Json;
          processed_at?: string | null;
          received_at?: string;
        };
        Relationships: [];
      };
      shop_settings: {
        Row: {
          checkout_enabled: boolean;
          data_request_days: number;
          free_shipping_above_paise: number;
          id: number;
          lead_response_hours: number;
          low_stock_default: number;
          max_qty_per_line: number;
          pack_sla_hours: number;
          payment_window_minutes: number;
          shipping_flat_paise: number;
          updated_at: string;
        };
        Insert: {
          checkout_enabled?: boolean;
          free_shipping_above_paise?: number;
          id?: number;
          lead_response_hours?: number;
          low_stock_default?: number;
          max_qty_per_line?: number;
          pack_sla_hours?: number;
          payment_window_minutes?: number;
          shipping_flat_paise?: number;
          updated_at?: string;
        };
        Update: {
          checkout_enabled?: boolean;
          data_request_days?: number;
          free_shipping_above_paise?: number;
          id?: number;
          lead_response_hours?: number;
          low_stock_default?: number;
          max_qty_per_line?: number;
          pack_sla_hours?: number;
          payment_window_minutes?: number;
          shipping_flat_paise?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      stock_movements: {
        Row: {
          actor_id: string | null;
          created_at: string;
          delta: number;
          id: number;
          note: string | null;
          order_id: string | null;
          reason: string;
          variant_id: string;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          delta: number;
          id?: number;
          note?: string | null;
          order_id?: string | null;
          reason: string;
          variant_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          delta?: number;
          id?: number;
          note?: string | null;
          order_id?: string | null;
          reason?: string;
          variant_id?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          archived_at: string | null;
          best_for: string[];
          created_at: string;
          id: string;
          is_published: boolean;
          name: string;
          not_for: string[];
          range_group: string;
          seo_description: string | null;
          seo_title: string | null;
          short_description: string | null;
          slug: string;
          sort_order: number;
          spec_sheet_path: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          best_for?: string[];
          created_at?: string;
          id?: string;
          is_published?: boolean;
          name: string;
          not_for?: string[];
          range_group: string;
          short_description?: string | null;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          best_for?: string[];
          created_at?: string;
          id?: string;
          is_published?: boolean;
          name?: string;
          not_for?: string[];
          range_group?: string;
          seo_description?: string | null;
          seo_title?: string | null;
          short_description?: string | null;
          slug?: string;
          sort_order?: number;
          spec_sheet_path?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      data_requests: {
        Row: {
          contact_id: string;
          due_at: string;
          id: string;
          identity_verified_at: string | null;
          outcome_note: string | null;
          ref_no: string;
          status: Database['public']['Enums']['data_request_status'];
          type: Database['public']['Enums']['data_request_type'];
        };
        Insert: { contact_id: string; due_at: string; id?: string; type: Database['public']['Enums']['data_request_type'] };
        Update: { identity_verified_at?: string | null; outcome_note?: string | null; status?: Database['public']['Enums']['data_request_status'] };
        Relationships: [];
      };
      lead_notes: {
        Row: { actor_id: string; body: string; created_at: string; id: string; kind: string; lead_id: string };
        Insert: { actor_id: string; body: string; kind: string; lead_id: string };
        Update: { body?: string };
        Relationships: [];
      };
      export_log: {
        Row: { at: string; export_kind: string; id: number; row_count: number };
        Insert: { export_kind: string; row_count: number };
        Update: { export_kind?: string };
        Relationships: [];
      };
      site_rebuilds: {
        Row: { id: number; reason: string | null; requested_at: string; status: string; triggered_at: string | null };
        Insert: { reason?: string | null; requested_by?: string | null };
        Update: { status?: string; triggered_at?: string | null };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      attach_razorpay_order: { Args: { p_order: string; p_razorpay_order_id: string }; Returns: undefined };
      cancel_checkout_order: { Args: { p_order: string; p_reason: string }; Returns: undefined };
      create_checkout_order: { Args: { p: Json }; Returns: Json };
      expire_unpaid_orders: { Args: Record<PropertyKey, never>; Returns: number };
      find_order_token: { Args: { p_mobile_e164: string; p_order_no: string }; Returns: string };
      mark_order_paid: { Args: { p_payment: Json; p_razorpay_order_id: string }; Returns: Json };
      mark_order_refunded: { Args: { p_razorpay_payment_id: string; p_refund: Json }; Returns: Json };
      mark_order_verifying: { Args: { p_razorpay_order_id: string; p_token: string }; Returns: boolean };
      mark_payment_failed: { Args: { p_payment: Json; p_razorpay_order_id: string }; Returns: Json };
      order_public_view: { Args: { p_token: string }; Returns: Json };
      orders_needing_recheck: {
        Args: Record<PropertyKey, never>;
        Returns: { order_id: string; razorpay_order_id: string; status: Database['public']['Enums']['order_status'] }[];
      };
      admin_adjust_stock: {
        Args: { p_delta: number; p_note?: string; p_reason: string; p_sku: string };
        Returns: boolean;
      };
      admin_inventory: {
        Args: Record<PropertyKey, never>;
        Returns: {
          last_actor: string | null;
          last_at: string | null;
          last_reason: string | null;
          ledger_sum: number;
          low_stock_at: number;
          product_name: string;
          sku: string;
          status: Database['public']['Enums']['stock_status'];
          stock_qty: number;
          variant_label: string | null;
        }[];
      };
      admin_set_low_stock: {
        Args: { p_level: number; p_sku: string };
        Returns: undefined;
      };
      admin_stock_history: {
        Args: { p_limit?: number; p_offset?: number; p_sku: string };
        Returns: {
          actor_name: string | null;
          created_at: string;
          delta: number;
          id: number;
          note: string | null;
          order_no: string | null;
          reason: string;
        }[];
      };
      admin_assign_lead: { Args: { p_lead_id: string; p_owner_id: string }; Returns: undefined };
      admin_audit_search: {
        Args: { p_actor?: string; p_from?: string; p_limit?: number; p_offset?: number; p_row_id?: string; p_table?: string; p_to?: string };
        Returns: {
          action: string;
          actor_name: string | null;
          actor_role: string | null;
          after: Json | null;
          at: string;
          before: Json | null;
          changed_columns: string[];
          row_id: string;
          table_name: string;
        }[];
      };
      admin_erase_contact: { Args: { p_contact_id: string; p_request_id: string }; Returns: undefined };
      admin_export_contact_data: { Args: { p_contact_id: string }; Returns: Json };
      admin_export_contacts: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_export_leads: { Args: { p_from?: string; p_to?: string; p_type?: string }; Returns: Json };
      admin_set_follow_up: { Args: { p_at: string; p_lead_id: string }; Returns: undefined };
      admin_save_product_specs: { Args: { p_product_id: string; p_specs: Json }; Returns: undefined };
      admin_record_team_audit: {
        Args: { p_actor: string; p_action: string; p_row_id: string; p_reason: string };
        Returns: undefined;
      };
      admin_team_update: { Args: { p_actor: string; p_id: string; p_patch: Json }; Returns: undefined };
      admin_set_lead_status: { Args: { p_lead_id: string; p_lost_reason?: string; p_status: string }; Returns: undefined };
      admin_todo_counts: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_update_shop_settings: {
        Args: { p: Json };
        Returns: undefined;
      };
      alert_environment: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      claim_lead_alerts: {
        Args: { p_lead_ref?: string; p_limit: number };
        Returns: {
          alert_id: string;
          created_at: string;
          product_name: string | null;
          quantity: number | null;
          ref_no: string;
          route: 'sales' | 'partners' | 'escalation';
          state: string | null;
          type:
            | 'signup'
            | 'product_enquiry'
            | 'bulk'
            | 'distributor'
            | 'partner'
            | 'affiliate'
            | 'contact'
            | 'notify_me'
            | 'privacy';
        }[];
      };
      finish_lead_alert: {
        Args: {
          p_alert_id: string;
          p_http_status?: number | null;
          p_provider_id?: string | null;
          p_status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
        };
        Returns: undefined;
      };
      lead_digest_data: {
        Args: { p_since: string };
        Returns: Json;
      };
      rate_limit_hit: {
        Args: { p_bucket: string; p_max: number; p_window_seconds: number };
        Returns: boolean;
      };
      submit_lead: {
        Args: { p: Json };
        Returns: {
          already_signed_up: boolean;
          lead_ref: string;
        }[];
      };
    };
    Enums: {
      admin_role: 'owner' | 'operations' | 'marketing' | 'support' | 'reviewer' | 'developer';
      data_request_status: 'open' | 'verifying_identity' | 'in_progress' | 'done' | 'rejected';
      data_request_type: 'access' | 'correction' | 'erasure' | 'withdraw_consent' | 'grievance' | 'other';
      alert_route: 'sales' | 'partners' | 'escalation';
      alert_status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
      lead_status: 'new' | 'contacted' | 'qualified' | 'won' | 'lost' | 'spam';
      lead_type:
        | 'signup'
        | 'product_enquiry'
        | 'bulk'
        | 'distributor'
        | 'partner'
        | 'affiliate'
        | 'contact'
        | 'notify_me'
        | 'privacy';
      order_status:
        | 'pending_payment'
        | 'verifying'
        | 'payment_failed'
        | 'paid'
        | 'packed'
        | 'dispatched'
        | 'delivered'
        | 'cancelled'
        | 'refunded'
        | 'expired';
      stock_status: 'in_stock' | 'low_stock' | 'sold_out' | 'coming_soon' | 'enquire_only';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      admin_role: ['owner', 'operations', 'marketing', 'support', 'reviewer', 'developer'],
      alert_route: ['sales', 'partners', 'escalation'],
      alert_status: ['pending', 'sending', 'sent', 'failed', 'skipped', 'throttled'],
      lead_status: ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'],
      lead_type: [
        'signup',
        'product_enquiry',
        'bulk',
        'distributor',
        'partner',
        'affiliate',
        'contact',
        'notify_me',
        'privacy',
      ],
      order_status: [
        'pending_payment',
        'verifying',
        'payment_failed',
        'paid',
        'packed',
        'dispatched',
        'delivered',
        'cancelled',
        'refunded',
        'expired',
      ],
      stock_status: ['in_stock', 'low_stock', 'sold_out', 'coming_soon', 'enquire_only'],
    },
  },
} as const;
