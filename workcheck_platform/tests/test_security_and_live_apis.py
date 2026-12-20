"""Security hardening, tenant isolation, dormant dataset exposure, DPDP privacy and live API tests."""
import csv
import io
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import auth_security, core, live, main, security

HEADERS = {"X-Requested-With": "WorkCheck"}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("WC_RUNTIME_DB", str(tmp_path / "runtime.db"))
    monkeypatch.delenv("WC_FORWARD_URL", raising=False)
    main.LOGIN_LIMIT.hits.clear()
    security.SIGNUP_LIMIT.hits.clear()
    security.JOIN_LIMIT.hits.clear()
    security.OTP_LIMIT.hits.clear()
    live.clear_live_caches()
    return TestClient(main.app, headers=HEADERS)


def _register_org(client, org_name, email, password, location="kandla_port"):
    res = client.post(
        "/api/org/register",
        json={
            "org_name": org_name,
            "org_kind": "Port or dock",
            "site_name": f"{org_name} Yard",
            "location_id": location,
            "admin_name": "Admin User",
            "email": email,
            "password": password,
        },
    )
    assert res.status_code == 200, res.text
    return res.json()


def test_cross_origin_csrf_rejected(client):
    res = client.post(
        "/api/auth/login",
        json={"email": "ddo@workcheck.demo", "password": "Demo-DDO-2026"},
        headers={"X-Requested-With": "WorkCheck", "Origin": "https://evil.example", "Host": "localhost"},
    )
    assert res.status_code == 403


def test_trusted_proxy_ip_extraction(monkeypatch):
    monkeypatch.setattr(core, "ENV", "production")
    monkeypatch.setattr(core, "TRUSTED_PROXIES", {"127.0.0.1", "10.0.0.1"})

    class _FakeClient:
        def __init__(self, host):
            self.host = host

    class _FakeReq:
        def __init__(self, host, xff):
            self.client = _FakeClient(host)
            self.headers = {"x-forwarded-for": xff} if xff else {}

    # Untrusted peer spoofing X-Forwarded-For must not be trusted.
    assert security.client_ip(_FakeReq("203.0.113.5", "198.51.100.99")) == "203.0.113.5"
    # Trusted proxy strips right-most trusted proxies only.
    assert security.client_ip(_FakeReq("127.0.0.1", "198.51.100.1, 10.0.0.1")) == "198.51.100.1"


def test_cross_tenant_isolation_controls_conditions_symptoms_and_referrals(client):
    # Worker in Org 1 reports a symptom
    assert client.post("/api/auth/login", json={"email": "worker@workcheck.demo", "password": "Demo-Worker-2026"}).status_code == 200
    sym_res = client.post("/api/workers/SIM-B/symptoms", json={"symptom": "cough"})
    assert sym_res.status_code == 200
    client.post("/api/auth/logout")

    assert client.post("/api/auth/login", json={"email": "clinic@workcheck.demo", "password": "Demo-Clinic-2026"}).status_code == 200
    sim_b = client.get("/api/workers/SIM-B").json()
    sym_id = sim_b["symptoms"][0]["id"]
    client.post("/api/auth/logout")

    # Register Org 2 + clinician in Org 2
    _register_org(client, "Org Two Logistics", "sup@orgtwo.test", "Org-Two-Secure-99")
    # Org 2 clinician invite must be locked to max_uses = 1 server-side
    inv_c = client.post("/api/org/invites", json={"role": "clinician", "max_uses": 50}).json()
    assert inv_c["max_uses"] == 1
    assert len(inv_c["code"]) == 9 and "-" in inv_c["code"]
    # Org 2 supervisor cannot hijack Org 1's default device
    assert client.get("/api/node/controls", params={"device_id": "wokwi-node-01"}).status_code in (200, 403)
    # Create control in Org 1 first so device_id belongs to Org 1
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": "site@workcheck.demo", "password": "Demo-Site-2026"}).status_code == 200
    assert client.post("/api/node/controls", json={"device_id": "wokwi-node-01", "enabled": True, "ambient_temp_c": 36, "relative_humidity_pct": 40, "globe_temp_c": 48, "pm10_0_ug_m3": 100, "uv_index": 8}).status_code == 200
    client.post("/api/auth/logout")

    # Join as Org 2 clinician
    assert client.post(f"/api/join/{inv_c['code']}", json={"name": "Dr Two", "identity": "doc2@orgtwo.test", "password": "Doc-Two-Secure-99"}).status_code == 200
    # Cross-tenant attacks against Org 1 workers/devices must fail with 403
    assert client.post("/api/workers/SIM-G/conditions", json={"condition": "Kidney disease", "status": "CHECKED_NOTHING_NOTED", "note": "x"}).status_code == 403
    assert client.post(f"/api/workers/SIM-B/symptoms/{sym_id}/review").status_code == 403
    assert client.post("/api/facilities/refer", json={"facility_id": "FAC-BHUJ-GK", "worker_id": "SIM-B", "disease": "silicosis"}).status_code == 403
    assert client.get("/api/node/controls", params={"device_id": "wokwi-node-01"}).status_code == 403
    assert client.post("/api/node/controls", json={"device_id": "wokwi-node-01", "enabled": False, "ambient_temp_c": 30, "relative_humidity_pct": 40, "globe_temp_c": 35, "pm10_0_ug_m3": 40, "uv_index": 3}).status_code == 403
    # Org 2 has isolated readings (never leaks Org 1 telemetry)
    node_org2 = client.get("/api/node/state").json()
    assert node_org2["latest"]["source"] == "model_replay"


