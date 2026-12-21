export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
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
          access_reason?: string | null;
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          full_name: string;
          id: string;
          invited_at?: string | null;
          is_active?: boolean;
          last_sign_in_at?: string | null;
          locales?: string[];
          role: Database['public']['Enums']['admin_role'];
          updated_at?: string;
        };
        Update: {
          access_expires_at?: string | null;
          access_reason?: string | null;
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          full_name?: string;
          id?: string;
          invited_at?: string | null;
          is_active?: boolean;
          last_sign_in_at?: string | null;
          locales?: string[];
          role?: Database['public']['Enums']['admin_role'];
          updated_at?: string;
        };
        Relationships: [];
      };
      alert_digests: {
        Row: {
          counts: NonNullable<Json>;
          created_at: string;
          digest_date: string;
          sent_at: string | null;
          status: Database['public']['Enums']['alert_status'];
        };
        ComputedFields: never;
        Insert: {
          counts?: NonNullable<Json>;
          created_at?: string;
          digest_date: string;
          sent_at?: string | null;
          status?: Database['public']['Enums']['alert_status'];
        };
        Update: {
          counts?: NonNullable<Json>;
          created_at?: string;
          digest_date?: string;
          sent_at?: string | null;
          status?: Database['public']['Enums']['alert_status'];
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
          route: Database['public']['Enums']['alert_route'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          route: Database['public']['Enums']['alert_route'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          route?: Database['public']['Enums']['alert_route'];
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
      cancel_reasons: {
        Row: {
          id: number;
          is_active: boolean;
          label: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          id?: number;
          is_active?: boolean;
          label: string;
          sort_order?: number;
        };
        Update: {
          id?: number;
          is_active?: boolean;
          label?: string;
          sort_order?: number;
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
          erased_at: string | null;
          gstin: string | null;
          id: string;
          mobile_e164: string | null;
          name: string | null;
          persona: string | null;
          pincode: string | null;
          segment: Database['public']['Enums']['customer_segment'] | null;
          segment_set_at: string | null;
          segment_set_by: string | null;
          updated_at: string;
          zoho_contact_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          erased_at?: string | null;
          gstin?: string | null;
          id?: string;
          mobile_e164?: string | null;
          name?: string | null;
          persona?: string | null;
          pincode?: string | null;
          segment?: Database['public']['Enums']['customer_segment'] | null;
          segment_set_at?: string | null;
          segment_set_by?: string | null;
          updated_at?: string;
          zoho_contact_id?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          erased_at?: string | null;
          gstin?: string | null;
          id?: string;
          mobile_e164?: string | null;
          name?: string | null;
          persona?: string | null;
          pincode?: string | null;
          segment?: Database['public']['Enums']['customer_segment'] | null;
          segment_set_at?: string | null;
          segment_set_by?: string | null;
          updated_at?: string;
          zoho_contact_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'contacts_segment_set_by_fkey';
            columns: ['segment_set_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
        ];
      };
      coupon_products: {
        Row: {
          coupon_id: string;
          product_id: string;
        };
        ComputedFields: never;
        Insert: {
          coupon_id: string;
          product_id: string;
        };
        Update: {
          coupon_id?: string;
          product_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coupon_products_coupon_id_fkey';
            columns: ['coupon_id'];
            isOneToOne: false;
            referencedRelation: 'coupons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coupon_products_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      coupon_redemptions: {
        Row: {
          contact_id: string | null;
          coupon_id: string;
          created_at: string;
          discount_paise: number;
          id: string;
          mobile_e164: string;
          order_id: string;
          status: Database['public']['Enums']['redemption_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id?: string | null;
          coupon_id: string;
          created_at?: string;
          discount_paise: number;
          id?: string;
          mobile_e164: string;
          order_id: string;
          status?: Database['public']['Enums']['redemption_status'];
          updated_at?: string;
        };
        Update: {
          contact_id?: string | null;
          coupon_id?: string;
          created_at?: string;
          discount_paise?: number;
          id?: string;
          mobile_e164?: string;
          order_id?: string;
          status?: Database['public']['Enums']['redemption_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coupon_redemptions_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coupon_redemptions_coupon_id_fkey';
            columns: ['coupon_id'];
            isOneToOne: false;
            referencedRelation: 'coupons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coupon_redemptions_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: true;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
        ];
      };
      coupons: {
        Row: {
          applies_to: string;
          campaign: string;
          code: string;
          created_at: string;
          created_by: string | null;
          ends_at: string;
          first_order_only: boolean;
          flat_paise: number | null;
          id: string;
          kind: Database['public']['Enums']['coupon_kind'];
          max_discount_paise: number | null;
          max_per_mobile: number;
          max_redemptions: number;
          min_order_paise: number;
          notes: string | null;
          percent_bps: number | null;
          starts_at: string;
          status: Database['public']['Enums']['coupon_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          applies_to?: string;
          campaign: string;
          code: string;
          created_at?: string;
          created_by?: string | null;
          ends_at: string;
          first_order_only?: boolean;
          flat_paise?: number | null;
          id?: string;
          kind: Database['public']['Enums']['coupon_kind'];
          max_discount_paise?: number | null;
          max_per_mobile?: number;
          max_redemptions: number;
          min_order_paise?: number;
          notes?: string | null;
          percent_bps?: number | null;
          starts_at: string;
          status?: Database['public']['Enums']['coupon_status'];
          updated_at?: string;
        };
        Update: {
          applies_to?: string;
          campaign?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          ends_at?: string;
          first_order_only?: boolean;
          flat_paise?: number | null;
          id?: string;
          kind?: Database['public']['Enums']['coupon_kind'];
          max_discount_paise?: number | null;
          max_per_mobile?: number;
          max_redemptions?: number;
          min_order_paise?: number;
          notes?: string | null;
          percent_bps?: number | null;
          starts_at?: string;
          status?: Database['public']['Enums']['coupon_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coupons_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
        ];
      };
      data_requests: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          contact_id: string;
          created_at: string;
          due_at: string;
          id: string;
          identity_verified_at: string | null;
          lead_id: string;
          outcome_note: string | null;
          received_at: string;
          ref_no: string;
          status: Database['public']['Enums']['data_request_status'];
          type: Database['public']['Enums']['data_request_type'];
          updated_at: string;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          contact_id: string;
          created_at?: string;
          due_at: string;
          id?: string;
          identity_verified_at?: string | null;
          lead_id: string;
          outcome_note?: string | null;
          received_at?: string;
          ref_no?: string;
          status?: Database['public']['Enums']['data_request_status'];
          type: Database['public']['Enums']['data_request_type'];
          updated_at?: string;
          verified_by?: string | null;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          contact_id?: string;
          created_at?: string;
          due_at?: string;
          id?: string;
          identity_verified_at?: string | null;
          lead_id?: string;
          outcome_note?: string | null;
          received_at?: string;
          ref_no?: string;
          status?: Database['public']['Enums']['data_request_status'];
          type?: Database['public']['Enums']['data_request_type'];
          updated_at?: string;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'data_requests_closed_by_fkey';
            columns: ['closed_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'data_requests_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'data_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: true;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'data_requests_verified_by_fkey';
            columns: ['verified_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
        ];
      };
      dealer_documents: {
        Row: {
          created_at: string;
          expires_on: string | null;
          id: string;
          kind: string;
          organisation_id: string;
          storage_path: string;
          uploaded_by: string | null;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_on?: string | null;
          id?: string;
          kind: string;
          organisation_id: string;
          storage_path: string;
          uploaded_by?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          created_at?: string;
          expires_on?: string | null;
          id?: string;
          kind?: string;
          organisation_id?: string;
          storage_path?: string;
          uploaded_by?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'dealer_documents_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_documents_uploaded_by_fkey';
            columns: ['uploaded_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_documents_verified_by_fkey';
            columns: ['verified_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
        ];
      };
      dealer_notes: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: string;
          organisation_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind: string;
          organisation_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          organisation_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dealer_notes_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_notes_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
        ];
      };
      dealer_price_tiers: {
        Row: {
          created_at: string;
          discount_bps: number;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          discount_bps: number;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          discount_bps?: number;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      dealer_profiles: {
        Row: {
          account_manager_id: string | null;
          agreement_end: string | null;
          agreement_start: string | null;
          created_at: string;
          credit_days: number;
          is_exclusive: boolean;
          next_follow_up_on: string | null;
          onboarded_on: string | null;
          organisation_id: string;
          price_tier_id: string | null;
          security_deposit_paise: number;
          source_lead_id: string | null;
          status: Database['public']['Enums']['dealer_status'];
          terminated_on: string | null;
          termination_reason: string | null;
          territory_districts: string[];
          territory_state_codes: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_manager_id?: string | null;
          agreement_end?: string | null;
          agreement_start?: string | null;
          created_at?: string;
          credit_days?: number;
          is_exclusive?: boolean;
          next_follow_up_on?: string | null;
          onboarded_on?: string | null;
          organisation_id: string;
          price_tier_id?: string | null;
          security_deposit_paise?: number;
          source_lead_id?: string | null;
          status?: Database['public']['Enums']['dealer_status'];
          terminated_on?: string | null;
          termination_reason?: string | null;
          territory_districts?: string[];
          territory_state_codes: string[];
          updated_at?: string;
        };
        Update: {
          account_manager_id?: string | null;
          agreement_end?: string | null;
          agreement_start?: string | null;
          created_at?: string;
          credit_days?: number;
          is_exclusive?: boolean;
          next_follow_up_on?: string | null;
          onboarded_on?: string | null;
          organisation_id?: string;
          price_tier_id?: string | null;
          security_deposit_paise?: number;
          source_lead_id?: string | null;
          status?: Database['public']['Enums']['dealer_status'];
          terminated_on?: string | null;
          termination_reason?: string | null;
          territory_districts?: string[];
          territory_state_codes?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dealer_profiles_account_manager_id_fkey';
            columns: ['account_manager_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_profiles_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: true;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_profiles_price_tier_id_fkey';
            columns: ['price_tier_id'];
            isOneToOne: false;
            referencedRelation: 'dealer_price_tiers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_profiles_source_lead_id_fkey';
            columns: ['source_lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
        ];
      };
      dealer_tier_prices: {
        Row: {
          price_paise: number;
          tier_id: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          price_paise: number;
          tier_id: string;
          variant_id: string;
        };
        Update: {
          price_paise?: number;
          tier_id?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dealer_tier_prices_tier_id_fkey';
            columns: ['tier_id'];
            isOneToOne: false;
            referencedRelation: 'dealer_price_tiers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_tier_prices_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
        ];
      };
      export_log: {
        Row: {
          actor_id: string | null;
          actor_role: string | null;
          at: string;
          export_kind: string;
          filters: NonNullable<Json>;
          id: number;
          row_count: number;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          actor_role?: string | null;
          at?: string;
          export_kind: string;
          filters?: NonNullable<Json>;
          id?: never;
          row_count: number;
        };
        Update: {
          actor_id?: string | null;
          actor_role?: string | null;
          at?: string;
          export_kind?: string;
          filters?: NonNullable<Json>;
          id?: never;
          row_count?: number;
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
          route: Database['public']['Enums']['alert_route'];
          sent_at: string | null;
          status: Database['public']['Enums']['alert_status'];
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          channel?: string;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          last_http_status?: number | null;
          lead_id: string;
          provider_message_id?: string | null;
          route: Database['public']['Enums']['alert_route'];
          sent_at?: string | null;
          status?: Database['public']['Enums']['alert_status'];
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
          route?: Database['public']['Enums']['alert_route'];
          sent_at?: string | null;
          status?: Database['public']['Enums']['alert_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'lead_alerts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_notes: {
        Row: {
          actor_id: string;
          body: string;
          created_at: string;
          id: number;
          kind: string;
          lead_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id: string;
          body: string;
          created_at?: string;
          id?: never;
          kind: string;
          lead_id: string;
        };
        Update: {
          actor_id?: string;
          body?: string;
          created_at?: string;
          id?: never;
          kind?: string;
          lead_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_notes_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_notes_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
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
          organisation_id: string | null;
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
          last_contacted_at?: string | null;
          lost_reason?: string | null;
          message?: string | null;
          next_follow_up_at?: string | null;
          organisation?: string | null;
          organisation_id?: string | null;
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
          last_contacted_at?: string | null;
          lost_reason?: string | null;
          message?: string | null;
          next_follow_up_at?: string | null;
          organisation?: string | null;
          organisation_id?: string | null;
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
            foreignKeyName: 'leads_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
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
        ComputedFields: never;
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
        Relationships: [
          {
            foreignKeyName: 'order_events_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_events_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
        ];
      };
      order_items: {
        Row: {
          discount_paise: number;
          gst_rate_bps: number;
          hsn_code: string;
          id: string;
          kind: string;
          line_total_paise: number;
          name: string;
          order_id: string;
          qty: number;
          sku: string;
          tax_paise: number;
          unit_price_paise: number;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          discount_paise?: number;
          gst_rate_bps: number;
          hsn_code: string;
          id?: string;
          kind?: string;
          line_total_paise: number;
          name: string;
          order_id: string;
          qty: number;
          sku: string;
          tax_paise?: number;
          unit_price_paise: number;
          variant_id?: string | null;
        };
        Update: {
          discount_paise?: number;
          gst_rate_bps?: number;
          hsn_code?: string;
          id?: string;
          kind?: string;
          line_total_paise?: number;
          name?: string;
          order_id?: string;
          qty?: number;
          sku?: string;
          tax_paise?: number;
          unit_price_paise?: number;
          variant_id?: string | null;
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
      orders: {
        Row: {
          accounting_status: string;
          amount_paid_paise: number;
          cancel_note: string | null;
          cancel_reason_id: number | null;
          cancelled_at: string | null;
          channel: string;
          contact_id: string;
          coupon_code: string | null;
          coupon_id: string | null;
          courier: string | null;
          created_at: string;
          created_by: string | null;
          delivered_at: string | null;
          discount_paise: number;
          dispatch_after: string;
          dispatched_at: string | null;
          eway_bill_no: string | null;
          expires_at: string | null;
          gstin: string | null;
          id: string;
          order_no: string;
          organisation_id: string | null;
          packed_at: string | null;
          paid_at: string | null;
          public_token: string;
          quote_id: string | null;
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
          amount_paid_paise?: number;
          cancel_note?: string | null;
          cancel_reason_id?: number | null;
          cancelled_at?: string | null;
          channel?: string;
          contact_id: string;
          coupon_code?: string | null;
          coupon_id?: string | null;
          courier?: string | null;
          created_at?: string;
          created_by?: string | null;
          delivered_at?: string | null;
          discount_paise?: number;
          dispatch_after?: string;
          dispatched_at?: string | null;
          eway_bill_no?: string | null;
          expires_at?: string | null;
          gstin?: string | null;
          id?: string;
          order_no?: string;
          organisation_id?: string | null;
          packed_at?: string | null;
          paid_at?: string | null;
          public_token?: string;
          quote_id?: string | null;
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
          amount_paid_paise?: number;
          cancel_note?: string | null;
          cancel_reason_id?: number | null;
          cancelled_at?: string | null;
          channel?: string;
          contact_id?: string;
          coupon_code?: string | null;
          coupon_id?: string | null;
          courier?: string | null;
          created_at?: string;
          created_by?: string | null;
          delivered_at?: string | null;
          discount_paise?: number;
          dispatch_after?: string;
          dispatched_at?: string | null;
          eway_bill_no?: string | null;
          expires_at?: string | null;
          gstin?: string | null;
          id?: string;
          order_no?: string;
          organisation_id?: string | null;
          packed_at?: string | null;
          paid_at?: string | null;
          public_token?: string;
          quote_id?: string | null;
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
            foreignKeyName: 'orders_cancel_reason_id_fkey';
            columns: ['cancel_reason_id'];
            isOneToOne: false;
            referencedRelation: 'cancel_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_coupon_id_fkey';
            columns: ['coupon_id'];
            isOneToOne: false;
            referencedRelation: 'coupons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_organisation_fk';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_quote_fk';
            columns: ['quote_id'];
            isOneToOne: false;
            referencedRelation: 'quotes';
            referencedColumns: ['id'];
          },
        ];
      };
      organisation_contacts: {
        Row: {
          contact_id: string;
          designation: string | null;
          is_primary: boolean;
          organisation_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          designation?: string | null;
          is_primary?: boolean;
          organisation_id: string;
        };
        Update: {
          contact_id?: string;
          designation?: string | null;
          is_primary?: boolean;
          organisation_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organisation_contacts_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'organisation_contacts_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
        ];
      };
      organisation_sites: {
        Row: {
          city: string;
          contact_mobile_e164: string | null;
          contact_name: string | null;
          district: string | null;
          id: string;
          is_default: boolean;
          label: string;
          landmark: string | null;
          organisation_id: string;
          pincode: string;
          ship_line1: string;
          ship_line2: string | null;
          state: string;
          state_code: string;
        };
        ComputedFields: never;
        Insert: {
          city: string;
          contact_mobile_e164?: string | null;
          contact_name?: string | null;
          district?: string | null;
          id?: string;
          is_default?: boolean;
          label: string;
          landmark?: string | null;
          organisation_id: string;
          pincode: string;
          ship_line1: string;
          ship_line2?: string | null;
          state: string;
          state_code: string;
        };
        Update: {
          city?: string;
          contact_mobile_e164?: string | null;
          contact_name?: string | null;
          district?: string | null;
          id?: string;
          is_default?: boolean;
          label?: string;
          landmark?: string | null;
          organisation_id?: string;
          pincode?: string;
          ship_line1?: string;
          ship_line2?: string | null;
          state?: string;
          state_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organisation_sites_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
        ];
      };
      organisations: {
        Row: {
          billing_line1: string | null;
          billing_line2: string | null;
          city: string | null;
          created_at: string;
          gstin: string | null;
          id: string;
          is_archived: boolean;
          name: string;
          notes: string | null;
          owner_id: string | null;
          pan: string | null;
          pincode: string | null;
          segment: Database['public']['Enums']['customer_segment'] | null;
          segment_set_at: string | null;
          segment_set_by: string | null;
          state: string;
          state_code: string;
          type: Database['public']['Enums']['org_type'];
          updated_at: string;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          billing_line1?: string | null;
          billing_line2?: string | null;
          city?: string | null;
          created_at?: string;
          gstin?: string | null;
          id?: string;
          is_archived?: boolean;
          name: string;
          notes?: string | null;
          owner_id?: string | null;
          pan?: string | null;
          pincode?: string | null;
          segment?: Database['public']['Enums']['customer_segment'] | null;
          segment_set_at?: string | null;
          segment_set_by?: string | null;
          state: string;
          state_code: string;
          type: Database['public']['Enums']['org_type'];
          updated_at?: string;
          website?: string | null;
        };
        Update: {
          billing_line1?: string | null;
          billing_line2?: string | null;
          city?: string | null;
          created_at?: string;
          gstin?: string | null;
          id?: string;
          is_archived?: boolean;
          name?: string;
          notes?: string | null;
          owner_id?: string | null;
          pan?: string | null;
          pincode?: string | null;
          segment?: Database['public']['Enums']['customer_segment'] | null;
          segment_set_at?: string | null;
          segment_set_by?: string | null;
          state?: string;
          state_code?: string;
          type?: Database['public']['Enums']['org_type'];
          updated_at?: string;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'organisations_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'organisations_segment_set_by_fkey';
            columns: ['segment_set_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
        ];
      };
      payment_refunds: {
        Row: {
          amount_paise: number;
          created_at: string;
          payment_id: string;
          razorpay_refund_id: string;
        };
        ComputedFields: never;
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
        Relationships: [
          {
            foreignKeyName: 'payment_refunds_payment_id_fkey';
            columns: ['payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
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
          payer_name: string | null;
          proof_path: string | null;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          received_on: string | null;
          recorded_by: string | null;
          reference: string | null;
          reference_norm: string | null;
          refunded_paise: number;
          rejected_reason: string | null;
          reported_by: string | null;
          source: string;
          status: string;
          updated_at: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          error_code?: string | null;
          error_description?: string | null;
          id?: string;
          method?: string | null;
          order_id: string;
          payer_name?: string | null;
          proof_path?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          received_on?: string | null;
          recorded_by?: string | null;
          reference?: string | null;
          reference_norm?: never;
          refunded_paise?: number;
          rejected_reason?: string | null;
          reported_by?: string | null;
          source?: string;
          status: string;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          error_code?: string | null;
          error_description?: string | null;
          id?: string;
          method?: string | null;
          order_id?: string;
          payer_name?: string | null;
          proof_path?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          received_on?: string | null;
          recorded_by?: string | null;
          reference?: string | null;
          reference_norm?: never;
          refunded_paise?: number;
          rejected_reason?: string | null;
          reported_by?: string | null;
          source?: string;
          status?: string;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_verified_by_fkey';
            columns: ['verified_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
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
      product_media: {
        Row: {
          alt: string;
          created_at: string;
          created_by: string | null;
          height: number;
          id: string;
          product_id: string;
          role: string;
          sort_order: number;
          storage_path: string;
          thumb_path: string;
          updated_at: string;
          variant_id: string | null;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          alt: string;
          created_at?: string;
          created_by?: string | null;
          height: number;
          id?: string;
          product_id: string;
          role: string;
          sort_order?: number;
          storage_path: string;
          thumb_path: string;
          updated_at?: string;
          variant_id?: string | null;
          width: number;
        };
        Update: {
          alt?: string;
          created_at?: string;
          created_by?: string | null;
          height?: number;
          id?: string;
          product_id?: string;
          role?: string;
          sort_order?: number;
          storage_path?: string;
          thumb_path?: string;
          updated_at?: string;
          variant_id?: string | null;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'product_media_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_media_variant_id_product_id_fkey';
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
          gst_rate_bps: number | null;
          height_mm: number | null;
          hsn_code: string | null;
          id: string;
          is_default: boolean;
          length_mm: number | null;
          low_stock_at: number;
          mrp_paise: number | null;
          price_floor_paise: number | null;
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
          archived_at?: string | null;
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
          price_floor_paise?: number | null;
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
          archived_at?: string | null;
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
          price_floor_paise?: number | null;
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
          slug_locked_at: string | null;
          sort_order: number;
          spec_sheet_path: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          best_for?: string[];
          created_at?: string;
          id?: string;
          is_published?: boolean;
          name: string;
          not_for?: string[];
          range_group: string;
          seo_description?: string | null;
          seo_title?: string | null;
          short_description?: string | null;
          slug: string;
          slug_locked_at?: string | null;
          sort_order?: number;
          spec_sheet_path?: string | null;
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
          slug_locked_at?: string | null;
          sort_order?: number;
          spec_sheet_path?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      quote_lines: {
        Row: {
          description: string;
          gst_rate_bps: number;
          hsn_sac_code: string;
          id: string;
          kind: string;
          line_total_paise: number;
          list_unit_price_incl_paise: number | null;
          position: number;
          qty: number;
          quote_id: string;
          sku: string | null;
          unit_price_incl_paise: number;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          description: string;
          gst_rate_bps: number;
          hsn_sac_code: string;
          id?: string;
          kind: string;
          line_total_paise: number;
          list_unit_price_incl_paise?: number | null;
          position: number;
          qty: number;
          quote_id: string;
          sku?: string | null;
          unit_price_incl_paise: number;
          variant_id?: string | null;
        };
        Update: {
          description?: string;
          gst_rate_bps?: number;
          hsn_sac_code?: string;
          id?: string;
          kind?: string;
          line_total_paise?: number;
          list_unit_price_incl_paise?: number | null;
          position?: number;
          qty?: number;
          quote_id?: string;
          sku?: string | null;
          unit_price_incl_paise?: number;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'quote_lines_quote_id_fkey';
            columns: ['quote_id'];
            isOneToOne: false;
            referencedRelation: 'quotes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quote_lines_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
        ];
      };
      quotes: {
        Row: {
          accepted_at: string | null;
          accepted_designation: string | null;
          accepted_fingerprint: string | null;
          accepted_name: string | null;
          accepted_po_no: string | null;
          advance_bps: number;
          approval_reasons: string[];
          approved_at: string | null;
          approved_by: string | null;
          buyer_ref: string | null;
          contact_id: string;
          created_at: string;
          delivery_terms: string | null;
          dispatch_after: string;
          id: string;
          internal_notes: string | null;
          lead_id: string | null;
          lost_reason: string | null;
          net_days: number | null;
          order_id: string | null;
          organisation_id: string;
          owner_id: string;
          payment_terms: string;
          place_of_supply_rule: string;
          place_of_supply_state_code: string;
          public_token: string;
          quote_no: string;
          sent_at: string | null;
          site_id: string | null;
          status: Database['public']['Enums']['quote_status'];
          subtotal_paise: number;
          supersedes_id: string | null;
          terms: string | null;
          title: string | null;
          total_paise: number;
          updated_at: string;
          valid_until: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_designation?: string | null;
          accepted_fingerprint?: string | null;
          accepted_name?: string | null;
          accepted_po_no?: string | null;
          advance_bps?: number;
          approval_reasons?: string[];
          approved_at?: string | null;
          approved_by?: string | null;
          buyer_ref?: string | null;
          contact_id: string;
          created_at?: string;
          delivery_terms?: string | null;
          dispatch_after?: string;
          id?: string;
          internal_notes?: string | null;
          lead_id?: string | null;
          lost_reason?: string | null;
          net_days?: number | null;
          order_id?: string | null;
          organisation_id: string;
          owner_id: string;
          payment_terms?: string;
          place_of_supply_rule?: string;
          place_of_supply_state_code: string;
          public_token?: string;
          quote_no?: string;
          sent_at?: string | null;
          site_id?: string | null;
          status?: Database['public']['Enums']['quote_status'];
          subtotal_paise?: number;
          supersedes_id?: string | null;
          terms?: string | null;
          title?: string | null;
          total_paise?: number;
          updated_at?: string;
          valid_until: string;
          version?: number;
        };
        Update: {
          accepted_at?: string | null;
          accepted_designation?: string | null;
          accepted_fingerprint?: string | null;
          accepted_name?: string | null;
          accepted_po_no?: string | null;
          advance_bps?: number;
          approval_reasons?: string[];
          approved_at?: string | null;
          approved_by?: string | null;
          buyer_ref?: string | null;
          contact_id?: string;
          created_at?: string;
          delivery_terms?: string | null;
          dispatch_after?: string;
          id?: string;
          internal_notes?: string | null;
          lead_id?: string | null;
          lost_reason?: string | null;
          net_days?: number | null;
          order_id?: string | null;
          organisation_id?: string;
          owner_id?: string;
          payment_terms?: string;
          place_of_supply_rule?: string;
          place_of_supply_state_code?: string;
          public_token?: string;
          quote_no?: string;
          sent_at?: string | null;
          site_id?: string | null;
          status?: Database['public']['Enums']['quote_status'];
          subtotal_paise?: number;
          supersedes_id?: string | null;
          terms?: string | null;
          title?: string | null;
          total_paise?: number;
          updated_at?: string;
          valid_until?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'quotes_approved_by_fkey';
            columns: ['approved_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: false;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_site_id_fkey';
            columns: ['site_id'];
            isOneToOne: false;
            referencedRelation: 'organisation_sites';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'quotes_supersedes_id_fkey';
            columns: ['supersedes_id'];
            isOneToOne: false;
            referencedRelation: 'quotes';
            referencedColumns: ['id'];
          },
        ];
      };
      refund_reasons: {
        Row: {
          id: number;
          is_active: boolean;
          label: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          id?: number;
          is_active?: boolean;
          label: string;
          sort_order?: number;
        };
        Update: {
          id?: number;
          is_active?: boolean;
          label?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      refunds: {
        Row: {
          amount_paise: number;
          created_at: string;
          id: string;
          method: string | null;
          note: string | null;
          order_id: string;
          payment_id: string;
          proof_path: string | null;
          razorpay_refund_id: string | null;
          reason_id: number | null;
          recorded_by: string | null;
          reference: string | null;
          refunded_on: string | null;
          requested_by: string | null;
          source: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          id?: string;
          method?: string | null;
          note?: string | null;
          order_id: string;
          payment_id: string;
          proof_path?: string | null;
          razorpay_refund_id?: string | null;
          reason_id?: number | null;
          recorded_by?: string | null;
          reference?: string | null;
          refunded_on?: string | null;
          requested_by?: string | null;
          source: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          id?: string;
          method?: string | null;
          note?: string | null;
          order_id?: string;
          payment_id?: string;
          proof_path?: string | null;
          razorpay_refund_id?: string | null;
          reason_id?: number | null;
          recorded_by?: string | null;
          reference?: string | null;
          refunded_on?: string | null;
          requested_by?: string | null;
          source?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'refunds_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'refunds_payment_id_fkey';
            columns: ['payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'refunds_reason_id_fkey';
            columns: ['reason_id'];
            isOneToOne: false;
            referencedRelation: 'refund_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'refunds_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'refunds_requested_by_fkey';
            columns: ['requested_by'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
        ];
      };
      segment_suggestions: {
        Row: {
          product_id: string;
          segment: Database['public']['Enums']['customer_segment'];
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          product_id: string;
          segment: Database['public']['Enums']['customer_segment'];
          sort_order?: number;
        };
        Update: {
          product_id?: string;
          segment?: Database['public']['Enums']['customer_segment'];
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'segment_suggestions_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      shop_settings: {
        Row: {
          bank_account_name: string | null;
          bank_account_no: string | null;
          bank_ifsc: string | null;
          bank_name: string | null;
          checkout_enabled: boolean;
          data_request_days: number;
          eway_bill_threshold_paise: number;
          free_shipping_above_paise: number;
          id: number;
          lead_response_hours: number;
          low_stock_default: number;
          manual_order_max_paise: number;
          max_qty_per_line: number;
          pack_sla_hours: number;
          payment_window_minutes: number;
          quote_default_advance_bps: number;
          quote_default_terms: string | null;
          quote_discount_band_bps: number;
          quote_owner_review_above_paise: number;
          quote_validity_days: number;
          seller_state_code: string;
          ship_sla_hours: number;
          shipping_flat_paise: number;
          updated_at: string;
          upi_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          bank_account_name?: string | null;
          bank_account_no?: string | null;
          bank_ifsc?: string | null;
          bank_name?: string | null;
          checkout_enabled?: boolean;
          data_request_days?: number;
          eway_bill_threshold_paise?: number;
          free_shipping_above_paise?: number;
          id?: number;
          lead_response_hours?: number;
          low_stock_default?: number;
          manual_order_max_paise?: number;
          max_qty_per_line?: number;
          pack_sla_hours?: number;
          payment_window_minutes?: number;
          quote_default_advance_bps?: number;
          quote_default_terms?: string | null;
          quote_discount_band_bps?: number;
          quote_owner_review_above_paise?: number;
          quote_validity_days?: number;
          seller_state_code?: string;
          ship_sla_hours?: number;
          shipping_flat_paise?: number;
          updated_at?: string;
          upi_id?: string | null;
        };
        Update: {
          bank_account_name?: string | null;
          bank_account_no?: string | null;
          bank_ifsc?: string | null;
          bank_name?: string | null;
          checkout_enabled?: boolean;
          data_request_days?: number;
          eway_bill_threshold_paise?: number;
          free_shipping_above_paise?: number;
          id?: number;
          lead_response_hours?: number;
          low_stock_default?: number;
          manual_order_max_paise?: number;
          max_qty_per_line?: number;
          pack_sla_hours?: number;
          payment_window_minutes?: number;
          quote_default_advance_bps?: number;
          quote_default_terms?: string | null;
          quote_discount_band_bps?: number;
          quote_owner_review_above_paise?: number;
          quote_validity_days?: number;
          seller_state_code?: string;
          ship_sla_hours?: number;
          shipping_flat_paise?: number;
          updated_at?: string;
          upi_id?: string | null;
        };
        Relationships: [];
      };
      site_rebuilds: {
        Row: {
          id: number;
          reason: string | null;
          requested_at: string;
          requested_by: string | null;
          status: string;
          triggered_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          reason?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          status?: string;
          triggered_at?: string | null;
        };
        Update: {
          id?: never;
          reason?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          status?: string;
          triggered_at?: string | null;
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
        ComputedFields: never;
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
        Relationships: [
          {
            foreignKeyName: 'stock_movements_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'admin_users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
        ];
      };
      webhook_events: {
        Row: {
          error: string | null;
          event: string;
          id: string;
          outcome: string | null;
          payload: NonNullable<Json>;
          processed_at: string | null;
          received_at: string;
        };
        ComputedFields: never;
        Insert: {
          error?: string | null;
          event: string;
          id: string;
          outcome?: string | null;
          payload: NonNullable<Json>;
          processed_at?: string | null;
          received_at?: string;
        };
        Update: {
          error?: string | null;
          event?: string;
          id?: string;
          outcome?: string | null;
          payload?: NonNullable<Json>;
          processed_at?: string | null;
          received_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      dealer_register: {
        Row: {
          account_manager_id: string | null;
          account_manager_name: string | null;
          agreement_end: string | null;
          agreement_start: string | null;
          credit_days: number | null;
          fy_sales_paise: number | null;
          gstin: string | null;
          is_exclusive: boolean | null;
          last_order_on: string | null;
          name: string;
          next_follow_up_on: string | null;
          onboarded_on: string | null;
          organisation_id: string;
          price_tier_id: string | null;
          primary_contact_mobile: string | null;
          primary_contact_name: string | null;
          security_deposit_paise: number | null;
          source_lead_id: string | null;
          status: Database['public']['Enums']['dealer_status'];
          territory_districts: string[];
          territory_state_codes: string[];
          tier_name: string | null;
          type: Database['public']['Enums']['org_type'];
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'dealer_profiles_organisation_id_fkey';
            columns: ['organisation_id'];
            isOneToOne: true;
            referencedRelation: 'organisations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dealer_profiles_source_lead_id_fkey';
            columns: ['source_lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      accept_quote: { Args: { p: Json; p_token: string }; Returns: Json };
      admin_add_dealer_note: {
        Args: { p_actor: string; p_body: string; p_kind: string; p_org: string };
        Returns: string;
      };
      admin_add_order_note: {
        Args: { p_actor: string; p_body: string; p_order_no: string; p_visible: boolean };
        Returns: undefined;
      };
      admin_add_variant: { Args: { p: Json }; Returns: string };
      admin_adjust_stock: {
        Args: { p_delta: number; p_note: string; p_reason: string; p_sku: string };
        Returns: boolean;
      };
      admin_approve_quote: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      admin_archive_organisation: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      admin_assign_lead: { Args: { p_lead_id: string; p_owner_id: string }; Returns: undefined };
      admin_attach_razorpay_refund: {
        Args: { p_actor: string; p_razorpay_id: string; p_refund: string };
        Returns: undefined;
      };
      admin_audit_list: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_audit_search: {
        Args: {
          p_actor: string;
          p_from: string;
          p_limit: number;
          p_offset: number;
          p_row_id: string;
          p_table: string;
          p_to: string;
        };
        Returns: {
          action: string;
          actor_name: string;
          actor_role: string;
          after: Json;
          at: string;
          before: Json;
          changed_columns: string[];
          row_id: string;
          table_name: string;
        }[];
      };
      admin_cancel_order: {
        Args: { p_actor: string; p_note: string; p_order_no: string; p_reason_id: number };
        Returns: Json;
      };
      admin_cancel_quote: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      admin_convert_lead_to_dealer: { Args: { p_actor: string; p_lead: string }; Returns: string };
      admin_coupon_detail: { Args: { p_id: string }; Returns: Json };
      admin_coupon_list: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_coupon_list_filtered: { Args: { p_filters: Json }; Returns: Json };
      admin_create_dealer: { Args: { p: Json; p_actor: string }; Returns: Json };
      admin_create_manual_order: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_create_product: { Args: { p: Json }; Returns: string };
      admin_customer_360: { Args: { p_actor: string; p_contact: string }; Returns: Json };
      admin_customer_list: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_dealer_list: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_ensure_dealer_contact: {
        Args: { p_actor: string; p_mobile: string; p_name: string; p_org: string };
        Returns: string;
      };
      admin_environment: { Args: Record<PropertyKey, never>; Returns: string };
      admin_erase_contact: {
        Args: { p_contact_id: string; p_request_id: string };
        Returns: undefined;
      };
      admin_export_contact_data: { Args: { p_contact_id: string }; Returns: Json };
      admin_export_contacts: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_export_customers: { Args: { p_actor: string; p_filters?: Json }; Returns: Json };
      admin_export_dealers: { Args: { p_actor: string; p_filters?: Json }; Returns: Json };
      admin_export_leads: { Args: { p_actor: string; p_filters?: Json }; Returns: Json };
      admin_export_orders: {
        Args: { p_actor: string; p_filters?: Json; p_from?: string; p_to?: string };
        Returns: Json;
      };
      admin_export_payments: { Args: { p_actor: string; p_filters?: Json }; Returns: Json };
      admin_export_quotes: { Args: { p_actor: string; p_filters?: Json }; Returns: Json };
      admin_inventory: {
        Args: Record<PropertyKey, never>;
        Returns: {
          last_actor: string;
          last_at: string;
          last_reason: string;
          ledger_sum: number;
          low_stock_at: number;
          product_name: string;
          sku: string;
          status: Database['public']['Enums']['stock_status'];
          stock_qty: number;
          variant_label: string;
        }[];
      };
      admin_inventory_list: { Args: { p_filters: Json }; Returns: Json };
      admin_link_contact: {
        Args: {
          p_actor: string;
          p_contact: string;
          p_designation: string;
          p_org: string;
          p_primary: boolean;
        };
        Returns: undefined;
      };
      admin_mark_delivered: { Args: { p_actor: string; p_order_no: string }; Returns: undefined };
      admin_mark_dispatched: {
        Args: {
          p_actor: string;
          p_courier: string;
          p_eway_bill_no: string;
          p_order_no: string;
          p_tracking_no: string;
        };
        Returns: undefined;
      };
      admin_mark_packed: { Args: { p_actor: string; p_order_no: string }; Returns: undefined };
      admin_mark_quote_lost: {
        Args: { p_actor: string; p_id: string; p_reason: string };
        Returns: undefined;
      };
      admin_mark_quote_sent: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      admin_order_detail: { Args: { p_actor: string; p_order_no: string }; Returns: Json };
      admin_order_list: {
        Args: {
          p_actor: string;
          p_channel?: string;
          p_from?: string;
          p_limit: number;
          p_offset: number;
          p_payment?: string;
          p_search: string;
          p_state?: string;
          p_status?: string;
          p_tab: string;
          p_to?: string;
        };
        Returns: Json;
      };
      admin_organisation_360: { Args: { p_actor: string; p_org: string }; Returns: Json };
      admin_payment_list: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_prepare_online_refund: { Args: { p_actor: string; p_refund: string }; Returns: Json };
      admin_product_list: { Args: { p_filters: Json }; Returns: Json };
      admin_quote_from_lead: { Args: { p_actor: string; p_lead: string }; Returns: string };
      admin_quote_list: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_record_payment: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_record_refund: {
        Args: { p: Json; p_actor: string; p_refund: string };
        Returns: undefined;
      };
      admin_record_team_audit: {
        Args: { p_action: string; p_actor: string; p_reason: string; p_row_id: string };
        Returns: undefined;
      };
      admin_register_dealer_document: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_reject_payment: {
        Args: { p_actor: string; p_payment: string; p_reason: string };
        Returns: undefined;
      };
      admin_reject_quote: {
        Args: { p_actor: string; p_id: string; p_reason: string };
        Returns: undefined;
      };
      admin_request_refund: {
        Args: {
          p_actor: string;
          p_amount: number;
          p_note: string;
          p_order_no: string;
          p_payment: string;
          p_reason_id: number;
        };
        Returns: string;
      };
      admin_revise_quote: { Args: { p_actor: string; p_id: string }; Returns: string };
      admin_save_dealer: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_save_dealer_tier: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_save_product_specs: {
        Args: { p_product_id: string; p_specs: Json };
        Returns: undefined;
      };
      admin_save_quote: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_save_segment_suggestions: {
        Args: {
          p_actor: string;
          p_product_ids: string[];
          p_segment: Database['public']['Enums']['customer_segment'];
        };
        Returns: Json;
      };
      admin_set_contact_segment: {
        Args: {
          p_actor: string;
          p_contact: string;
          p_segment: Database['public']['Enums']['customer_segment'];
        };
        Returns: Json;
      };
      admin_set_dealer_status: {
        Args: { p_actor: string; p_org: string; p_reason: string; p_status: string };
        Returns: Json;
      };
      admin_set_follow_up: { Args: { p_at: string; p_lead_id: string }; Returns: undefined };
      admin_set_lead_status: {
        Args: { p_lead_id: string; p_lost_reason: string; p_status: string };
        Returns: undefined;
      };
      admin_set_low_stock: { Args: { p_level: number; p_sku: string }; Returns: undefined };
      admin_set_organisation_segment: {
        Args: {
          p_actor: string;
          p_org: string;
          p_segment: Database['public']['Enums']['customer_segment'];
        };
        Returns: Json;
      };
      admin_stock_history: {
        Args: { p_limit?: number; p_offset?: number; p_sku: string };
        Returns: {
          actor_name: string;
          created_at: string;
          delta: number;
          id: number;
          note: string;
          order_no: string;
          reason: string;
        }[];
      };
      admin_stock_history_list: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_submit_quote: {
        Args: { p_actor: string; p_id: string };
        Returns: Database['public']['Enums']['quote_status'];
      };
      admin_team_update: {
        Args: { p_actor: string; p_id: string; p_patch: Json };
        Returns: undefined;
      };
      admin_todo_counts: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_update_shop_settings: { Args: { p: Json }; Returns: undefined };
      admin_upsert_organisation: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_upsert_site: { Args: { p: Json; p_actor: string }; Returns: string };
      admin_verify_dealer_document: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      admin_verify_payment: { Args: { p_actor: string; p_payment: string }; Returns: undefined };
      alert_environment: { Args: Record<PropertyKey, never>; Returns: string };
      attach_razorpay_order: {
        Args: { p_order: string; p_razorpay_order_id: string };
        Returns: undefined;
      };
      cancel_checkout_order: { Args: { p_order: string; p_reason: string }; Returns: undefined };
      claim_lead_alerts: {
        Args: { p_lead_ref?: string; p_limit: number };
        Returns: {
          alert_id: string;
          created_at: string;
          product_name: string;
          quantity: number;
          ref_no: string;
          route: Database['public']['Enums']['alert_route'];
          state: string;
          type: Database['public']['Enums']['lead_type'];
        }[];
      };
      coupon_preview: { Args: { p: Json }; Returns: Json };
      create_checkout_order: { Args: { p: Json }; Returns: Json };
      dealer_quote_prices: {
        Args: { p_org: string };
        Returns: {
          price_error: string;
          price_paise: number;
          sku: string;
          tier_name: string;
          variant_id: string;
        }[];
      };
      demo_add_lead_note: {
        Args: { p_actor: string; p_body: string; p_kind: string; p_lead: string };
        Returns: undefined;
      };
      demo_assign_lead: {
        Args: { p_actor: string; p_lead: string; p_owner: string };
        Returns: undefined;
      };
      demo_backdate_lead: {
        Args: { p_actor: string; p_at: string; p_lead: string };
        Returns: undefined;
      };
      demo_clear: { Args: { p_actor: string }; Returns: Json };
      demo_drop_seed_agreements: { Args: { p_actor: string }; Returns: number };
      demo_expire_quote: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      demo_ledger_adjust: {
        Args: { p_actor: string; p_delta: number; p_note: string; p_reason: string; p_sku: string };
        Returns: boolean;
      };
      demo_link_quote_lead: {
        Args: { p_actor: string; p_lead: string; p_quote: string };
        Returns: undefined;
      };
      demo_seed_agreement: { Args: { p_actor: string; p_org: string }; Returns: undefined };
      demo_set_follow_up: {
        Args: { p_actor: string; p_at: string; p_lead: string };
        Returns: undefined;
      };
      demo_set_lead_status: {
        Args: { p_actor: string; p_lead: string; p_lost_reason: string; p_status: string };
        Returns: undefined;
      };
      demo_set_low_stock: {
        Args: { p_actor: string; p_level: number; p_sku: string };
        Returns: number;
      };
      demo_set_request_due: {
        Args: { p_actor: string; p_due: string; p_lead: string };
        Returns: undefined;
      };
      demo_skip_lead_alerts: { Args: { p_actor: string; p_lead: string }; Returns: number };
      expire_unpaid_orders: { Args: Record<PropertyKey, never>; Returns: number };
      find_order_token: { Args: { p_mobile_e164: string; p_order_no: string }; Returns: string };
      finish_lead_alert: {
        Args: {
          p_alert_id: string;
          p_http_status: number;
          p_provider_id: string;
          p_status: Database['public']['Enums']['alert_status'];
        };
        Returns: undefined;
      };
      lead_digest_data: { Args: { p_since: string }; Returns: Json };
      mark_order_paid: { Args: { p_payment: Json; p_razorpay_order_id: string }; Returns: Json };
      mark_order_refunded: {
        Args: { p_razorpay_payment_id: string; p_refund: Json };
        Returns: Json;
      };
      mark_order_verifying: {
        Args: { p_razorpay_order_id: string; p_token: string };
        Returns: boolean;
      };
      mark_payment_failed: {
        Args: { p_payment: Json; p_razorpay_order_id: string };
        Returns: Json;
      };
      order_public_view: { Args: { p_token: string }; Returns: Json };
      orders_needing_recheck: {
        Args: Record<PropertyKey, never>;
        Returns: {
          order_id: string;
          razorpay_order_id: string;
          status: Database['public']['Enums']['order_status'];
        }[];
      };
      quote_public_view: { Args: { p_token: string }; Returns: Json };
      rate_limit_hit: {
        Args: { p_bucket: string; p_max: number; p_window_seconds: number };
        Returns: boolean;
      };
      report_payment: { Args: { p: Json; p_token: string }; Returns: string };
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
      alert_route: 'sales' | 'partners' | 'escalation';
      alert_status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'throttled';
      coupon_kind: 'percent' | 'flat';
      coupon_status: 'draft' | 'active' | 'paused' | 'ended';
      customer_segment:
        'street_vendor' | 'shop_owner' | 'farmer' | 'fpo' | 'csr_ngo' | 'business' | 'other';
      data_request_status: 'open' | 'verifying_identity' | 'in_progress' | 'done' | 'rejected';
      data_request_type:
        'access' | 'correction' | 'erasure' | 'withdraw_consent' | 'grievance' | 'other';
      dealer_status: 'applicant' | 'onboarding' | 'active' | 'suspended' | 'terminated';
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
        | 'part_paid'
        | 'verifying'
        | 'payment_failed'
        | 'paid'
        | 'packed'
        | 'dispatched'
        | 'delivered'
        | 'cancelled'
        | 'refunded'
        | 'expired';
      org_type:
        | 'fpo'
        | 'ngo'
        | 'csr'
        | 'company'
        | 'government'
        | 'distributor'
        | 'dealer'
        | 'institution'
        | 'other';
      quote_status:
        | 'draft'
        | 'pending_approval'
        | 'approved'
        | 'sent'
        | 'accepted'
        | 'ordered'
        | 'superseded'
        | 'expired'
        | 'lost'
        | 'cancelled';
      redemption_status: 'reserved' | 'redeemed' | 'released';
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
      coupon_kind: ['percent', 'flat'],
      coupon_status: ['draft', 'active', 'paused', 'ended'],
      customer_segment: [
        'street_vendor',
        'shop_owner',
        'farmer',
        'fpo',
        'csr_ngo',
        'business',
        'other',
      ],
      data_request_status: ['open', 'verifying_identity', 'in_progress', 'done', 'rejected'],
      data_request_type: [
        'access',
        'correction',
        'erasure',
        'withdraw_consent',
        'grievance',
        'other',
      ],
      dealer_status: ['applicant', 'onboarding', 'active', 'suspended', 'terminated'],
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
        'part_paid',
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
      org_type: [
        'fpo',
        'ngo',
        'csr',
        'company',
        'government',
        'distributor',
        'dealer',
        'institution',
        'other',
      ],
      quote_status: [
        'draft',
        'pending_approval',
        'approved',
        'sent',
        'accepted',
        'ordered',
        'superseded',
        'expired',
        'lost',
        'cancelled',
      ],
      redemption_status: ['reserved', 'redeemed', 'released'],
      stock_status: ['in_stock', 'low_stock', 'sold_out', 'coming_soon', 'enquire_only'],
    },
  },
} as const;
