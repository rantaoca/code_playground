-- The review queue. Turn on the branch's Data API first (it adds auth.user_id()).
-- The Data API must also expose the schema. On the live branch, the workflow does that.

CREATE SCHEMA anki_jp_vocab;

-- Work Claude is doing now. The row is deleted when it ends, however it ends.
CREATE TABLE anki_jp_vocab.batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  words text CHECK (length(words) BETWEEN 1 AND 20000), -- to make cards from; NULL when fixing cards
  key_hash bytea NOT NULL UNIQUE,
  session_url text CHECK (session_url LIKE 'https://claude.ai/%'),
  started_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE anki_jp_vocab.cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL DEFAULT auth.user_id(),
  status text NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'needs_edit', 'editing', 'added')),
  expression text NOT NULL CHECK (length(expression) BETWEEN 1 AND 200),
  meaning text NOT NULL CHECK (length(meaning) BETWEEN 1 AND 500),
  example_jpn text NOT NULL DEFAULT '' CHECK (length(example_jpn) <= 1000),
  example text NOT NULL DEFAULT '' CHECK (length(example) <= 1000),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  image_url text CHECK (image_url LIKE 'https://%'),
  audio_word_url text CHECK (audio_word_url LIKE 'https://%'),
  audio_sentence_url text CHECK (audio_sentence_url LIKE 'https://%'),
  batch_id uuid REFERENCES anki_jp_vocab.batches,
  moved_at timestamptz NOT NULL DEFAULT now(), -- when it joined its current queue
  seq bigint GENERATED ALWAYS AS IDENTITY, -- keeps the order of cards that moved together
  CHECK ((status = 'editing') = (batch_id IS NOT NULL))
);
CREATE INDEX ON anki_jp_vocab.cards (user_id, status, moved_at, seq);
CREATE INDEX ON anki_jp_vocab.cards (batch_id);

CREATE FUNCTION anki_jp_vocab.card_changed() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  unspoken CONSTANT text := '\[[^\]]*\]|\s'; -- furigana and spaces
BEGIN
  IF NEW.status <> OLD.status THEN
    NEW.moved_at := now(); -- to the bottom of the new queue
    IF NEW.status <> 'editing' THEN
      NEW.batch_id := NULL; -- so Claude can't overwrite a card that was taken back
    END IF;
  END IF;
  -- A recording of the old words would be wrong. New furigana alone doesn't change the sound.
  IF regexp_replace(NEW.expression, unspoken, '', 'g') <> regexp_replace(OLD.expression, unspoken, '', 'g') THEN
    NEW.audio_word_url := NULL;
  END IF;
  IF regexp_replace(NEW.example_jpn, unspoken, '', 'g') <> regexp_replace(OLD.example_jpn, unspoken, '', 'g') THEN
    NEW.audio_sentence_url := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER card_changed BEFORE UPDATE ON anki_jp_vocab.cards
FOR EACH ROW EXECUTE FUNCTION anki_jp_vocab.card_changed();

-- Whatever Claude didn't fix goes back to Needs edit, with its note.
CREATE FUNCTION anki_jp_vocab.batch_ended() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE anki_jp_vocab.cards SET status = 'needs_edit' WHERE batch_id = OLD.id;
  RETURN OLD;
END $$;
CREATE TRIGGER batch_ended BEFORE DELETE ON anki_jp_vocab.batches
FOR EACH ROW EXECUTE FUNCTION anki_jp_vocab.batch_ended();