def test_unauthenticated_facilities_blocked(client):
    assert client.get("/api/facilities").status_code == 401
    assert client.get("/api/live/environment").status_code == 401
    assert client.get("/api/live/pincode/370001").status_code == 401


def test_production_device_key_fails_closed(client, monkeypatch):
    monkeypatch.setattr(core, "ENV", "production")
    monkeypatch.delenv("WC_DEVICE_KEY", raising=False)
    res = client.post("/api/v1/telemetry", json={"device_id": "wokwi-1", "ambient_temp_c": 35, "relative_humidity_pct": 50}, headers={"X-API-Key": "demo-device-key"})
    assert res.status_code == 503

    monkeypatch.setenv("WC_DEVICE_KEY", "strong-prod-key-xyz")
    res2 = client.post("/api/v1/telemetry", json={"device_id": "wokwi-1", "ambient_temp_c": 35, "relative_humidity_pct": 50}, headers={"X-API-Key": "strong-prod-key-xyz"})
    assert res2.status_code == 200


def test_ssrf_url_validation_blocks_private_and_metadata():
    assert live.safe_forward_url("http://169.254.169.254/latest/meta-data", allow_http_local=True) is None
    assert live.safe_forward_url("http://127.0.0.1:8080/hook", allow_http_local=False) is None
    assert live.safe_forward_url("http://10.0.0.5/hook", allow_http_local=False) is None
    assert live.safe_forward_url("ftp://example.com/file", allow_http_local=True) is None
    assert live.safe_forward_url("https://8.8.8.8/webhook", allow_http_local=False) == "https://8.8.8.8/webhook"


def test_csv_formula_neutralisation(client, monkeypatch):
    assert live.csv_safe("=CMD|' /C calc'!A0") == "'=CMD|' /C calc'!A0"
    assert live.csv_safe("<5") == "<5"
    assert client.post("/api/auth/login", json={"email": "ddo@workcheck.demo", "password": "Demo-DDO-2026"}).status_code == 200
    res = client.get("/api/export/district.csv")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    rows = list(csv.reader(io.StringIO(res.text)))
    assert rows[0][:4] == ["taluka", "tracked", "needs_action", "check_due"]


def test_ddo_dashboard_masks_small_cells(client):
    assert client.post("/api/auth/login", json={"email": "ddo@workcheck.demo", "password": "Demo-DDO-2026"}).status_code == 200
    dash = client.get("/api/dashboard").json()
    assert dash["incidents"]["list"] == []
    assert dash["unwell"] == []
    assert dash["incidents"]["open"] == "<5"


def test_dpdp_privacy_notice_consent_and_personal_export(client):
    notice = client.get("/api/privacy/notice").json()
    assert notice["consent_version"] == core.CONSENT_VERSION
    assert client.post("/api/auth/login", json={"email": "worker@workcheck.demo", "password": "Demo-Worker-2026"}).status_code == 200
    consent = client.post("/api/privacy/consent")
    assert consent.status_code == 200 and consent.json()["consent_version"] == core.CONSENT_VERSION
    export_res = client.get("/api/me/export")
    assert export_res.status_code == 200
    data = json.loads(export_res.text)
    assert "password_hash" not in json.dumps(data)
    assert data["profile"]["worker_id"] == "SIM-B"
    assert "worker_records" in data and "checkins" in data["worker_records"]


