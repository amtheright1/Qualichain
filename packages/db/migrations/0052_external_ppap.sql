CREATE UNIQUE INDEX ppap_submission_scope ON ppap_submissions(tenant_id,id);
CREATE TABLE external_ppap (
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,submission_id uuid NOT NULL,
 issuer_id uuid NOT NULL REFERENCES users(id), recipient text NOT NULL, reason text NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz,
 invite_hash text UNIQUE, session_hash text UNIQUE, session_end timestamptz,
 decision text CHECK(decision IN ('acknowledged','changes_requested','rejected')),
 comment text, decided_at timestamptz,
 FOREIGN KEY(tenant_id,submission_id) REFERENCES ppap_submissions(tenant_id,id));
CREATE TABLE external_archive (
 grant_id uuid PRIMARY KEY REFERENCES external_ppap(id), digest text NOT NULL, content text NOT NULL);
CREATE TRIGGER external_archive_immutable BEFORE UPDATE OR DELETE ON external_archive FOR EACH ROW EXECUTE FUNCTION msa_append_only();
CREATE FUNCTION guard_external_ppap() RETURNS trigger AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.revoked_at IS NOT NULL OR
 ROW(OLD.id,OLD.tenant_id,OLD.submission_id,OLD.issuer_id,OLD.recipient,OLD.reason,OLD.expires_at)
 IS DISTINCT FROM ROW(NEW.id,NEW.tenant_id,NEW.submission_id,NEW.issuer_id,NEW.recipient,NEW.reason,NEW.expires_at)
 OR (OLD.decision IS NOT NULL AND ROW(OLD.decision,OLD.comment,OLD.decided_at) IS DISTINCT FROM ROW(NEW.decision,NEW.comment,NEW.decided_at))
 THEN RAISE EXCEPTION 'external_ppap_immutable'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER external_ppap_immutable BEFORE DELETE OR UPDATE ON external_ppap FOR EACH ROW EXECUTE FUNCTION guard_external_ppap();
