#!/usr/bin/env python3
"""
Google Translate renders LoopFace's setting names however it likes, and
rewrites names that must stay as they are (LoopFace, AAPS, Juggluco,
Nightscout, Dexcom, IOB, mg/dL ...). This writes glossary.js, which runs on
every page before Google loads. It marks each such name, lets Google
translate the sentence around it, then puts back the name as written, or a
setting's name as the face (and Garmin Connect) shows it in that language,
from resources-<lang>/strings. The choices inside a setting are translated
too since LoopFace 2.2.0; those listed in English stay English. See tools/glossary_runtime.js.

    python3 tools/site_glossary.py [path/to/xdrip-watchface]

Run from the site repo root after a setting is added or renamed in the face.
"""
import json, os, re, sys
import xml.etree.ElementTree as ET

FACE = sys.argv[1] if len(sys.argv) > 1 else os.path.join("..", "xdrip-watchface")
OUT = "glossary.js"

# Site language code (i18n.js) -> the face's resources folder.
LANGS = {"cs": "ces", "da": "dan", "de": "deu", "el": "gre", "es": "spa", "fi": "fin",
         "fr": "fre", "hr": "hrv", "hu": "hun", "id": "ind", "it": "ita", "ja": "jpn",
         "ko": "kor", "ms": "zsm", "nl": "dut", "no": "nob", "pl": "pol", "pt-BR": "pob",
         "pt-PT": "por", "ru": "rus", "sk": "slo", "sl": "slv", "sv": "swe", "th": "tha",
         "zh-CN": "zhs", "zh-TW": "zht", "he": "heb"}

# Names that never change. Measured on the old site: Japanese turned 29 of 67
# "LoopFace" into katakana, Russian rewrote Juggluco, Nightscout, IOB and COB,
# Polish changed mg/dL, German made "LoopFace Field" "LoopFace-Feld".
# ALWAYS are marked in every language. BRANDS only where the page is in
# another script: Latin-script translations keep them as they are, and each
# marked word is one more tag Google can misplace in a long paragraph.
ALWAYS = ["LoopFace Field", "LoopFace App", "Beautiful Sugar", "Chan Digital", "ChanDigital",
          "FreeStyle Libre", "Libre", "mg/dL", "mmol/L", "U/h", "sgv.json",
          "Dexcom Share", "Dexcom (Share)", "Dexcom ONE+"]
BRANDS = ["LoopFace", "AndroidAPS", "AAPS", "OpenAPS", "xDrip+", "xDrip", "Juggluco",
          "Nightscout", "Spike", "Dexcom", "Dexcom G6", "Dexcom G7", "Garmin", "Garmin Connect",
          "Connect IQ", "Connect IQ Store", "fenix", "Forerunner", "Venu", "epix", "Instinct",
          "vivoactive", "IOB", "COB", "TBR", "BG", "CGM", "Razorpay", "Dodo Payments",
          "Cloudflare", "Heroku"]
OTHER_SCRIPT = ["el", "he", "ja", "ko", "ru", "th", "zh-CN", "zh-TW"]

# Setting names the guide uses, by the face's string id. Only names that
# Garmin Connect shows translated (title="@Strings...").
SETTING_IDS = ["SettingsDataSource", "SettingsAapsUrl", "SettingsXdripUrl", "SettingsSpikeUrl",
               "SettingsNightscoutUrl", "SettingsCustomUrl", "SettingsSendHeartRate", "SettingsSendSteps",
               "SettingsJugglucoUrl", "SettingsDexcomUser", "SettingsDexcomPassword",
               "SettingsDexcomRegion", "DexcomRegionUS", "DexcomRegionOther", "DexcomRegionJapan",
               "SettingsUseMMOL", "SettingsShowGraph", "SettingsGraphHours", "SettingsShowSeconds",
               "SettingsNumberFont", "SettingsTextFont", "SettingsUseBGColor",
               "SettingsBgColorInRange", "SettingsBgColorHigh", "SettingsBgColorLow",
               "SettingsValueColor", "SettingsIconColor", "SettingsLabelColor",
               "SettingsTimeHoursColor", "SettingsTimeMinutesColor", "SettingsHideIOBWhenZero",
               "SettingsHideCOBWhenZero", "SettingsHideBRWhenNormal", "SettingsBRShowExactValue",
               "SettingsBaseBasalRate", "SettingsRightSlot", "SettingsBottomLeft",
               "SettingsBottomRight", "SettingsSlot1", "SettingsSlot2", "SettingsSlot3",
               "SettingsHighThreshold", "SettingsLowThreshold", "SettingsHighThresholdMmol",
               "SettingsLowThresholdMmol"]


# Phrases written by hand, used where they stand alone (a link, a button, a
# heading). Same wording as the store listings had.
PHRASES = {
    "Buy me a coffee": {
        "cs": "Kupte mi kávu", "da": "Giv mig en kop kaffe", "de": "Spendier mir einen Kaffee",
        "el": "Κέρασέ με έναν καφέ", "es": "Invítame a un café", "fi": "Tarjoa minulle kahvi",
        "fr": "Offrez-moi un café", "hr": "Častite me kavom", "hu": "Hívj meg egy kávéra",
        "id": "Traktir saya kopi", "it": "Offrimi un caffè", "ja": "コーヒーをおごる",
        "ko": "커피 한 잔 사 주기", "ms": "Belanja saya kopi", "nl": "Trakteer me op een koffie",
        "no": "Spander en kaffe på meg", "pl": "Postaw mi kawę", "pt-BR": "Me paga um café",
        "pt-PT": "Pague-me um café", "ru": "Угостите меня кофе", "sk": "Kúpte mi kávu",
        "sl": "Častite me s kavo", "sv": "Bjud mig på en kaffe", "th": "เลี้ยงกาแฟสักแก้ว",
        "he": "קנו לי קפה", "zh-CN": "请我喝杯咖啡", "zh-TW": "請我喝杯咖啡",
    },
}


