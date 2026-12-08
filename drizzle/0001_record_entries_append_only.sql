-- Prontuário é somente acréscimo: nenhuma alteração ou exclusão de registros,
-- nem mesmo por erro de código. Correções são novas entradas (amends_id).
CREATE OR REPLACE FUNCTION prevent_record_entry_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'record_entries é somente acréscimo (% não permitido)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER record_entries_append_only
  BEFORE UPDATE OR DELETE ON record_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_record_entry_change();
--> statement-breakpoint
CREATE TRIGGER record_entries_no_truncate
  BEFORE TRUNCATE ON record_entries
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_record_entry_change();
