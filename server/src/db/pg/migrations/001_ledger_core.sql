-- 001_ledger_core.sql — PostgreSQL double-entry core.
-- Money is stored as integer minor units (bigint). Posted journals and lines are append-only.
-- Corrections are made by posting a reversing journal, never by editing history.

CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    text NOT NULL,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  currency    char(3) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX companies_owner ON companies(owner_id);

CREATE TABLE fiscal_periods (
  company_id   uuid NOT NULL REFERENCES companies(id),
  period_start date NOT NULL,
  period_end   date NOT NULL,
  locked       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (company_id, period_start),
  CHECK (period_end >= period_start)
);

CREATE TABLE accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id),
  code        text NOT NULL,
  name        text NOT NULL,
  type        text NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  UNIQUE (company_id, code)
);

CREATE TABLE journals (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          uuid NOT NULL REFERENCES companies(id),
  entry_date          date NOT NULL,
  description         text NOT NULL DEFAULT '',
  source_type         text NOT NULL,
  source_id           text NOT NULL,
  reverses_journal_id uuid REFERENCES journals(id),
  idempotency_key     text NOT NULL,
  request_hash        text NOT NULL,
  posted_by           text NOT NULL,
  posted_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key)
);

CREATE TABLE journal_lines (
  journal_id   uuid NOT NULL REFERENCES journals(id),
  line_no      int NOT NULL CHECK (line_no > 0),
  account_id   uuid NOT NULL REFERENCES accounts(id),
  side         char(1) NOT NULL CHECK (side IN ('D','C')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  PRIMARY KEY (journal_id, line_no)
);

CREATE TABLE audit_events (
  id          bigserial PRIMARY KEY,
  company_id  uuid REFERENCES companies(id),
  actor       text NOT NULL,
  action      text NOT NULL,
  ref         text,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- A journal must fall in an existing, unlocked period. FOR SHARE makes a concurrent close wait
-- until this posting commits (and vice versa), so a period cannot be locked mid-posting.
CREATE FUNCTION trg_journal_period_open() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE is_locked boolean;
BEGIN
  SELECT locked INTO is_locked FROM fiscal_periods
   WHERE company_id = NEW.company_id AND NEW.entry_date BETWEEN period_start AND period_end
   ORDER BY period_start LIMIT 1 FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no fiscal period covers %', NEW.entry_date USING ERRCODE = 'P0002';
  END IF;
  IF is_locked THEN
    RAISE EXCEPTION 'period is locked for %', NEW.entry_date USING ERRCODE = 'P0003';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER journal_period_open BEFORE INSERT ON journals
  FOR EACH ROW EXECUTE FUNCTION trg_journal_period_open();

-- Lines must reference accounts of the same company as their journal.
CREATE FUNCTION trg_line_same_company() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM journals j JOIN accounts a ON a.company_id = j.company_id
     WHERE j.id = NEW.journal_id AND a.id = NEW.account_id) THEN
    RAISE EXCEPTION 'account does not belong to the journal company' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER line_same_company BEFORE INSERT ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION trg_line_same_company();

-- Every journal needs at least two lines and debits must equal credits, checked at commit.
CREATE FUNCTION trg_journal_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d bigint; c bigint; n int;
BEGIN
  SELECT COALESCE(SUM(amount_minor) FILTER (WHERE side = 'D'), 0),
         COALESCE(SUM(amount_minor) FILTER (WHERE side = 'C'), 0),
         COUNT(*)
    INTO d, c, n FROM journal_lines WHERE journal_id = NEW.journal_id;
  IF n < 2 OR d <> c THEN
    RAISE EXCEPTION 'journal % unbalanced or too few lines (debits %, credits %)', NEW.journal_id, d, c
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER journal_balanced AFTER INSERT ON journal_lines
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_journal_balanced();

-- Posted history cannot be changed or removed.
CREATE FUNCTION trg_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER journals_append_only BEFORE UPDATE OR DELETE ON journals
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();
CREATE TRIGGER journal_lines_append_only BEFORE UPDATE OR DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();
