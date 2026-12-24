// Gerado via Supabase MCP (generate_typescript_types) — Projeto Olympos V5.9
// Nao editar manualmente sem sincronizar migrations Supabase.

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_feature_flags: {
        Row: {
          id: number
          oraculo_generativo_ativo: boolean
          permitir_visitante_ia: boolean
          prometheus_catalogacao_ia_ativo: boolean
          triagem_assistiva_ativo: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          oraculo_generativo_ativo?: boolean
          permitir_visitante_ia?: boolean
          prometheus_catalogacao_ia_ativo?: boolean
          triagem_assistiva_ativo?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          oraculo_generativo_ativo?: boolean
          permitir_visitante_ia?: boolean
          prometheus_catalogacao_ia_ativo?: boolean
          triagem_assistiva_ativo?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_quota_ledger: {
        Row: {
          atualizado_em: string
          data_ref: string
          erros_429: number
          hard_cap: number
          modelo: string
          requests_usadas: number
          soft_cap: number
          tokens_entrada: number
          tokens_saida: number
        }
        Insert: {
          atualizado_em?: string
          data_ref: string
          erros_429?: number
          hard_cap: number
          modelo: string
          requests_usadas?: number
          soft_cap: number
          tokens_entrada?: number
          tokens_saida?: number
        }
        Update: {
          atualizado_em?: string
          data_ref?: string
          erros_429?: number
          hard_cap?: number
          modelo?: string
          requests_usadas?: number
          soft_cap?: number
          tokens_entrada?: number
          tokens_saida?: number
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          id: number
          new_data: Json | null
          old_data: Json | null
          performed_by: string | null
          record_id: string | null
          role_at_action: Database["public"]["Enums"]["app_role"] | null
          table_name: string
          timestamp: string
        }
        Insert: {
          action: string
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          performed_by?: string | null
          record_id?: string | null
          role_at_action?: Database["public"]["Enums"]["app_role"] | null
          table_name: string
          timestamp?: string
        }
        Update: {
          action?: string
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          performed_by?: string | null
          record_id?: string | null
          role_at_action?: Database["public"]["Enums"]["app_role"] | null
          table_name?: string
          timestamp?: string
        }
        Relationships: []
      }
      backup_runs: {
        Row: {
          arquivo_nome: string
          checksum_sha256: string | null
          detalhes_json: Json
          executado_em: string
          id: number
          status: string
          tamanho_bytes: number | null
          tipo: string
        }
        Insert: {
          arquivo_nome: string
          checksum_sha256?: string | null
          detalhes_json?: Json
          executado_em?: string
          id?: number
          status: string
          tamanho_bytes?: number | null
          tipo: string
        }
        Update: {
          arquivo_nome?: string
          checksum_sha256?: string | null
          detalhes_json?: Json
          executado_em?: string
          id?: number
          status?: string
          tamanho_bytes?: number | null
          tipo?: string
        }
        Relationships: []
      }
      calendario_agenda: {
        Row: {
          ano: number
          carga_horaria_horas: number | null
          categoria: string
          codigos_inep_afetados: string[]
          concluido_em: string | null
          cor: string | null
          created_at: string
          criado_por: string | null
          data_fim: string
          data_inicio: string
          data_retorno_normal: string | null
          descricao: string | null
          horario: string | null
          icone: string | null
          id: string
          letivo: boolean
          local: string | null
          publico_alvo: string | null
          setor: string
          status: string
          tipo_impacto_operacional: string
          titulo: string
          updated_at: string
        }
        Insert: {
          ano?: number
          carga_horaria_horas?: number | null
          categoria?: string
          codigos_inep_afetados?: string[]
          concluido_em?: string | null
          cor?: string | null
          created_at?: string
          criado_por?: string | null
          data_fim: string
          data_inicio: string
          data_retorno_normal?: string | null
          descricao?: string | null
          horario?: string | null
          icone?: string | null
          id: string
          letivo?: boolean
          local?: string | null
          publico_alvo?: string | null
          setor: string
          status?: string
          tipo_impacto_operacional?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          ano?: number
          carga_horaria_horas?: number | null
          categoria?: string
          codigos_inep_afetados?: string[]
          concluido_em?: string | null
          cor?: string | null
          created_at?: string
          criado_por?: string | null
          data_fim?: string
          data_inicio?: string
          data_retorno_normal?: string | null
          descricao?: string | null
          horario?: string | null
          icone?: string | null
          id?: string
          letivo?: boolean
          local?: string | null
          publico_alvo?: string | null
          setor?: string
          status?: string
          tipo_impacto_operacional?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      catalogos_json: {
        Row: {
          chave: string
          conteudo: Json
          created_at: string
          descricao: string | null
          updated_at: string
          versao: number
        }
        Insert: {
          chave: string
          conteudo?: Json
          created_at?: string
          descricao?: string | null
          updated_at?: string
          versao?: number
        }
        Update: {
          chave?: string
          conteudo?: Json
          created_at?: string
          descricao?: string | null
          updated_at?: string
          versao?: number
        }
        Relationships: []
      }
      chat_arquivos_drive: {
        Row: {
          checksum_sha256: string | null
          drive_folder_id: string
          drive_spreadsheet_id: string
          drive_spreadsheet_url: string
          id: string
          sala_id: string
          total_linhas_arquivadas: number
          ultima_mensagem_id_arquivada: number
          ultimo_arquivamento_em: string
        }
        Insert: {
          checksum_sha256?: string | null
          drive_folder_id: string
          drive_spreadsheet_id: string
          drive_spreadsheet_url: string
          id?: string
          sala_id: string
          total_linhas_arquivadas?: number
          ultima_mensagem_id_arquivada?: number
          ultimo_arquivamento_em?: string
        }
        Update: {
          checksum_sha256?: string | null
          drive_folder_id?: string
          drive_spreadsheet_id?: string
          drive_spreadsheet_url?: string
          id?: string
          sala_id?: string
          total_linhas_arquivadas?: number
          ultima_mensagem_id_arquivada?: number
          ultimo_arquivamento_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_arquivos_drive_sala_id_fkey"
            columns: ["sala_id"]
            isOneToOne: true
            referencedRelation: "chat_salas"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_mensagens: {
        Row: {
          conteudo: string
          editada_em: string | null
          enviada_em: string
          excluida_em: string | null
          id: number
          referencia_entidade_json: Json | null
          remetente_id: string
          sala_id: string
        }
        Insert: {
          conteudo: string
          editada_em?: string | null
          enviada_em?: string
          excluida_em?: string | null
          id?: never
          referencia_entidade_json?: Json | null
          remetente_id: string
          sala_id: string
        }
        Update: {
          conteudo?: string
          editada_em?: string | null
          enviada_em?: string
          excluida_em?: string | null
          id?: never
          referencia_entidade_json?: Json | null
          remetente_id?: string
          sala_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_mensagens_remetente_id_fkey"
            columns: ["remetente_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_mensagens_sala_id_fkey"
            columns: ["sala_id"]
            isOneToOne: false
            referencedRelation: "chat_salas"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_participantes: {
        Row: {
          adicionado_em: string
          papel_sala: string
          sala_id: string
          silenciada: boolean
          ultima_leitura_em: string
          user_id: string
        }
        Insert: {
          adicionado_em?: string
          papel_sala?: string
          sala_id: string
          silenciada?: boolean
          ultima_leitura_em?: string
          user_id: string
        }
        Update: {
          adicionado_em?: string
          papel_sala?: string
          sala_id?: string
          silenciada?: boolean
          ultima_leitura_em?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_participantes_sala_id_fkey"
            columns: ["sala_id"]
            isOneToOne: false
            referencedRelation: "chat_salas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_participantes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_salas: {
        Row: {
          arquivada_em: string | null
          arquivamento_drive_ativo: boolean
          chave_direta: string | null
          criado_em: string
          criado_por: string
          id: string
          nome: string | null
          setor_vinculado: string | null
          tipo: string
          ultima_mensagem_em: string | null
        }
        Insert: {
          arquivada_em?: string | null
          arquivamento_drive_ativo?: boolean
          chave_direta?: string | null
          criado_em?: string
          criado_por: string
          id?: string
          nome?: string | null
          setor_vinculado?: string | null
          tipo: string
          ultima_mensagem_em?: string | null
        }
        Update: {
          arquivada_em?: string | null
          arquivamento_drive_ativo?: boolean
          chave_direta?: string | null
          criado_em?: string
          criado_por?: string
          id?: string
          nome?: string | null
          setor_vinculado?: string | null
          tipo?: string
          ultima_mensagem_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_salas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chamados_materiais_almoxarifado: {
        Row: {
          efetivado_em: string | null
          id: string
          lote_id: string
          movimentacao_id: string | null
          observacao: string | null
          pendencia_id: number
          quantidade_entregue: number | null
          quantidade_reservada: number
          quantidade_solicitada: number
          recebido_por_nome: string | null
          remessa_codigo: string | null
          solicitado_em: string
          solicitado_por: string | null
          status_material: string
        }
        Insert: {
          efetivado_em?: string | null
          id?: string
          lote_id: string
          movimentacao_id?: string | null
          observacao?: string | null
          pendencia_id: number
          quantidade_entregue?: number | null
          quantidade_reservada?: number
          quantidade_solicitada: number
          recebido_por_nome?: string | null
          remessa_codigo?: string | null
          solicitado_em?: string
          solicitado_por?: string | null
          status_material: string
        }
        Update: {
          efetivado_em?: string | null
          id?: string
          lote_id?: string
          movimentacao_id?: string | null
          observacao?: string | null
          pendencia_id?: number
          quantidade_entregue?: number | null
          quantidade_reservada?: number
          quantidade_solicitada?: number
          recebido_por_nome?: string | null
          remessa_codigo?: string | null
          solicitado_em?: string
          solicitado_por?: string | null
          status_material?: string
        }
        Relationships: []
      }
      chamados_trocas_patrimoniais: {
        Row: {
          codigo_inep: string | null
          confirmado_em: string | null
          confirmado_por: string | null
          criado_em: string
          criado_por: string | null
          escola_id: string | null
          id: string
          item_defeituoso_id: string
          item_substituto_id: string | null
          laudo_tecnico: string | null
          motivo_troca: string
          pendencia_id: number
          status_confirmacao: string
        }
        Insert: {
          codigo_inep?: string | null
          confirmado_em?: string | null
          confirmado_por?: string | null
          criado_em?: string
          criado_por?: string | null
          escola_id?: string | null
          id?: string
          item_defeituoso_id: string
          item_substituto_id?: string | null
          laudo_tecnico?: string | null
          motivo_troca: string
          pendencia_id: number
          status_confirmacao?: string
        }
        Update: {
          codigo_inep?: string | null
          confirmado_em?: string | null
          confirmado_por?: string | null
          criado_em?: string
          criado_por?: string | null
          escola_id?: string | null
          id?: string
          item_defeituoso_id?: string
          item_substituto_id?: string | null
          laudo_tecnico?: string | null
          motivo_troca?: string
          pendencia_id?: number
          status_confirmacao?: string
        }
        Relationships: []
      }
      diario_execucoes: {
        Row: {
          data_referencia: string
          dentro_sla_08h: boolean
          detalhes_json: Json
          duracao_ms: number
          executado_em: string
          github_run_id: string | null
          horario_brt: string
          ia_falhas_402: number
          ia_falhas_429: number
          ia_outras_falhas: number
          ia_sucessos: number
          ia_tentativas: number
          id: number
          metodo_upload_drive: string
          modo_coleta: string
          status: string
          taxa_falha_ia: number
          total_publicacoes: number
          total_smeb: number
          usou_fallback_data: boolean
        }
        Insert: {
          data_referencia: string
          dentro_sla_08h?: boolean
          detalhes_json?: Json
          duracao_ms?: number
          executado_em?: string
          github_run_id?: string | null
          horario_brt?: string
          ia_falhas_402?: number
          ia_falhas_429?: number
          ia_outras_falhas?: number
          ia_sucessos?: number
          ia_tentativas?: number
          id?: number
          metodo_upload_drive?: string
          modo_coleta?: string
          status?: string
          taxa_falha_ia?: number
          total_publicacoes?: number
          total_smeb?: number
          usou_fallback_data?: boolean
        }
        Update: {
          data_referencia?: string
          dentro_sla_08h?: boolean
          detalhes_json?: Json
          duracao_ms?: number
          executado_em?: string
          github_run_id?: string | null
          horario_brt?: string
          ia_falhas_402?: number
          ia_falhas_429?: number
          ia_outras_falhas?: number
          ia_sucessos?: number
          ia_tentativas?: number
          id?: number
          metodo_upload_drive?: string
          modo_coleta?: string
          status?: string
          taxa_falha_ia?: number
          total_publicacoes?: number
          total_smeb?: number
          usou_fallback_data?: boolean
        }
        Relationships: []
      }
      documentos_emitidos: {
        Row: {
          ano: number | null
          assunto_ou_titulo: string | null
          criado_em: string | null
          destinatario_ou_servidor: string | null
          drive_file_id: string
          drive_url: string
          emitido_por: string | null
          id: number
          mime_type: string | null
          modificado_em: string | null
          nome_arquivo: string
          numero: number | null
          pasta_drive_id: string
          pdf_export_url: string | null
          setor_codigo: string | null
          sigla_setor: string | null
          sincronizado_em: string
          subcategoria: string
          tipo: string
        }
        Insert: {
          ano?: number | null
          assunto_ou_titulo?: string | null
          criado_em?: string | null
          destinatario_ou_servidor?: string | null
          drive_file_id: string
          drive_url: string
          emitido_por?: string | null
          id?: number
          mime_type?: string | null
          modificado_em?: string | null
          nome_arquivo: string
          numero?: number | null
          pasta_drive_id: string
          pdf_export_url?: string | null
          setor_codigo?: string | null
          sigla_setor?: string | null
          sincronizado_em?: string
          subcategoria?: string
          tipo: string
        }
        Update: {
          ano?: number | null
          assunto_ou_titulo?: string | null
          criado_em?: string | null
          destinatario_ou_servidor?: string | null
          drive_file_id?: string
          drive_url?: string
          emitido_por?: string | null
          id?: number
          mime_type?: string | null
          modificado_em?: string | null
          nome_arquivo?: string
          numero?: number | null
          pasta_drive_id?: string
          pdf_export_url?: string | null
          setor_codigo?: string | null
          sigla_setor?: string | null
          sincronizado_em?: string
          subcategoria?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_emitidos_setor_codigo_fkey"
            columns: ["setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
        ]
      }
      escolas: {
        Row: {
          bairro_distrito: string | null
          categoria: string
          cor: string | null
          created_at: string
          diretor: string | null
          endereco: string | null
          icone: string | null
          id: string
          inep: string | null
          latitude: number
          longitude: number
          nome: string
          rede: string
          segmentos: string[]
          status: string
          telefone: string | null
          turnos: string[] | null
          updated_at: string
          zona: string
        }
        Insert: {
          bairro_distrito?: string | null
          categoria?: string
          cor?: string | null
          created_at?: string
          diretor?: string | null
          endereco?: string | null
          icone?: string | null
          id: string
          inep?: string | null
          latitude: number
          longitude: number
          nome: string
          rede?: string
          segmentos?: string[]
          status?: string
          telefone?: string | null
          turnos?: string[] | null
          updated_at?: string
          zona?: string
        }
        Update: {
          bairro_distrito?: string | null
          categoria?: string
          cor?: string | null
          created_at?: string
          diretor?: string | null
          endereco?: string | null
          icone?: string | null
          id?: string
          inep?: string | null
          latitude?: number
          longitude?: number
          nome?: string
          rede?: string
          segmentos?: string[]
          status?: string
          telefone?: string | null
          turnos?: string[] | null
          updated_at?: string
          zona?: string
        }
        Relationships: []
      }
      folha_intermunicipal: {
        Row: {
          cargo: string
          created_at: string
          dados_remuneracao: Json | null
          id: string
          mes_ano: string
          municipio: string
        }
        Insert: {
          cargo: string
          created_at?: string
          dados_remuneracao?: Json | null
          id?: string
          mes_ano: string
          municipio: string
        }
        Update: {
          cargo?: string
          created_at?: string
          dados_remuneracao?: Json | null
          id?: string
          mes_ano?: string
          municipio?: string
        }
        Relationships: []
      }
      gateway_rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        Insert: {
          hits?: number
          key: string
          window_start: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      inventario_anexos: {
        Row: {
          criado_em: string
          drive_file_id: string
          drive_folder_id: string | null
          drive_view_url: string
          enviado_por: string | null
          id: string
          item_id: string | null
          legenda: string | null
          lote_id: string | null
          mime_type: string
          movimentacao_id: string | null
          nome_arquivo: string
          remessa_codigo: string | null
          sha256_hex: string | null
          tamanho_bytes: number | null
          tipo_anexo: string
        }
        Insert: {
          criado_em?: string
          drive_file_id: string
          drive_folder_id?: string | null
          drive_view_url: string
          enviado_por?: string | null
          id?: string
          item_id?: string | null
          legenda?: string | null
          lote_id?: string | null
          mime_type: string
          movimentacao_id?: string | null
          nome_arquivo: string
          remessa_codigo?: string | null
          sha256_hex?: string | null
          tamanho_bytes?: number | null
          tipo_anexo?: string
        }
        Update: {
          criado_em?: string
          drive_file_id?: string
          drive_folder_id?: string | null
          drive_view_url?: string
          enviado_por?: string | null
          id?: string
          item_id?: string | null
          legenda?: string | null
          lote_id?: string | null
          mime_type?: string
          movimentacao_id?: string | null
          nome_arquivo?: string
          remessa_codigo?: string | null
          sha256_hex?: string | null
          tamanho_bytes?: number | null
          tipo_anexo?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventario_anexos_enviado_por_fkey"
            columns: ["enviado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_anexos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventario_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_anexos_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "inventario_catalogo_lotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_anexos_movimentacao_id_fkey"
            columns: ["movimentacao_id"]
            isOneToOne: false
            referencedRelation: "inventario_movimentacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_catalogo_lotes: {
        Row: {
          atualizado_em: string
          categoria: string
          codigo_lote: string
          criado_em: string
          criado_por: string | null
          data_entrada_deposito: string
          descricao: string | null
          documento_entrada: string | null
          estoque_minimo: number
          fornecedor_origem: string | null
          id: string
          marca_modelo: string | null
          modo_rastreio: string
          nome_item: string
          observacoes: string | null
          quantidade_entrada: number
          saldo_atual_deposito: number
          saldo_reservado_deposito?: number | null
          unidade_medida: string
          valor_unitario: number | null
        }
        Insert: {
          atualizado_em?: string
          categoria?: string
          codigo_lote: string
          criado_em?: string
          criado_por?: string | null
          data_entrada_deposito?: string
          descricao?: string | null
          documento_entrada?: string | null
          estoque_minimo?: number
          fornecedor_origem?: string | null
          id?: string
          marca_modelo?: string | null
          modo_rastreio?: string
          nome_item: string
          observacoes?: string | null
          quantidade_entrada: number
          saldo_atual_deposito?: number
          saldo_reservado_deposito?: number | null
          unidade_medida?: string
          valor_unitario?: number | null
        }
        Update: {
          atualizado_em?: string
          categoria?: string
          codigo_lote?: string
          criado_em?: string
          criado_por?: string | null
          data_entrada_deposito?: string
          descricao?: string | null
          documento_entrada?: string | null
          estoque_minimo?: number
          fornecedor_origem?: string | null
          id?: string
          marca_modelo?: string | null
          modo_rastreio?: string
          nome_item?: string
          observacoes?: string | null
          quantidade_entrada?: number
          saldo_atual_deposito?: number
          saldo_reservado_deposito?: number | null
          unidade_medida?: string
          valor_unitario?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inventario_catalogo_lotes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_itens: {
        Row: {
          ambiente_detalhe: string | null
          atualizado_em: string
          categoria: string
          codigo_unico: string
          criado_em: string
          criado_por: string | null
          data_entrada_deposito: string
          data_saida_deposito: string | null
          data_ultima_movimentacao: string
          descricao: string | null
          estado_conservacao: string
          id: string
          lotacao_anterior_escola_id: string | null
          lotacao_anterior_nome: string | null
          lotacao_anterior_setor_codigo: string | null
          lotacao_anterior_tipo: string | null
          lotacao_atual_escola_id: string | null
          lotacao_atual_nome: string
          lotacao_atual_setor_codigo: string | null
          lotacao_atual_tipo: string
          lote_id: string | null
          marca_modelo: string | null
          nome_detalhado: string
          numero_serie: string | null
          observacoes: string | null
          responsavel_atual_nome: string | null
          status_item: string
          tombamento_prefeitura: string | null
        }
        Insert: {
          ambiente_detalhe?: string | null
          atualizado_em?: string
          categoria?: string
          codigo_unico: string
          criado_em?: string
          criado_por?: string | null
          data_entrada_deposito?: string
          data_saida_deposito?: string | null
          data_ultima_movimentacao?: string
          descricao?: string | null
          estado_conservacao?: string
          id?: string
          lotacao_anterior_escola_id?: string | null
          lotacao_anterior_nome?: string | null
          lotacao_anterior_setor_codigo?: string | null
          lotacao_anterior_tipo?: string | null
          lotacao_atual_escola_id?: string | null
          lotacao_atual_nome?: string
          lotacao_atual_setor_codigo?: string | null
          lotacao_atual_tipo?: string
          lote_id?: string | null
          marca_modelo?: string | null
          nome_detalhado: string
          numero_serie?: string | null
          observacoes?: string | null
          responsavel_atual_nome?: string | null
          status_item?: string
          tombamento_prefeitura?: string | null
        }
        Update: {
          ambiente_detalhe?: string | null
          atualizado_em?: string
          categoria?: string
          codigo_unico?: string
          criado_em?: string
          criado_por?: string | null
          data_entrada_deposito?: string
          data_saida_deposito?: string | null
          data_ultima_movimentacao?: string
          descricao?: string | null
          estado_conservacao?: string
          id?: string
          lotacao_anterior_escola_id?: string | null
          lotacao_anterior_nome?: string | null
          lotacao_anterior_setor_codigo?: string | null
          lotacao_anterior_tipo?: string | null
          lotacao_atual_escola_id?: string | null
          lotacao_atual_nome?: string
          lotacao_atual_setor_codigo?: string | null
          lotacao_atual_tipo?: string
          lote_id?: string | null
          marca_modelo?: string | null
          nome_detalhado?: string
          numero_serie?: string | null
          observacoes?: string | null
          responsavel_atual_nome?: string | null
          status_item?: string
          tombamento_prefeitura?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventario_itens_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_lotacao_anterior_escola_id_fkey"
            columns: ["lotacao_anterior_escola_id"]
            isOneToOne: false
            referencedRelation: "escolas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_lotacao_anterior_setor_codigo_fkey"
            columns: ["lotacao_anterior_setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "inventario_itens_lotacao_atual_escola_id_fkey"
            columns: ["lotacao_atual_escola_id"]
            isOneToOne: false
            referencedRelation: "escolas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_lotacao_atual_setor_codigo_fkey"
            columns: ["lotacao_atual_setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "inventario_itens_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "inventario_catalogo_lotes"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_movimentacoes: {
        Row: {
          destino_ambiente: string | null
          destino_escola_id: string | null
          destino_nome: string
          destino_setor_codigo: string | null
          destino_tipo: string
          estado_conservacao_momento: string | null
          id: string
          item_id: string | null
          lote_id: string | null
          motivo_observacao: string | null
          origem_escola_id: string | null
          origem_nome: string | null
          origem_setor_codigo: string | null
          origem_tipo: string | null
          pendencia_id?: number | null
          quantidade: number
          realizado_em: string
          realizado_por: string | null
          recebido_por_cargo: string | null
          recebido_por_nome: string | null
          remessa_codigo: string
          termo_drive_file_id: string | null
          termo_drive_url: string | null
          tipo_movimentacao: string
          tipo_termo: string | null
        }
        Insert: {
          destino_ambiente?: string | null
          destino_escola_id?: string | null
          destino_nome: string
          destino_setor_codigo?: string | null
          destino_tipo: string
          estado_conservacao_momento?: string | null
          id?: string
          item_id?: string | null
          lote_id?: string | null
          motivo_observacao?: string | null
          origem_escola_id?: string | null
          origem_nome?: string | null
          origem_setor_codigo?: string | null
          origem_tipo?: string | null
          pendencia_id?: number | null
          quantidade?: number
          realizado_em?: string
          realizado_por?: string | null
          recebido_por_cargo?: string | null
          recebido_por_nome?: string | null
          remessa_codigo: string
          termo_drive_file_id?: string | null
          termo_drive_url?: string | null
          tipo_movimentacao: string
          tipo_termo?: string | null
        }
        Update: {
          destino_ambiente?: string | null
          destino_escola_id?: string | null
          destino_nome?: string
          destino_setor_codigo?: string | null
          destino_tipo?: string
          estado_conservacao_momento?: string | null
          id?: string
          item_id?: string | null
          lote_id?: string | null
          motivo_observacao?: string | null
          origem_escola_id?: string | null
          origem_nome?: string | null
          origem_setor_codigo?: string | null
          origem_tipo?: string | null
          pendencia_id?: number | null
          quantidade?: number
          realizado_em?: string
          realizado_por?: string | null
          recebido_por_cargo?: string | null
          recebido_por_nome?: string | null
          remessa_codigo?: string
          termo_drive_file_id?: string | null
          termo_drive_url?: string | null
          tipo_movimentacao?: string
          tipo_termo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventario_movimentacoes_destino_escola_id_fkey"
            columns: ["destino_escola_id"]
            isOneToOne: false
            referencedRelation: "escolas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimentacoes_destino_setor_codigo_fkey"
            columns: ["destino_setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "inventario_movimentacoes_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventario_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimentacoes_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "inventario_catalogo_lotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimentacoes_origem_escola_id_fkey"
            columns: ["origem_escola_id"]
            isOneToOne: false
            referencedRelation: "escolas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimentacoes_origem_setor_codigo_fkey"
            columns: ["origem_setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "inventario_movimentacoes_realizado_por_fkey"
            columns: ["realizado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      licencas: {
        Row: {
          created_at: string
          dados_medicos_encrypted: string | null
          data_inicio: string
          data_termino: string | null
          id: string
          parecer_numero: string | null
          periodo_aquisitivo: string | null
          servidor_id: string
          status: string
          tipo_licenca: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          dados_medicos_encrypted?: string | null
          data_inicio: string
          data_termino?: string | null
          id?: string
          parecer_numero?: string | null
          periodo_aquisitivo?: string | null
          servidor_id: string
          status?: string
          tipo_licenca: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dados_medicos_encrypted?: string | null
          data_inicio?: string
          data_termino?: string | null
          id?: string
          parecer_numero?: string | null
          periodo_aquisitivo?: string | null
          servidor_id?: string
          status?: string
          tipo_licenca?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "licencas_servidor_id_fkey"
            columns: ["servidor_id"]
            isOneToOne: false
            referencedRelation: "servidores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_servidor_id_fkey"
            columns: ["servidor_id"]
            isOneToOne: false
            referencedRelation: "servidores_pedagogico_view"
            referencedColumns: ["id"]
          },
        ]
      }
      modelos_snippets: {
        Row: {
          atualizado_em: string
          categoria: string
          conteudo_json: Json | null
          conteudo_texto: string
          criado_por: string | null
          id: string
          persona_tag: string | null
          roles_permitidos: string[]
          titulo: string
          variaveis_suportadas: string[]
        }
        Insert: {
          atualizado_em?: string
          categoria: string
          conteudo_json?: Json | null
          conteudo_texto: string
          criado_por?: string | null
          id?: string
          persona_tag?: string | null
          roles_permitidos?: string[]
          titulo: string
          variaveis_suportadas?: string[]
        }
        Update: {
          atualizado_em?: string
          categoria?: string
          conteudo_json?: Json | null
          conteudo_texto?: string
          criado_por?: string | null
          id?: string
          persona_tag?: string | null
          roles_permitidos?: string[]
          titulo?: string
          variaveis_suportadas?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "modelos_snippets_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mural_confirmacoes_leitura: {
        Row: {
          lido_em: string
          publicacao_id: string
          user_id: string
        }
        Insert: {
          lido_em?: string
          publicacao_id: string
          user_id: string
        }
        Update: {
          lido_em?: string
          publicacao_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mural_confirmacoes_leitura_publicacao_id_fkey"
            columns: ["publicacao_id"]
            isOneToOne: false
            referencedRelation: "mural_publicacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mural_confirmacoes_leitura_publicacao_id_fkey"
            columns: ["publicacao_id"]
            isOneToOne: false
            referencedRelation: "vw_mural_feed_ativo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mural_confirmacoes_leitura_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mural_publicacoes: {
        Row: {
          anexo_mime: string | null
          anexo_nome: string | null
          anexo_path: string | null
          arquivado_em: string | null
          atualizado_em: string
          autor_id: string
          conteudo_md: string | null
          escopo: string
          evento_calendario_id: string | null
          exibir_no_kiosk: boolean
          expira_em: string | null
          fixado: boolean
          id: string
          imagem_url: string | null
          link_acao: string | null
          publicado_em: string
          resumo: string
          setores_destino: string[]
          tipo: string
          titulo: string
        }
        Insert: {
          anexo_mime?: string | null
          anexo_nome?: string | null
          anexo_path?: string | null
          arquivado_em?: string | null
          atualizado_em?: string
          autor_id: string
          conteudo_md?: string | null
          escopo?: string
          evento_calendario_id?: string | null
          exibir_no_kiosk?: boolean
          expira_em?: string | null
          fixado?: boolean
          id?: string
          imagem_url?: string | null
          link_acao?: string | null
          publicado_em?: string
          resumo: string
          setores_destino?: string[]
          tipo?: string
          titulo: string
        }
        Update: {
          anexo_mime?: string | null
          anexo_nome?: string | null
          anexo_path?: string | null
          arquivado_em?: string | null
          atualizado_em?: string
          autor_id?: string
          conteudo_md?: string | null
          escopo?: string
          evento_calendario_id?: string | null
          exibir_no_kiosk?: boolean
          expira_em?: string | null
          fixado?: boolean
          id?: string
          imagem_url?: string | null
          link_acao?: string | null
          publicado_em?: string
          resumo?: string
          setores_destino?: string[]
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "mural_publicacoes_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mural_publicacoes_evento_calendario_id_fkey"
            columns: ["evento_calendario_id"]
            isOneToOne: false
            referencedRelation: "calendario_agenda"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacoes: {
        Row: {
          categoria: string
          criado_em: string
          dedup_key: string | null
          destinatario_roles: string[]
          destinatario_user_id: string | null
          id: number
          lida_por: string[]
          link_rota: string | null
          mensagem: string
          severidade: string
          titulo: string
        }
        Insert: {
          categoria: string
          criado_em?: string
          dedup_key?: string | null
          destinatario_roles?: string[]
          destinatario_user_id?: string | null
          id?: number
          lida_por?: string[]
          link_rota?: string | null
          mensagem: string
          severidade?: string
          titulo: string
        }
        Update: {
          categoria?: string
          criado_em?: string
          dedup_key?: string | null
          destinatario_roles?: string[]
          destinatario_user_id?: string | null
          id?: number
          lida_por?: string[]
          link_rota?: string | null
          mensagem?: string
          severidade?: string
          titulo?: string
        }
        Relationships: []
      }
      numeracao_documentos_setor: {
        Row: {
          ano: number
          atualizado_em: string
          atualizado_por: string | null
          drive_folder_id: string | null
          id: number
          proximo_numero: number
          setor_codigo: string
          sigla_documento: string
          tipo_documento: string
          ultimo_numero: number
        }
        Insert: {
          ano?: number
          atualizado_em?: string
          atualizado_por?: string | null
          drive_folder_id?: string | null
          id?: number
          proximo_numero?: number
          setor_codigo: string
          sigla_documento: string
          tipo_documento: string
          ultimo_numero?: number
        }
        Update: {
          ano?: number
          atualizado_em?: string
          atualizado_por?: string | null
          drive_folder_id?: string | null
          id?: number
          proximo_numero?: number
          setor_codigo?: string
          sigla_documento?: string
          tipo_documento?: string
          ultimo_numero?: number
        }
        Relationships: [
          {
            foreignKeyName: "numeracao_documentos_setor_setor_codigo_fkey"
            columns: ["setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
        ]
      }
      oficios_protocolos_entrada: {
        Row: {
          assunto: string
          atualizado_em: string
          codigos_inep_envolvidos: string[]
          criado_em: string
          data_recebimento: string
          drive_file_id: string | null
          drive_url: string | null
          id: string
          numero_oficio_origem: string
          numero_protocolo_entrada: string
          oficio_resposta_id: number | null
          orgao_remetente: string
          rascunho_resposta_md: string | null
          registrado_por: string | null
          resumo_demanda: string | null
          setor_destino_codigo: string
          status_protocolo: string
        }
        Insert: {
          assunto: string
          atualizado_em?: string
          codigos_inep_envolvidos: string[]
          criado_em?: string
          data_recebimento?: string
          drive_file_id?: string | null
          drive_url?: string | null
          id?: string
          numero_oficio_origem: string
          numero_protocolo_entrada: string
          oficio_resposta_id?: number | null
          orgao_remetente: string
          rascunho_resposta_md?: string | null
          registrado_por?: string | null
          resumo_demanda?: string | null
          setor_destino_codigo: string
          status_protocolo?: string
        }
        Update: {
          assunto?: string
          atualizado_em?: string
          codigos_inep_envolvidos?: string[]
          criado_em?: string
          data_recebimento?: string
          drive_file_id?: string | null
          drive_url?: string | null
          id?: string
          numero_oficio_origem?: string
          numero_protocolo_entrada?: string
          oficio_resposta_id?: number | null
          orgao_remetente?: string
          rascunho_resposta_md?: string | null
          registrado_por?: string | null
          resumo_demanda?: string | null
          setor_destino_codigo?: string
          status_protocolo?: string
        }
        Relationships: [
          {
            foreignKeyName: "oficios_protocolos_entrada_oficio_resposta_id_fkey"
            columns: ["oficio_resposta_id"]
            isOneToOne: false
            referencedRelation: "documentos_emitidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oficios_protocolos_entrada_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oficios_protocolos_entrada_setor_destino_codigo_fkey"
            columns: ["setor_destino_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
        ]
      }
      olympos_knowledge_chunks: {
        Row: {
          atualizado_em: string
          chunk_index: number
          chunk_texto: string
          conteudo_hash: string
          data_fonte: string | null
          documento_rotulo: string | null
          embedding: string | null
          fonte_id: string
          fonte_tipo: string
          id: string
          persona_tag: string | null
          rbac_min_role: string
          secao_referencia: string | null
          titulo: string
          url_fonte: string | null
        }
        Insert: {
          atualizado_em?: string
          chunk_index?: number
          chunk_texto: string
          conteudo_hash: string
          data_fonte?: string | null
          documento_rotulo?: string | null
          embedding?: string | null
          fonte_id: string
          fonte_tipo: string
          id?: string
          persona_tag?: string | null
          rbac_min_role?: string
          secao_referencia?: string | null
          titulo: string
          url_fonte?: string | null
        }
        Update: {
          atualizado_em?: string
          chunk_index?: number
          chunk_texto?: string
          conteudo_hash?: string
          data_fonte?: string | null
          documento_rotulo?: string | null
          embedding?: string | null
          fonte_id?: string
          fonte_tipo?: string
          id?: string
          persona_tag?: string | null
          rbac_min_role?: string
          secao_referencia?: string | null
          titulo?: string
          url_fonte?: string | null
        }
        Relationships: []
      }
      programas_adesao_escolas: {
        Row: {
          ciclo_id: string
          codigo_inep: string
          comprovante_url: string | null
          enviado_em: string | null
          escola_id: string | null
          id: string
          motivo_elegibilidade: string | null
          motivo_excecao: string | null
          protocolo_envio: string | null
          status_adesao: string
          status_elegibilidade: string
        }
        Insert: {
          ciclo_id: string
          codigo_inep: string
          comprovante_url?: string | null
          enviado_em?: string | null
          escola_id?: string | null
          id?: string
          motivo_elegibilidade?: string | null
          motivo_excecao?: string | null
          protocolo_envio?: string | null
          status_adesao?: string
          status_elegibilidade: string
        }
        Update: {
          ciclo_id?: string
          codigo_inep?: string
          comprovante_url?: string | null
          enviado_em?: string | null
          escola_id?: string | null
          id?: string
          motivo_elegibilidade?: string | null
          motivo_excecao?: string | null
          protocolo_envio?: string | null
          status_adesao?: string
          status_elegibilidade?: string
        }
        Relationships: []
      }
      programas_ciclos_prazos: {
        Row: {
          ativo: boolean
          documento_comprobatorio_exigido: string | null
          exercicio_ano: number
          fonte_oficial_rotulo: string | null
          fonte_oficial_url: string | null
          id: string
          prazo_limite: string | null
          programa_sigla: string
          setor_responsavel_codigo: string | null
          titulo: string
        }
        Insert: {
          ativo?: boolean
          documento_comprobatorio_exigido?: string | null
          exercicio_ano: number
          fonte_oficial_rotulo?: string | null
          fonte_oficial_url?: string | null
          id?: string
          prazo_limite?: string | null
          programa_sigla: string
          setor_responsavel_codigo?: string | null
          titulo: string
        }
        Update: {
          ativo?: boolean
          documento_comprobatorio_exigido?: string | null
          exercicio_ano?: number
          fonte_oficial_rotulo?: string | null
          fonte_oficial_url?: string | null
          id?: string
          prazo_limite?: string | null
          programa_sigla?: string
          setor_responsavel_codigo?: string | null
          titulo?: string
        }
        Relationships: []
      }
      olympos_persona_prototypes: {
        Row: {
          arquivo_memoria: string
          atualizado_em: string
          conteudo_hash: string | null
          descricao: string
          embedding: string | null
          keywords: string[]
          nome: string
          rota_sugerida: string
          slug: string
        }
        Insert: {
          arquivo_memoria: string
          atualizado_em?: string
          conteudo_hash?: string | null
          descricao: string
          embedding?: string | null
          keywords?: string[]
          nome: string
          rota_sugerida?: string
          slug: string
        }
        Update: {
          arquivo_memoria?: string
          atualizado_em?: string
          conteudo_hash?: string | null
          descricao?: string
          embedding?: string | null
          keywords?: string[]
          nome?: string
          rota_sugerida?: string
          slug?: string
        }
        Relationships: []
      }
      pendencias_chamados: {
        Row: {
          anexos: string | null
          atualizado_em: string
          auto_promovido_urgencia: boolean
          carimbo_data_hora: string
          criado_em: string
          descricao: string | null
          dia_entrega: string | null
          email: string
          finalizado_em: string | null
          id: string
          lido_em: string | null
          nome: string
          numero_protocolo: number
          observacoes_resolucao: string | null
          promovido_urgencia_em: string | null
          resolvido_por: string | null
          setor: string
          sla_estimado_entrega: string
          sla_estimado_minutos: number
          status: string
          urgencia: boolean
        }
        Insert: {
          anexos?: string | null
          atualizado_em?: string
          auto_promovido_urgencia?: boolean
          carimbo_data_hora: string
          criado_em?: string
          descricao?: string | null
          dia_entrega?: string | null
          email: string
          finalizado_em?: string | null
          id?: string
          lido_em?: string | null
          nome: string
          numero_protocolo?: number
          observacoes_resolucao?: string | null
          promovido_urgencia_em?: string | null
          resolvido_por?: string | null
          setor: string
          sla_estimado_entrega: string
          sla_estimado_minutos?: number
          status?: string
          urgencia?: boolean
        }
        Update: {
          anexos?: string | null
          atualizado_em?: string
          auto_promovido_urgencia?: boolean
          carimbo_data_hora?: string
          criado_em?: string
          descricao?: string | null
          dia_entrega?: string | null
          email?: string
          finalizado_em?: string | null
          id?: string
          lido_em?: string | null
          nome?: string
          numero_protocolo?: number
          observacoes_resolucao?: string | null
          promovido_urgencia_em?: string | null
          resolvido_por?: string | null
          setor?: string
          sla_estimado_entrega?: string
          sla_estimado_minutos?: number
          status?: string
          urgencia?: boolean
        }
        Relationships: []
      }
      pendencias_comentarios: {
        Row: {
          autor_id: string | null
          conteudo: string
          criado_em: string
          id: number
          pendencia_id: number
          tipo_evento: string
        }
        Insert: {
          autor_id?: string | null
          conteudo: string
          criado_em?: string
          id?: number
          pendencia_id: number
          tipo_evento: string
        }
        Update: {
          autor_id?: string | null
          conteudo?: string
          criado_em?: string
          id?: number
          pendencia_id?: number
          tipo_evento?: string
        }
        Relationships: [
          {
            foreignKeyName: "pendencias_comentarios_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendencias_comentarios_pendencia_id_fkey"
            columns: ["pendencia_id"]
            isOneToOne: false
            referencedRelation: "pendencias_solicitacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendencias_comentarios_pendencia_id_fkey"
            columns: ["pendencia_id"]
            isOneToOne: false
            referencedRelation: "vw_pendencias_solicitacoes_ativas"
            referencedColumns: ["id"]
          },
        ]
      }
      pendencias_solicitacoes: {
        Row: {
          alerta_24h_enviado_em: string | null
          alerta_48h_enviado_em: string | null
          anexos: string | null
          anexos_links: string[]
          assunto_tipo: string
          atualizado_em: string
          auto_promovido_urgencia: boolean
          carimbo_data_hora: string
          categoria_operacional: string
          codigo_inep: string | null
          comprovante_drive_file_id: string | null
          comprovante_entrega_url: string | null
          comprovante_validado_em: string | null
          comprovante_validado_por: string | null
          criado_em: string
          data_limite_entrega: string | null
          dedup_origem_hash: string | null
          dia_entrega: string | null
          documento_vinculado_id: number | null
          documento_vinculado_numero: string | null
          documento_vinculado_url: string | null
          email: string
          escola_id: string | null
          finalizado_em: string | null
          fonte_oficial_data: string | null
          fonte_oficial_rotulo: string | null
          fonte_oficial_tipo: string | null
          fonte_oficial_url: string | null
          id: number
          justificativa: string
          lido_em: string | null
          linha_planilha: number | null
          nome: string
          numero_protocolo: string | null
          observacoes_resolucao: string | null
          planilha_origem_id: string
          promovido_urgencia_em: string | null
          protocolo_entrada_id: string | null
          publicacao_diario_id: string | null
          resolvido_por: string | null
          responsavel_id: string | null
          setor: string
          sla_estimado_entrega: string | null
          sla_estimado_minutos: number
          status: string
          trecho_origem_diario: string | null
          triagem_confianca: number | null
          triagem_executada_em: string | null
          triagem_setor_sugerido: string | null
          triagem_snippet_sugerido_id: string | null
          triagem_urgencia_coerente: boolean | null
          triagem_urgencia_motivo: string | null
          urgencia: boolean
        }
        Insert: {
          alerta_24h_enviado_em?: string | null
          alerta_48h_enviado_em?: string | null
          anexos?: string | null
          anexos_links?: string[]
          assunto_tipo?: string
          atualizado_em?: string
          auto_promovido_urgencia?: boolean
          carimbo_data_hora?: string
          categoria_operacional?: string
          codigo_inep?: string | null
          comprovante_drive_file_id?: string | null
          comprovante_entrega_url?: string | null
          comprovante_validado_em?: string | null
          comprovante_validado_por?: string | null
          criado_em?: string
          data_limite_entrega?: string | null
          dedup_origem_hash?: string | null
          dia_entrega?: string | null
          documento_vinculado_id?: number | null
          documento_vinculado_numero?: string | null
          documento_vinculado_url?: string | null
          email: string
          escola_id?: string | null
          finalizado_em?: string | null
          fonte_oficial_data?: string | null
          fonte_oficial_rotulo?: string | null
          fonte_oficial_tipo?: string | null
          fonte_oficial_url?: string | null
          id?: number
          justificativa: string
          lido_em?: string | null
          linha_planilha?: number | null
          nome: string
          numero_protocolo?: string | null
          observacoes_resolucao?: string | null
          planilha_origem_id?: string
          promovido_urgencia_em?: string | null
          protocolo_entrada_id?: string | null
          publicacao_diario_id?: string | null
          resolvido_por?: string | null
          responsavel_id?: string | null
          setor: string
          sla_estimado_entrega?: string | null
          sla_estimado_minutos?: number
          status?: string
          trecho_origem_diario?: string | null
          triagem_confianca?: number | null
          triagem_executada_em?: string | null
          triagem_setor_sugerido?: string | null
          triagem_snippet_sugerido_id?: string | null
          triagem_urgencia_coerente?: boolean | null
          triagem_urgencia_motivo?: string | null
          urgencia?: boolean
        }
        Update: {
          alerta_24h_enviado_em?: string | null
          alerta_48h_enviado_em?: string | null
          anexos?: string | null
          anexos_links?: string[]
          assunto_tipo?: string
          atualizado_em?: string
          auto_promovido_urgencia?: boolean
          carimbo_data_hora?: string
          categoria_operacional?: string
          codigo_inep?: string | null
          comprovante_drive_file_id?: string | null
          comprovante_entrega_url?: string | null
          comprovante_validado_em?: string | null
          comprovante_validado_por?: string | null
          criado_em?: string
          data_limite_entrega?: string | null
          dedup_origem_hash?: string | null
          dia_entrega?: string | null
          documento_vinculado_id?: number | null
          documento_vinculado_numero?: string | null
          documento_vinculado_url?: string | null
          email?: string
          escola_id?: string | null
          finalizado_em?: string | null
          fonte_oficial_data?: string | null
          fonte_oficial_rotulo?: string | null
          fonte_oficial_tipo?: string | null
          fonte_oficial_url?: string | null
          id?: number
          justificativa?: string
          lido_em?: string | null
          linha_planilha?: number | null
          nome?: string
          numero_protocolo?: string | null
          observacoes_resolucao?: string | null
          planilha_origem_id?: string
          promovido_urgencia_em?: string | null
          protocolo_entrada_id?: string | null
          publicacao_diario_id?: string | null
          resolvido_por?: string | null
          responsavel_id?: string | null
          setor?: string
          sla_estimado_entrega?: string | null
          sla_estimado_minutos?: number
          status?: string
          trecho_origem_diario?: string | null
          triagem_confianca?: number | null
          triagem_executada_em?: string | null
          triagem_setor_sugerido?: string | null
          triagem_snippet_sugerido_id?: string | null
          triagem_urgencia_coerente?: boolean | null
          triagem_urgencia_motivo?: string | null
          urgencia?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pendencias_solicitacoes_documento_vinculado_id_fkey"
            columns: ["documento_vinculado_id"]
            isOneToOne: false
            referencedRelation: "documentos_emitidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendencias_solicitacoes_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendencias_solicitacoes_triagem_snippet_sugerido_id_fkey"
            columns: ["triagem_snippet_sugerido_id"]
            isOneToOne: false
            referencedRelation: "modelos_snippets"
            referencedColumns: ["id"]
          },
        ]
      }
      permutas_vigentes: {
        Row: {
          aditivo: string | null
          ato_referencia: string | null
          cargo: string | null
          cargo_funcao_exercida: string | null
          codigo_chave: string
          created_at: string
          destino: string | null
          drive_pasta_url: string | null
          ente_parceiro: string
          fluxo: string
          fluxo_rotulo: string | null
          id: string
          lotacao_origem: string | null
          matricula: string | null
          metadados: Json
          nome_servidor: string
          ordem: number | null
          origem: string | null
          status: string
          status_texto: string | null
          termo: string | null
          termo_codigo: string | null
          tipo_movimentacao: string
          updated_at: string
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        Insert: {
          aditivo?: string | null
          ato_referencia?: string | null
          cargo?: string | null
          cargo_funcao_exercida?: string | null
          codigo_chave: string
          created_at?: string
          destino?: string | null
          drive_pasta_url?: string | null
          ente_parceiro: string
          fluxo?: string
          fluxo_rotulo?: string | null
          id?: string
          lotacao_origem?: string | null
          matricula?: string | null
          metadados?: Json
          nome_servidor: string
          ordem?: number | null
          origem?: string | null
          status?: string
          status_texto?: string | null
          termo?: string | null
          termo_codigo?: string | null
          tipo_movimentacao?: string
          updated_at?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          aditivo?: string | null
          ato_referencia?: string | null
          cargo?: string | null
          cargo_funcao_exercida?: string | null
          codigo_chave?: string
          created_at?: string
          destino?: string | null
          drive_pasta_url?: string | null
          ente_parceiro?: string
          fluxo?: string
          fluxo_rotulo?: string | null
          id?: string
          lotacao_origem?: string | null
          matricula?: string | null
          metadados?: Json
          nome_servidor?: string
          ordem?: number | null
          origem?: string | null
          status?: string
          status_texto?: string | null
          termo?: string | null
          termo_codigo?: string | null
          tipo_movimentacao?: string
          updated_at?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          ativo: boolean
          cargo_setor: string
          created_at: string
          department: string | null
          email: string | null
          full_name: string
          id: string
          onboarding_version_seen: string | null
          role: Database["public"]["Enums"]["app_role"]
          setor_codigo: string
          termo_sigilo_aceito_em: string | null
          termo_sigilo_versao: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cargo_setor?: string
          created_at?: string
          department?: string | null
          email?: string | null
          full_name: string
          id: string
          onboarding_version_seen?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          setor_codigo?: string
          termo_sigilo_aceito_em?: string | null
          termo_sigilo_versao?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cargo_setor?: string
          created_at?: string
          department?: string | null
          email?: string | null
          full_name?: string
          id?: string
          onboarding_version_seen?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          setor_codigo?: string
          termo_sigilo_aceito_em?: string | null
          termo_sigilo_versao?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_setor_codigo_fkey"
            columns: ["setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
        ]
      }
      pss_candidatos: {
        Row: {
          anonimizado_em: string | null
          atualizado_em: string
          contato_criptografado: string | null
          cpf_criptografado: string | null
          cpf_hash: string | null
          cpf_mascarado: string
          criado_em: string
          data_nascimento: string | null
          email_criptografado: string | null
          id: string
          nome_completo: string
          nome_normalizado: string
        }
        Insert: {
          anonimizado_em?: string | null
          atualizado_em?: string
          contato_criptografado?: string | null
          cpf_criptografado?: string | null
          cpf_hash?: string | null
          cpf_mascarado?: string
          criado_em?: string
          data_nascimento?: string | null
          email_criptografado?: string | null
          id?: string
          nome_completo: string
          nome_normalizado: string
        }
        Update: {
          anonimizado_em?: string | null
          atualizado_em?: string
          contato_criptografado?: string | null
          cpf_criptografado?: string | null
          cpf_hash?: string | null
          cpf_mascarado?: string
          criado_em?: string
          data_nascimento?: string | null
          email_criptografado?: string | null
          id?: string
          nome_completo?: string
          nome_normalizado?: string
        }
        Relationships: []
      }
      pss_classificacao_snapshots: {
        Row: {
          criado_em: string
          criado_por: string | null
          dados_congelados_json: Json
          edital_id: string
          etapa_id: string | null
          id: string
          sha256_integridade: string
          tipo_snapshot: string
          versao: number
        }
        Insert: {
          criado_em?: string
          criado_por?: string | null
          dados_congelados_json: Json
          edital_id: string
          etapa_id?: string | null
          id?: string
          sha256_integridade: string
          tipo_snapshot: string
          versao?: number
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          dados_congelados_json?: Json
          edital_id?: string
          etapa_id?: string | null
          id?: string
          sha256_integridade?: string
          tipo_snapshot?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "pss_classificacao_snapshots_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_classificacao_snapshots_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_classificacao_snapshots_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "pss_etapas_config"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_convocacoes: {
        Row: {
          atualizado_em: string
          criado_em: string
          criado_por: string | null
          data_edital: string
          documento_emitido_id: number | null
          edital_id: string
          id: string
          local_comparecimento: string
          numero_chamada: number
          prazo_comparecimento_fim: string
          status: string
        }
        Insert: {
          atualizado_em?: string
          criado_em?: string
          criado_por?: string | null
          data_edital?: string
          documento_emitido_id?: number | null
          edital_id: string
          id?: string
          local_comparecimento: string
          numero_chamada: number
          prazo_comparecimento_fim: string
          status?: string
        }
        Update: {
          atualizado_em?: string
          criado_em?: string
          criado_por?: string | null
          data_edital?: string
          documento_emitido_id?: number | null
          edital_id?: string
          id?: string
          local_comparecimento?: string
          numero_chamada?: number
          prazo_comparecimento_fim?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pss_convocacoes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_convocacoes_documento_emitido_id_fkey"
            columns: ["documento_emitido_id"]
            isOneToOne: false
            referencedRelation: "documentos_emitidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_convocacoes_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_convocacoes_itens: {
        Row: {
          atualizado_em: string
          convocacao_id: string
          id: string
          inscricao_id: string
          observacao: string | null
          posicao_classificacao: number
          segmento_id: string
          status_pos_chamada: string
          termo_encaminhamento_url: string | null
        }
        Insert: {
          atualizado_em?: string
          convocacao_id: string
          id?: string
          inscricao_id: string
          observacao?: string | null
          posicao_classificacao: number
          segmento_id: string
          status_pos_chamada?: string
          termo_encaminhamento_url?: string | null
        }
        Update: {
          atualizado_em?: string
          convocacao_id?: string
          id?: string
          inscricao_id?: string
          observacao?: string | null
          posicao_classificacao?: number
          segmento_id?: string
          status_pos_chamada?: string
          termo_encaminhamento_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pss_convocacoes_itens_convocacao_id_fkey"
            columns: ["convocacao_id"]
            isOneToOne: false
            referencedRelation: "pss_convocacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_convocacoes_itens_inscricao_id_fkey"
            columns: ["inscricao_id"]
            isOneToOne: false
            referencedRelation: "pss_inscricoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_convocacoes_itens_segmento_id_fkey"
            columns: ["segmento_id"]
            isOneToOne: false
            referencedRelation: "pss_segmentos"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_criterios_avaliacao: {
        Row: {
          cargo_nome: string | null
          codigo: string
          criado_em: string
          eliminatorio: boolean
          etapa_id: string
          id: string
          nota_maxima: number
          ordem: number
          rotulo: string
          tipo: string
          valor_unitario: number
        }
        Insert: {
          cargo_nome?: string | null
          codigo: string
          criado_em?: string
          eliminatorio?: boolean
          etapa_id: string
          id?: string
          nota_maxima?: number
          ordem?: number
          rotulo: string
          tipo?: string
          valor_unitario?: number
        }
        Update: {
          cargo_nome?: string | null
          codigo?: string
          criado_em?: string
          eliminatorio?: boolean
          etapa_id?: string
          id?: string
          nota_maxima?: number
          ordem?: number
          rotulo?: string
          tipo?: string
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "pss_criterios_avaliacao_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "pss_etapas_config"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_editais: {
        Row: {
          aba_origem_nome: string | null
          ano: number
          atualizado_em: string
          criado_em: string
          criado_por: string | null
          criterios_desempate_json: Json
          id: string
          mapping_config_json: Json
          numero_edital: string
          planilha_origem_id: string | null
          regra_duplicidade: string
          status: string
          titulo: string
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        Insert: {
          aba_origem_nome?: string | null
          ano?: number
          atualizado_em?: string
          criado_em?: string
          criado_por?: string | null
          criterios_desempate_json?: Json
          id?: string
          mapping_config_json?: Json
          numero_edital: string
          planilha_origem_id?: string | null
          regra_duplicidade?: string
          status?: string
          titulo: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          aba_origem_nome?: string | null
          ano?: number
          atualizado_em?: string
          criado_em?: string
          criado_por?: string | null
          criterios_desempate_json?: Json
          id?: string
          mapping_config_json?: Json
          numero_edital?: string
          planilha_origem_id?: string | null
          regra_duplicidade?: string
          status?: string
          titulo?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pss_editais_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_etapas_config: {
        Row: {
          atualizado_em: string
          carater: string
          cargo_nome: string | null
          criado_em: string
          edital_id: string
          id: string
          nota_minima: number
          ordem: number
          permite_recurso: boolean
          peso: number
          status_etapa: string
          tipo_etapa: string
          titulo_etapa: string
        }
        Insert: {
          atualizado_em?: string
          carater?: string
          cargo_nome?: string | null
          criado_em?: string
          edital_id: string
          id?: string
          nota_minima?: number
          ordem?: number
          permite_recurso?: boolean
          peso?: number
          status_etapa?: string
          tipo_etapa: string
          titulo_etapa: string
        }
        Update: {
          atualizado_em?: string
          carater?: string
          cargo_nome?: string | null
          criado_em?: string
          edital_id?: string
          id?: string
          nota_minima?: number
          ordem?: number
          permite_recurso?: boolean
          peso?: number
          status_etapa?: string
          tipo_etapa?: string
          titulo_etapa?: string
        }
        Relationships: [
          {
            foreignKeyName: "pss_etapas_config_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_inscricoes: {
        Row: {
          atualizado_em: string
          candidato_id: string
          certificacoes_validadas_json: Json
          conferido_em: string | null
          conferido_por: string | null
          criado_em: string
          edital_id: string
          id: string
          motivo_triagem: string | null
          numero_inscricao: string
          raw_payload_json: Json
          segmento_id: string | null
          source_row_number: number
          status_documental: string
          status_triagem: string
          submitted_at: string
          substituida_por_id: string | null
        }
        Insert: {
          atualizado_em?: string
          candidato_id: string
          certificacoes_validadas_json?: Json
          conferido_em?: string | null
          conferido_por?: string | null
          criado_em?: string
          edital_id: string
          id?: string
          motivo_triagem?: string | null
          numero_inscricao: string
          raw_payload_json?: Json
          segmento_id?: string | null
          source_row_number: number
          status_documental?: string
          status_triagem?: string
          submitted_at: string
          substituida_por_id?: string | null
        }
        Update: {
          atualizado_em?: string
          candidato_id?: string
          certificacoes_validadas_json?: Json
          conferido_em?: string | null
          conferido_por?: string | null
          criado_em?: string
          edital_id?: string
          id?: string
          motivo_triagem?: string | null
          numero_inscricao?: string
          raw_payload_json?: Json
          segmento_id?: string | null
          source_row_number?: number
          status_documental?: string
          status_triagem?: string
          submitted_at?: string
          substituida_por_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pss_inscricoes_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "pss_candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_inscricoes_conferido_por_fkey"
            columns: ["conferido_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_inscricoes_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_inscricoes_segmento_id_fkey"
            columns: ["segmento_id"]
            isOneToOne: false
            referencedRelation: "pss_segmentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_inscricoes_substituida_por_id_fkey"
            columns: ["substituida_por_id"]
            isOneToOne: false
            referencedRelation: "pss_inscricoes"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_notas_lancamentos: {
        Row: {
          agendamento_json: Json
          atualizado_em: string
          avaliador_id: string | null
          criterio_id: string
          etapa_id: string
          id: string
          inscricao_id: string
          observacao: string | null
          status_item: string
          valor_numerico: number
        }
        Insert: {
          agendamento_json?: Json
          atualizado_em?: string
          avaliador_id?: string | null
          criterio_id: string
          etapa_id: string
          id?: string
          inscricao_id: string
          observacao?: string | null
          status_item?: string
          valor_numerico?: number
        }
        Update: {
          agendamento_json?: Json
          atualizado_em?: string
          avaliador_id?: string | null
          criterio_id?: string
          etapa_id?: string
          id?: string
          inscricao_id?: string
          observacao?: string | null
          status_item?: string
          valor_numerico?: number
        }
        Relationships: [
          {
            foreignKeyName: "pss_notas_lancamentos_avaliador_id_fkey"
            columns: ["avaliador_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_notas_lancamentos_criterio_id_fkey"
            columns: ["criterio_id"]
            isOneToOne: false
            referencedRelation: "pss_criterios_avaliacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_notas_lancamentos_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "pss_etapas_config"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_notas_lancamentos_inscricao_id_fkey"
            columns: ["inscricao_id"]
            isOneToOne: false
            referencedRelation: "pss_inscricoes"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_publicacoes: {
        Row: {
          codigo_femurn: string | null
          data_circulacao_femurn: string | null
          documento_emitido_id: number | null
          drive_url: string | null
          edital_id: string
          id: string
          publicado_em: string
          publicado_por: string | null
          snapshot_id: string | null
          texto_publico_sanitizado: string | null
          tipo_publicacao: string
          titulo: string
        }
        Insert: {
          codigo_femurn?: string | null
          data_circulacao_femurn?: string | null
          documento_emitido_id?: number | null
          drive_url?: string | null
          edital_id: string
          id?: string
          publicado_em?: string
          publicado_por?: string | null
          snapshot_id?: string | null
          texto_publico_sanitizado?: string | null
          tipo_publicacao: string
          titulo: string
        }
        Update: {
          codigo_femurn?: string | null
          data_circulacao_femurn?: string | null
          documento_emitido_id?: number | null
          drive_url?: string | null
          edital_id?: string
          id?: string
          publicado_em?: string
          publicado_por?: string | null
          snapshot_id?: string | null
          texto_publico_sanitizado?: string | null
          tipo_publicacao?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "pss_publicacoes_documento_emitido_id_fkey"
            columns: ["documento_emitido_id"]
            isOneToOne: false
            referencedRelation: "documentos_emitidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_publicacoes_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_publicacoes_publicado_por_fkey"
            columns: ["publicado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_publicacoes_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "pss_classificacao_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_recursos: {
        Row: {
          ajustes_criterios_json: Json
          argumentacao_resumo: string
          atualizado_em: string
          criado_em: string
          edital_id: string
          etapa_id: string
          id: string
          inscricao_id: string
          julgado_em: string | null
          julgado_por: string | null
          nota_anterior: number | null
          nota_revisada: number | null
          parecer_banca: string | null
          protocolo: string
          status: string
        }
        Insert: {
          ajustes_criterios_json?: Json
          argumentacao_resumo: string
          atualizado_em?: string
          criado_em?: string
          edital_id: string
          etapa_id: string
          id?: string
          inscricao_id: string
          julgado_em?: string | null
          julgado_por?: string | null
          nota_anterior?: number | null
          nota_revisada?: number | null
          parecer_banca?: string | null
          protocolo: string
          status?: string
        }
        Update: {
          ajustes_criterios_json?: Json
          argumentacao_resumo?: string
          atualizado_em?: string
          criado_em?: string
          edital_id?: string
          etapa_id?: string
          id?: string
          inscricao_id?: string
          julgado_em?: string | null
          julgado_por?: string | null
          nota_anterior?: number | null
          nota_revisada?: number | null
          parecer_banca?: string | null
          protocolo?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pss_recursos_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_recursos_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "pss_etapas_config"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_recursos_inscricao_id_fkey"
            columns: ["inscricao_id"]
            isOneToOne: false
            referencedRelation: "pss_inscricoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pss_recursos_julgado_por_fkey"
            columns: ["julgado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pss_segmentos: {
        Row: {
          atualizado_em: string
          cargo_nome: string
          certificacoes_exigidas_json: Json
          criado_em: string
          edital_id: string
          exige_certificacao: boolean
          id: string
          regiao_nome: string | null
          vagas_cr: number
          vagas_imediatas: number
        }
        Insert: {
          atualizado_em?: string
          cargo_nome: string
          certificacoes_exigidas_json?: Json
          criado_em?: string
          edital_id: string
          exige_certificacao?: boolean
          id?: string
          regiao_nome?: string | null
          vagas_cr?: number
          vagas_imediatas?: number
        }
        Update: {
          atualizado_em?: string
          cargo_nome?: string
          certificacoes_exigidas_json?: Json
          criado_em?: string
          edital_id?: string
          exige_certificacao?: boolean
          id?: string
          regiao_nome?: string | null
          vagas_cr?: number
          vagas_imediatas?: number
        }
        Relationships: [
          {
            foreignKeyName: "pss_segmentos_edital_id_fkey"
            columns: ["edital_id"]
            isOneToOne: false
            referencedRelation: "pss_editais"
            referencedColumns: ["id"]
          },
        ]
      }
      publicacoes_diario: {
        Row: {
          ato_tipo: string | null
          catalogado_por_ia: boolean
          codigo_femurn: string | null
          confianca_ia: number | null
          conteudo_ner: Json | null
          created_at: string
          data_publicacao: string
          edicao: string | null
          embedding: string | null
          escopo_orgao: string
          id: string
          matriculas: string[] | null
          modelo_ia: string | null
          motivo_relevancia_smeb: string | null
          numero_ato: string | null
          orgao: string | null
          prazos_ia: Json
          prompt_versao: string | null
          relevancia_smeb: boolean
          resumo_ia: string | null
          secretaria_origem: string | null
          servidores_envolvidos: string[] | null
          tags_ia: string[]
          titulo: string
          url_drive: string | null
          url_planilha_backup: string | null
        }
        Insert: {
          ato_tipo?: string | null
          catalogado_por_ia?: boolean
          codigo_femurn?: string | null
          confianca_ia?: number | null
          conteudo_ner?: Json | null
          created_at?: string
          data_publicacao: string
          edicao?: string | null
          embedding?: string | null
          escopo_orgao?: string
          id?: string
          matriculas?: string[] | null
          modelo_ia?: string | null
          motivo_relevancia_smeb?: string | null
          numero_ato?: string | null
          orgao?: string | null
          prazos_ia?: Json
          prompt_versao?: string | null
          relevancia_smeb?: boolean
          resumo_ia?: string | null
          secretaria_origem?: string | null
          servidores_envolvidos?: string[] | null
          tags_ia?: string[]
          titulo: string
          url_drive?: string | null
          url_planilha_backup?: string | null
        }
        Update: {
          ato_tipo?: string | null
          catalogado_por_ia?: boolean
          codigo_femurn?: string | null
          confianca_ia?: number | null
          conteudo_ner?: Json | null
          created_at?: string
          data_publicacao?: string
          edicao?: string | null
          embedding?: string | null
          escopo_orgao?: string
          id?: string
          matriculas?: string[] | null
          modelo_ia?: string | null
          motivo_relevancia_smeb?: string | null
          numero_ato?: string | null
          orgao?: string | null
          prazos_ia?: Json
          prompt_versao?: string | null
          relevancia_smeb?: boolean
          resumo_ia?: string | null
          secretaria_origem?: string | null
          servidores_envolvidos?: string[] | null
          tags_ia?: string[]
          titulo?: string
          url_drive?: string | null
          url_planilha_backup?: string | null
        }
        Relationships: []
      }
      rbac_matriz_setor_cargo: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          cargo_setor: string
          padrao_permitido: boolean
          permissao_codigo: string
          permitido: boolean
          setor_codigo: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          cargo_setor: string
          padrao_permitido?: boolean
          permissao_codigo: string
          permitido?: boolean
          setor_codigo: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          cargo_setor?: string
          padrao_permitido?: boolean
          permissao_codigo?: string
          permitido?: boolean
          setor_codigo?: string
        }
        Relationships: [
          {
            foreignKeyName: "rbac_matriz_setor_cargo_permissao_codigo_fkey"
            columns: ["permissao_codigo"]
            isOneToOne: false
            referencedRelation: "rbac_permissoes_catalogo"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "rbac_matriz_setor_cargo_setor_codigo_fkey"
            columns: ["setor_codigo"]
            isOneToOne: false
            referencedRelation: "setores_organizacionais"
            referencedColumns: ["codigo"]
          },
        ]
      }
      rbac_permissoes_catalogo: {
        Row: {
          codigo: string
          descricao: string | null
          exclusivo_gabinete: boolean
          grupo: string
          ordem: number
          requer_aal2: boolean
          rota_pagina: string | null
          rotulo: string
          somente_moderador: boolean
        }
        Insert: {
          codigo: string
          descricao?: string | null
          exclusivo_gabinete?: boolean
          grupo: string
          ordem?: number
          requer_aal2?: boolean
          rota_pagina?: string | null
          rotulo: string
          somente_moderador?: boolean
        }
        Update: {
          codigo?: string
          descricao?: string | null
          exclusivo_gabinete?: boolean
          grupo?: string
          ordem?: number
          requer_aal2?: boolean
          rota_pagina?: string | null
          rotulo?: string
          somente_moderador?: boolean
        }
        Relationships: []
      }
      rbac_usuario_overrides: {
        Row: {
          criado_em: string
          criado_por: string | null
          expira_em: string | null
          motivo: string
          permissao_codigo: string
          permitido: boolean
          user_id: string
        }
        Insert: {
          criado_em?: string
          criado_por?: string | null
          expira_em?: string | null
          motivo: string
          permissao_codigo: string
          permitido: boolean
          user_id: string
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          expira_em?: string | null
          motivo?: string
          permissao_codigo?: string
          permitido?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rbac_usuario_overrides_permissao_codigo_fkey"
            columns: ["permissao_codigo"]
            isOneToOne: false
            referencedRelation: "rbac_permissoes_catalogo"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "rbac_usuario_overrides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      secretarias_parceiras: {
        Row: {
          ativo: boolean
          contato: string | null
          cor: string | null
          created_at: string
          endereco: string | null
          icone: string | null
          id: string
          latitude: number
          longitude: number
          municipio: string
          nome: string
          regiao: string
          tipo: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          contato?: string | null
          cor?: string | null
          created_at?: string
          endereco?: string | null
          icone?: string | null
          id: string
          latitude: number
          longitude: number
          municipio: string
          nome: string
          regiao?: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          contato?: string | null
          cor?: string | null
          created_at?: string
          endereco?: string | null
          icone?: string | null
          id?: string
          latitude?: number
          longitude?: number
          municipio?: string
          nome?: string
          regiao?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      servidores: {
        Row: {
          cargo: string
          competencia: string | null
          cpf_encrypted: string | null
          cpf_hash: string | null
          created_at: string
          ente_origem: string | null
          funcao: string | null
          id: string
          lotacao: string | null
          matricula_encrypted: string | null
          matricula_hash: string | null
          nome: string
          nome_norm: string | null
          status: string
          updated_at: string
        }
        Insert: {
          cargo: string
          competencia?: string | null
          cpf_encrypted?: string | null
          cpf_hash?: string | null
          created_at?: string
          ente_origem?: string | null
          funcao?: string | null
          id?: string
          lotacao?: string | null
          matricula_encrypted?: string | null
          matricula_hash?: string | null
          nome: string
          nome_norm?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          cargo?: string
          competencia?: string | null
          cpf_encrypted?: string | null
          cpf_hash?: string | null
          created_at?: string
          ente_origem?: string | null
          funcao?: string | null
          id?: string
          lotacao?: string | null
          matricula_encrypted?: string | null
          matricula_hash?: string | null
          nome?: string
          nome_norm?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      setores_organizacionais: {
        Row: {
          ativo: boolean
          codigo: string
          cor_hex: string | null
          criado_em: string
          is_sistema: boolean
          legacy_app_role: Database["public"]["Enums"]["app_role"]
          nome: string
          ordem: number
          sigla_oficio: string
        }
        Insert: {
          ativo?: boolean
          codigo: string
          cor_hex?: string | null
          criado_em?: string
          is_sistema?: boolean
          legacy_app_role?: Database["public"]["Enums"]["app_role"]
          nome: string
          ordem?: number
          sigla_oficio: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          cor_hex?: string | null
          criado_em?: string
          is_sistema?: boolean
          legacy_app_role?: Database["public"]["Enums"]["app_role"]
          nome?: string
          ordem?: number
          sigla_oficio?: string
        }
        Relationships: []
      }
      sync_jobs: {
        Row: {
          detalhes_json: Json
          duracao_ms: number
          erros_count: number
          executado_em: string
          forcar_completo: boolean
          id: number
          incompleto: boolean
          metodo: string
          origem: string
          pastas_processadas: number
          status: string
          tipo_escopo: string
          total_encontrados: number
          total_sincronizados: number
        }
        Insert: {
          detalhes_json?: Json
          duracao_ms?: number
          erros_count?: number
          executado_em?: string
          forcar_completo?: boolean
          id?: number
          incompleto?: boolean
          metodo?: string
          origem?: string
          pastas_processadas?: number
          status?: string
          tipo_escopo?: string
          total_encontrados?: number
          total_sincronizados?: number
        }
        Update: {
          detalhes_json?: Json
          duracao_ms?: number
          erros_count?: number
          executado_em?: string
          forcar_completo?: boolean
          id?: number
          incompleto?: boolean
          metodo?: string
          origem?: string
          pastas_processadas?: number
          status?: string
          tipo_escopo?: string
          total_encontrados?: number
          total_sincronizados?: number
        }
        Relationships: []
      }
      telegram_pair_tokens: {
        Row: {
          criado_em: string
          expira_em: string
          token: string
          user_id: string
        }
        Insert: {
          criado_em?: string
          expira_em: string
          token: string
          user_id: string
        }
        Update: {
          criado_em?: string
          expira_em?: string
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_pair_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_vinculos: {
        Row: {
          ativo: boolean
          id: string
          preferencias_json: Json
          telegram_chat_id: number
          telegram_username: string | null
          user_id: string
          vinculado_em: string
        }
        Insert: {
          ativo?: boolean
          id?: string
          preferencias_json?: Json
          telegram_chat_id: number
          telegram_username?: string | null
          user_id: string
          vinculado_em?: string
        }
        Update: {
          ativo?: boolean
          id?: string
          preferencias_json?: Json
          telegram_chat_id?: number
          telegram_username?: string | null
          user_id?: string
          vinculado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_vinculos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trusted_device_challenges: {
        Row: {
          created_at: string
          device_id: string
          expires_at: string
          nonce: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          device_id: string
          expires_at: string
          nonce: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          device_id?: string
          expires_at?: string
          nonce?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trusted_device_challenges_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "trusted_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      trusted_devices: {
        Row: {
          created_at: string
          device_label: string
          id: string
          last_aal2_at: string
          public_key_jwk: Json
          revoked_at: string | null
          trusted_until: string | null
          ua_hash: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_label?: string
          id?: string
          last_aal2_at?: string
          public_key_jwk: Json
          revoked_at?: string | null
          trusted_until?: string | null
          ua_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_label?: string
          id?: string
          last_aal2_at?: string
          public_key_jwk?: Json
          revoked_at?: string | null
          trusted_until?: string | null
          ua_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      user_sessions_log: {
        Row: {
          aal: string
          created_at: string
          id: string
          last_seen_at: string
          revoked_at: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          aal?: string
          created_at?: string
          id?: string
          last_seen_at?: string
          revoked_at?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          aal?: string
          created_at?: string
          id?: string
          last_seen_at?: string
          revoked_at?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      servidores_pedagogico_view: {
        Row: {
          cargo: string | null
          created_at: string | null
          funcao: string | null
          id: string | null
          lotacao: string | null
          nome: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          cargo?: string | null
          created_at?: string | null
          funcao?: string | null
          id?: string | null
          lotacao?: string | null
          nome?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          cargo?: string | null
          created_at?: string | null
          funcao?: string | null
          id?: string | null
          lotacao?: string | null
          nome?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      vw_mural_feed_ativo: {
        Row: {
          anexo_mime: string | null
          anexo_nome: string | null
          anexo_path: string | null
          autor_id: string | null
          autor_nome: string | null
          autor_setor: string | null
          conteudo_md: string | null
          escopo: string | null
          eu_dei_ciente: boolean | null
          evento_calendario_id: string | null
          evento_categoria: string | null
          evento_data_inicio: string | null
          evento_horario: string | null
          evento_local: string | null
          evento_titulo: string | null
          exibir_no_kiosk: boolean | null
          expira_em: string | null
          fixado: boolean | null
          id: string | null
          imagem_url: string | null
          link_acao: string | null
          publicado_em: string | null
          resumo: string | null
          setores_destino: string[] | null
          tipo: string | null
          titulo: string | null
          total_confirmacoes: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mural_publicacoes_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mural_publicacoes_evento_calendario_id_fkey"
            columns: ["evento_calendario_id"]
            isOneToOne: false
            referencedRelation: "calendario_agenda"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_pendencias_chamados_ativas: {
        Row: {
          anexos: string | null
          atualizado_em: string | null
          auto_promovido_urgencia: boolean | null
          carimbo_data_hora: string | null
          criado_em: string | null
          descricao: string | null
          dia_entrega: string | null
          email: string | null
          finalizado_em: string | null
          id: string | null
          lido_em: string | null
          nome: string | null
          numero_protocolo: number | null
          observacoes_resolucao: string | null
          resolvido_por: string | null
          setor: string | null
          sla_estimado_entrega: string | null
          sla_estimado_minutos: number | null
          status: string | null
          urgencia_efetiva: boolean | null
        }
        Insert: {
          anexos?: string | null
          atualizado_em?: string | null
          auto_promovido_urgencia?: never
          carimbo_data_hora?: string | null
          criado_em?: string | null
          descricao?: string | null
          dia_entrega?: string | null
          email?: string | null
          finalizado_em?: string | null
          id?: string | null
          lido_em?: string | null
          nome?: string | null
          numero_protocolo?: number | null
          observacoes_resolucao?: string | null
          resolvido_por?: string | null
          setor?: string | null
          sla_estimado_entrega?: string | null
          sla_estimado_minutos?: number | null
          status?: string | null
          urgencia_efetiva?: never
        }
        Update: {
          anexos?: string | null
          atualizado_em?: string | null
          auto_promovido_urgencia?: never
          carimbo_data_hora?: string | null
          criado_em?: string | null
          descricao?: string | null
          dia_entrega?: string | null
          email?: string | null
          finalizado_em?: string | null
          id?: string | null
          lido_em?: string | null
          nome?: string | null
          numero_protocolo?: number | null
          observacoes_resolucao?: string | null
          resolvido_por?: string | null
          setor?: string | null
          sla_estimado_entrega?: string | null
          sla_estimado_minutos?: number | null
          status?: string | null
          urgencia_efetiva?: never
        }
        Relationships: []
      }
      vw_pendencias_solicitacoes_ativas: {
        Row: {
          alerta_24h_enviado_em: string | null
          alerta_48h_enviado_em: string | null
          anexos: string | null
          anexos_links: string[] | null
          assunto_tipo: string | null
          atualizado_em: string | null
          auto_promovido_urgencia: boolean | null
          carimbo_data_hora: string | null
          categoria_operacional: string | null
          codigo_inep: string | null
          criado_em: string | null
          data_limite_entrega: string | null
          dia_entrega: string | null
          documento_vinculado_id: number | null
          documento_vinculado_numero: string | null
          documento_vinculado_url: string | null
          email: string | null
          escola_id: string | null
          finalizado_em: string | null
          id: number | null
          justificativa: string | null
          lido_em: string | null
          linha_planilha: number | null
          nome: string | null
          numero_protocolo: string | null
          observacoes_resolucao: string | null
          planilha_origem_id: string | null
          promovido_urgencia_em: string | null
          protocolo_entrada_id: string | null
          resolvido_por: string | null
          responsavel_id: string | null
          setor: string | null
          sla_estimado_entrega: string | null
          sla_estimado_minutos: number | null
          status: string | null
          urgencia: boolean | null
          urgencia_efetiva: boolean | null
        }
        Insert: {
          alerta_24h_enviado_em?: string | null
          alerta_48h_enviado_em?: string | null
          anexos?: string | null
          anexos_links?: string[] | null
          assunto_tipo?: string | null
          atualizado_em?: string | null
          auto_promovido_urgencia?: never
          carimbo_data_hora?: string | null
          categoria_operacional?: string | null
          codigo_inep?: string | null
          criado_em?: string | null
          data_limite_entrega?: string | null
          dia_entrega?: string | null
          documento_vinculado_id?: number | null
          documento_vinculado_numero?: string | null
          documento_vinculado_url?: string | null
          email?: string | null
          escola_id?: string | null
          finalizado_em?: string | null
          id?: number | null
          justificativa?: string | null
          lido_em?: string | null
          linha_planilha?: number | null
          nome?: string | null
          numero_protocolo?: string | null
          observacoes_resolucao?: string | null
          planilha_origem_id?: string | null
          promovido_urgencia_em?: string | null
          protocolo_entrada_id?: string | null
          resolvido_por?: string | null
          responsavel_id?: string | null
          setor?: string | null
          sla_estimado_entrega?: string | null
          sla_estimado_minutos?: number | null
          status?: string | null
          urgencia?: boolean | null
          urgencia_efetiva?: never
        }
        Update: {
          alerta_24h_enviado_em?: string | null
          alerta_48h_enviado_em?: string | null
          anexos?: string | null
          anexos_links?: string[] | null
          assunto_tipo?: string | null
          atualizado_em?: string | null
          auto_promovido_urgencia?: never
          carimbo_data_hora?: string | null
          categoria_operacional?: string | null
          codigo_inep?: string | null
          criado_em?: string | null
          data_limite_entrega?: string | null
          dia_entrega?: string | null
          documento_vinculado_id?: number | null
          documento_vinculado_numero?: string | null
          documento_vinculado_url?: string | null
          email?: string | null
          escola_id?: string | null
          finalizado_em?: string | null
          id?: number | null
          justificativa?: string | null
          lido_em?: string | null
          linha_planilha?: number | null
          nome?: string | null
          numero_protocolo?: string | null
          observacoes_resolucao?: string | null
          planilha_origem_id?: string | null
          promovido_urgencia_em?: string | null
          protocolo_entrada_id?: string | null
          resolvido_por?: string | null
          responsavel_id?: string | null
          setor?: string | null
          sla_estimado_entrega?: string | null
          sla_estimado_minutos?: number | null
          status?: string | null
          urgencia?: boolean | null
          urgencia_efetiva?: never
        }
        Relationships: [
          {
            foreignKeyName: "pendencias_solicitacoes_documento_vinculado_id_fkey"
            columns: ["documento_vinculado_id"]
            isOneToOne: false
            referencedRelation: "documentos_emitidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendencias_solicitacoes_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      aceitar_termo_sigilo: { Args: { p_versao?: string }; Returns: Json }
      bulk_insert_folha_intermunicipal: {
        Args: { p_records: Json }
        Returns: number
      }
      check_rate_limit: {
        Args: { p_key: string; p_limit?: number; p_window_seconds?: number }
        Returns: boolean
      }
      decrypt_pii: {
        Args: { p_ciphertext: string; p_key?: string }
        Returns: string
      }
      encrypt_pii: {
        Args: { p_key?: string; p_plaintext: string }
        Returns: string
      }
      fn_chat_eh_participante: {
        Args: { p_sala_id: string; p_user_id?: string }
        Returns: boolean
      }
      fn_is_moderador: { Args: { p_uid?: string }; Returns: boolean }
      fn_nome_usuario_seguro: { Args: { p_uid: string }; Returns: string }
      fn_pendencia_visivel_setor: {
        Args: {
          p_email_solicitante: string
          p_responsavel_id: string
          p_setor_demanda: string
          p_uid?: string
        }
        Returns: boolean
      }
      fn_pss_normalizar_texto: { Args: { p_txt: string }; Returns: string }
      fn_setor_usuario_atual: { Args: { p_uid?: string }; Returns: string }
      fn_setor_usuario_seguro: { Args: { p_uid: string }; Returns: string }
      fn_usuario_corresponde_setores: {
        Args: { p_setores: string[]; p_uid?: string }
        Returns: boolean
      }
      fn_usuario_tem_permissao: {
        Args: { p_perm: string; p_uid?: string }
        Returns: boolean
      }
      generate_blind_index:
        | { Args: { raw_value: string }; Returns: string }
        | { Args: { pepper: string; raw_value: string }; Returns: string }
      gerar_token_pareamento_telegram: { Args: never; Returns: Json }
      get_crypto_setting: { Args: { p_key: string }; Returns: string }
      get_current_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      marcar_notificacao_lida: { Args: { p_id: number }; Returns: boolean }
      marcar_onboarding_visto: { Args: { p_versao: string }; Returns: boolean }
      marcar_todas_lidas: { Args: never; Returns: number }
      match_olympos_knowledge: {
        Args: {
          filtro_fonte?: string
          match_count?: number
          match_threshold?: number
          p_effective_role?: string
          query_embedding?: string
          query_text?: string
        }
        Returns: {
          atualizado_em: string
          chunk_index: number
          chunk_texto: string
          data_fonte: string | null
          documento_rotulo: string | null
          fonte_id: string
          fonte_tipo: string
          fts_rank: number
          id: string
          persona_tag: string
          rbac_min_role: string
          rrf_score: number
          secao_referencia: string | null
          similarity: number
          titulo: string
          url_fonte: string
        }[]
      }
      match_publicacoes_semanticas: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          ato_tipo: string
          conteudo_ner: Json
          data_publicacao: string
          edicao: string
          id: string
          servidores_envolvidos: string[]
          similarity: number
          titulo: string
        }[]
      }
      obter_estatisticas_folha_intermunicipal:
        | { Args: never; Returns: Json }
        | { Args: { p_competencia?: string }; Returns: Json }
      obter_licenca_detalhada_decrypted: {
        Args: { p_licenca_id: string; p_secret_key?: string }
        Returns: {
          created_at: string
          dados_medicos_decrypted: string
          data_inicio: string
          data_termino: string
          id: string
          parecer_numero: string
          periodo_aquisitivo: string
          servidor_id: string
          status: string
          tipo_licenca: string
          updated_at: string
        }[]
      }
      obter_resumo_kpis_folha: {
        Args: { p_competencia?: string }
        Returns: Json
      }
      obter_servidor_detalhado_decrypted: {
        Args: { p_secret_key?: string; p_servidor_id: string }
        Returns: {
          cargo: string
          cpf_decrypted: string
          created_at: string
          funcao: string
          id: string
          lotacao: string
          matricula_decrypted: string
          nome: string
          status: string
          updated_at: string
        }[]
      }
      rbac_role_allows: {
        Args: { p_caller_role: string; p_min_role: string }
        Returns: boolean
      }
      registrar_audit_gateway: {
        Args: {
          p_action: string
          p_new_data?: Json
          p_old_data?: Json
          p_performed_by?: string
          p_record_id?: string
          p_role?: string
          p_table_name: string
        }
        Returns: number
      }
      requer_aal2_se_critico: { Args: never; Returns: boolean }
      rotate_blind_index_salt: {
        Args: { p_current_master_key?: string; p_new_salt: string }
        Returns: Json
      }
      rotate_encryption_master_key: {
        Args: { p_new_key: string; p_old_key?: string }
        Returns: Json
      }
      rpc_ajustar_contador_documento: {
        Args: {
          p_ano: number
          p_motivo?: string
          p_proximo_numero: number
          p_setor_codigo: string
          p_tipo: string
        }
        Returns: Json
      }
      rpc_arquivar_competencias_folha: {
        Args: { p_dry_run?: boolean; p_manter_ultimas?: number }
        Returns: Json
      }
      rpc_atualizar_operador_hierarquia: {
        Args: {
          p_ativo?: boolean
          p_cargo_setor: string
          p_full_name: string
          p_setor_codigo: string
          p_user_id: string
        }
        Returns: Json
      }
      rpc_buscar_servidores_paginado: {
        Args: {
          p_busca?: string
          p_cargo?: string
          p_ente?: string
          p_lotacao?: string
          p_page?: number
          p_page_size?: number
        }
        Returns: Json
      }
      rpc_chat_aplicar_retencao_lgpd: {
        Args: { p_dias_retencao?: number }
        Returns: Json
      }
      rpc_chat_confirmar_arquivamento_drive: {
        Args: {
          p_checksum_sha256: string
          p_folder_id: string
          p_qtd_linhas: number
          p_sala_id: string
          p_spreadsheet_id: string
          p_spreadsheet_url: string
          p_ultimo_id: number
        }
        Returns: Json
      }
      rpc_chat_contar_nao_lidas: {
        Args: never
        Returns: {
          nao_lidas: number
          sala_id: string
        }[]
      }
      rpc_chat_criar_grupo: {
        Args: {
          p_arquivamento_drive?: boolean
          p_membros?: string[]
          p_nome: string
          p_setor_vinculado?: string
          p_tipo?: string
        }
        Returns: string
      }
      rpc_chat_marcar_sala_lida: {
        Args: { p_sala_id: string }
        Returns: undefined
      }
      rpc_chat_obter_lote_arquivamento: {
        Args: { p_limite?: number; p_sala_id: string }
        Returns: {
          conteudo: string
          data_hora_brt: string
          mensagem_id: number
          setor_perfil: string
          status_ref: string
          usuario_nome: string
        }[]
      }
      rpc_chat_obter_ou_criar_sala_direta: {
        Args: { p_outro_user_id: string }
        Returns: string
      }
      rpc_consumir_cota_ia: {
        Args: {
          p_delta?: number
          p_modelo: string
          p_tokens_in?: number
          p_tokens_out?: number
        }
        Returns: Json
      }
      match_olympos_knowledge_verificavel: {
        Args: {
          filtro_fonte?: string | null
          match_count?: number
          match_threshold?: number
          p_effective_role?: string | null
          query_embedding?: string | null
          query_text?: string
        }
        Returns: {
          atualizado_em: string
          chunk_index: number
          chunk_texto: string
          data_fonte: string | null
          documento_rotulo: string | null
          fonte_id: string
          fonte_tipo: string
          fts_rank: number
          id: string
          persona_tag: string | null
          rbac_min_role: string
          rrf_score: number
          secao_referencia: string | null
          similarity: number
          titulo: string
          trecho_literal: string | null
          url_fonte: string | null
        }[]
      }
      rpc_chamado_confirmar_desfecho_patrimonial: {
        Args: { p_decisao: string; p_laudo: string; p_troca_id: string }
        Returns: Json
      }
      rpc_chamado_efetivar_saida_material: {
        Args: { p_recebido_por: string; p_registro_id: string }
        Returns: Json
      }
      rpc_chamado_registrar_troca_patrimonial: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_chamado_reservar_ou_apontar_falta_material: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_definir_encarregado_setor: {
        Args: { p_novo_encarregado_id: string; p_setor_codigo: string }
        Returns: Json
      }
      rpc_diretorio_interno_minimo: {
        Args: never
        Returns: {
          department: string
          full_name: string
          id: string
          role_code: string
        }[]
      }
      rpc_inventario_consultar_qr_publico: {
        Args: { p_codigo: string }
        Returns: Json
      }
      rpc_inventario_excluir_registro: {
        Args: { p_id: string; p_motivo?: string; p_tipo: string }
        Returns: Json
      }
      rpc_inventario_movimentar_consumivel: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_inventario_movimentar_itens: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_inventario_registrar_entrada_lote: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_inventario_registrar_remessa_mista: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_inventario_vincular_termo_remessa: {
        Args: {
          p_drive_file_id: string
          p_drive_url: string
          p_folder_id?: string
          p_nome_arquivo?: string
          p_remessa_codigo: string
        }
        Returns: Json
      }
      rpc_listar_numeracao_visivel: { Args: { p_ano?: number }; Returns: Json }
      rpc_listar_permutas_vigentes: {
        Args: { p_busca?: string; p_ente?: string; p_status?: string }
        Returns: Json
      }
      rpc_diario_criar_pendencia_de_ato: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_obter_contexto_acesso_atual: { Args: never; Returns: Json }
      rpc_obter_ficha_escola_360: {
        Args: { p_codigo_inep: string | null; p_escola_id?: string | null }
        Returns: Json
      }
      rpc_obter_status_cotas_ia: { Args: never; Returns: Json }
      rpc_pendencias_painel_setorial_prazos: {
        Args: { p_setor_codigo?: string | null }
        Returns: Json
      }
      rpc_programa_resumo_excecoes: {
        Args: { p_ciclo_id: string }
        Returns: Json
      }
      rpc_protocolo_abrir_chamados_vinculados: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_protocolo_gerar_minuta_resposta: {
        Args: { p_protocolo_id: string }
        Returns: Json
      }
      rpc_pss_aplicar_retencao_lgpd: {
        Args: { p_dias_apos_vigencia?: number; p_edital_id: string }
        Returns: Json
      }
      rpc_pss_calcular_classificacao: {
        Args: {
          p_edital_id: string
          p_etapa_id?: string
          p_tipo_snapshot?: string
        }
        Returns: Json
      }
      rpc_pss_executar_desduplicacao: {
        Args: { p_edital_id: string }
        Returns: Json
      }
      rpc_pss_gerar_proxima_convocacao: {
        Args: {
          p_edital_id: string
          p_local: string
          p_prazo_fim: string
          p_vagas_por_segmento: Json
        }
        Returns: Json
      }
      rpc_pss_ingerir_lote_inscricoes: {
        Args: { p_edital_id: string; p_linhas: Json }
        Returns: Json
      }
      rpc_pss_julgar_recurso: {
        Args: {
          p_ajustes_criterios?: Json
          p_parecer: string
          p_recurso_id: string
          p_status: string
        }
        Returns: Json
      }
      rpc_pss_registrar_checkin_documental: {
        Args: {
          p_certificacoes_json?: Json
          p_inscricao_id: string
          p_observacao?: string
          p_status_documental: string
        }
        Returns: Json
      }
      rpc_pss_revelar_pii_candidato: {
        Args: { p_candidato_id: string }
        Returns: {
          contato_decrypted: string
          cpf_decrypted: string
          cpf_mascarado: string
          email_decrypted: string
          id: string
          nome_completo: string
        }[]
      }
      rpc_registrar_erro_429_ia: { Args: { p_modelo: string }; Returns: Json }
      rpc_relatorio_executivo_mensal: {
        Args: { p_ano: number; p_mes: number }
        Returns: Json
      }
      rpc_remover_override_usuario: {
        Args: { p_permissao_codigo: string; p_user_id: string }
        Returns: Json
      }
      rpc_reservar_numero_documento: {
        Args: {
          p_ano?: number
          p_motivo?: string
          p_setor_codigo?: string
          p_tipo: string
        }
        Returns: Json
      }
      rpc_restaurar_padrao_setor: {
        Args: { p_setor_codigo: string }
        Returns: Json
      }
      rpc_salvar_override_usuario: {
        Args: {
          p_expira_em?: string
          p_motivo: string
          p_permissao_codigo: string
          p_permitido: boolean
          p_user_id: string
        }
        Returns: Json
      }
      rpc_salvar_permissoes_setor_cargo: {
        Args: {
          p_alteracoes: Json
          p_cargo_setor: string
          p_setor_codigo: string
        }
        Returns: Json
      }
      rpc_calendario_publicar_aviso_transporte_revisado: {
        Args: { p_payload: Json }
        Returns: Json
      }
      rpc_formacao_listar_participacoes: {
        Args: { p_evento_id: string }
        Returns: Json
      }
      rpc_formacao_obter_certificado: {
        Args: { p_cert_id: string }
        Returns: Json
      }
      rpc_formacao_preparar_emissao_certificados: {
        Args: { p_evento_id: string }
        Returns: Json
      }
      rpc_formacao_registrar_inscricoes_lote: {
        Args: { p_evento_id: string; p_inscricoes: Json }
        Returns: Json
      }
      rpc_formacao_validar_presenca_lote: {
        Args: { p_evento_id: string; p_participacoes: Json }
        Returns: Json
      }
      rpc_status_saude_dr_pipelines: { Args: never; Returns: Json }
      verificar_anomalias_operacionais: { Args: never; Returns: Json }
    }
    Enums: {
      app_role:
        | "MODERADOR"
        | "ADMIN_GABINETE"
        | "RH_COMISSAO"
        | "PEDAGOGICO_EVENTOS"
        | "JURIDICO"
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
    Enums: {
      app_role: [
        "MODERADOR",
        "ADMIN_GABINETE",
        "RH_COMISSAO",
        "PEDAGOGICO_EVENTOS",
        "JURIDICO",
      ],
    },
  },
} as const
