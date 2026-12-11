// Онлайн-консультант: кнопка в куті сторінки й вікно чату. Відповіді дає /api/chat (див. api/chat.js).
// Розмова зберігається лише в цій вкладці браузера (sessionStorage) і зникає, коли вкладку закрити.
(function () {
    'use strict';
    if (window.__honeyChat) return;
    window.__honeyChat = true;

    const PHONE = '+380 63 236 9027';
    const TEL = 'tel:+380632369027';
    const VIBER = 'viber://chat?number=%2B380632369027';
    const STORE = 'honey-chat-v1';
    const MAX_KEEP = 40;
    const MAX_SEND = 12;
    const MAX_CHARS = 700;
    const WELCOME = 'Вітаю! Допоможу обрати мед і розповім про доставку та оплату. Що вас цікавить?';
    const CHIPS = ['Який мед обрати до чаю?', 'Що взяти в подарунок?', 'Як працюють доставка й оплата?'];

    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'chat.css?v=2';
    document.head.append(css);

    const el = (tag, props, ...children) => {
        const node = document.createElement(tag);
        Object.entries(props || {}).forEach(([key, value]) => {
            if (value == null || value === false) return;
            if (key === 'text') node.textContent = value;
            else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
            else node.setAttribute(key, value === true ? '' : value);
        });
        children.flat().forEach((c) => { if (c != null) node.append(c); });
        return node;
    };
    const svg = (paths, cls) => {
        const wrap = document.createElement('span');
        wrap.className = cls || '';
        wrap.setAttribute('aria-hidden', 'true');
        wrap.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
        return wrap;
    };
    const ICON_CHAT = '<path d="M5 18.5V7.8A2.8 2.8 0 0 1 7.8 5h8.4A2.8 2.8 0 0 1 19 7.8v6.4a2.8 2.8 0 0 1-2.8 2.8H8.6L5 19.5z"/><path d="M9 10h6M9 13h4"/>';
    const ICON_CLOSE = '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>';
    const ICON_SEND = '<path d="M12 19V5.5M6 11l6-6 6 6"/>';

    // ── Історія ─────────────────────────────────────────────────────────────
    let history = [];
    try {
        const saved = JSON.parse(sessionStorage.getItem(STORE) || '[]');
        if (Array.isArray(saved)) history = saved.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').slice(-MAX_KEEP);
    } catch { history = []; }
    const save = () => {
        try { sessionStorage.setItem(STORE, JSON.stringify(history.slice(-MAX_KEEP))); } catch { /* вкладка не дає зберігати — не страшно */ }
    };

    // ── Безпечне відображення відповіді: лише текст, **жирний**, списки й посилання на сторінки цього сайту ──
    function safeHref(raw) {
        const value = String(raw || '').trim();
        if (/^tel:\+?380\d{9}$/.test(value)) return value;
        if (/^viber:\/\/chat\?number=%2B380\d{9}$/.test(value)) return value;
        let url;
        try { url = new URL(value, window.location.href); } catch { return null; }
        if (url.origin !== window.location.origin) return null;
        if (!/^\/(?:[a-z0-9-]+\.html)?$/i.test(url.pathname)) return null;
        return url.pathname + (/^#[a-z0-9-]+$/i.test(url.hash) ? url.hash : '');
    }
    // Український номер у тексті відповіді стає посиланням «зателефонувати».
    const PHONE_RE = /\+?380[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g;
    function textWithPhones(parent, text) {
        let last = 0;
        let m;
        PHONE_RE.lastIndex = 0;
        while ((m = PHONE_RE.exec(text))) {
            if (m.index > last) parent.append(document.createTextNode(text.slice(last, m.index)));
            const digits = m[0].replace(/\D/g, '');
            parent.append(el('a', { href: `tel:+${digits.startsWith('380') ? digits : '38' + digits}`, text: m[0] }));
            last = PHONE_RE.lastIndex;
        }
        if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
    }
    function inline(parent, line) {
        const re = /\[([^\]]{1,90})\]\(([^)\s]{1,220})\)|\*\*([^*]{1,140})\*\*/g;
        let last = 0;
        let m;
        while ((m = re.exec(line))) {
            if (m.index > last) textWithPhones(parent, line.slice(last, m.index));
            if (m[1] != null) {
                const href = safeHref(m[2]);
                if (href) parent.append(el('a', { href, text: m[1] }));
                else parent.append(document.createTextNode(m[1]));
            } else {
                parent.append(el('strong', { text: m[3] }));
            }
            last = re.lastIndex;
        }
        if (last < line.length) textWithPhones(parent, line.slice(last));
    }
    function renderRich(box, text) {
        let list = null;
        String(text).split(/\n/).forEach((raw) => {
            const line = raw.trim();
            if (!line) { list = null; return; }
            const item = /^(?:[-•*]|\d+[.)])\s+(.+)$/.exec(line);
            if (item) {
                if (!list) { list = el('ul'); box.append(list); }
                const li = el('li');
                inline(li, item[1]);
                list.append(li);
                return;
            }
            list = null;
            const p = el('p');
            inline(p, line.replace(/^#+\s*/, ''));
            box.append(p);
        });
    }

    // ── Розмітка ───────────────────────────────────────────────────────────
    const launcher = el('button', {
        class: 'hc-launch', type: 'button', 'aria-label': 'Запитати про мед', 'aria-haspopup': 'dialog', 'aria-controls': 'hc-panel', 'aria-expanded': 'false',
        onClick: () => openPanel(),
    }, svg(ICON_CHAT, 'hc-ic'), el('span', { class: 'hc-long', text: 'Запитати про мед' }), el('span', { class: 'hc-short', text: 'Запитати' }));

    // Кнопка не має закривати кнопки й посилання сторінки (наприклад, «Обрати свій мед» на телефоні):
    // коли під нею щось клікабельне, вона на мить ховається, а після прокрутки повертається.
    let tuckQueued = false;
    function tuck() {
        tuckQueued = false;
        if (!panel.hidden || !launcher.isConnected) return;
        launcher.classList.remove('hc-launch--away');
        const r = launcher.getBoundingClientRect();
        if (!r.width) return;
        let covered = false;
        for (const x of [r.left + 4, r.left + r.width / 2, r.right - 4]) {
            for (const y of [r.top + 4, r.top + r.height / 2, r.bottom - 4]) {
                const under = document.elementsFromPoint(x, y).find((node) => !launcher.contains(node));
                if (under && under.closest('a, button, input, select, textarea, label, [role="button"]')) covered = true;
            }
        }
        launcher.classList.toggle('hc-launch--away', covered);
    }
    const queueTuck = () => {
        if (tuckQueued) return;
        tuckQueued = true;
        window.requestAnimationFrame(tuck);
    };
    window.addEventListener('scroll', queueTuck, { passive: true });
    window.addEventListener('resize', queueTuck);

    const log = el('div', { class: 'hc-log', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions' });
    const chips = el('div', { class: 'hc-chips' });
    const input = el('textarea', { id: 'hc-input', class: 'hc-input', rows: '1', maxlength: String(MAX_CHARS), placeholder: 'Напишіть питання…', autocomplete: 'off' });
    const send = el('button', { class: 'hc-send', type: 'submit', 'aria-label': 'Надіслати' }, svg(ICON_SEND));
    const form = el('form', { class: 'hc-form', onSubmit: (e) => { e.preventDefault(); ask(input.value); } },
        el('label', { class: 'hc-sr', for: 'hc-input', text: 'Ваше питання' }), input, send);
    const closeBtn = el('button', { class: 'hc-close', type: 'button', 'aria-label': 'Закрити чат', onClick: () => closePanel() }, svg(ICON_CLOSE));
    const panel = el('section', { id: 'hc-panel', class: 'hc-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'hc-title', hidden: true },
        el('header', { class: 'hc-head' },
            el('div', { class: 'hc-head-text' },
                el('h2', { id: 'hc-title', class: 'hc-title', text: 'Питання про мед' }),
                el('p', { class: 'hc-sub', text: 'Відповідає ШІ-консультант пасіки' })),
            closeBtn),
        log, chips, form,
        el('p', { class: 'hc-note' }, 'Ціни й наявність — як у каталозі. Хочете поговорити з людиною? ', el('a', { href: TEL, text: PHONE }), ' або ', el('a', { href: VIBER, text: 'Viber' }), '.'));

    function bubble(role, text) {
        const box = el('div', { class: `hc-msg hc-msg--${role === 'user' ? 'user' : 'bot'}` });
        if (role === 'user') box.textContent = text;
        else renderRich(box, text);
        log.append(box);
        return box;
    }
    function scrollDown() {
        log.scrollTop = log.scrollHeight;
    }
    function drawChips() {
        chips.replaceChildren();
        if (history.some((m) => m.role === 'user')) return;
        CHIPS.forEach((q) => chips.append(el('button', { class: 'hc-chip', type: 'button', text: q, onClick: () => ask(q) })));
    }
    function drawAll() {
        log.replaceChildren();
        bubble('assistant', WELCOME);
        history.forEach((m) => bubble(m.role, m.text));
        drawChips();
        scrollDown();
    }

    // ── Відкрити / закрити ──────────────────────────────────────────────────
    let drawn = false;
    const narrow = () => window.matchMedia('(max-width: 640px)').matches;
    function openPanel() {
        if (!drawn) { drawAll(); drawn = true; }
        panel.hidden = false;
        launcher.setAttribute('aria-expanded', 'true');
        document.documentElement.classList.add('hc-open');
        scrollDown();
        // На телефоні клавіатура закриває півекрана: не відкриваємо її, поки людина сама не торкнеться поля.
        if (!narrow()) input.focus();
        else closeBtn.focus();
    }
    function closePanel() {
        panel.hidden = true;
        launcher.setAttribute('aria-expanded', 'false');
        document.documentElement.classList.remove('hc-open');
        launcher.classList.remove('hc-launch--away');
        launcher.focus();
    }
    panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closePanel(); }
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); }
    });
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
    });

    // ── Питання → відповідь ─────────────────────────────────────────────────
    let busy = false;
    async function ask(raw) {
        const text = String(raw || '').trim().slice(0, MAX_CHARS);
        if (!text || busy) return;
        busy = true;
        send.disabled = true;
        input.value = '';
        input.style.height = 'auto';
        history.push({ role: 'user', text });
        save();
        chips.replaceChildren();
        bubble('user', text);
        const typing = el('div', { class: 'hc-msg hc-msg--bot hc-typing', role: 'status' }, el('span', { class: 'hc-sr', text: 'Консультант пише відповідь' }), el('i'), el('i'), el('i'));
        log.append(typing);
        scrollDown();

        let reply = '';
        let failed = false;
        try {
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ messages: history.slice(-MAX_SEND).map((m) => ({ role: m.role, content: m.text })) }),
            });
            let data = null;
            try { data = await res.json(); } catch { data = null; }
            if (res.ok && data && data.ok && data.reply) reply = data.reply;
            else { failed = true; reply = (data && data.message) || `Зараз не можу відповісти. Зателефонуйте або напишіть у Viber: ${PHONE}.`; }
        } catch {
            failed = true;
            reply = `Немає зв’язку. Перевірте інтернет і спробуйте ще раз або зателефонуйте: ${PHONE}.`;
        }
        typing.remove();
        if (failed) {
            // Невдале питання не лишаємо в історії: людина може просто поставити його ще раз.
            history.pop();
            save();
            bubble('assistant', reply).classList.add('hc-msg--warn');
            input.value = text;
        } else {
            history.push({ role: 'assistant', text: reply });
            save();
            bubble('assistant', reply);
        }
        scrollDown();
        busy = false;
        send.disabled = false;
        if (!narrow()) input.focus();
    }

    function mount() {
        document.body.append(launcher, panel);
        queueTuck();
        // Сторінка ще домальовується (шрифти, фото): перевіряємо ще раз трохи згодом.
        window.setTimeout(queueTuck, 800);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
})();