def test_evidence_exposes_dormant_reference_tables(client):
    assert client.post("/api/auth/login", json={"email": "ddo@workcheck.demo", "password": "Demo-DDO-2026"}).status_code == 200
    ev = client.get("/api/evidence").json()
    for key in ("cpcb_stations", "nfhs5", "msha_noise", "plfs_hours", "lancet_heat", "district_facts"):
        assert key in ev and len(ev[key]) > 0


def test_live_environment_and_fallback(client, monkeypatch):
    assert client.post("/api/auth/login", json={"email": "site@workcheck.demo", "password": "Demo-Site-2026"}).status_code == 200

    class _FakeResp:
        def __init__(self, payload):
            self._payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    def _fake_get(url, params=None, timeout=8.0):
        count = len(params["latitude"].split(","))
        if "air-quality" in url:
            return _FakeResp([{"current": {"pm10": 112.0, "pm2_5": 44.0, "dust": 68.0, "time": "2026-11-26T12:00"}} for _ in range(count)])
        return _FakeResp([{"current": {"temperature_2m": 38.0, "relative_humidity_2m": 45.0, "shortwave_radiation": 750.0, "wind_speed_10m": 2.0, "uv_index": 8.5, "time": "2026-11-26T12:00"}} for _ in range(count)])

    live_data = live.fetch_live_environment(main.SITE_COORDS, main.compute_wbgt, main.ref, site_id="kandla_port", http_get=_fake_get)
    assert live_data["live"] is True and len(live_data["sites"]) == 1
    assert live_data["sites"][0]["wbgt_shade_c"] is not None and live_data["sites"][0]["wbgt_sun_est_c"] > live_data["sites"][0]["wbgt_shade_c"]

    # Network failure must gracefully fall back to reference climatology instead of throwing 500
    def _failing_get(url, params=None, timeout=8.0):
        raise httpx.ConnectError("offline")

    fb = live.fetch_live_environment(main.SITE_COORDS, main.compute_wbgt, main.ref, site_id="kandla_port", http_get=_failing_get)
    assert fb["live"] is False and fb["sites"][0]["source"] == "reference_fallback"


def test_pincode_validation_and_lookup(client):
    assert client.post("/api/auth/login", json={"email": "clinic@workcheck.demo", "password": "Demo-Clinic-2026"}).status_code == 200
    assert client.get("/api/live/pincode/abc").status_code == 400
    assert client.get("/api/live/pincode/12345").status_code == 400

    class _PinResp:
        def raise_for_status(self):
            return None

        def json(self):
            return [{"Status": "Success", "PostOffice": [{"Name": "Bhuj HO", "BranchType": "Head Post Office", "Block": "Bhuj", "District": "Kachchh", "State": "Gujarat"}]}]

    info = live.fetch_pincode_info("370001", main.load_facilities(), http_get=lambda url, timeout=8.0: _PinResp())
    assert info["in_kachchh"] is True and info["taluka"] == "Bhuj" and len(info["matching_facilities"]) >= 1


