-- Timers that are running, so the server can notify a phone when one ends.

CREATE SCHEMA pwa_timer_app;

-- One per device. The row is deleted when its timer ends, or is paused or reset.
CREATE TABLE pwa_timer_app.alarms (
  user_id text NOT NULL,
  endpoint text NOT NULL CHECK (length(endpoint) <= 1000), -- where the browser's maker takes messages for this device
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- new each time, so an older wait finds nothing
  ends_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, endpoint)
);

-- What proves to the browsers' makers that a message is from this server. It makes its own the first time.
CREATE TABLE pwa_timer_app.push_key (
  only_one boolean PRIMARY KEY DEFAULT true CHECK (only_one),
  jwk jsonb NOT NULL
);

-- For signed-in users, through the server.
CREATE FUNCTION pwa_timer_app.set_alarm(device text, seconds_left double precision) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  alarm uuid;
BEGIN
  IF seconds_left IS NULL OR seconds_left NOT BETWEEN 0 AND 86400 THEN
    RAISE EXCEPTION 'A timer can last a day at most.';
  END IF;
  INSERT INTO pwa_timer_app.alarms (user_id, endpoint, ends_at)
  VALUES (auth.user_id(), device, now() + make_interval(secs => seconds_left))
  ON CONFLICT (user_id, endpoint) DO UPDATE SET id = gen_random_uuid(), ends_at = excluded.ends_at
  RETURNING id INTO alarm;
  RETURN alarm;
END $$;

CREATE FUNCTION pwa_timer_app.cancel_alarm(device text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM pwa_timer_app.alarms WHERE user_id = auth.user_id() AND endpoint = device
$$;

-- The rest is for the server alone. An alarm that's due is handed out once.
CREATE FUNCTION pwa_timer_app.take_alarm(alarm uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  device text;
  seconds double precision;
BEGIN
  DELETE FROM pwa_timer_app.alarms WHERE id = alarm AND ends_at <= now() + interval '1 second' RETURNING endpoint INTO device;
  IF FOUND THEN
    RETURN jsonb_build_object('device', device);
  END IF;
  SELECT extract(epoch FROM ends_at - now()) INTO seconds FROM pwa_timer_app.alarms WHERE id = alarm;
  RETURN CASE WHEN FOUND THEN jsonb_build_object('secondsLeft', seconds) END;
END $$;

CREATE FUNCTION pwa_timer_app.get_push_key(new_key jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO pwa_timer_app.push_key (jwk) VALUES (new_key) ON CONFLICT DO NOTHING;
  RETURN (SELECT jwk FROM pwa_timer_app.push_key);
END $$;

-- Nobody reads or writes the tables directly.
ALTER TABLE pwa_timer_app.alarms ENABLE ROW LEVEL SECURITY;
ALTER TABLE pwa_timer_app.push_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pwa_timer_app FROM PUBLIC;
GRANT USAGE ON SCHEMA pwa_timer_app TO authenticated;
GRANT EXECUTE ON FUNCTION pwa_timer_app.set_alarm(text, double precision), pwa_timer_app.cancel_alarm(text) TO authenticated;
