(function () {
  'use strict';

  var CFG = window.NEX_CONFIG || {};

  /* Підтверджуємо, що JS запрацював, лише тепер можна ховати [data-animate]
     перед появою (дивись коментар у style.css біля цього правила). */
  document.documentElement.classList.add('js-ready');

  /* =========================================================
     ПІДСТАНОВКА ЗНАЧЕНЬ З config.js (контакти, рік тощо)
  ========================================================= */
  document.querySelectorAll('[data-cfg]').forEach(function (el) {
    var key = el.getAttribute('data-cfg');
    var value = CFG[key];
    if (value === undefined || value === null || value === '') return;
    el.textContent = value;
    var hrefKey = el.getAttribute('data-cfg-href');
    if (hrefKey && CFG[hrefKey]) {
      var prefix = el.getAttribute('data-cfg-prefix') || '';
      el.setAttribute('href', prefix + CFG[hrefKey]);
    }
  });
  document.querySelectorAll('[data-cfg-href]:not([data-cfg])').forEach(function (el) {
    var hrefKey = el.getAttribute('data-cfg-href');
    if (CFG[hrefKey]) {
      var prefix = el.getAttribute('data-cfg-prefix') || '';
      el.setAttribute('href', prefix + CFG[hrefKey]);
    }
  });

  /* =========================================================
     META PIXEL (підключається лише якщо заданий metaPixelId)
  ========================================================= */
  var pixelReady = false;
  if (CFG.metaPixelId) {
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
    document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    fbq('init', CFG.metaPixelId);
    fbq('track', 'PageView');
    fbq('track', 'ViewContent');
    pixelReady = true;
  }

  function getUtmParams() {
    var params = new URLSearchParams(window.location.search);
    var utm = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (key) {
      if (params.has(key)) utm[key] = params.get(key);
    });
    return utm;
  }

  /* =========================================================
     ПЛАВНА ПРОКРУТКА
  ========================================================= */
  document.querySelectorAll('.js-scroll-to-form').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = document.getElementById('form');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      var nameInput = document.getElementById('name');
      if (nameInput) {
        window.setTimeout(function () { nameInput.focus({ preventScroll: true }); }, 600);
      }
    });
  });

  document.querySelectorAll('.js-scroll-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var href = link.getAttribute('href');
      if (href && href.charAt(0) === '#') {
        var target = document.querySelector(href);
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  });

  /* =========================================================
     FAQ АКОРДЕОН
  ========================================================= */
  document.querySelectorAll('.faq__question').forEach(function (btn) {
    var answer = btn.nextElementSibling;
    btn.addEventListener('click', function () {
      var isOpen = btn.getAttribute('aria-expanded') === 'true';

      document.querySelectorAll('.faq__question').forEach(function (other) {
        if (other !== btn) {
          other.setAttribute('aria-expanded', 'false');
          other.nextElementSibling.style.maxHeight = null;
        }
      });

      btn.setAttribute('aria-expanded', String(!isOpen));
      answer.style.maxHeight = isOpen ? null : answer.scrollHeight + 'px';
    });
  });

  /* =========================================================
     МІЖНАРОДНИЙ ФОРМАТ ТЕЛЕФОНУ
     Дозволяємо + та цифри, вільний формат (не лише UA),
     бо вакансія передбачає кандидатів з різних країн.
  ========================================================= */
  var phoneInput = document.getElementById('phone');

  function sanitizePhone(raw) {
    var hasPlus = raw.trim().charAt(0) === '+';
    var digits = raw.replace(/\D/g, '').slice(0, 15);
    return (hasPlus || digits.length > 0 ? '+' : '') + digits;
  }

  if (phoneInput) {
    phoneInput.addEventListener('focus', function () {
      if (!phoneInput.value) phoneInput.value = '+';
    });
    phoneInput.addEventListener('input', function () {
      var cursorAtEnd = phoneInput.selectionStart === phoneInput.value.length;
      phoneInput.value = sanitizePhone(phoneInput.value);
      if (cursorAtEnd) {
        phoneInput.selectionStart = phoneInput.selectionEnd = phoneInput.value.length;
      }
    });
  }

  function isValidPhone(value) {
    var digits = value.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 15;
  }

  /* =========================================================
     ВАЛІДАЦІЯ ТА ВІДПРАВКА ФОРМИ
  ========================================================= */
  var form = document.getElementById('lead-form');
  var nameInput = document.getElementById('name');
  var consentInput = document.getElementById('consent');
  var submitBtn = document.getElementById('submit-btn');
  var resultBox = document.getElementById('form-result');
  var isSubmitting = false;

  function showFieldError(input, errorId, message) {
    var errorEl = document.getElementById(errorId);
    if (message) {
      input.classList.add('is-invalid');
      if (errorEl) errorEl.textContent = message;
      return false;
    }
    input.classList.remove('is-invalid');
    if (errorEl) errorEl.textContent = '';
    return true;
  }

  function validateForm() {
    var valid = true;

    if (!nameInput.value.trim()) {
      showFieldError(nameInput, 'name-error', "Будь ласка, вкажи своє ім'я");
      valid = false;
    } else {
      showFieldError(nameInput, 'name-error', '');
    }

    if (!phoneInput.value.trim() || phoneInput.value.trim() === '+') {
      showFieldError(phoneInput, 'phone-error', 'Будь ласка, вкажи номер телефону');
      valid = false;
    } else if (!isValidPhone(phoneInput.value)) {
      showFieldError(phoneInput, 'phone-error', 'Перевір формат номера телефону');
      valid = false;
    } else {
      showFieldError(phoneInput, 'phone-error', '');
    }

    var consentError = document.getElementById('consent-error');
    if (!consentInput.checked) {
      consentError.textContent = 'Потрібна згода на обробку персональних даних';
      valid = false;
    } else {
      consentError.textContent = '';
    }

    return valid;
  }

  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      if (!validateForm()) {
        resultBox.className = 'form__result';
        return;
      }

      isSubmitting = true;
      submitBtn.disabled = true;
      resultBox.className = 'form__result';
      resultBox.textContent = '';

      var leadPayload = {
        name: nameInput.value.trim(),
        phone: phoneInput.value.trim(),
        timestamp: new Date().toISOString(),
        source: document.referrer || null,
        utm: getUtmParams()
      };

      fetch(CFG.leadEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leadPayload)
      })
        .then(function (res) {
          if (!res.ok) throw new Error('Lead request failed');
          if (pixelReady) {
            fbq('track', 'Lead');
          }
          window.location.href = 'thank-you.html';
        })
        .catch(function () {
          resultBox.className = 'form__result is-error';
          resultBox.textContent = 'Не вдалося надіслати заявку. Спробуй ще раз, введені дані збережено.';
          isSubmitting = false;
          submitBtn.disabled = false;
        });
    });
  }

  /* =========================================================
     АНІМАЦІЯ ПОЯВИ БЛОКІВ
  ========================================================= */
  var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!prefersReducedMotion && 'IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });

    document.querySelectorAll('[data-animate]').forEach(function (el) {
      observer.observe(el);
    });
  } else {
    document.querySelectorAll('[data-animate]').forEach(function (el) {
      el.classList.add('is-visible');
    });
  }

  /* =========================================================
     ЗАКРІПЛЕНА КНОПКА (мобільна версія)
  ========================================================= */
  var stickyCta = document.getElementById('sticky-cta');
  var heroEl = document.getElementById('hero');
  var formEl = document.getElementById('form');

  if (stickyCta && heroEl && formEl) {
    function updateStickyCta() {
      var heroBottom = heroEl.getBoundingClientRect().bottom;
      var formTop = formEl.getBoundingClientRect().top;
      var viewportH = window.innerHeight;

      var pastHero = heroBottom < viewportH * 0.3;
      var reachedForm = formTop < viewportH * 0.85;

      if (pastHero && !reachedForm) {
        stickyCta.classList.add('is-visible');
      } else {
        stickyCta.classList.remove('is-visible');
      }
    }

    updateStickyCta();
    window.addEventListener('scroll', updateStickyCta, { passive: true });
    window.addEventListener('resize', updateStickyCta);
  }
})();