def test_pincode_aliases_road_distances_and_auth_options(client):
    # Unauthenticated /api/auth/options returns 200 without raising 401 on boot
    opt_anon = client.get("/api/auth/options")
    assert opt_anon.status_code == 200
    assert opt_anon.json()["authenticated"] is False
    assert opt_anon.json()["user"] is None

    # India Post uses "Rahpar" for Rapar (370165) and "Dayapar" (Lakhpat, 370630)
    class _AliasResp:
        def __init__(self, offices):
            self._offices = offices

        def raise_for_status(self):
            return None

        def json(self):
            return [{"Status": "Success", "PostOffice": self._offices}]

    rapar = live.fetch_pincode_info(
        "370165",
        main.load_facilities(),
        http_get=lambda url, timeout=8.0: _AliasResp([{"Name": "Rapar MDG", "BranchType": "Sub Post Office", "Block": "Rahpar", "District": "Kachchh", "State": "Gujarat"}]),
    )
    assert rapar["matched_taluka"] == "Rapar" and rapar["taluka"] == "Rapar"
    assert any(f["taluka"] == "Rapar" for f in rapar["matching_facilities"])

    dayapar = live.fetch_pincode_info(
        "370630",
        main.load_facilities(),
        http_get=lambda url, timeout=8.0: _AliasResp([{"Name": "Dayapar SO", "BranchType": "Sub Post Office", "Block": "Dayapar", "District": "Kachchh", "State": "Gujarat"}]),
    )
    assert dayapar["matched_taluka"] == "Lakhpat" and dayapar["taluka"] == "Lakhpat"

    # Authenticated session reflects user inside /api/auth/options + facility phone/pincode + expanded evidence + OSRM routing
    assert client.post("/api/auth/login", json={"email": "clinic@workcheck.demo", "password": "Demo-Clinic-2026"}).status_code == 200
    opt_auth = client.get("/api/auth/options")
    assert opt_auth.status_code == 200 and opt_auth.json()["authenticated"] is True
    assert opt_auth.json()["user"]["email"] == "clinic@workcheck.demo"

    facs = client.get("/api/facilities?site_id=little_rann_kutch").json()["facilities"]
    assert all(f.get("pincode") and f.get("phone") and f.get("source") for f in facs)

    ev = client.get("/api/evidence").json()
    for key in ("silica_scenarios", "niosh_noise", "plfs_bands", "lancet_outdoor", "locality_priority"):
        assert key in ev and len(ev[key]) > 0

    class _OsrmResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {"code": "Ok", "distances": [[0] + [30900 for _ in facs]], "durations": [[0] + [2160 for _ in facs]]}

    roads = live.fetch_road_distances(
        main.SITE_COORDS["little_rann_kutch"],
        facs,
        main.haversine_km,
        http_get=lambda url, params=None, timeout=10.0: _OsrmResp(),
    )
    first_fid = facs[0]["facility_id"]
    assert roads["live"] is True and roads["routes"][first_fid]["road_km"] == 30.9 and roads["routes"][first_fid]["duration_min"] == 36
    assert client.get("/api/live/road-distances?site_id=nonexistent_site").status_code == 404

    def _osrm_down(url, params=None, timeout=10.0):
        raise httpx.ConnectError("offline")

    roads_fb = live.fetch_road_distances(main.SITE_COORDS["kandla_port"], facs, main.haversine_km, http_get=_osrm_down)
    assert roads_fb["live"] is False and len(roads_fb["routes"]) == len(facs) and roads_fb["routes"][first_fid]["road_km"] is None


def test_email_phone_verification_otp_login_and_conflict(client):
    # Register org A with email, org B with mobile number
    _register_org(client, "Alpha Salt", "alpha@workcheck.example", "Strong-Pass-2026!")
    sec_initial = client.get("/api/auth/security")
    assert sec_initial.status_code == 200
    assert sec_initial.json()["user"]["email_verified"] is False
    assert sec_initial.json()["user"]["phone_verified"] is False

    # Verify email via OTP challenge
    em_req = client.post("/api/auth/email/send-verification", json={"email": "alpha@workcheck.example"})
    assert em_req.status_code == 200
    em_body = em_req.json()
    assert em_body["delivery_channel"] == "demo_preview" and len(em_body["preview_code"]) == 6
    em_ver = client.post("/api/auth/email/verify", json={"challenge_id": em_body["challenge_id"], "code": em_body["preview_code"]})
    assert em_ver.status_code == 200 and em_ver.json()["user"]["email_verified"] is True

    # Link & verify mobile number
    ph_req = client.post("/api/auth/phone/send-otp", json={"phone": "+91 98765 44321"})
    assert ph_req.status_code == 200
    ph_ver = client.post("/api/auth/phone/verify", json={"challenge_id": ph_req.json()["challenge_id"], "code": ph_req.json()["preview_code"]})
    assert ph_ver.status_code == 200
    assert ph_ver.json()["user"]["phone"] == "9876544321" and ph_ver.json()["user"]["phone_verified"] is True

    # Sign out, then sign back in passwordlessly using Phone OTP (testing explicit channel + leading-zero format)
    client.post("/api/auth/logout")
    otp_req = client.post("/api/auth/otp/login-request", json={"identity": "09876544321", "channel": "sms"})
    assert otp_req.status_code == 200 and otp_req.json()["channel"] == "sms" and otp_req.json()["resend_after_seconds"] == 30
    otp_ver = client.post("/api/auth/otp/login-verify", json={"challenge_id": otp_req.json()["challenge_id"], "code": otp_req.json()["preview_code"]})
    assert otp_ver.status_code == 200 and otp_ver.json()["email"] == "alpha@workcheck.example"

    # Org B registers cleanly with email only (no phone) -> explicit sms reset must return clean 400 error
    client.post("/api/auth/logout")
    _register_org(client, "Gamma Salt", "gamma-nophone@workcheck.example", "Gamma-Strong-2026!")
    assert client.post("/api/auth/forgot/request", json={"identity": "gamma-nophone@workcheck.example", "channel": "sms"}).status_code == 400
    assert client.post("/api/auth/forgot/request", json={"identity": "gamma-nophone@workcheck.example", "channel": "email"}).status_code == 200

    # Org C registers with mobile number and tries claiming Alpha's verified email/phone -> 409 conflict
    client.post("/api/auth/logout")
    _register_org(client, "Beta Crushers", "9898900112", "Beta-Strong-2026!")
    assert client.post("/api/auth/email/send-verification", json={"email": "alpha@workcheck.example"}).status_code == 409
    assert client.post("/api/auth/phone/send-otp", json={"phone": "9876544321"}).status_code == 409


