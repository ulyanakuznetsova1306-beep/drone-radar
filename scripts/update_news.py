"""Еженедельное обновление «Беспилотного радара».

Что делает:
1. Забирает свежие обсуждения из открытых лент сообществ (Hacker News, Reddit), если они доступны.
2. Просит Claude найти через веб-поиск новинки беспилотных систем за последние 7 дней
   в Китае, на Ближнем Востоке и в остальном мире: в новостях, на форумах, в соцсетях,
   на краудфандинге и в научных публикациях. По каждой новинке Claude проверяет,
   есть ли она или её аналог в России. Отдельно ищет, что из новинок уже пришло в РФ.
3. Вторым запросом превращает найденное в строгий JSON по схеме.
4. Оставляет только записи, чьи ссылки действительно встретились в результатах поиска
   или в лентах сообществ, убирает повторы прошлых недель и записывает data/news.json,
   data/history.json и копию в data/archive/.

Запуск: ANTHROPIC_API_KEY=... python scripts/update_news.py
"""

from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys
import urllib.parse
import urllib.request

import anthropic

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ARCHIVE = DATA / "archive"
MODEL = "claude-opus-5-5"
BETAS = ["server-side-fallback-2026-07-01"]
MIN_ITEMS = 10  # меньше — считаем запуск неудачным и старые данные не трогаем

REGIONS = ["cn", "me", "world", "ru"]
CATEGORIES = ["air", "ground", "rail", "marine", "medical", "space", "industrial", "defense"]
EVENTS = ["launch", "funding", "contract", "regulation", "tech", "incident", "import"]
SOURCE_TYPES = ["news", "forum", "social", "crowdfunding", "research"]
RU_STATUS = ["есть", "аналог", "нет", "неясно"]

HN_QUERIES = ["drone", "autonomous", "robotaxi", "self-driving", "robot", "eVTOL", "unmanned"]
SUBREDDITS = ["drones", "SelfDrivingCars", "robotics", "Futurology", "evtol", "shittyrobots"]
UA = "drone-radar/1.0 (weekly market digest)"

RESEARCH_PROMPT = """Ты разведчик рынка беспилотных и автономных систем для российской компании. Сегодня {today}.
Задача: первыми заметить новинки за период с {since} по {today}. Кто первый, того и тапки.

1) НОВИНКИ ЗА РУБЕЖОМ. Регионы: Китай, Ближний Восток (ОАЭ, Саудовская Аравия, Катар, Израиль, Турция и др.), остальной мир (США, Европа, Япония, Корея и др.).
Все типы беспилотных и автономных систем, особенно необычные:
- воздушные: дроны, eVTOL, дроны-доставщики;
- наземные: роботакси, автономные грузовики, роботы-курьеры;
- рельсовые;
- морские и подводные;
- медицинские: капсулы-эндоскопы, микророботы, автономная хирургия;
- космические;
- промышленные и сервисные: дроны-маляры, мойщики окон, строительные и 3D-печатающие роботы, складские, уборочные, сельхозроботы;
- оборонная отрасль: только продукты и контракты, без сводок с фронта.

2) ИСТОЧНИКИ. Не только новостные сайты. Обязательно ищи на гик-площадках и в соцсетях через запросы с site: и ключевыми словами:
reddit.com, news.ycombinator.com, x.com, youtube.com, kickstarter.com, indiegogo.com, producthunt.com, hackaday.com, habr.com, arxiv.org и пресс-релизы университетов, китайские 36kr, Zhihu, Weibo, Bilibili, CnEVPost, Gasgoo.
Не меньше трети находок должно быть не из новостных СМИ. Отдельно ищи безумные и необычные идеи.
Ниже свежие обсуждения из лент сообществ: используй подходящие, сами ссылки тоже годятся как источник.
{community}

3) ЕСТЬ ЛИ В РФ. По каждой зарубежной новинке поищи по-русски, есть ли она или близкий аналог в России:
- уже ввезена, продаётся или работает;
- российская компания делает похожее;
- в РФ ничего подобного нет — это возможность.
Назови, кто именно в РФ. «Нет» пиши только после поиска, а не по догадке.

4) ЧТО УЖЕ ПРИШЛО В РФ. Отдельно найди 6–10 случаев за последние недели: зарубежные беспилотные новинки, которые ввезли или запустили в России, и российские запуски, похожие на зарубежные новинки.

Цель: 35–50 записей, из них Китай не меньше 8, Ближний Восток не меньше 6, мир не меньше 10, Россия 6–10.
Если по чему-то за неделю ничего нет, так и напиши, не выдумывай. Каждую запись бери из найденного источника и указывай его точный URL.
Пропусти то, что уже было в прошлых выпусках, если у события нет продолжения. Ссылки прошлых выпусков:
{seen}

В конце выведи список: для каждой записи дата, страна, компания, суть в 1–2 предложениях, тип источника, название источника, URL, статус в РФ и кто в РФ."""