-- Starts a batch: new cards from words, or without words, fixes for every card in Needs edit.
-- The key reaches this batch only. Just its hash is kept.
CREATE FUNCTION anki_jp_vocab.start_batch(new_words text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me text := auth.user_id();
  key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  batch uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first.';
  END IF;
  INSERT INTO anki_jp_vocab.batches (user_id, words, key_hash)
  VALUES (me, new_words, sha256(convert_to(key, 'UTF8'))) RETURNING id INTO batch;
  IF new_words IS NULL THEN
    UPDATE anki_jp_vocab.cards SET status = 'editing', batch_id = batch
    WHERE id IN (
      SELECT id FROM anki_jp_vocab.cards
      WHERE user_id = me AND status = 'needs_edit' ORDER BY moved_at, seq LIMIT 50
    );
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No cards need an edit.';
    END IF;
  END IF;
  RETURN jsonb_build_object('id', batch, 'key', key);
END $$;

-- The next two are for the server, on behalf of whoever holds the batch's key. A key lasts 3 hours.
CREATE FUNCTION anki_jp_vocab.open_batch(key text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object('words', b.words, 'cards', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'expression', c.expression, 'meaning', c.meaning,
      'exampleJpn', c.example_jpn, 'example', c.example, 'note', c.note
    ) ORDER BY c.moved_at, c.seq), '[]')
    FROM anki_jp_vocab.cards c WHERE c.batch_id = b.id
  ))
  FROM anki_jp_vocab.batches b
  WHERE b.key_hash = sha256(convert_to(key, 'UTF8')) AND b.started_at > now() - interval '3 hours'
$$;

-- Saves Claude's cards and ends the batch, all or nothing.
CREATE FUNCTION anki_jp_vocab.save_batch(key text, results jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  b anki_jp_vocab.batches;
  saved integer;
BEGIN
  SELECT * INTO b FROM anki_jp_vocab.batches
  WHERE key_hash = sha256(convert_to(key, 'UTF8')) AND started_at > now() - interval '3 hours'
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF b.words IS NULL THEN
    UPDATE anki_jp_vocab.cards c
    SET status = 'review', expression = r.expression, meaning = r.meaning,
        example_jpn = coalesce(r."exampleJpn", ''), example = coalesce(r.example, '')
    FROM jsonb_to_recordset(results) AS r (id uuid, expression text, meaning text, "exampleJpn" text, example text)
    WHERE c.id = r.id AND c.batch_id = b.id;
    GET DIAGNOSTICS saved = ROW_COUNT;
  ELSE
    INSERT INTO anki_jp_vocab.cards (user_id, expression, meaning, example_jpn, example)
    SELECT b.user_id, r.expression, r.meaning, coalesce(r."exampleJpn", ''), coalesce(r.example, '')
    FROM jsonb_to_recordset(results) AS r (expression text, meaning text, "exampleJpn" text, example text);
    GET DIAGNOSTICS saved = ROW_COUNT;
    IF saved = 0 THEN
      RAISE EXCEPTION 'Send at least one card.';
    END IF;
  END IF;

  DELETE FROM anki_jp_vocab.batches WHERE id = b.id;
  RETURN jsonb_build_object('saved', saved);
END $$;

-- Signed-in users reach only their own rows. Signed-out visitors get nothing.
ALTER TABLE anki_jp_vocab.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE anki_jp_vocab.batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_rows ON anki_jp_vocab.cards FOR ALL TO authenticated
USING ((SELECT auth.user_id()) = user_id)
WITH CHECK ((SELECT auth.user_id()) = user_id);

CREATE POLICY own_rows ON anki_jp_vocab.batches FOR ALL TO authenticated
USING ((SELECT auth.user_id()) = user_id)
WITH CHECK ((SELECT auth.user_id()) = user_id);

GRANT USAGE ON SCHEMA anki_jp_vocab TO authenticated;
GRANT SELECT, DELETE,
  INSERT (expression, meaning, example_jpn, example),
  UPDATE (status, expression, meaning, example_jpn, example, note, image_url, audio_word_url, audio_sentence_url)
  ON anki_jp_vocab.cards TO authenticated;
GRANT SELECT (id, words, session_url, started_at), UPDATE (session_url), DELETE
  ON anki_jp_vocab.batches TO authenticated;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA anki_jp_vocab FROM PUBLIC;
GRANT EXECUTE ON FUNCTION anki_jp_vocab.start_batch(text) TO authenticated;