def test_totp_2fa_backup_codes_and_disable_flow(client):
    _register_org(client, "Secure Port", "port-sec@workcheck.example", "Port-Strong-2026!")

    # Provision RFC-6238 TOTP secret
    totp_init = client.post("/api/auth/mfa/setup/totp")
    assert totp_init.status_code == 200
    secret = totp_init.json()["secret"]
    assert "otpauth://totp/" in totp_init.json()["otpauth_uri"]

    # Wrong TOTP code rejected, valid TOTP code enables 2FA and issues 8 backup codes
    assert client.post("/api/auth/mfa/enable", json={"method": "totp", "code": "000000"}).status_code == 401
    code_now = auth_security.totp_code(secret)
    en = client.post("/api/auth/mfa/enable", json={"method": "totp", "code": code_now})
    assert en.status_code == 200
    backups = en.json()["backup_codes"]
    assert len(backups) == 8 and en.json()["user"]["mfa_enabled"] is True

    # Log out -> password login must require MFA step 2 (not issue session cookie prematurely)
    client.post("/api/auth/logout")
    step1 = client.post("/api/auth/login", json={"email": "port-sec@workcheck.example", "password": "Port-Strong-2026!"})
    assert step1.status_code == 200 and step1.json()["mfa_required"] is True
    assert client.get("/api/auth/me").status_code == 401

    # Complete MFA with TOTP code
    cid = step1.json()["challenge_id"]
    assert client.post("/api/auth/mfa/verify", json={"challenge_id": cid, "code": "999999"}).status_code == 401
    step2 = client.post("/api/auth/mfa/verify", json={"challenge_id": cid, "code": auth_security.totp_code(secret)})
    assert step2.status_code == 200 and step2.json()["mfa_enabled"] is True
    assert client.get("/api/auth/me").status_code == 200

    # Sign out & verify single-use Backup Code works ONCE then cannot be reused
    client.post("/api/auth/logout")
    step1_b = client.post("/api/auth/login", json={"email": "port-sec@workcheck.example", "password": "Port-Strong-2026!"})
    cid_b = step1_b.json()["challenge_id"]
    assert client.post("/api/auth/mfa/verify", json={"challenge_id": cid_b, "code": backups[0]}).status_code == 200

    client.post("/api/auth/logout")
    step1_c = client.post("/api/auth/login", json={"email": "port-sec@workcheck.example", "password": "Port-Strong-2026!"})
    cid_c = step1_c.json()["challenge_id"]
    assert client.post("/api/auth/mfa/verify", json={"challenge_id": cid_c, "code": backups[0]}).status_code == 401
    assert client.post("/api/auth/mfa/verify", json={"challenge_id": cid_c, "code": backups[1]}).status_code == 200

    # Disabling 2FA rejects wrong secret (401) and accepts valid current password
    assert client.post("/api/auth/mfa/disable", json={"password": "Wrong-Password", "code": "Wrong-Password"}).status_code == 401
    dis = client.post("/api/auth/mfa/disable", json={"password": "Port-Strong-2026!"})
    assert dis.status_code == 200 and dis.json()["user"]["mfa_enabled"] is False