EXTRACT_PROMPT = """Ниже заметки разведчика рынка беспилотных систем за {since}–{today}.
Перенеси каждую запись в JSON по схеме. Правила:
- url копируй ровно как в заметках; запись без URL пропусти;
- region: cn (Китай, включая Гонконг и Тайвань), me (Ближний Восток, включая Турцию и Израиль), world (остальные страны), ru (то, что ввезли или запустили в России);
- category: air, ground, rail, marine, medical, space, industrial (промышленные и сервисные роботы: маляры, мойщики, строители, склады, уборка, агро), defense;
- event: launch (запуск продукта или сервиса), funding (инвестиции, IPO, M&A), contract (сделки, партнёрства), regulation (законы, разрешения), tech (НИОКР, испытания, прототипы, демо), incident (аварии, запреты), import (зарубежная технология пришла в РФ);
- source_type: news (СМИ), forum (Reddit, Hacker News, Habr и форумы), social (X, YouTube, Weibo, Telegram), crowdfunding (Kickstarter, Indiegogo, Product Hunt), research (статьи, arXiv, университеты, патенты);
- importance: 3 — крупная рыночная новость, 2 — заметная, 1 — фоновая. Тройка не больше чем у 8 записей;
- wild: true только для действительно необычных, «сумасшедших» идей, не больше 10 записей;
- ru_status: «есть» (именно это уже в РФ), «аналог» (в РФ есть похожее), «нет» (в РФ ничего подобного не найдено), «неясно»; для region ru всегда «есть»;
- ru_note — одно короткое предложение, кто или что в РФ (или «Аналогов в РФ не найдено»);
- title_ru — короткий заголовок по-русски, summary_ru — 1–2 предложения своими словами;
- date в формате ГГГГ-ММ-ДД, date_approx = true, если дата неточная.

Заметки:
{notes}"""

ITEM_SCHEMA = {
    "type": "object",
    "properties": {
        "date": {"type": "string"},
        "date_approx": {"type": "boolean"},
        "region": {"type": "string", "enum": REGIONS},
        "country": {"type": "string"},
        "category": {"type": "string", "enum": CATEGORIES},
        "event": {"type": "string", "enum": EVENTS},
        "company": {"type": "string"},
        "title_ru": {"type": "string"},
        "summary_ru": {"type": "string"},
        "importance": {"type": "integer", "enum": [1, 2, 3]},
        "wild": {"type": "boolean"},
        "source_type": {"type": "string", "enum": SOURCE_TYPES},
        "source_name": {"type": "string"},
        "url": {"type": "string"},
        "ru_status": {"type": "string", "enum": RU_STATUS},
        "ru_note": {"type": "string"},
    },
    "required": ["date", "date_approx", "region", "country", "category", "event", "company",
                 "title_ru", "summary_ru", "importance", "wild", "source_type", "source_name",
                 "url", "ru_status", "ru_note"],
    "additionalProperties": False,
}
SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": ITEM_SCHEMA}},
    "required": ["items"],
    "additionalProperties": False,
}


def norm_url(u: str) -> str:
    u = (u or "").strip().split("#", 1)[0]
    for prefix in ("https://", "http://"):
        if u.startswith(prefix):
            u = u[len(prefix):]
    if u.startswith("www."):
        u = u[4:]
    if u.startswith("old.reddit.com"):
        u = u[4:]
    return u.rstrip("/").lower()


