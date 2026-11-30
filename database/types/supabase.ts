export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      agent_runs: {
        Row: {
          agent_id: string | null
          created_at: string
          finished_at: string | null
          id: string
          input_summary: Json
          output_summary: Json
          started_at: string | null
          status: string
          token_usage: Json
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          finished_at?: string | null
          id?: string
          input_summary?: Json
          output_summary?: Json
          started_at?: string | null
          status?: string
          token_usage?: Json
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          finished_at?: string | null
          id?: string
          input_summary?: Json
          output_summary?: Json
          started_at?: string | null
          status?: string
          token_usage?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_agent_runs_agent_tenant"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      agents: {
        Row: {
          agent_key: string
          created_at: string
          display_name: string
          enabled: boolean
          id: string
          policy: Json
          workspace_id: string
        }
        Insert: {
          agent_key: string
          created_at?: string
          display_name: string
          enabled?: boolean
          id?: string
          policy?: Json
          workspace_id: string
        }
        Update: {
          agent_key?: string
          created_at?: string
          display_name?: string
          enabled?: boolean
          id?: string
          policy?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      alerts: {
        Row: {
          alert_key: string
          body: string | null
          created_at: string
          id: string
          metadata: Json
          resolved_at: string | null
          severity: string
          status: string
          title: string
          workspace_id: string
        }
        Insert: {
          alert_key: string
          body?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          resolved_at?: string | null
          severity?: string
          status?: string
          title: string
          workspace_id: string
        }
        Update: {
          alert_key?: string
          body?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          resolved_at?: string | null
          severity?: string
          status?: string
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alerts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals: {
        Row: {
          action_payload: Json
          action_type: string
          id: string
          requested_at: string
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          workspace_id: string
        }
        Insert: {
          action_payload?: Json
          action_type: string
          id?: string
          requested_at?: string
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          action_payload?: Json
          action_type?: string
          id?: string
          requested_at?: string
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_payload: Json
          event_type: string
          id: number
          resource_id: string | null
          resource_type: string | null
          workspace_id: string
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_payload?: Json
          event_type: string
          id?: never
          resource_id?: string | null
          resource_type?: string | null
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_payload?: Json
          event_type?: string
          id?: never
          resource_id?: string | null
          resource_type?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      data_sources: {
        Row: {
          configuration: Json
          created_at: string
          created_by: string | null
          id: string
          name: string
          source_type: string
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          configuration?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          source_type: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          configuration?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          source_type?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_sources_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      datasets: {
        Row: {
          created_at: string
          dataset_key: string
          description: string | null
          id: string
          provenance: Json
          schema_version: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          dataset_key: string
          description?: string | null
          id?: string
          provenance?: Json
          schema_version?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          dataset_key?: string
          description?: string | null
          id?: string
          provenance?: Json
          schema_version?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "datasets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ingestion_runs: {
        Row: {
          created_at: string
          data_source_id: string | null
          error_summary: string | null
          finished_at: string | null
          id: string
          metadata: Json
          records_seen: number
          records_written: number
          started_at: string | null
          status: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          data_source_id?: string | null
          error_summary?: string | null
          finished_at?: string | null
          id?: string
          metadata?: Json
          records_seen?: number
          records_written?: number
          started_at?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          data_source_id?: string | null
          error_summary?: string | null
          finished_at?: string | null
          id?: string
          metadata?: Json
          records_seen?: number
          records_written?: number
          started_at?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_ingestion_runs_source_tenant"
            columns: ["workspace_id", "data_source_id"]
            isOneToOne: false
            referencedRelation: "data_sources"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "ingestion_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_documents: {
        Row: {
          content_hash: string | null
          created_at: string
          id: string
          language: string
          metadata: Json
          source_uri: string | null
          title: string
          workspace_id: string
        }
        Insert: {
          content_hash?: string | null
          created_at?: string
          id?: string
          language?: string
          metadata?: Json
          source_uri?: string | null
          title: string
          workspace_id: string
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          id?: string
          language?: string
          metadata?: Json
          source_uri?: string | null
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_documents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      market_assets: {
        Row: {
          asset_class: string
          created_at: string
          display_name: string | null
          id: string
          metadata: Json
          quote_currency: string | null
          symbol: string
          workspace_id: string
        }
        Insert: {
          asset_class: string
          created_at?: string
          display_name?: string | null
          id?: string
          metadata?: Json
          quote_currency?: string | null
          symbol: string
          workspace_id: string
        }
        Update: {
          asset_class?: string
          created_at?: string
          display_name?: string | null
          id?: string
          metadata?: Json
          quote_currency?: string | null
          symbol?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_assets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      market_observations: {
        Row: {
          asset_id: string
          currency: string | null
          id: number
          ingested_at: string
          metadata: Json
          observed_at: string
          price: number
          source_key: string
          workspace_id: string
        }
        Insert: {
          asset_id: string
          currency?: string | null
          id?: never
          ingested_at?: string
          metadata?: Json
          observed_at: string
          price: number
          source_key: string
          workspace_id: string
        }
        Update: {
          asset_id?: string
          currency?: string | null
          id?: never
          ingested_at?: string
          metadata?: Json
          observed_at?: string
          price?: number
          source_key?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_market_observations_asset_tenant"
            columns: ["workspace_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "market_assets"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "market_observations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      metric_snapshots: {
        Row: {
          created_at: string
          dimensions: Json
          id: number
          metric_key: string
          metric_value: number | null
          observed_at: string
          provenance: Json
          workspace_id: string
        }
        Insert: {
          created_at?: string
          dimensions?: Json
          id?: never
          metric_key: string
          metric_value?: number | null
          observed_at: string
          provenance?: Json
          workspace_id: string
        }
        Update: {
          created_at?: string
          dimensions?: Json
          id?: never
          metric_key?: string
          metric_value?: number | null
          observed_at?: string
          provenance?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "metric_snapshots_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      model_registry: {
        Row: {
          artifact_uri: string | null
          created_at: string
          id: string
          metrics: Json
          model_key: string
          status: string
          task_type: string
          version: string
          workspace_id: string
        }
        Insert: {
          artifact_uri?: string | null
          created_at?: string
          id?: string
          metrics?: Json
          model_key: string
          status?: string
          task_type: string
          version: string
          workspace_id: string
        }
        Update: {
          artifact_uri?: string | null
          created_at?: string
          id?: string
          metrics?: Json
          model_key?: string
          status?: string
          task_type?: string
          version?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "model_registry_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      model_runs: {
        Row: {
          created_at: string
          evaluation_metrics: Json
          finished_at: string | null
          id: string
          model_id: string | null
          parameters: Json
          started_at: string | null
          status: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          evaluation_metrics?: Json
          finished_at?: string | null
          id?: string
          model_id?: string | null
          parameters?: Json
          started_at?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          evaluation_metrics?: Json
          finished_at?: string | null
          id?: string
          model_id?: string | null
          parameters?: Json
          started_at?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_model_runs_model_tenant"
            columns: ["workspace_id", "model_id"]
            isOneToOne: false
            referencedRelation: "model_registry"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "model_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          channel: string
          created_at: string
          id: string
          read_at: string | null
          recipient_user_id: string | null
          title: string
          workspace_id: string
        }
        Insert: {
          body?: string | null
          channel?: string
          created_at?: string
          id?: string
          read_at?: string | null
          recipient_user_id?: string | null
          title: string
          workspace_id: string
        }
        Update: {
          body?: string | null
          channel?: string
          created_at?: string
          id?: string
          read_at?: string | null
          recipient_user_id?: string | null
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          setting_key: string
          setting_value: Json
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        Insert: {
          setting_key: string
          setting_value?: Json
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          setting_key?: string
          setting_value?: Json
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "system_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_runs: {
        Row: {
          context: Json
          created_at: string
          finished_at: string | null
          id: string
          started_at: string | null
          status: string
          workflow_id: string | null
          workspace_id: string
        }
        Insert: {
          context?: Json
          created_at?: string
          finished_at?: string | null
          id?: string
          started_at?: string | null
          status?: string
          workflow_id?: string | null
          workspace_id: string
        }
        Update: {
          context?: Json
          created_at?: string
          finished_at?: string | null
          id?: string
          started_at?: string | null
          status?: string
          workflow_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_workflow_runs_workflow_tenant"
            columns: ["workspace_id", "workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "workflow_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workflows: {
        Row: {
          created_at: string
          definition: Json
          enabled: boolean
          id: string
          updated_at: string
          workflow_key: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          definition?: Json
          enabled?: boolean
          id?: string
          updated_at?: string
          workflow_key: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          definition?: Json
          enabled?: boolean
          id?: string
          updated_at?: string
          workflow_key?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflows_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          joined_at: string
          role: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          joined_at?: string
          role: string
          user_id: string
          workspace_id: string
        }
        Update: {
          joined_at?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_workspace: {
        Args: { p_name: string; p_slug: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