def test_email_2fa_forgot_password_google_preferences_and_prod_failclosed(client, monkeypatch):
    # Forgot password OTP reset on seeded clinic account using phone number (9876500002 -> clinic@workcheck.demo)
    fp_req = client.post("/api/auth/forgot/request", json={"identity": "9876500002"})
    assert fp_req.status_code == 200
    fp_reset = client.post(
        "/api/auth/forgot/reset",
        json={"challenge_id": fp_req.json()["challenge_id"], "code": fp_req.json()["preview_code"], "new_password": "Reset-Clinic-2026!"},
    )
    assert fp_reset.status_code == 200 and fp_reset.json()["email"] == "clinic@workcheck.demo"

    # Link Google & enable Email 2FA
    g_link = client.post("/api/auth/google/link", json={"demo_email": "clinic@workcheck.demo"})
    assert g_link.status_code == 200 and "google" in g_link.json()["user"]["auth_providers"]

    em2fa_req = client.post("/api/auth/mfa/setup/send-code?method=email")
    assert em2fa_req.status_code == 200
    em2fa_on = client.post(
        "/api/auth/mfa/enable",
        json={"method": "email", "challenge_id": em2fa_req.json()["challenge_id"], "code": em2fa_req.json()["preview_code"]},
    )
    assert em2fa_on.status_code == 200 and em2fa_on.json()["user"]["mfa_method"] == "email"

    # Preferences & other-session revocation
    pref = client.post("/api/auth/preferences", json={"lang": "gu", "alert_heat": True, "alert_dust": True, "alert_medical": False, "emergency_contact": "108 Kachchh"})
    assert pref.status_code == 200 and pref.json()["preferences"]["lang"] == "gu"
    sec_state = client.get("/api/auth/security").json()
    assert sec_state["preferences"]["emergency_contact"] == "108 Kachchh"
    assert client.post("/api/auth/sessions/revoke-others").status_code == 200

    # Google Sign-In respects Email 2FA + mfa/resend
    client.post("/api/auth/logout")
    g_step1 = client.post("/api/auth/google", json={"demo_email": "clinic@workcheck.demo"})
    assert g_step1.status_code == 200 and g_step1.json()["mfa_required"] is True
    resend = client.post("/api/auth/mfa/resend", json={"challenge_id": g_step1.json()["challenge_id"]})
    assert resend.status_code == 200
    g_step2 = client.post("/api/auth/mfa/verify", json={"challenge_id": resend.json()["challenge_id"], "code": resend.json()["preview_code"]})
    assert g_step2.status_code == 200 and g_step2.json()["email"] == "clinic@workcheck.demo"

    # Fail-closed invariant in production when SMTP/Resend & Firebase are not configured:
    # must NEVER return preview_code in production!
    monkeypatch.setattr(auth_security, "ENV", "production")
    monkeypatch.setattr(auth_security, "DEMO", False)
    for k in (
        "WC_RESEND_API_KEY",
        "WC_SMTP_HOST",
        "WC_SMS_WEBHOOK_URL",
        "WC_TEXTBEE_API_KEY",
        "WC_TEXTBEE_DEVICE_ID",
        "WC_HTTPSMS_API_KEY",
        "WC_HTTPSMS_FROM",
        "WC_FIREBASE_WEB_API_KEY",
        "WC_GOOGLE_CLIENT_ID",
    ):
        monkeypatch.delenv(k, raising=False)
    assert client.post("/api/auth/email/send-verification", json={"email": "clinic@workcheck.demo"}).status_code == 503
    assert client.post("/api/auth/google", json={"demo_email": "clinic@workcheck.demo"}).status_code == 503