# Names in AAPS's own menus, as AAPS 4.0.1 shows them (its strings.xml files:
# garmin_local_http_server, garmin_request_key, pref_title_simple_mode). AAPS
# shows English in the languages left out here, so the guide does too.
AAPS_NAMES = {
    'Local HTTP server': {
        "cs": "Místní HTTP server", "da": "Lokal HTTP-server", "de": "Lokaler HTTP-Server",
        "el": "Τοπικός διακομιστής HTTP", "es": "Servidor local HTTP",
        "fi": "Paikallinen HTTP-palvelin", "fr": "Serveur HTTP local",
        "hr": "Lokalni HTTP poslužitelj", "hu": "Helyi HTTP-szerver", "it": "Server HTTP locale",
        "ko": "로컬 HTTP 서버", "nl": "Lokale HTTP-server", "no": "Lokal HTTP-server",
        "pl": "Lokalny serwer HTTP", "pt-BR": "Servidor HTTP local", "pt-PT": "Servidor HTTP local",
        "ru": "Локальный HTTP сервер", "sk": "Lokálny HTTP server", "sv": "Lokal HTTP server",
        "he": "שרת HTTP מקומי", "zh-CN": "本地 HTTP 服务器", "zh-TW": "本地 HTTP 伺服器",
    },
    'Request Key': {
        "cs": "Vyžadovaný klíč", "da": "Anmod om nøgle", "de": "Schlüssel anfordern",
        "el": "Κλειδί αιτήματος", "es": "Solicitar clave", "fi": "Pyydä avain",
        "fr": "Demande de clé", "hr": "Zatraži ključ", "hu": "Kulcs kérése",
        "it": "Chiave di richiesta", "ko": "요청 키", "nl": "Sleutel aanvragen", "no": "Be om nøkkel",
        "pl": "Klucz zapytania", "pt-BR": "Chave de solicitação", "pt-PT": "Chave do pedido",
        "ru": "Ключ запроса", "sk": "Kľúč požiadavky", "sv": "Begär Nyckel", "he": "בקשת מפתח",
        "zh-CN": "请求密钥", "zh-TW": "請求金鑰",
    },
    'Simple mode': {
        "cs": "Zjednodušený režim", "da": "Simpel tilstand", "de": "Einfacher Modus",
        "el": "Απλή λειτουργία", "es": "Modo sencillo", "fi": "Yksinkertainen tila",
        "fr": "Mode simple", "hr": "Jednostavni način rada", "hu": "Egyszerű mód",
        "it": "Modalità semplice", "ko": "간단 모드", "nl": "Eenvoudige modus", "no": "Enkelmodus",
        "pl": "Tryb uproszczony", "pt-BR": "Modo simples", "pt-PT": "Modo simples",
        "ru": "Простой режим", "sk": "Jednoduchý mód", "sv": "Enkelt läge", "he": "מצב פשוט",
        "zh-CN": "简单模式", "zh-TW": "簡易模式",
    },
}


def strings(folder):
    p = os.path.join(FACE, folder, "strings", "strings.xml")
    out = {}
    for s in ET.parse(p).getroot().iter("string"):
        out.setdefault(s.get("id"), (s.text or "").strip())
    return out


def main():
    en = strings("resources")
    words = {}
    for sid in SETTING_IDS:
        assert sid in en, sid
        row = {"en": en[sid]}
        words[sid] = row
    for code, folder in LANGS.items():
        tr = strings("resources-" + folder)
        for sid in SETTING_IDS:
            if tr.get(sid):
                words[sid][code] = tr[sid]
    for i, (name, row) in enumerate(AAPS_NAMES.items()):
        assert set(row) <= set(LANGS), name
        words["Aaps%d" % i] = dict({"en": name}, **row)
    # Choices Garmin Connect shows in English in every language.
    root = ET.parse(os.path.join(FACE, "resources", "settings", "settings.xml")).getroot()
    options = sorted({(e.text or "").strip() for e in root.iter("listEntry")
                      if e.text and not e.text.strip().startswith("@")})
    # The choices that are translated (from 2.2.0), without the colour names,
    # which the site does not use.
    ids = sorted({e.text.strip()[9:] for e in root.iter("listEntry")
                  if e.text and re.match(r"\s*@Strings\.Opt", e.text)})
    choices = {sid: {"en": en[sid]} for sid in ids}
    for code, folder in LANGS.items():
        tr = strings("resources-" + folder)
        for sid in ids:
            choices[sid][code] = tr[sid]
    data = {"always": ALWAYS, "brands": BRANDS, "otherScript": OTHER_SCRIPT,
            "options": options,
            "choices": choices,
            "phrases": PHRASES,
            "settings": words}
    js = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "glossary_runtime.js")).read()
    with open(OUT, "w") as f:
        f.write("// Generated by tools/site_glossary.py from the watch face's strings and\n"
                "// settings. Do not edit by hand: run the script after a setting changes.\n")
        f.write(js.replace("__DATA__", json.dumps(data, ensure_ascii=False, indent=1)))
    for k, row in PHRASES.items():
        assert set(row) == set(LANGS), (k, set(LANGS) ^ set(row))
    missing = sorted({c for row in (words[i] for i in SETTING_IDS) for c in LANGS if c not in row})
    print("%s: %d settings, %d translated choices, %d English options, %d kept names; languages missing a name: %s"
          % (OUT, len(words), len(choices), len(options), len(ALWAYS) + len(BRANDS), missing or "none"))


if __name__ == "__main__":
    main()
