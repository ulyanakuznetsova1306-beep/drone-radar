"""Отправляет в Telegram сводку о том, что радар обновился.

Сравнивает data/news.json и data/construction.json с предыдущей версией (git-ревизия в PREV_REV,
по умолчанию HEAD~1) и собирает короткое сообщение: сколько нового и главные находки со ссылками
на карточки сайта.

Переменные окружения:
  TELEGRAM_BOT_TOKEN  ключ бота (секрет репозитория)
  TELEGRAM_CHAT_ID    id группы или канала (переменная или секрет репозитория)
  PREV_REV            с чем сравнивать (по умолчанию HEAD~1)
  DRY_RUN=1           ничего не отправлять, только напечатать сообщение
  MODE=find-chat      напечатать чаты, в которых бот видел сообщения (чтобы узнать id группы)
  MODE=test           отправить короткое проверочное сообщение
  FORCE=1             отправить сводку, даже если дата обновления не изменилась
"""
import html, json, os, subprocess, sys, urllib.parse, urllib.request

SITE = "https://ulyanakuznetsova1306-beep.github.io/drone-radar/"
MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"]


def api(method, **params):
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    if not token:
        sys.exit("Нет TELEGRAM_BOT_TOKEN: добавьте секрет в настройках репозитория.")
    data = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request("https://api.telegram.org/bot%s/%s" % (token, method), data=data)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:  # не печатаем адрес запроса: в нём ключ
        sys.exit("Telegram ответил ошибкой %s: %s" % (e.code, e.read().decode("utf-8", "replace")[:300]))


def key_of(item):
    """Тот же ключ, что считает сайт (assets/app.js, keyOf): FNV-1a по ссылке, в 36-ричной записи."""
    s = str(item.get("url") or item.get("title_ru") or "")
    h = 2166136261
    units = s.encode("utf-16-le")
    for i in range(0, len(units), 2):
        h ^= units[i] | (units[i + 1] << 8)
        h = (h * 16777619) & 0xFFFFFFFF
    digits, out = "0123456789abcdefghijklmnopqrstuvwxyz", ""
    while True:
        h, r = divmod(h, 36)
        out = digits[r] + out
        if h == 0:
            return out


def load(rev, path):
    try:
        if rev:
            raw = subprocess.run(["git", "show", "%s:%s" % (rev, path)], capture_output=True, check=True).stdout
            return json.loads(raw)
        return json.load(open(path, encoding="utf-8"))
    except Exception:
        return None


def ru_date(iso):
    try:
        y, m, d = iso[:10].split("-")
        return "%d %s" % (int(d), MONTHS[int(m) - 1])
    except Exception:
        return iso


def plural(n, a, b, c):
    m10, m100 = n % 10, n % 100
    return a if m10 == 1 and m100 != 11 else (b if 2 <= m10 <= 4 and not 10 <= m100 < 20 else c)


def brief(text, limit=170):
    """Короткое превью: первое предложение, не длиннее limit знаков."""
    t = " ".join(str(text or "").split())
    if not t:
        return ""
    cut = t.find(". ")
    if 40 <= cut < limit:
        t = t[: cut + 1]
    if len(t) > limit:
        t = t[:limit].rsplit(" ", 1)[0].rstrip(",;:—-") + "…"
    return t