def test_textbee_and_httpsms_sms_gateway_adapters(client, monkeypatch):
    captured = []

    class _FakeResp:
        def __init__(self, status_code=200):
            self.status_code = status_code

    def _fake_post(url, json=None, headers=None, timeout=None):
        captured.append({"url": url, "json": json, "headers": headers})
        return _FakeResp(201)

    monkeypatch.setattr(httpx, "post", _fake_post)
    monkeypatch.setattr(auth_security, "ENV", "production")
    monkeypatch.setattr(auth_security, "DEMO", False)
    for k in ("WC_SMS_WEBHOOK_URL", "WC_TEXTBEE_API_KEY", "WC_TEXTBEE_DEVICE_ID", "WC_HTTPSMS_API_KEY", "WC_HTTPSMS_FROM"):
        monkeypatch.delenv(k, raising=False)

    # 1. Textbee Android SIM Gateway
    monkeypatch.setenv("WC_TEXTBEE_API_KEY", "tb-secret-key")
    monkeypatch.setenv("WC_TEXTBEE_DEVICE_ID", "device-abc-123")
    caps_tb = auth_security.provider_capabilities()
    assert caps_tb["sms_live"] is True
    assert caps_tb["sms_provider"] == "textbee"

    res_tb = client.post("/api/auth/otp/login-request", json={"identity": "9876500001", "channel": "sms"})
    assert res_tb.status_code == 200, res_tb.text
    body_tb = res_tb.json()
    assert body_tb["delivery_channel"] == "sms"
    assert "preview_code" not in body_tb
    assert len(captured) == 1
    assert captured[0]["url"] == "https://api.textbee.dev/api/v1/gateway/send-sms"
    assert captured[0]["headers"]["x-api-key"] == "tb-secret-key"
    assert captured[0]["json"]["deviceId"] == "device-abc-123"
    assert captured[0]["json"]["recipients"] == ["+919876500001"]
    assert "WorkCheck Kachchh OTP:" in captured[0]["json"]["message"]

    # 2. httpSMS Android SIM Gateway fallback when Textbee unset
    captured.clear()
    monkeypatch.delenv("WC_TEXTBEE_API_KEY", raising=False)
    monkeypatch.delenv("WC_TEXTBEE_DEVICE_ID", raising=False)
    monkeypatch.setenv("WC_HTTPSMS_API_KEY", "hs-secret-key")
    monkeypatch.setenv("WC_HTTPSMS_FROM", "9876509999")
    caps_hs = auth_security.provider_capabilities()
    assert caps_hs["sms_live"] is True
    assert caps_hs["sms_provider"] == "httpsms"

    res_hs = client.post("/api/auth/otp/login-request", json={"identity": "9876500002", "channel": "sms"})
    assert res_hs.status_code == 200, res_hs.text
    assert len(captured) == 1
    assert captured[0]["url"] == "https://api.httpsms.com/v1/messages/send"
    assert captured[0]["headers"]["x-api-key"] == "hs-secret-key"
    assert captured[0]["json"]["from"] == "+919876509999"
    assert captured[0]["json"]["to"] == "+919876500002"
    assert "WorkCheck Kachchh OTP:" in captured[0]["json"]["content"]

    # 3. Gateway failure (502) in strict production fails closed with 503
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FakeResp(502))
    fail_res = client.post("/api/auth/otp/login-request", json={"identity": "9876500003", "channel": "sms"})
    assert fail_res.status_code == 503


def test_direct_api_key_wokwi_status_controls_scoped_cors_and_firmware(client):
    # Stateless /api/v1/* endpoints require X-API-Key and fail cleanly with 401 when missing/wrong
    assert client.get("/api/v1/status").status_code == 401
    assert client.get("/api/v1/controls", headers={"X-API-Key": "wrong"}).status_code == 401

    key = {"X-API-Key": "demo-device-key"}
    preflight = client.options("/api/v1/telemetry", headers={"Origin": "https://jaypatel29042008-glitch.github.io"})
    assert preflight.status_code == 204
    assert preflight.headers.get("access-control-allow-origin") == "*"
    assert "X-API-Key" in preflight.headers.get("access-control-allow-headers", "")

    # Session routes remain strict without permissive CORS headers
    assert "access-control-allow-origin" not in client.get("/api/auth/options").headers

    # Set remote override controls directly using X-API-Key
    set_ctrl = client.post(
        "/api/v1/controls",
        json={"device_id": "wokwi-node-01", "enabled": True, "ambient_temp_c": 37.5, "relative_humidity_pct": 48, "globe_temp_c": 51.0, "pm10_0_ug_m3": 155, "uv_index": 10.5, "noise_dba": 82},
        headers=key,
    )
    assert set_ctrl.status_code == 200
    body_ctrl = set_ctrl.json()
    assert body_ctrl["r_on"] == 1 and body_ctrl["r_rev"] >= 1 and body_ctrl["r_temp"] == 37.5

    # Telemetry POST confirms remote_rev and exposes live status via GET /api/v1/status
    tel = client.post(
        "/api/v1/telemetry",
        json={"device_id": "wokwi-node-01", "site_id": "kandla_port", "source": "wokwi_simulated", "ambient_temp_c": 37.5, "relative_humidity_pct": 48, "globe_temp_c": 51.0, "pm10_0_ug_m3": 155, "uv_index": 10.5, "noise_dba": 82, "remote_rev": body_ctrl["r_rev"]},
        headers=key,
    )
    assert tel.status_code == 200 and tel.json()["lamp"] == "RED_FLASH"
    st = client.get("/api/v1/status", params={"device_id": "wokwi-node-01"}, headers=key)
    assert st.status_code == 200
    st_json = st.json()
    assert st_json["auth"] == "x-api-key" and st_json["controls"]["confirmed"] is True and st_json["latest"]["wbgt_c"] > 32.0

    # Firmware files include libraries.txt, wokwi.toml & non-blocking DS18B20 conversion
    wokwi_dir = core.ROOT / "wokwi"
    libs_txt = (wokwi_dir / "libraries.txt").read_text(encoding="utf-8")
    for lib in ("Adafruit GFX Library", "Adafruit SSD1306", "DHT sensor library", "OneWire", "DallasTemperature"):
        assert lib in libs_txt
    assert (wokwi_dir / "wokwi.toml").is_file()
    sketch_txt = (wokwi_dir / "sketch.ino").read_text(encoding="utf-8")
    assert "setWaitForConversion(false)" in sketch_txt and "X-API-Key" in sketch_txt


