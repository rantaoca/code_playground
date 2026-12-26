-- The optimizer's table. Turn on the branch's Data API first (it adds auth.user_id()).
-- The Data API must also expose the schema. On the live branch, the workflow does that.

CREATE SCHEMA bayesian_optimizer;

CREATE TABLE bayesian_optimizer.experiments (
  user_id text NOT NULL DEFAULT auth.user_id(),
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 64),
  data jsonb NOT NULL CHECK (pg_column_size(data) < 1000000),
  deleted boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- Every change gets a new version, so a device can tell when it's about to overwrite someone else's change.
CREATE FUNCTION bayesian_optimizer.next_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.version := OLD.version + 1;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION bayesian_optimizer.next_version() FROM PUBLIC;

CREATE TRIGGER next_version BEFORE UPDATE ON bayesian_optimizer.experiments
FOR EACH ROW EXECUTE FUNCTION bayesian_optimizer.next_version();

-- Signed-in users reach only their own rows. Signed-out visitors get nothing.
ALTER TABLE bayesian_optimizer.experiments ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_rows ON bayesian_optimizer.experiments FOR ALL TO authenticated
USING ((SELECT auth.user_id()) = user_id)
WITH CHECK ((SELECT auth.user_id()) = user_id);

GRANT USAGE ON SCHEMA bayesian_optimizer TO authenticated;
GRANT SELECT, INSERT (id, data), UPDATE (data, deleted) ON bayesian_optimizer.experiments TO authenticated;