def build_message(prev_rev):
    news, cons = load(None, "data/news.json"), load(None, "data/construction.json")
    p_news, p_cons = load(prev_rev, "data/news.json"), load(prev_rev, "data/construction.json")
    if not news or not cons:
        sys.exit("Не читаются файлы данных.")
    changed = not p_news or p_news.get("generated_at") != news.get("generated_at")
    old_b = {n.get("url") for n in (p_cons or {}).get("news", [])}
    old_r = {n.get("url") for n in (p_news or {}).get("items", [])}
    new_b = [n for n in cons.get("news", []) if n.get("url") not in old_b]
    new_r = [n for n in news.get("items", []) if n.get("url") not in old_r]
    rank = lambda n: (-int(n.get("importance", 1)), n.get("focus") != "finishing", n.get("date", ""))
    new_b.sort(key=rank)
    new_r.sort(key=lambda n: (-int(n.get("importance", 1)), n.get("ru_status") != "нет", n.get("date", "")))

    e = html.escape
    PER = 3

    def render(with_gist):
        out = ["\U0001F4E1 <b>Радар обновлён · %s</b>" % ru_date(news.get("generated_at", ""))]
        out.append("Новое за неделю: <b>%d</b> по стройроботам · <b>%d</b> по беспилотным системам" % (len(new_b), len(new_r)))

        def block(icon, title, items, view):
            if not items:
                return
            out.extend(["", "", "%s <b>%s</b>" % (icon, title)])
            for n in items[:PER]:
                link = "%s#%s?i=%s" % (SITE, view, key_of(n))
                meta = " · ".join(x for x in [n.get("country") or "", ru_date(n.get("date", ""))] if x)
                out.extend(["", "<b>%s</b>" % e(n.get("title_ru", ""))])
                gist = brief(n.get("why_ru") if view == "build" else n.get("summary_ru"))
                if with_gist and gist:
                    out.append("<blockquote>%s</blockquote>" % e(gist))
                out.append('<i>%s</i> · <a href="%s">открыть →</a>' % (e(meta), e(link, quote=True)))
            rest = len(items) - PER
            if rest > 0:
                out.extend(["", "<i>и ещё %d на сайте</i>" % rest])

        block("\U0001F3D7", "СТРОЙРОБОТЫ", new_b, "build")
        block("\U0001F681", "БЕСПИЛОТНЫЕ СИСТЕМЫ", new_r, "all")
        out.extend(["", "", '\U0001F449 <a href="%s">Открыть весь радар</a>' % SITE])
        return "\n".join(out)

    text = render(True)
    if len(text) > 3900:
        text = render(False)
    lines = [text]
    return "\n".join(lines), changed, len(new_b) + len(new_r)


def main():
    mode = os.environ.get("MODE", "send")
    if mode == "find-chat":
        res = api("getUpdates", limit=100)
        chats = {}
        for u in res.get("result", []):
            for k in ("message", "channel_post", "my_chat_member", "edited_message"):
                c = (u.get(k) or {}).get("chat")
                if c:
                    chats[c["id"]] = "%s | %s" % (c.get("type"), c.get("title") or c.get("username") or c.get("first_name") or "")
        if not chats:
            print("Бот пока не видел ни одного чата. Добавьте бота в группу и напишите там любое сообщение со словом /start, затем запустите ещё раз.")
        for cid, name in chats.items():
            print("chat_id=%s | %s" % (cid, name))
        return
    chat = os.environ.get("TELEGRAM_CHAT_ID", "")
    if mode == "test":
        if not chat:
            sys.exit("Нет TELEGRAM_CHAT_ID.")
        api("sendMessage", chat_id=chat, text="Проверка связи: бот радара подключён. Сюда будут приходить сводки после каждого обновления.")
        print("Проверочное сообщение отправлено.")
        return
    text, changed, total = build_message(os.environ.get("PREV_REV", "HEAD~1"))
    if os.environ.get("DRY_RUN"):
        print(text)
        print("\n[changed=%s, new=%d, chars=%d]" % (changed, total, len(text)))
        return
    if not changed and not os.environ.get("FORCE"):
        print("Дата обновления не изменилась: сводку не отправляю.")
        return
    if total == 0 and not os.environ.get("FORCE"):
        print("Новых записей нет: сводку не отправляю.")
        return
    if not os.environ.get("TELEGRAM_BOT_TOKEN") or not chat:
        print("Бот не настроен (нет ключа или id чата): пропускаю отправку.")
        return
    api("sendMessage", chat_id=chat, text=text, parse_mode="HTML", disable_web_page_preview="true")
    print("Сводка отправлена: %d новых записей." % total)


if __name__ == "__main__":
    main()