def test_firebase_verify_email_endpoint_and_incident_site_tenant_check(client, monkeypatch):
    # Register Org A & Org B to verify both Firebase email endpoint and cross-tenant incident isolation
    _register_org(client, "Alpha Salt", "alpha-fb@workcheck.example", "Alpha-Strong-2026!")

    # Unconfigured Firebase key in backend fails closed with 503
    monkeypatch.delenv("WC_FIREBASE_WEB_API_KEY", raising=False)
    res_unconf = client.post("/api/auth/firebase-verify-email", json={"firebase_id_token": "x" * 30})
    assert res_unconf.status_code == 503

    # Configured Firebase key verifies upstream token and marks email_verified = True
    monkeypatch.setenv("WC_FIREBASE_WEB_API_KEY", "fake-web-key")

    class _FbResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {"users": [{"localId": "fb-uid-1", "email": "alpha-verified@workcheck.example", "emailVerified": True}]}

    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FbResp())
    res_ok = client.post("/api/auth/firebase-verify-email", json={"firebase_id_token": "valid-firebase-id-token-123456"})
    assert res_ok.status_code == 200
    body = res_ok.json()
    assert body["ok"] is True and body["user"]["email_verified"] is True and body["user"]["email"] == "alpha-verified@workcheck.example"

    # Cross-tenant incident site_id spoofing is rejected with 400
    res_bad_site = client.post(
        "/api/incidents",
        json={"kind": "heat", "severity": "minor", "what": "Cross tenant site test", "site_id": 999999},
    )
    assert res_bad_site.status_code == 400


def test_firebase_csp_coop_and_demo_google_login(client, monkeypatch):
    # Verify CSP permits Firebase Auth frames/connections and COOP allows Google OAuth popups
    home = client.get("/")
    assert home.status_code == 200
    csp = home.headers["content-security-policy"]
    assert "wc-kachchh-26jp.firebaseapp.com" in csp and "wc-kachchh-26jp.web.app" in csp
    assert home.headers["cross-origin-opener-policy"] == "same-origin-allow-popups"

    # Configure Firebase Web App SDK metadata and verify /api/auth/options + Google login flow
    monkeypatch.setenv("WC_FIREBASE_WEB_API_KEY", "fake-web-key")
    monkeypatch.setenv("WC_FIREBASE_PROJECT_ID", "wc-kachchh-26jp")
    monkeypatch.setenv("WC_FIREBASE_AUTH_DOMAIN", "wc-kachchh-26jp.firebaseapp.com")
    monkeypatch.setenv("WC_FIREBASE_APP_ID", "1:364105797973:web:eb3c171274610d01b41fdc")

    opts = client.get("/api/auth/options").json()
    assert opts["providers"]["firebase_configured"] is True
    assert opts["providers"]["firebase_config"]["projectId"] == "wc-kachchh-26jp"
    assert opts["providers"]["firebase_config"]["appId"] == "1:364105797973:web:eb3c171274610d01b41fdc"

    class _FbGoogleResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {"users": [{"localId": "fb-google-1", "email": "newgoogle@workcheck.example", "displayName": "New Google User", "emailVerified": True}]}

    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FbGoogleResp())
    res_demo = client.post("/api/auth/google", json={"firebase_id_token": "valid-firebase-google-token-123456"})
    assert res_demo.status_code == 200 and res_demo.json()["email"] == "newgoogle@workcheck.example"

    # Strictly uninvited new Google sign-ins stay 404 when DEMO mode is turned off
    monkeypatch.setattr(auth_security, "DEMO", False)

    class _FbGoogleResp2:
        def raise_for_status(self):
            return None

        def json(self):
            return {"users": [{"localId": "fb-google-2", "email": "uninvited@workcheck.example", "displayName": "Uninvited User", "emailVerified": True}]}

    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FbGoogleResp2())
    assert client.post("/api/auth/google", json={"firebase_id_token": "valid-firebase-google-token-654321"}).status_code == 404




