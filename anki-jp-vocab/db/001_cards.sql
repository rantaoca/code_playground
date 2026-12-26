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

-- One row per person, once they've chosen something.
CREATE TABLE anki_jp_vocab.settings (
  user_id text PRIMARY KEY,
  voice text CHECK (voice ~ '^[A-Za-z0-9]{8,40}$'), -- ElevenLabs' id for it
  key_hash bytea UNIQUE, -- of the key that lets any Claude session work on their cards
  key_made_at timestamptz
);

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
  -- A recording of the old words would be wrong, unless a new one came with them. New furigana alone doesn't change the sound.
  IF regexp_replace(NEW.expression, unspoken, '', 'g') <> regexp_replace(OLD.expression, unspoken, '', 'g')
    AND NEW.audio_word_url IS NOT DISTINCT FROM OLD.audio_word_url THEN
    NEW.audio_word_url := NULL;
  END IF;
  IF regexp_replace(NEW.example_jpn, unspoken, '', 'g') <> regexp_replace(OLD.example_jpn, unspoken, '', 'g')
    AND NEW.audio_sentence_url IS NOT DISTINCT FROM OLD.audio_sentence_url THEN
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

CREATE FUNCTION anki_jp_vocab.choose_voice(new_voice text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO anki_jp_vocab.settings (user_id, voice) VALUES (auth.user_id(), new_voice)
  ON CONFLICT (user_id) DO UPDATE SET voice = excluded.voice
$$;

-- A key for any Claude session. It reaches this person's cards only, and replaces their last one. Just its hash is kept.
CREATE FUNCTION anki_jp_vocab.make_key() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  key text := 'anki_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  INSERT INTO anki_jp_vocab.settings (user_id, key_hash, key_made_at)
  VALUES (auth.user_id(), sha256(convert_to(key, 'UTF8')), now())
  ON CONFLICT (user_id) DO UPDATE SET key_hash = excluded.key_hash, key_made_at = excluded.key_made_at;
  RETURN key;
END $$;

-- The rest is for the server, on behalf of whoever holds a key: a batch's, which lasts 3 hours, or a person's.
CREATE FUNCTION anki_jp_vocab.for_claude(c anki_jp_vocab.cards) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', c.id, 'status', c.status, 'expression', c.expression, 'meaning', c.meaning,
    'exampleJpn', c.example_jpn, 'example', c.example, 'note', c.note,
    'image', c.image_url, 'audioWord', c.audio_word_url, 'audioSentence', c.audio_sentence_url)
$$;

CREATE FUNCTION anki_jp_vocab.open_batch(key text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'words', b.words,
    'voice', (SELECT s.voice FROM anki_jp_vocab.settings s WHERE s.user_id = b.user_id),
    'cards', (SELECT coalesce(jsonb_agg(anki_jp_vocab.for_claude(c) ORDER BY c.moved_at, c.seq), '[]')
      FROM anki_jp_vocab.cards c WHERE c.batch_id = b.id))
  FROM anki_jp_vocab.batches b
  WHERE b.key_hash = sha256(convert_to(key, 'UTF8')) AND b.started_at > now() - interval '3 hours'
$$;

CREATE FUNCTION anki_jp_vocab.read_cards(key text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'voice', s.voice,
    'cards', (SELECT coalesce(jsonb_agg(anki_jp_vocab.for_claude(c) ORDER BY c.moved_at, c.seq), '[]')
      FROM anki_jp_vocab.cards c WHERE c.user_id = s.user_id AND c.status IN ('review', 'needs_edit')))
  FROM anki_jp_vocab.settings s
  WHERE s.key_hash = sha256(convert_to(key, 'UTF8'))
$$;

-- Saves new cards and changes to old ones, which go to Needs review. A batch reaches only its own cards.
CREATE FUNCTION anki_jp_vocab.put_cards(owner text, batch uuid, added jsonb, changed jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  new_ones integer;
  old_ones integer;
BEGIN
  INSERT INTO anki_jp_vocab.cards (id, user_id, expression, meaning, example_jpn, example, image_url, audio_word_url, audio_sentence_url)
  SELECT r.id, owner, r.expression, r.meaning, r."exampleJpn", r.example, r.image, r."audioWord", r."audioSentence"
  FROM jsonb_to_recordset(added) AS r (id uuid, expression text, meaning text, "exampleJpn" text, example text, image text, "audioWord" text, "audioSentence" text);
  GET DIAGNOSTICS new_ones = ROW_COUNT;

  UPDATE anki_jp_vocab.cards c
  SET status = 'review', expression = r.expression, meaning = r.meaning, example_jpn = r."exampleJpn", example = r.example,
      image_url = r.image, audio_word_url = r."audioWord", audio_sentence_url = r."audioSentence"
  FROM jsonb_to_recordset(changed) AS r (id uuid, expression text, meaning text, "exampleJpn" text, example text, image text, "audioWord" text, "audioSentence" text)
  WHERE c.id = r.id AND c.user_id = owner AND c.batch_id IS NOT DISTINCT FROM batch AND c.status <> 'added';
  GET DIAGNOSTICS old_ones = ROW_COUNT;
  RETURN new_ones + old_ones;
END $$;

-- Saves Claude's cards and ends the batch, all or nothing.
CREATE FUNCTION anki_jp_vocab.save_batch(key text, added jsonb, changed jsonb) RETURNS jsonb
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
  saved := anki_jp_vocab.put_cards(b.user_id, b.id, added, changed);
  DELETE FROM anki_jp_vocab.batches WHERE id = b.id;
  RETURN jsonb_build_object('saved', saved);
END $$;

CREATE FUNCTION anki_jp_vocab.save_cards(key text, added jsonb, changed jsonb) RETURNS jsonb
LANGUAGE sql SET search_path = '' AS $$
  SELECT jsonb_build_object('saved', anki_jp_vocab.put_cards(s.user_id, NULL, added, changed))
  FROM anki_jp_vocab.settings s
  WHERE s.key_hash = sha256(convert_to(key, 'UTF8'))
$$;

-- Signed-in users reach only their own rows. Signed-out visitors get nothing.
ALTER TABLE anki_jp_vocab.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE anki_jp_vocab.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE anki_jp_vocab.settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_rows ON anki_jp_vocab.cards FOR ALL TO authenticated
USING ((SELECT auth.user_id()) = user_id)
WITH CHECK ((SELECT auth.user_id()) = user_id);

CREATE POLICY own_rows ON anki_jp_vocab.batches FOR ALL TO authenticated
USING ((SELECT auth.user_id()) = user_id)
WITH CHECK ((SELECT auth.user_id()) = user_id);

CREATE POLICY own_row ON anki_jp_vocab.settings FOR SELECT TO authenticated
USING ((SELECT auth.user_id()) = user_id);

GRANT USAGE ON SCHEMA anki_jp_vocab TO authenticated;
GRANT SELECT, DELETE,
  INSERT (expression, meaning, example_jpn, example),
  UPDATE (status, expression, meaning, example_jpn, example, note, image_url, audio_word_url, audio_sentence_url)
  ON anki_jp_vocab.cards TO authenticated;
GRANT SELECT (id, words, session_url, started_at), UPDATE (session_url), DELETE
  ON anki_jp_vocab.batches TO authenticated;
GRANT SELECT (voice, key_made_at) ON anki_jp_vocab.settings TO authenticated;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA anki_jp_vocab FROM PUBLIC;
GRANT EXECUTE ON FUNCTION anki_jp_vocab.start_batch(text), anki_jp_vocab.choose_voice(text), anki_jp_vocab.make_key() TO authenticated;