def collect_urls(obj, out: set[str]) -> None:
    """Собирает все поля url из блоков результатов поиска и загрузки страниц."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == "url" and isinstance(v, str):
                out.add(norm_url(v))
            else:
                collect_urls(v, out)
    elif isinstance(obj, list):
        for v in obj:
            collect_urls(v, out)


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def community_feeds(since_d: dt.date) -> tuple[str, set[str]]:
    """Свежие обсуждения из Hacker News и Reddit. Сбой любой ленты не останавливает обновление."""
    lines: list[str] = []
    urls: set[str] = set()
    ts = int(dt.datetime.combine(since_d, dt.time()).replace(tzinfo=dt.timezone.utc).timestamp())

    for q in HN_QUERIES:
        try:
            data = get_json("https://hn.algolia.com/api/v1/search?" + urllib.parse.urlencode(
                {"query": q, "tags": "story", "numericFilters": "created_at_i>%d,points>20" % ts, "hitsPerPage": 15}))
        except Exception as e:  # лента недоступна — идём дальше
            print("HN недоступен (%s): %s" % (q, e), file=sys.stderr)
            continue
        for h in data.get("hits", []):
            hn = "https://news.ycombinator.com/item?id=%s" % h.get("objectID")
            link = h.get("url") or hn
            urls.update({norm_url(hn), norm_url(link)})
            lines.append("- [HN, %s очков] %s — %s (обсуждение: %s)" % (h.get("points"), h.get("title"), link, hn))

    for sub in SUBREDDITS:
        try:
            data = get_json("https://www.reddit.com/r/%s/top.json?t=week&limit=15" % sub)
        except Exception as e:
            print("Reddit r/%s недоступен: %s" % (sub, e), file=sys.stderr)
            continue
        for c in data.get("data", {}).get("children", []):
            p = c.get("data", {})
            link = "https://www.reddit.com" + p.get("permalink", "")
            urls.add(norm_url(link))
            if p.get("url"):
                urls.add(norm_url(p["url"]))
            lines.append("- [Reddit r/%s, %s ↑] %s — %s" % (sub, p.get("score"), p.get("title"), link))

    seen, uniq = set(), []
    for ln in lines:
        if ln not in seen:
            seen.add(ln)
            uniq.append(ln)
    return ("\n".join(uniq[:150]) or "(ленты сообществ сейчас недоступны — ищи на этих площадках сам)"), urls


def research(client: anthropic.Anthropic, prompt: str) -> tuple[str, set[str]]:
    tools = [
        {"type": "web_search_20260209", "name": "web_search", "max_uses": 60},
        {"type": "web_fetch_20260209", "name": "web_fetch", "max_uses": 20},
    ]
    user = {"role": "user", "content": prompt}
    assistant_content: list = []
    seen_urls: set[str] = set()
    for _ in range(8):  # продолжения после pause_turn
        messages = [user] + ([{"role": "assistant", "content": assistant_content}] if assistant_content else [])
        with client.beta.messages.stream(
            model=MODEL,
            max_tokens=64000,
            thinking={"type": "adaptive"},
            output_config={"effort": "high"},
            betas=BETAS,
            fallbacks="default",
            tools=tools,
            messages=messages,
        ) as stream:
            resp = stream.get_final_message()
        for block in resp.content:
            if block.type in ("web_search_tool_result", "web_fetch_tool_result"):
                collect_urls(block.model_dump(), seen_urls)
        assistant_content = assistant_content + list(resp.content)
        if resp.stop_reason == "refusal":
            raise RuntimeError("Модель отказалась выполнять поиск: %s" % (resp.stop_details,))
        if resp.stop_reason != "pause_turn":
            break
    notes = "\n".join(b.text for b in assistant_content if getattr(b, "type", None) == "text")
    return notes, seen_urls


def extract(client: anthropic.Anthropic, notes: str, since: str, today: str) -> list[dict]:
    with client.beta.messages.stream(
        model=MODEL,
        max_tokens=64000,
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        betas=BETAS,
        fallbacks="default",
        messages=[{"role": "user", "content": EXTRACT_PROMPT.format(since=since, today=today, notes=notes)}],
    ) as stream:
        resp = stream.get_final_message()
    if resp.stop_reason == "refusal":
        raise RuntimeError("Модель отказалась разбирать заметки")
    if resp.stop_reason == "max_tokens":
        raise RuntimeError("Ответ обрезан по max_tokens")
    text = next(b.text for b in resp.content if b.type == "text")
    return json.loads(text)["items"]


def load_json(path: pathlib.Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def main() -> int:
    today_d = dt.date.today()
    since_d = today_d - dt.timedelta(days=7)
    today, since = today_d.isoformat(), since_d.isoformat()

    past_urls: set[str] = set()
    for f in sorted(ARCHIVE.glob("*.json"))[-6:]:
        for it in load_json(f, {}).get("items", []):
            past_urls.add(norm_url(it.get("url", "")))
    seen_list = "\n".join(sorted(past_urls)[:300]) or "(нет)"

    community, community_urls = community_feeds(since_d)

    client = anthropic.Anthropic()
    try:
        notes, found_urls = research(client, RESEARCH_PROMPT.format(
            today=today, since=since, seen=seen_list, community=community))
        items = extract(client, notes, since, today)
    except anthropic.AuthenticationError:
        print("Ошибка: неверный ключ ANTHROPIC_API_KEY", file=sys.stderr)
        return 1
    except anthropic.RateLimitError:
        print("Ошибка: превышен лимит запросов API, попробуйте позже", file=sys.stderr)
        return 1
    except anthropic.APIStatusError as e:
        print("Ошибка API %s: %s" % (e.status_code, e.message), file=sys.stderr)
        return 1
    except anthropic.APIConnectionError:
        print("Ошибка сети при обращении к API", file=sys.stderr)
        return 1

    allowed_urls = found_urls | community_urls
    earliest = (since_d - dt.timedelta(days=7)).isoformat()  # импорт в РФ бывает с задержкой
    clean, used = [], set()
    dropped = {"нет в поиске": 0, "повтор": 0, "дата": 0}
    for it in items:
        u = norm_url(it.get("url", ""))
        if not it.get("url", "").startswith(("http://", "https://")) or u not in allowed_urls:
            dropped["нет в поиске"] += 1
            continue
        if u in past_urls or u in used:
            dropped["повтор"] += 1
            continue
        if not (earliest <= it.get("date", "") <= today):
            dropped["дата"] += 1
            continue
        if it["region"] == "ru":
            it["ru_status"] = "есть"
        used.add(u)
        clean.append(it)

    clean.sort(key=lambda r: (r["date"], r["importance"]), reverse=True)
    for i, it in enumerate(clean, 1):
        it["id"] = "%s-%02d" % (today.replace("-", ""), i)

    print("Найдено: %d, оставлено: %d, отброшено: %s" % (len(items), len(clean), dropped))
    if len(clean) < MIN_ITEMS:
        print("Слишком мало записей — данные на сайте не меняю.", file=sys.stderr)
        return 1

    dates = sorted(r["date"] for r in clean)
    doc = {
        "generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "period": {"from": dates[0], "to": dates[-1]},
        "items": clean,
    }
    ARCHIVE.mkdir(parents=True, exist_ok=True)
    text = json.dumps(doc, ensure_ascii=False, indent=1)
    (DATA / "news.json").write_text(text, encoding="utf-8")
    (ARCHIVE / (today + ".json")).write_text(text, encoding="utf-8")

    foreign = [x for x in clean if x["region"] != "ru"]
    history = [h for h in load_json(DATA / "history.json", []) if h.get("week") != today]
    row = {
        "week": today,
        **{r: sum(1 for x in clean if x["region"] == r) for r in REGIONS},
        "total": len(clean),
        "ru_none": sum(1 for x in foreign if x["ru_status"] == "нет"),
        "community": sum(1 for x in clean if x["source_type"] != "news"),
    }
    history.append(row)
    history.sort(key=lambda h: h["week"])
    (DATA / "history.json").write_text(json.dumps(history[-52:], ensure_ascii=False, indent=1), encoding="utf-8")
    print("Готово:", row)
    return 0


if __name__ == "__main__":
    sys.exit(main())
