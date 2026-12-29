export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type ReferralTable<Row, Insert, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      result_share_cards: {
        Row: {
          created_at: string
          first_name: string
          best_score_this_week: number | null
          participant_count: number
          rank_position: number | null
          score: number
          subject: string
          token: string
          total_questions: number
          user_id: string
          is_cbt_result: boolean
          student_name: string | null
          exam_label: string | null
          exam_year: number | null
          score_percentage: number | null
          completed_at: string | null
          session_id: string | null
          is_revoked: boolean
          revoked_at: string | null
        }
        Insert: {
          created_at?: string
          first_name: string
          best_score_this_week?: number | null
          participant_count: number | null
          rank_position: number | null
          score: number
          subject: string
          token?: string
          total_questions: number
          user_id: string
          is_cbt_result?: boolean
          student_name?: string | null
          exam_label?: string | null
          exam_year?: number | null
          score_percentage?: number | null
          completed_at?: string | null
          session_id?: string | null
          is_revoked?: boolean
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          first_name?: string
          best_score_this_week?: number | null
          participant_count?: number | null
          rank_position?: number | null
          score?: number
          subject?: string
          token?: string
          total_questions?: number
          user_id?: string
          is_cbt_result?: boolean
          student_name?: string | null
          exam_label?: string | null
          exam_year?: number | null
          score_percentage?: number | null
          completed_at?: string | null
          session_id?: string | null
          is_revoked?: boolean
          revoked_at?: string | null
        }
        Relationships: []
      }
      share_analytics_events: {
        Row: {
          app: string | null
          created_at: string
          event_name: string
          id: string
          referral_code: string | null
          source: string | null
          user_id: string | null
        }
        Insert: {
          app?: string | null
          created_at?: string
          event_name: string
          id?: string
          referral_code?: string | null
          source?: string | null
          user_id?: string | null
        }
        Update: {
          app?: string | null
          created_at?: string
          event_name?: string
          id?: string
          referral_code?: string | null
          source?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      custom_exam_results: {
        Row: {
          answers: Json | null
          completed_at: string | null
          exam_id: string | null
          id: string
          score: number | null
          student_name: string
          total_questions: number | null
        }
        Insert: {
          answers?: Json | null
          completed_at?: string | null
          exam_id?: string | null
          id?: string
          score?: number | null
          student_name: string
          total_questions?: number | null
        }
        Update: {
          answers?: Json | null
          completed_at?: string | null
          exam_id?: string | null
          id?: string
          score?: number | null
          student_name?: string
          total_questions?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_exam_results_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "custom_exams"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_exams: {
        Row: {
          created_at: string | null
          creator_id: string
          duration_minutes: number | null
          expires_at: string | null
          id: string
          instructions: string | null
          is_permanent: boolean | null
          questions: Json
          share_code: string
          title: string
        }
        Insert: {
          created_at?: string | null
          creator_id: string
          duration_minutes?: number | null
          expires_at?: string | null
          id?: string
          instructions?: string | null
          is_permanent?: boolean | null
          questions?: Json
          share_code: string
          title: string
        }
        Update: {
          created_at?: string | null
          creator_id?: string
          duration_minutes?: number | null
          expires_at?: string | null
          id?: string
          instructions?: string | null
          is_permanent?: boolean | null
          questions?: Json
          share_code?: string
          title?: string
        }
        Relationships: []
      }
      digital_library: {
        Row: {
          author: string | null
          category: string
          cover_image_url: string | null
          created_at: string | null
          description: string | null
          full_file_url: string | null
          id: string
          is_free: boolean | null
          preview_file_url: string | null
          summary: string | null
          target_level: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          author?: string | null
          category?: string
          cover_image_url?: string | null
          created_at?: string | null
          description?: string | null
          full_file_url?: string | null
          id?: string
          is_free?: boolean | null
          preview_file_url?: string | null
          summary?: string | null
          target_level?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          author?: string | null
          category?: string
          cover_image_url?: string | null
          created_at?: string | null
          description?: string | null
          full_file_url?: string | null
          id?: string
          is_free?: boolean | null
          preview_file_url?: string | null
          summary?: string | null
          target_level?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      exam_sessions: {
        Row: {
          allowed_duration_seconds: number
          subject_question_counts: Json
          completed: boolean
          completed_at: string | null
          correct_answers: number
          duration_seconds: number | null
          exam_year: number | null
          examination: string | null
          id: string
          mode: string
          score_percentage: number | null
          started_at: string
          subjects: string[]
          total_questions: number
          user_id: string
        }
        Insert: {
          allowed_duration_seconds?: number
          subject_question_counts?: Json
          completed?: boolean
          completed_at?: string | null
          correct_answers?: number
          duration_seconds?: number | null
          exam_year?: number | null
          examination?: string | null
          id?: string
          mode: string
          score_percentage?: number | null
          started_at?: string
          subjects?: string[]
          total_questions?: number
          user_id: string
        }
        Update: {
          allowed_duration_seconds?: number
          subject_question_counts?: Json
          completed?: boolean
          completed_at?: string | null
          correct_answers?: number
          duration_seconds?: number | null
          exam_year?: number | null
          examination?: string | null
          id?: string
          mode?: string
          score_percentage?: number | null
          started_at?: string
          subjects?: string[]
          total_questions?: number
          user_id?: string
        }
        Relationships: []
      }
      online_presence: {
        Row: {
          created_at: string
          current_page: string | null
          current_subject: string | null
          display_name: string
          id: string
          last_seen: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_page?: string | null
          current_subject?: string | null
          display_name?: string
          id?: string
          last_seen?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_page?: string | null
          current_subject?: string | null
          display_name?: string
          id?: string
          last_seen?: string
          user_id?: string
        }
        Relationships: []
      }
      referral_profiles: ReferralTable<
        {
          created_at: string;
          referral_code: string;
          signup_full_name: string | null;
          user_id: string;
          withdrawals_block_reason: string | null;
          withdrawals_block_source: string | null;
          withdrawals_blocked: boolean;
          withdrawals_blocked_at: string | null;
          withdrawals_blocked_by: string | null;
        },
        {
          referral_code: string;
          user_id: string;
          created_at?: string;
          signup_full_name?: string | null;
          withdrawals_block_reason?: string | null;
          withdrawals_block_source?: string | null;
          withdrawals_blocked?: boolean;
          withdrawals_blocked_at?: string | null;
          withdrawals_blocked_by?: string | null;
        }
      >
      referral_wallets: ReferralTable<
        {
          available_balance: number;
          lifetime_earned: number;
          lifetime_paid: number;
          pending_balance: number;
          recovery_balance: number;
          updated_at: string;
          user_id: string;
        },
        {
          user_id: string;
          available_balance?: number;
          lifetime_earned?: number;
          lifetime_paid?: number;
          pending_balance?: number;
          recovery_balance?: number;
          updated_at?: string;
        }
      >
      referral_attributions: ReferralTable<
        { created_at: string; referral_code: string; referred_user_id: string; referrer_user_id: string },
        { referral_code: string; referred_user_id: string; referrer_user_id: string; created_at?: string }
      >
      referral_rewards: ReferralTable<
        {
          amount: number;
          available_at: string | null;
          created_at: string;
          id: string;
          payment_id: string;
          referred_user_id: string;
          referrer_user_id: string;
          reversed_at: string | null;
          status: string;
        },
        {
          payment_id: string;
          referred_user_id: string;
          referrer_user_id: string;
          amount?: number;
          available_at?: string | null;
          created_at?: string;
          id?: string;
          reversed_at?: string | null;
          status?: string;
        }
      >
      referral_wallet_transactions: ReferralTable<
        {
          amount: number;
          created_at: string;
          description: string | null;
          id: string;
          idempotency_key: string;
          reference_id: string;
          reference_type: string;
          status: string;
          transaction_type: string;
          user_id: string;
        },
        {
          amount: number;
          idempotency_key: string;
          reference_id: string;
          reference_type: string;
          status: string;
          transaction_type: string;
          user_id: string;
          created_at?: string;
          description?: string | null;
          id?: string;
        }
      >
      referral_bank_accounts: ReferralTable<
        {
          account_name: string;
          account_number_masked: string;
          bank_code: string;
          bank_name: string;
          created_at: string;
          id: string;
          is_verified: boolean;
          paystack_recipient_code: string;
          updated_at: string;
          user_id: string;
        },
        {
          account_name: string;
          account_number_masked: string;
          bank_code: string;
          bank_name: string;
          paystack_recipient_code: string;
          user_id: string;
          created_at?: string;
          id?: string;
          is_verified?: boolean;
          updated_at?: string;
        }
      >
      referral_withdrawals: ReferralTable<
        {
          amount: number;
          bank_account_id: string;
          completed_at: string | null;
          currency: string;
          failure_reason: string | null;
          id: string;
          paystack_transfer_code: string | null;
          reference: string;
          requested_at: string;
          status: string;
          user_id: string;
        },
        {
          amount: number;
          bank_account_id: string;
          reference: string;
          user_id: string;
          completed_at?: string | null;
          currency?: string;
          failure_reason?: string | null;
          id?: string;
          paystack_transfer_code?: string | null;
          requested_at?: string;
          status?: string;
        }
      >
      payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          payment_method: string | null
          plan_id: string | null
          paystack_reference: string | null
          reference: string | null
          refunded_amount_kobo: number
          status: string
          updated_at: string
          user_id: string
          verified_at: string | null
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          payment_method?: string | null
          plan_id?: string | null
          paystack_reference?: string | null
          reference?: string | null
          refunded_amount_kobo?: number
          status?: string
          updated_at?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          payment_method?: string | null
          plan_id?: string | null
          paystack_reference?: string | null
          reference?: string | null
          refunded_amount_kobo?: number
          status?: string
          updated_at?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          ai_builder_usage: number | null
          ai_tutor_usage: number | null
          created_at: string
          free_live_quiz_used: number
          free_live_quiz_participations: number
          email: string | null
          full_name: string | null
          id: string
          is_subscribed: boolean
          preferred_subjects: string[] | null
          subscription_admin_override: boolean | null
          trial_count: number
          updated_at: string
          anonymized_at: string | null
          user_id: string
        }
        Insert: {
          ai_builder_usage?: number | null
          ai_tutor_usage?: number | null
          created_at?: string
          free_live_quiz_used?: number
          free_live_quiz_participations?: number
          email?: string | null
          full_name?: string | null
          id?: string
          is_subscribed?: boolean
          preferred_subjects?: string[] | null
          subscription_admin_override?: boolean | null
          trial_count?: number
          updated_at?: string
          anonymized_at?: string | null
          user_id: string
        }
        Update: {
          ai_builder_usage?: number | null
          ai_tutor_usage?: number | null
          created_at?: string
          free_live_quiz_used?: number
          email?: string | null
          full_name?: string | null
          id?: string
          is_subscribed?: boolean
          preferred_subjects?: string[] | null
          subscription_admin_override?: boolean | null
          trial_count?: number
          updated_at?: string
          anonymized_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      questions: {
        Row: {
          correct_answer: string
          answer_status: string
          source_provider: string | null
          provider_question_id: string | null
          content_fingerprint: string | null
          created_at: string
          difficulty: string
          diagram_file: string | null
          examination: string | null
          exam_hint: string | null
          explanation: string | null
          id: string
          is_published: boolean
          option_a: string
          option_b: string
          option_c: string
          option_d: string
          option_e: string | null
          diagram_url: string | null
          passage: string | null
          question_text: string
          question_type: string | null
          subject: string
          topic: string
          year: number | null
        }
        Insert: {
          correct_answer: string
          answer_status?: string
          source_provider?: string | null
          provider_question_id?: string | null
          created_at?: string
          difficulty?: string
          diagram_file?: string | null
          examination?: string | null
          exam_hint?: string | null
          explanation?: string | null
          id?: string
          is_published?: boolean
          option_a: string
          option_b: string
          option_c: string
          option_d: string
          option_e?: string | null
          diagram_url?: string | null
          passage?: string | null
          question_text: string
          question_type?: string | null
          subject: string
          topic: string
          year?: number | null
        }
        Update: {
          correct_answer?: string
          answer_status?: string
          source_provider?: string | null
          provider_question_id?: string | null
          created_at?: string
          difficulty?: string
          diagram_file?: string | null
          examination?: string | null
          exam_hint?: string | null
          explanation?: string | null
          id?: string
          is_published?: boolean
          option_a?: string
          option_b?: string
          option_c?: string
          option_d?: string
          option_e?: string | null
          diagram_url?: string | null
          passage?: string | null
          question_text?: string
          question_type?: string | null
          subject?: string
          topic?: string
          year?: number | null
        }
        Relationships: []
      }
      quiz_answers: {
        Row: {
          answered_at: string
          id: string
          is_correct: boolean
          question_index: number
          room_id: string
          selected_option: string | null
          time_taken: number
          user_id: string
        }
        Insert: {
          answered_at?: string
          id?: string
          is_correct?: boolean
          question_index: number
          room_id: string
          selected_option?: string | null
          time_taken?: number
          user_id: string
        }
        Update: {
          answered_at?: string
          id?: string
          is_correct?: boolean
          question_index?: number
          room_id?: string
          selected_option?: string | null
          time_taken?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_answers_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "quiz_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_participants: {
        Row: {
          display_name: string
          id: string
          is_connected: boolean
          joined_at: string
          room_id: string
          score: number
          user_id: string
          free_usage_consumed: boolean
        }
        Insert: {
          display_name?: string
          id?: string
          is_connected?: boolean
          joined_at?: string
          room_id: string
          score?: number
          user_id: string
          free_usage_consumed?: boolean
        }
        Update: {
          display_name?: string
          id?: string
          is_connected?: boolean
          joined_at?: string
          room_id?: string
          score?: number
          user_id?: string
          free_usage_consumed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "quiz_participants_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "quiz_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_rooms: {
        Row: {
          created_at: string
          current_question_index: number
          expires_at: string | null
          host_id: string
          id: string
          num_questions: number
          questions: Json
          room_code: string
          status: string
          subject: string
          time_per_question: number
        }
        Insert: {
          created_at?: string
          current_question_index?: number
          expires_at?: string | null
          host_id: string
          id?: string
          num_questions?: number
          questions?: Json
          room_code: string
          status?: string
          subject: string
          time_per_question?: number
        }
        Update: {
          created_at?: string
          current_question_index?: number
          expires_at?: string | null
          host_id?: string
          id?: string
          num_questions?: number
          questions?: Json
          room_code?: string
          status?: string
          subject?: string
          time_per_question?: number
        }
        Relationships: []
      }
      shared_exams: {
        Row: {
          created_at: string
          creator_id: string
          exam_year: number | null
          examination: string | null
          id: string
          mode: string
          session_id: string | null
          share_code: string
          subjects: string[]
          timer_minutes: number | null
        }
        Insert: {
          created_at?: string
          creator_id: string
          exam_year?: number | null
          examination?: string | null
          id?: string
          mode: string
          session_id?: string | null
          share_code: string
          subjects?: string[]
          timer_minutes?: number | null
        }
        Update: {
          created_at?: string
          creator_id?: string
          exam_year?: number | null
          examination?: string | null
          id?: string
          mode?: string
          session_id?: string | null
          share_code?: string
          subjects?: string[]
          timer_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shared_exams_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "exam_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      student_question_reviews: {
        Row: {
          created_at: string
          due_at: string
          id: string
          interval_days: number
          last_result: boolean
          last_reviewed_at: string
          question_id: string
          repetitions: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          due_at?: string
          id?: string
          interval_days?: number
          last_result?: boolean
          last_reviewed_at?: string
          question_id: string
          repetitions?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          due_at?: string
          id?: string
          interval_days?: number
          last_result?: boolean
          last_reviewed_at?: string
          question_id?: string
          repetitions?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_question_reviews_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      student_topic_mastery: {
        Row: {
          attempts: number
          correct_answers: number
          created_at: string
          id: string
          last_attempt_at: string
          subject: string
          topic: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attempts?: number
          correct_answers?: number
          created_at?: string
          id?: string
          last_attempt_at?: string
          subject: string
          topic: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          correct_answers?: number
          created_at?: string
          id?: string
          last_attempt_at?: string
          subject?: string
          topic?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_history: {
        Row: {
          answered_at: string
          id: string
          is_correct: boolean
          question_id: string
          selected_answer: string
          session_id: string | null
          time_spent_seconds: number | null
          user_id: string
        }
        Insert: {
          answered_at?: string
          id?: string
          is_correct: boolean
          question_id: string
          selected_answer: string
          session_id?: string | null
          time_spent_seconds?: number | null
          user_id: string
        }
        Update: {
          answered_at?: string
          id?: string
          is_correct?: boolean
          question_id?: string
          selected_answer?: string
          session_id?: string | null
          time_spent_seconds?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_history_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_seen_questions: {
        Row: {
          id: string
          question_id: string
          seen_at: string
          user_id: string
        }
        Insert: {
          id?: string
          question_id: string
          seen_at?: string
          user_id: string
        }
        Update: {
          id?: string
          question_id?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_seen_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_categories: {
        Row: {
          id: string; name: string; slug: string; description: string | null;
          display_order: number; is_active: boolean; created_at: string; updated_at: string;
        };
        Insert: {
          id?: string; name: string; slug: string; description?: string | null;
          display_order?: number; is_active?: boolean; created_at?: string; updated_at?: string;
        };
        Update: {
          id?: string; name?: string; slug?: string; description?: string | null;
          display_order?: number; is_active?: boolean; created_at?: string; updated_at?: string;
        };
        Relationships: [];
      };
      blog_posts: {
        Row: {
          id: string; category_id: string | null; title: string; slug: string; excerpt: string;
          content_markdown: string; content_html: string | null; status: string; featured: boolean; author_name: string;
          reviewer_name: string | null; reviewed_at: string | null; cover_image_path: string | null;
          cover_image_alt: string | null; cover_image_width: number; cover_image_alignment: "left" | "center" | "right";
          cover_image_caption: string | null; seo_title: string | null; seo_description: string | null;
          canonical_url: string | null; tags: string[]; reading_time_minutes: number;
          interactive_quiz: Json | null; resources: Json; published_at: string | null;
          created_by: string | null; updated_by: string | null; created_at: string; updated_at: string;
        };
        Insert: {
          id?: string; category_id?: string | null; title: string; slug: string; excerpt?: string;
          content_markdown?: string; content_html?: string | null; status?: string; featured?: boolean; author_name?: string;
          reviewer_name?: string | null; reviewed_at?: string | null; cover_image_path?: string | null;
          cover_image_alt?: string | null; cover_image_width?: number; cover_image_alignment?: "left" | "center" | "right";
          cover_image_caption?: string | null; seo_title?: string | null; seo_description?: string | null;
          canonical_url?: string | null; tags?: string[]; reading_time_minutes?: number;
          interactive_quiz?: Json | null; resources?: Json; published_at?: string | null;
          created_by?: string | null; updated_by?: string | null; created_at?: string; updated_at?: string;
        };
        Update: {
          id?: string; category_id?: string | null; title?: string; slug?: string; excerpt?: string;
          content_markdown?: string; content_html?: string | null; status?: string; featured?: boolean; author_name?: string;
          reviewer_name?: string | null; reviewed_at?: string | null; cover_image_path?: string | null;
          cover_image_alt?: string | null; cover_image_width?: number; cover_image_alignment?: "left" | "center" | "right";
          cover_image_caption?: string | null; seo_title?: string | null; seo_description?: string | null;
          canonical_url?: string | null; tags?: string[]; reading_time_minutes?: number;
          interactive_quiz?: Json | null; resources?: Json; published_at?: string | null;
          created_by?: string | null; updated_by?: string | null; created_at?: string; updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: "blog_posts_category_id_fkey"; columns: ["category_id"]; isOneToOne: false; referencedRelation: "blog_categories"; referencedColumns: ["id"]; }
        ];
      };
      blog_post_views: {
        Row: { id: number; post_id: string; session_id: string; viewed_on: string; created_at: string };
        Insert: { id?: never; post_id: string; session_id: string; viewed_on?: string; created_at?: string };
        Update: { id?: never; post_id?: string; session_id?: string; viewed_on?: string; created_at?: string };
        Relationships: [
          { foreignKeyName: "blog_post_views_post_id_fkey"; columns: ["post_id"]; isOneToOne: false; referencedRelation: "blog_posts"; referencedColumns: ["id"]; }
        ];
      };
      blog_bookmarks: {
        Row: { user_id: string; post_id: string; created_at: string };
        Insert: { user_id: string; post_id: string; created_at?: string };
        Update: { user_id?: string; post_id?: string; created_at?: string };
        Relationships: [
          { foreignKeyName: "blog_bookmarks_post_id_fkey"; columns: ["post_id"]; isOneToOne: false; referencedRelation: "blog_posts"; referencedColumns: ["id"]; }
        ];
      };
      admin_audit_logs: {
        Row: {
          id: string;
          actor_user_id: string | null;
          target_user_id: string | null;
          action: string;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_user_id?: string | null;
          target_user_id?: string | null;
          action: string;
          details?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_user_id?: string | null;
          target_user_id?: string | null;
          action?: string;
          details?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_payment_totals: {
        Args: Record<PropertyKey, never>
        Returns: { net_revenue: number; refunds: number }[]
      }
      admin_dashboard_customer_metrics: {
        Args: Record<PropertyKey, never>
        Returns: {
          total_customers: number
          paid_customers: number
          today_signups: number
          total_sessions: number
          completed_sessions: number
          today_sessions: number
        }[]
      }
      admin_question_counts: {
        Args: Record<PropertyKey, never>
        Returns: { examination: string; subject: string; total: number; year: number | null }[]
      }
      create_result_share_card: {
        Args: {
          p_first_name: string
          p_best_score_this_week: number | null
          p_participant_count: number | null
          p_rank_position: number | null
          p_score: number
          p_subject: string
          p_total_questions: number
        }
        Returns: string
      }
      get_result_share_card: {
        Args: { p_token: string }
        Returns: Json
      }
      create_cbt_result_share_card: {
        Args: { p_session_id: string; p_student_name: string }
        Returns: string
      }
      revoke_result_share_card: {
        Args: { p_token: string }
        Returns: boolean
      }
      get_my_cbt_result_share_card: {
        Args: { p_session_id: string }
        Returns: { token: string; created_at: string; is_revoked: boolean; student_name: string }[]
      }
      create_cbt_exam_session_with_settings: {
        Args: {
          p_allowed_duration_seconds: number
          p_exam_year: number | null
          p_examination: string
          p_mode: string
          p_question_map: Json
          p_subject_question_counts: Json
          p_subjects: string[]
          p_user_id: string
        }
        Returns: Json
      }
      create_cbt_exam_session: {
        Args: {
          p_exam_year: number | null
          p_examination: string
          p_mode: string
          p_question_map: Json
          p_subjects: string[]
          p_user_id: string
        }
        Returns: Json
      }
      get_seen_cbt_question_ids: {
        Args: { p_question_ids: string[]; p_user_id: string }
        Returns: string[]
      }
      admin_record_manual_payment: {
        Args: { _amount: number; _note: string; _plan_id?: string | null; _reference: string; _target_user_id: string }
        Returns: string
      }
      admin_set_support_agent_role: {
        Args: { _enabled: boolean; _target_user_id: string }
        Returns: undefined
      }
      is_current_user_support_agent: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      admin_reset_user_trials: {
        Args: { _target_user_id: string }
        Returns: undefined
      }
      admin_reset_live_quiz_participations: {
        Args: { _target_user_id: string }
        Returns: Json
      }
      admin_set_user_subscription: {
        Args: { _target_user_id: string; _is_subscribed: boolean }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      record_blog_post_view: {
        Args: { p_post_id: string; p_session_id: string };
        Returns: boolean;
      }
      get_blog_post_view_counts: {
        Args: Record<PropertyKey, never>;
        Returns: { post_id: string; views_total: number; views_7d: number; views_30d: number; last_viewed_at: string | null }[];
      }
      is_current_user_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
