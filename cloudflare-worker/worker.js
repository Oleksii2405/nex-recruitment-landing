/**
 * NEX RECRUITMENT — серверний обробник заявок.
 *
 * Деплой: Cloudflare Workers (wrangler deploy).
 * Секрети (НІКОЛИ не в клієнтському коді, лише через `wrangler secret put` /
 * вкладку Settings → Variables у дашборді Cloudflare):
 *   TELEGRAM_BOT_TOKEN        — токен бота
 *   TELEGRAM_CHAT_ID          — chat_id отримувача(ів) заявок. Можна декілька
 *                               особистих чатів через кому, напр. "111111,222222"
 *                               (кожен отримувач має заздалегідь написати /start
 *                               боту — інакше бот не може написати першим)
 *   SHEETS_WEBAPP_URL         — (опційно) URL Google Apps Script Web App,
 *                               що дублює заявку в Google Sheets
 *                               (див. README.md, розділ "Google Sheets")
 *   ALLOWED_ORIGIN            — домен сайту, напр. https://nexrecruitment.example
 *
 * Після деплою встав https://<worker>.workers.dev/ у assets/js/config.js → leadEndpoint.
 */

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function jsonResponse(body, status, env) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(env) },
  });
}

function isValidPhone(value) {
  var digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

function formatKyivDateTime(isoString) {
  var d = new Date(isoString);
  var date = d.toLocaleDateString('uk-UA', {
    timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', year: 'numeric',
  });
  var time = d.toLocaleTimeString('uk-UA', {
    timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit',
  });
  return { date: date, time: time };
}

function buildTelegramMessage(lead) {
  var dt = formatKyivDateTime(lead.timestamp || new Date().toISOString());
  var lines = [
    '📞 <b>Нова заявка — Nex Recruitment</b>',
    '',
    `Дата: ${escapeHtml(dt.date)}`,
    `Час: ${escapeHtml(dt.time)}`,
    `Ім'я: ${escapeHtml(lead.name || '-')}`,
    `Телефон: ${escapeHtml(lead.phone || '-')}`,
  ];
  return lines.join('\n');
}

async function sendToTelegram(env, text) {
  var chatIds = String(env.TELEGRAM_CHAT_ID || '')
    .split(',')
    .map(function (id) { return id.trim(); })
    .filter(Boolean);

  var url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  var errors = [];

  for (var i = 0; i < chatIds.length; i++) {
    var res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatIds[i],
        text: text,
        parse_mode: 'HTML',
      }),
    });
    if (!res.ok) {
      var body = await res.text();
      errors.push(`chat_id ${chatIds[i]}: ${res.status} ${body}`);
    }
  }

  // Якщо хоч одному отримувачу дійшло — вважаємо заявку доставленою.
  // Падаємо лише якщо ВСІ відправки провалились (інакше кандидат отримає
  // помилку, хоча заявка вже дійшла до когось з команди).
  if (errors.length > 0 && errors.length === chatIds.length) {
    throw new Error(`Telegram API error: ${errors.join(' | ')}`);
  } else if (errors.length > 0) {
    console.error('Partial Telegram delivery failure', errors.join(' | '));
  }
}

async function sendToSheets(env, lead) {
  if (!env.SHEETS_WEBAPP_URL) return;
  try {
    await fetch(env.SHEETS_WEBAPP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lead),
    });
  } catch (e) {
    // Google Sheets duplication is a nice-to-have: не блокуємо відповідь клієнту,
    // якщо впало саме дублювання в таблицю — заявка вже пішла в Telegram.
    console.error('Sheets webhook failed', e);
  }
}

// Найпростіший анти-дубль: не приймати ту саму пару ім'я+телефон
// частіше, ніж раз на 60 секунд в межах одного ізоляту Worker'а.
var recentSubmissions = new Map();
var DEDUPE_WINDOW_MS = 60 * 1000;

function isDuplicate(key) {
  var now = Date.now();
  var last = recentSubmissions.get(key);
  // прибирання застарілих записів, щоб Map не росла нескінченно
  if (recentSubmissions.size > 500) {
    recentSubmissions.forEach(function (ts, k) {
      if (now - ts > DEDUPE_WINDOW_MS) recentSubmissions.delete(k);
    });
  }
  if (last && now - last < DEDUPE_WINDOW_MS) return true;
  recentSubmissions.set(key, now);
  return false;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(env) });
    }

    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders(env) });
    }

    var lead;
    try {
      lead = await request.json();
    } catch (e) {
      return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400, env);
    }

    if (!lead || !String(lead.name || '').trim() || !isValidPhone(lead.phone)) {
      return jsonResponse({ ok: false, error: 'Missing or invalid required fields' }, 400, env);
    }

    // Проста серверна санітизація довжини, щоб не приймати аномально великі payload
    lead.name = String(lead.name).trim().slice(0, 120);
    lead.phone = String(lead.phone).trim().slice(0, 32);
    lead.source = lead.source ? String(lead.source).slice(0, 300) : null;

    var dedupeKey = lead.name + '|' + lead.phone;
    if (isDuplicate(dedupeKey)) {
      // Повертаємо ok:true, щоб не бентежити кандидата повторним кліком —
      // але нове повідомлення в Telegram/Sheets не дублюємо.
      return jsonResponse({ ok: true, duplicate: true }, 200, env);
    }

    try {
      await sendToTelegram(env, buildTelegramMessage(lead));
    } catch (e) {
      return jsonResponse({ ok: false, error: 'Telegram send failed' }, 502, env);
    }

    await sendToSheets(env, lead);

    return jsonResponse({ ok: true }, 200, env);
  },
};
