// ==UserScript==
// @name         GGBS AnaMenu Sidebar (Modern Paste Test)
// @namespace    http://tampermonkey.net/
// @version      1.48
// @description  Eski GGBS arayüzü için kenar çubuğu: ithalat, onay, denetim ve numune işlemlerinde hızlı butonlar. Sabit beklemeler yerine koşul tabanlı bekleme ve uygulamanın alanları boş görmesini engelleyen olay dizisi kullanır.
// @author       Your Name
// @match        http://172.20.20.103/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://172.20.20.104/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://172.20.20.105/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://172.20.20.106/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://172.20.20.107/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://172.20.20.108/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://172.20.20.109/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        https://ggbs.tarim.gov.tr/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @match        http://ggbs.tarim.gov.tr/cis/servlet/StartCISPage?PAGEURL=/FSIS/ggbs.giris.html&POPUPTITLE=AnaMenu
// @grant        GM_log
// @grant        GM_addStyle
// @updateURL    https://raw.githubusercontent.com/ercerd/userscriptlerim/master/ggbsithalat1.user.js
// @downloadURL  https://raw.githubusercontent.com/ercerd/userscriptlerim/master/ggbsithalat1.user.js
// ==/UserScript==

(function () {
    'use strict';

    /* =====================================================================
     * 0. Sabitler ve durum
     * =================================================================== */

    // Eski uygulama yavaş cevap verebildiği için cömert ama sınırlı süreler.
    const TIMEOUTS = {
        short: 5000,
        normal: 15000,
        long: 30000
    };

    // Ajax sonrası DOM'un durulması için varsayılan ayarlar.
    const SETTLE = { quietMs: 200, timeout: 3000 };

    let currentDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '.');

    // Kenar çubuğundaki tarih düzenlenebilir; yıl buradan türetilir.
    const getCurrentYear = () => {
        const parts = String(currentDate).split('.');
        if (parts.length === 3 && parts[2].length === 4) return parts[2];
        return String(new Date().getFullYear());
    };

    /* =====================================================================
     * 1. Log, stil ve bildirim yardımcıları
     * =================================================================== */

    const log = (...args) => {
        const message = args.map(arg => (arg instanceof Error ? arg.message : String(arg))).join(' ');
        try {
            if (typeof GM_log === 'function') GM_log(message);
        } catch (error) { /* GM_log yoksa sorun değil */ }
        try {
            console.log('[GGBS]', message);
        } catch (error) { /* konsol yoksa sorun değil */ }
    };

    const addStyle = (css) => {
        try {
            if (typeof GM_addStyle === 'function') {
                GM_addStyle(css);
                return;
            }
        } catch (error) { /* aşağıdaki yedeğe geç */ }
        const style = document.createElement('style');
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    };

    // GM_log görünmediği için önemli hataları sayfada da göster.
    const notify = (message, type = 'info', duration = 5000) => {
        try {
            let container = document.getElementById('ggbsToastContainer');
            if (!container) {
                container = document.createElement('div');
                container.id = 'ggbsToastContainer';
                document.body.appendChild(container);
            }
            const toast = document.createElement('div');
            toast.className = `ggbs-toast ggbs-toast--${type}`;
            toast.textContent = message;
            container.appendChild(toast);
            setTimeout(() => {
                try { toast.remove(); } catch (error) { /* yoksay */ }
            }, duration);
        } catch (error) {
            log(message);
        }
    };

    // Kullanıcı iptallerini gerçek hatalardan ayırmak için işaretli hata.
    const cancelError = (message = 'İşlem kullanıcı tarafından iptal edildi') => {
        const error = new Error(message);
        error.cancelled = true;
        return error;
    };

    const isCancelled = (error) => !!(error && error.cancelled);

    /* =====================================================================
     * 2. Genel yardımcılar: bekleme, görünürlük, olay, değer yazma
     * =================================================================== */

    /**
     * Koşul sağlanana kadar bekler. MutationObserver + yoklama birlikte çalışır,
     * böylece hem DOM eklemeleri hem de geç gelen özellik değişiklikleri yakalanır.
     */
    const waitFor = (predicate, { timeout = TIMEOUTS.normal, interval = 100, root = null, label = 'Koşul' } = {}) => new Promise((resolve, reject) => {
        const target = root || document.body || document.documentElement;
        const startedAt = Date.now();
        let settled = false;
        let observer = null;
        let timer = null;

        const finish = (ok, value) => {
            if (settled) return;
            settled = true;
            if (timer) clearInterval(timer);
            if (observer) observer.disconnect();
            if (ok) resolve(value);
            else reject(value);
        };

        const check = () => {
            if (settled) return;
            let result = null;
            try {
                result = predicate();
            } catch (error) {
                // Yarım yüklenmiş doküman olabilir; bir sonraki denemede tekrar bakılır.
            }
            if (result) {
                finish(true, result);
            } else if (Date.now() - startedAt >= timeout) {
                finish(false, new Error(`${label} ${timeout} ms içinde bulunamadı`));
            }
        };

        if (target && typeof MutationObserver !== 'undefined') {
            observer = new MutationObserver(check);
            observer.observe(target, { childList: true, subtree: true, attributes: true });
        }
        timer = setInterval(check, interval);
        check();
    });

    /**
     * Sabit süre beklemek yerine DOM hareketi durulana kadar bekler.
     * quietMs boyunca değişiklik olmazsa veya timeout dolursa devam eder.
     */
    const waitForDomSettled = (doc, { quietMs = SETTLE.quietMs, timeout = SETTLE.timeout } = {}) => new Promise(resolve => {
        const target = doc && (doc.body || doc.documentElement);
        if (!target || typeof MutationObserver === 'undefined') {
            resolve();
            return;
        }

        const deadline = Date.now() + timeout;
        let quietTimer = null;
        let done = false;

        const finish = () => {
            if (done) return;
            done = true;
            observer.disconnect();
            if (quietTimer) clearTimeout(quietTimer);
            resolve();
        };

        const observer = new MutationObserver(() => {
            if (quietTimer) clearTimeout(quietTimer);
            if (Date.now() >= deadline) {
                finish();
                return;
            }
            quietTimer = setTimeout(finish, quietMs);
        });

        observer.observe(target, { childList: true, subtree: true, attributes: true, characterData: false });
        quietTimer = setTimeout(finish, quietMs);
    });

    // Belirli bir süre içinde DOM değişti mi? (işlem gerçekten ilerledi mi kontrolü)
    const waitForDomActivity = (doc, timeout = 3000) => new Promise(resolve => {
        const target = doc && (doc.body || doc.documentElement);
        if (!target || typeof MutationObserver === 'undefined') {
            resolve(false);
            return;
        }
        let done = false;
        const finish = (value) => {
            if (done) return;
            done = true;
            observer.disconnect();
            clearTimeout(timer);
            resolve(value);
        };
        const observer = new MutationObserver(() => finish(true));
        observer.observe(target, { childList: true, subtree: true, attributes: true });
        const timer = setTimeout(() => finish(false), timeout);
    });

    const isElementVisible = (element) => {
        if (!element) return false;
        const doc = element.ownerDocument || document;
        const win = doc.defaultView || window;
        let current = element;
        while (current && current.nodeType === 1) {
            try {
                const style = win.getComputedStyle(current);
                if (style.display === 'none' || style.visibility === 'hidden') return false;
            } catch (error) {
                // Stil okunamazsa görünür varsay.
            }
            current = current.parentElement;
        }
        return true;
    };

    const isButtonDisabled = (button) => !!button && (button.disabled || button.getAttribute('disabled') !== null);

    /**
     * Olayı elementin kendi dokümanında ve bubble edecek şekilde üretir.
     * Eski uygulama inline onchange/onblur handler'larına ve üst elementlere
     * bağlı dinleyicilere güvendiği için bubble kritik.
     */
    const fire = (element, eventName, init = {}) => {
        if (!element) return false;
        const doc = element.ownerDocument || document;
        const win = doc.defaultView || window;
        let event = null;

        try {
            if (eventName === 'input' && typeof win.InputEvent === 'function') {
                event = new win.InputEvent('input', {
                    bubbles: true,
                    cancelable: true,
                    data: init.data != null ? String(init.data) : null,
                    inputType: init.inputType || 'insertText'
                });
            } else if (/^key/.test(eventName) && typeof win.KeyboardEvent === 'function') {
                const keyCode = init.keyCode || 0;
                event = new win.KeyboardEvent(eventName, {
                    bubbles: true,
                    cancelable: true,
                    key: init.key || 'Unidentified',
                    code: init.code || '',
                    keyCode,
                    which: keyCode
                });
                try {
                    Object.defineProperty(event, 'keyCode', { get: () => keyCode });
                    Object.defineProperty(event, 'which', { get: () => keyCode });
                } catch (error) { /* bazı tarayıcılar izin vermez */ }
            } else if (/^(mouse|click)/.test(eventName) && typeof win.MouseEvent === 'function') {
                event = new win.MouseEvent(eventName, { bubbles: true, cancelable: true, view: win });
            } else {
                event = new win.Event(eventName, { bubbles: true, cancelable: true });
            }
        } catch (error) {
            // Çok eski tarayıcı yedeği.
            event = doc.createEvent('HTMLEvents');
            event.initEvent(eventName, true, true);
        }

        try {
            element.dispatchEvent(event);
            return true;
        } catch (error) {
            log(`Olay tetiklenemedi (${eventName}): ${error.message || error}`);
            return false;
        }
    };

    // Uygulamanın kendi value setter'ını atlayarak gerçek DOM setter'ını kullan.
    const nativeSetValue = (element, value) => {
        const doc = element.ownerDocument || document;
        const win = doc.defaultView || window;
        const stringValue = String(value);
        let proto = null;

        if (win.HTMLInputElement && element instanceof win.HTMLInputElement) proto = win.HTMLInputElement.prototype;
        else if (win.HTMLTextAreaElement && element instanceof win.HTMLTextAreaElement) proto = win.HTMLTextAreaElement.prototype;
        else if (win.HTMLSelectElement && element instanceof win.HTMLSelectElement) proto = win.HTMLSelectElement.prototype;

        const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
        if (descriptor && descriptor.set) descriptor.set.call(element, stringValue);
        else element.value = stringValue;
    };

    const blurField = (field) => {
        const doc = field.ownerDocument || document;
        try {
            if (doc.activeElement === field && typeof field.blur === 'function') {
                field.blur();
                return;
            }
        } catch (error) { /* yoksay */ }
        fire(field, 'blur');
    };

    /**
     * Değerin kısa bir süre sonra hâlâ yerinde olup olmadığını izler.
     * Eski uygulama sayfa hazır olmadan yazılan değeri sonradan sıfırlayabilir.
     */
    const waitForValueToPersist = (doc, fieldId, durationMs) => new Promise(resolve => {
        const startedAt = Date.now();
        const check = () => {
            const element = doc.getElementById(fieldId);
            const hasValue = element && String(element.value).trim() !== '';
            if (!hasValue) {
                resolve(false);
                return;
            }
            if (Date.now() - startedAt >= durationMs) {
                resolve(true);
                return;
            }
            setTimeout(check, 200);
        };
        check();
    });

    const isValidDateString = (value) => /^\d{2}\.\d{2}\.\d{4}$/.test(String(value).trim());

    // Kenar çubuğundaki tarih elle değiştirilebiliyor; bozuksa işleme hiç başlama.
    const requireCurrentDate = () => {
        const value = String(currentDate).trim();
        if (!isValidDateString(value)) {
            throw new Error(`Tarih geçersiz: '${currentDate}'. Kenar çubuğundaki tarihi gg.aa.yyyy olarak düzeltin.`);
        }
        return value;
    };

    /**
     * Select üzerindeki seçimin kısa süre sonra hâlâ korunup korunmadığını izler.
     * Eski uygulama change handler'ında seçimi sıfırlayabiliyor.
     */
    const waitForSelectionToPersist = (doc, dropdownId, index, durationMs) => new Promise(resolve => {
        const startedAt = Date.now();
        const check = () => {
            const select = doc.getElementById(dropdownId);
            if (!select || select.selectedIndex !== index) {
                resolve(false);
                return;
            }
            if (Date.now() - startedAt >= durationMs) {
                resolve(true);
                return;
            }
            setTimeout(check, 200);
        };
        check();
    });

    /**
     * Alanı doldurur ve uygulamanın değeri kabul edip etmediğini doğrular.
     * Eski uygulamalar bazen değeri olaylar eksik geldiği için sıfırlar; bu
     * durumda sırasıyla toplu yazma, karakter karakter yazma, sadece
     * change+blur denenir. persistMs verilirse değer o süre boyunca izlenir.
     */
    const fillField = async (doc, fieldId, value, { timeout = TIMEOUTS.normal, required = true, retries = 2, persistMs = 0 } = {}) => {
        const stringValue = String(value);
        let field = null;

        try {
            field = await waitFor(() => {
                const element = doc.getElementById(fieldId);
                return element && !element.disabled ? element : null;
            }, {
                root: doc.body || doc.documentElement,
                timeout,
                label: `#${fieldId} alanı`
            });
        } catch (error) {
            if (required) throw error;
            log(`#${fieldId} alanı bulunamadı, atlanıyor.`);
            return null;
        }

        if (field.readOnly) log(`#${fieldId} salt-okunur, yine de doldurulacak.`);

        const bulkWrite = (withInput) => {
            field.focus();
            nativeSetValue(field, stringValue);
            if (withInput) fire(field, 'input', { data: stringValue });
            fire(field, 'change');
            blurField(field);
        };

        const typeCharacterByCharacter = () => {
            field.focus();
            nativeSetValue(field, '');
            for (const char of stringValue) {
                fire(field, 'keydown', { key: char, keyCode: char.charCodeAt(0) });
                fire(field, 'keypress', { key: char, keyCode: char.charCodeAt(0) });
                nativeSetValue(field, field.value + char);
                fire(field, 'input', { data: char });
                fire(field, 'keyup', { key: char, keyCode: char.charCodeAt(0) });
            }
            fire(field, 'change');
            blurField(field);
        };

        // Uygulama değeri temizlediyse "boş gördü" demektir; biçimi değiştirdiyse kabul.
        // Element değiştirilmiş olabilir; her kontrol güncel elementi okur.
        const valueWasLost = () => {
            const current = doc.getElementById(fieldId);
            return stringValue.trim() !== '' && (!current || String(current.value).trim() === '');
        };

        for (let attempt = 0; attempt <= retries; attempt++) {
            // Sayfa alanı yeniden oluşturmuş olabilir; bayat referansla yazma.
            field = doc.getElementById(fieldId) || field;

            if (attempt === 1) typeCharacterByCharacter();
            else bulkWrite(attempt === 0);

            await waitForDomSettled(doc, { quietMs: 120, timeout: 1500 });

            if (!valueWasLost()) {
                if (persistMs > 0 && !(await waitForValueToPersist(doc, fieldId, persistMs))) {
                    log(`#${fieldId} değeri kısa süre sonra temizlendi (deneme ${attempt + 1}/${retries + 1}), tekrar deneniyor...`);
                    continue;
                }
                const current = doc.getElementById(fieldId) || field;
                log(`#${fieldId} alanı dolduruldu: ${current.value}`);
                return current;
            }
            log(`#${fieldId} alanı doldurulduktan sonra boşaldı (deneme ${attempt + 1}/${retries + 1}), tekrar deneniyor...`);
        }

        throw new Error(`#${fieldId} alanına değer yazılamadı (uygulama değeri boş kabul ediyor)`);
    };

    // Alan boşaldıysa (uygulama sıfırladıysa) tekrar doldur; gönderme öncesi son kontrol için.
    const ensureFieldValue = async (doc, fieldId, value, options = {}) => {
        const field = doc.getElementById(fieldId);
        if (field && !field.disabled && String(field.value).trim() !== '') return field;
        log(`#${fieldId} boşalmış, tekrar dolduruluyor...`);
        return fillField(doc, fieldId, value, { persistMs: 800, ...options });
    };

    // Sorunlu alanlarda uzaktan teşhis için özellikleri logla.
    const logFieldDiagnostics = (doc, fieldIds) => {
        fieldIds.forEach(fieldId => {
            const field = doc.getElementById(fieldId);
            if (!field) {
                log(`#${fieldId}: alan yok`);
                return;
            }
            log(`#${fieldId}: value='${field.value}' type=${field.type} disabled=${field.disabled} readonly=${field.readOnly} maxlength=${field.maxLength} onchange=${(field.getAttribute('onchange') || '').slice(0, 120)}`);
        });
    };

    const waitForElement = (doc, elementId, { timeout = TIMEOUTS.normal } = {}) => waitFor(
        () => doc.getElementById(elementId),
        { root: doc.body || doc.documentElement, timeout, label: `#${elementId} elementi` }
    );

    const waitForOptions = (doc, dropdownId, minCount = 1, { timeout = TIMEOUTS.normal } = {}) => waitFor(() => {
        const dropdown = doc.getElementById(dropdownId);
        return dropdown && dropdown.options && dropdown.options.length >= minCount ? dropdown : null;
    }, { root: doc.body || doc.documentElement, timeout, label: `#${dropdownId} seçenekleri (${minCount}+)` });

    const waitForButtonClickable = (doc, buttonId, timeout = TIMEOUTS.normal) => waitFor(() => {
        const button = doc.getElementById(buttonId);
        if (!button || isButtonDisabled(button) || !isElementVisible(button)) return null;
        return button;
    }, { root: doc.body || doc.documentElement, timeout, label: `#${buttonId} butonu (tıklanabilir)` });

    const clickElement = (element) => {
        if (!element) return false;
        fire(element, 'mouseover');
        fire(element, 'mousedown');
        fire(element, 'mouseup');
        try {
            if (typeof element.click === 'function') element.click();
            else fire(element, 'click');
        } catch (error) {
            fire(element, 'click');
        }
        return true;
    };

    const clickButtonWithId = (doc, buttonId) => {
        const button = doc.getElementById(buttonId);
        if (!button) {
            log(`#${buttonId} butonu bulunamadı`);
            return false;
        }
        if (isButtonDisabled(button)) {
            log(`#${buttonId} butonu devre dışı, tıklanmadı`);
            return false;
        }
        if (!isElementVisible(button)) {
            log(`#${buttonId} butonu görünür değil, tıklanmadı`);
            return false;
        }
        clickElement(button);
        log(`#${buttonId} butonu tıklandı`);
        return true;
    };

    /* =====================================================================
     * 3. Iframe yardımcıları
     * =================================================================== */

    const isIframeVisible = (iframe) => {
        try {
            if (!iframe || !iframe.getBoundingClientRect) return false;
            const rect = iframe.getBoundingClientRect();
            const windowHeight = (window.innerHeight || document.documentElement.clientHeight);
            const windowWidth = (window.innerWidth || document.documentElement.clientWidth);
            const vertInView = (rect.top <= windowHeight) && ((rect.top + rect.height) >= 0);
            const horInView = (rect.left <= windowWidth) && ((rect.left + rect.width) >= 0);
            const style = window.getComputedStyle(iframe);
            return vertInView && horInView &&
                style.visibility !== 'hidden' &&
                style.display !== 'none' &&
                rect.width > 0 && rect.height > 0;
        } catch (error) {
            return false;
        }
    };

    const findTargetIframe = (targetUrl) => {
        const iframes = document.getElementsByTagName('iframe');
        for (const iframe of iframes) {
            try {
                const contentDoc = iframe.contentDocument;
                if (contentDoc && contentDoc.location &&
                    String(contentDoc.location.href).indexOf(targetUrl) !== -1 &&
                    isIframeVisible(iframe)) {
                    return contentDoc;
                }
            } catch (error) {
                log('iframe erişim hatası: ' + error);
            }
        }
        return null;
    };

    const findElementInIframes = (doc, elementId) => {
        if (!doc) return null;
        const element = doc.getElementById(elementId);
        if (element) return { document: doc, element };

        const iframes = doc.getElementsByTagName('iframe');
        for (let i = 0; i < iframes.length; i++) {
            try {
                const result = findElementInIframes(iframes[i].contentDocument, elementId);
                if (result) return result;
            } catch (error) {
                log('iframe erişim hatası: ' + error);
            }
        }
        return null;
    };

    const findB9ButtonInIframes = (doc) => {
        if (!doc) return null;
        const button = doc.getElementById('B_9');
        if (button) return { document: doc, button };

        const iframes = doc.getElementsByTagName('iframe');
        for (let i = 0; i < iframes.length; i++) {
            try {
                const result = findB9ButtonInIframes(iframes[i].contentDocument);
                if (result) return result;
            } catch (error) {
                log('iframe erişim hatası: ' + error);
            }
        }
        return null;
    };

    const waitForIframe = (urlPart, timeout = TIMEOUTS.long) => waitFor(
        () => findTargetIframe(urlPart),
        {
            root: document.documentElement,
            interval: 300,
            timeout,
            label: `'${urlPart}' içeren görünür iframe`
        }
    );

    /**
     * Iframe'in içeriği yüklenip DOM'u durulana kadar bekler.
     * Eski uygulama alanları HTML ile hemen basıyor, handler'ları sonradan bağlıyor;
     * sadece elementin varlığı yeterli değil.
     */
    const waitForIframeReady = async (urlPart, timeout = TIMEOUTS.long) => {
        const doc = await waitFor(() => {
            const current = findTargetIframe(urlPart);
            if (!current || !current.body) return null;
            return (current.readyState === 'interactive' || current.readyState === 'complete') ? current : null;
        }, {
            root: document.documentElement,
            interval: 200,
            timeout,
            label: `'${urlPart}' iframe'i (içerik hazır)`
        });

        await waitForDomSettled(doc, { quietMs: 300, timeout: 8000 });
        return doc;
    };

    /* =====================================================================
     * 4. Dropdown ve alan yardımcıları
     * =================================================================== */

    const TURKISH_CHAR_MAP = {
        'İ': 'I', 'I': 'I', 'ı': 'I',
        'Ş': 'S', 'Ğ': 'G', 'Ü': 'U', 'Ö': 'O', 'Ç': 'C'
    };

    const normalizeTurkish = (text) => {
        if (!text) return '';
        return String(text)
            .toUpperCase()
            .replace(/[İIıŞĞÜÖÇ]/g, (char) => TURKISH_CHAR_MAP[char] || char)
            .replace(/\s+/g, ' ')
            .trim();
    };

    const logSelectOptions = (doc, dropdownId) => {
        const select = doc.getElementById(dropdownId);
        if (!select || !select.options) {
            log(`#${dropdownId} seçenekleri okunamadı`);
            return;
        }
        const items = [];
        for (let i = 0; i < select.options.length; i++) {
            items.push(`[${i}] ${select.options[i].value}=${select.options[i].text}`);
        }
        log(`#${dropdownId} seçenekleri (${select.options.length}): ${items.join(' | ')}`);
    };

    const selectDropdown = async (doc, dropdownId, valueOrIndex, {
        byValue = false,
        minOptions = 1,
        timeout = TIMEOUTS.normal,
        settle = true,
        persistMs = 0,
        retries = 2
    } = {}) => {
        const dropdown = await waitForOptions(doc, dropdownId, minOptions, { timeout });

        let index = valueOrIndex;
        if (byValue) {
            const wanted = String(valueOrIndex);
            index = await waitFor(() => {
                const select = doc.getElementById(dropdownId);
                if (!select || !select.options) return null;
                const found = Array.prototype.findIndex.call(select.options, option => String(option.value) === wanted);
                return found >= 0 ? found : null;
            }, {
                root: doc.body || doc.documentElement,
                timeout,
                label: `#${dropdownId} içindeki '${wanted}' seçeneği`
            });
        } else if (index < 0 || index >= dropdown.options.length) {
            throw new Error(`#${dropdownId} için geçersiz seçenek sırası: ${index} (${dropdown.options.length} seçenek var)`);
        }

        for (let attempt = 0; attempt <= retries; attempt++) {
            // Uygulama select elementini yeniden oluşturmuş olabilir; güncel referansı kullan.
            const select = doc.getElementById(dropdownId) || dropdown;
            select.selectedIndex = index;
            if (select.selectedIndex !== index) {
                throw new Error(`#${dropdownId} alanında ${index}. seçenek seçilemedi`);
            }

            const selectedText = select.options[index] ? select.options[index].text : String(index);
            fire(select, 'change');
            fire(select, 'input');
            if (attempt > 0) fire(select, 'blur');
            if (settle) await waitForDomSettled(doc);

            if (persistMs <= 0 || await waitForSelectionToPersist(doc, dropdownId, index, persistMs)) {
                log(`#${dropdownId} alanında '${selectedText}' seçildi`);
                return select.options[index] || null;
            }
            log(`#${dropdownId} seçimi kalıcı olmadı (deneme ${attempt + 1}/${retries + 1}), tekrar deneniyor...`);
        }
        throw new Error(`#${dropdownId} seçimi uygulama tarafından korunmadı`);
    };

    // Seçim uygulama tarafından sıfırlanıyor mu? Iframe yenilenmiş olabileceği için her turda güncel dokümanı al.
    const ensureDropdownSelection = async (urlPart, startDoc, dropdownId, index, { attempts = 3 } = {}) => {
        let doc = startDoc;
        for (let attempt = 0; attempt < attempts; attempt++) {
            doc = findTargetIframe(urlPart) || doc;
            await waitForOptions(doc, dropdownId, 2);
            logSelectOptions(doc, dropdownId);

            try {
                await selectDropdown(doc, dropdownId, index, { persistMs: 1000 });
            } catch (error) {
                log(`#${dropdownId} seçimi tutmadı: ${error.message || error}`);
            }

            const currentDoc = findTargetIframe(urlPart) || doc;
            const select = currentDoc.getElementById(dropdownId);
            if (currentDoc === doc && select && select.selectedIndex === index) return currentDoc;
            doc = currentDoc;
        }
        throw new Error(`#${dropdownId} seçimi uygulamada kalıcı olmadı; lütfen elle seçin`);
    };

    const selectLabByText = async (doc, dropdownId, searchText, { timeout = TIMEOUTS.normal } = {}) => {
        const normalizedSearch = normalizeTurkish(searchText);
        let match = null;

        try {
            match = await waitFor(() => {
                const dropdown = doc.getElementById(dropdownId);
                if (!dropdown || !dropdown.options || dropdown.options.length === 0) return null;

                let exactIndex = -1;
                let prefixIndex = -1;
                for (let i = 0; i < dropdown.options.length; i++) {
                    const optionText = normalizeTurkish(dropdown.options[i].text);
                    if (optionText === normalizedSearch) {
                        exactIndex = i;
                        break;
                    }
                    if (prefixIndex === -1 && optionText.indexOf(normalizedSearch) === 0) {
                        prefixIndex = i;
                    }
                }
                const index = exactIndex >= 0 ? exactIndex : prefixIndex;
                return index >= 0 ? { dropdown, index } : null;
            }, {
                root: doc.body || doc.documentElement,
                timeout,
                label: `#${dropdownId} içinde '${searchText}' laboratuvarı`
            });
        } catch (error) {
            const dropdown = doc.getElementById(dropdownId);
            if (dropdown && dropdown.options) {
                log('Mevcut laboratuvar seçenekleri:');
                for (let i = 0; i < dropdown.options.length; i++) log(`  [${i}] ${dropdown.options[i].text}`);
            }
            throw error;
        }

        const labSelect = doc.getElementById(dropdownId) || match.dropdown;
        const selectedText = labSelect.options[match.index] ? labSelect.options[match.index].text : String(match.index);
        labSelect.selectedIndex = match.index;
        fire(labSelect, 'change');
        fire(labSelect, 'input');
        await waitForDomSettled(doc);
        log(`Laboratuvar '${selectedText}' seçildi (index: ${match.index})`);
        return selectedText;
    };

    const copyFieldValue = async (doc, sourceFieldId, targetFieldId, options = {}) => {
        // Kaynak alan ajax ile geç dolabilir; boşken kopyalamak hedefi boşaltır.
        const sourceField = await waitFor(() => {
            const element = doc.getElementById(sourceFieldId);
            return element && String(element.value).trim() !== '' ? element : null;
        }, {
            root: doc.body || doc.documentElement,
            timeout: options.timeout || TIMEOUTS.normal,
            label: `#${sourceFieldId} kaynak alanı (dolu)`
        });

        const sourceValue = String(sourceField.value);
        await fillField(doc, targetFieldId, sourceValue, { persistMs: 800, ...options });

        const target = doc.getElementById(targetFieldId);
        if (!target || String(target.value).trim() !== sourceValue.trim()) {
            throw new Error(`#${targetFieldId} alanına değer kopyalanamadı (kaynak: '${sourceValue}', hedef: '${target ? target.value : 'yok'}')`);
        }
        log(`#${sourceFieldId} → #${targetFieldId} kopyalandı: ${sourceValue}`);
        return target;
    };

    const openArea = async (doc, timeout = TIMEOUTS.short) => {
        try {
            const areaDiv = await waitForElement(doc, 'AREADIV105', { timeout });
            if (areaDiv && areaDiv.style.display === 'none') areaDiv.style.display = 'block';
            return areaDiv;
        } catch (error) {
            log('AREADIV105 bulunamadı, alan zaten açık olabilir.');
            return null;
        }
    };

    /* =====================================================================
     * 5. Modal
     * =================================================================== */

    function showCustomPrompt(message, defaultValue = '') {
        return new Promise((resolve) => {
            const modalOverlay = document.createElement('div');
            modalOverlay.id = 'customModalOverlay';
            modalOverlay.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background-color: rgba(0, 0, 0, 0.5);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 99999;
            `;

            const modalBox = document.createElement('div');
            modalBox.id = 'customModalBox';
            modalBox.style.cssText = `
                background-color: white;
                padding: 20px;
                border-radius: 8px;
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
                text-align: center;
                max-width: 400px;
                width: 90%;
            `;

            const messageParagraph = document.createElement('p');
            messageParagraph.innerText = message;
            messageParagraph.style.marginBottom = '15px';

            const inputField = document.createElement('input');
            inputField.type = 'text';
            inputField.value = defaultValue;
            inputField.style.cssText = `
                width: calc(100% - 20px);
                padding: 8px 10px;
                margin-bottom: 15px;
                border: 1px solid #ccc;
                border-radius: 4px;
            `;

            const okButton = document.createElement('button');
            okButton.innerText = 'Tamam';
            okButton.style.cssText = `
                padding: 8px 15px;
                margin-right: 10px;
                background-color: #4CAF50;
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
            `;

            const cancelButton = document.createElement('button');
            cancelButton.innerText = 'İptal';
            cancelButton.style.cssText = `
                padding: 8px 15px;
                background-color: #f44336;
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
            `;

            modalBox.appendChild(messageParagraph);
            modalBox.appendChild(inputField);
            modalBox.appendChild(okButton);
            modalBox.appendChild(cancelButton);
            modalOverlay.appendChild(modalBox);
            document.body.appendChild(modalOverlay);

            inputField.focus();

            okButton.onclick = () => {
                document.body.removeChild(modalOverlay);
                resolve(inputField.value);
            };

            cancelButton.onclick = () => {
                document.body.removeChild(modalOverlay);
                resolve(null);
            };

            inputField.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') okButton.click();
                else if (e.key === 'Escape') cancelButton.click();
            });
        });
    }

    /* =====================================================================
     * 6. İthalat işlemleri
     * =================================================================== */

    const proceedWithIthalatIframe = async (targetIframeDoc) => {
        log('İthalat iframe\'i bulundu. İşlemler başlıyor...');

        await waitForButtonClickable(targetIframeDoc, 'B_29');
        clickButtonWithId(targetIframeDoc, 'B_29');

        const obsIframeDoc = await waitForIframeReady('ggbs.ithalat.ithalatOBSorgulama.html');
        log('OBS sorgulama iframe\'i hazır');

        const waitForInput = () => waitFor(() => {
            const field = obsIframeDoc.getElementById('F_32');
            return field && !field.disabled ? field : null;
        }, { root: obsIframeDoc.body || obsIframeDoc.documentElement, label: '#F_32 alanı (etkin)' });

        const inputField = await waitForInput();
        // Alan görünse de sayfanın kendi başlatması bitmemiş olabilir; bir tur daha bekle.
        await waitForDomSettled(obsIframeDoc, { quietMs: 300, timeout: 8000 });
        await waitForInput();
        log('F_32 input alanı hazır');

        inputField.focus();
        const onbildirimRegex = /^\d{2}-\d{6,8}-\d{1,4}$/;
        const userInput = await showCustomPrompt('Lütfen Önbildirim numarasını giriniz (örn. 20-110236-300). Panodan yapıştırmak için Ctrl+V kullanın:');

        if (!userInput) {
            log('Kullanıcı metin girmedi veya iptal etti.');
            throw cancelError('Metin girilmedi');
        }
        if (!onbildirimRegex.test(userInput.trim())) {
            log('Girilen metin önbildirim formatında değil: ' + userInput);
            throw new Error('Önbildirim numarası formatı hatalı (örn. 20-110236-300)');
        }

        // persistMs: hızlı yazıp gönderilirse sayfanın sonradan değeri sıfırlaması engellenir.
        await fillField(obsIframeDoc, 'F_32', userInput.trim(), { persistMs: 1500 });
        log('F_32 input alanına metin girildi: ' + userInput.trim());

        // Sorgu öncesi son kontrol: geç gelen init değeri temizlediyse tekrar doldur.
        const fieldBeforeQuery = obsIframeDoc.getElementById('F_32');
        if (!fieldBeforeQuery || String(fieldBeforeQuery.value).trim() === '') {
            log('F_32 sorgu öncesi boşalmış, tekrar dolduruluyor...');
            await fillField(obsIframeDoc, 'F_32', userInput.trim(), { persistMs: 800 });
        }

        await waitForButtonClickable(obsIframeDoc, 'B_21');
        clickButtonWithId(obsIframeDoc, 'B_21');
        log('B_21 butonu tıklandı');

        await waitForButtonClickable(obsIframeDoc, 'B_197');
        clickButtonWithId(obsIframeDoc, 'B_197');
        log('B_197 butonu tıklandı');
    };

    const findAndClickIthalat = async () => {
        try {
            const existingIframe = findTargetIframe('ggbs.ithalat.ithalat.html');
            if (existingIframe) {
                log('İthalat iframe\'i zaten açık, menü adımları atlanıyor');
                await proceedWithIthalatIframe(existingIframe);
                return;
            }

            log('İthalat iframe\'i kapalı, menü adımları çalıştırılacak');

            const topMenuResult = await waitFor(() => findElementInIframes(document, 'CASAMENU2TOPTEXT_57'), {
                root: document.documentElement,
                label: 'üst menü (CASAMENU2TOPTEXT_57)'
            });
            const topMenuLink = topMenuResult.element.querySelector('a');
            if (!topMenuLink) throw new Error('Üst menü içindeki <a> etiketi bulunamadı');

            fire(topMenuLink, 'mouseover');
            await waitForDomSettled(document, { quietMs: 100, timeout: 1000 });
            topMenuLink.click();
            log('Üst menü (İthalat) tıklandı');

            const subMenuResult = await waitFor(() => {
                const result = findElementInIframes(document, 'MENULNK_L1_C58');
                return result && result.element.offsetParent !== null ? result : null;
            }, {
                root: document.documentElement,
                label: 'alt menü (MENULNK_L1_C58, görünür)'
            });

            subMenuResult.element.click();
            log('İthalat menü öğesi (MENULNK_L1_C58) tıklandı');

            const targetIframeDoc = await waitForIframe('ggbs.ithalat.ithalat.html');
            await proceedWithIthalatIframe(targetIframeDoc);
        } catch (error) {
            if (isCancelled(error)) {
                log('İthalat açma işlemi kullanıcı tarafından iptal edildi.');
                return;
            }
            log('findAndClickIthalat hatası: ' + (error.message || error));
            notify(`İthalat açılamadı: ${error.message || error}`, 'error');
        }
    };

    // Ek2 formu: CDYN_125 seçimi dışında iki buton aynı işi yapar.
    const ithalatFormDoldur = async (cdyn125Index) => {
        try {
            const doc = findTargetIframe('ggbs.ithalat.ithalat.html');
            if (!doc) throw new Error('İthalat iframe\'i bulunamadı veya görünür değil');

            const date = requireCurrentDate();
            await selectDropdown(doc, 'CDYN_115', 3);
            await selectDropdown(doc, 'CDYN_125', cdyn125Index);
            await fillField(doc, 'F_75', date);
            await fillField(doc, 'F_58', `${date} 09:00`);

            await waitForButtonClickable(doc, 'B_35');
            clickButtonWithId(doc, 'B_35');
        } catch (error) {
            log('İthalat formu doldurulamadı: ' + (error.message || error));
            notify(`İthalat formu: ${error.message || error}`, 'error');
        }
    };

    const button1Action = () => ithalatFormDoldur(1);
    const button2Action = () => ithalatFormDoldur(3);

    const onyButtonAction = async () => {
        try {
            const result = await waitFor(() => findB9ButtonInIframes(document), {
                root: document.documentElement,
                timeout: TIMEOUTS.normal,
                label: 'B_9 butonu'
            });

            await waitForButtonClickable(result.document, 'B_9');

            if (!clickButtonWithId(result.document, 'B_9')) {
                throw new Error('B_9 butonu tıklanamadı (devre dışı veya görünmez)');
            }
        } catch (error) {
            log('Ony butonu hatası: ' + (error.message || error));
            notify(`Ony: ${error.message || error}`, 'error');
        }
    };

    const ekleButtonAction = () => clickButtonInIframe('ggbs.ithalat.ithalat.html', 'B_309', 'İthalat ekle');

    /* =====================================================================
     * 7. Onay işlemleri
     * =================================================================== */

    const button3Action = async () => {
        try {
            const doc = findTargetIframe('ggbs.ithalat.ithalatOnay.html');
            if (!doc) throw new Error('Onay iframe\'i bulunamadı veya görünür değil');

            await openArea(doc);
            await selectDropdown(doc, 'CDYN_92', 1);
            // F_57 ajax ile geç gelebilir; copyFieldValue dolu olana kadar bekler.
            await copyFieldValue(doc, 'F_57', 'F_81');

            await waitForButtonClickable(doc, 'B_26');
            clickButtonWithId(doc, 'B_26');

            // Butona basıldıktan sonra sayfa gerçekten ilerledi mi?
            const activity = await waitForDomActivity(doc, 4000);
            const currentDoc = findTargetIframe('ggbs.ithalat.ithalatOnay.html');
            const navigated = currentDoc && currentDoc !== doc;
            if (activity || navigated) {
                log(`B_26 sonrası sayfa ilerledi${navigated ? ' (yeniden yüklendi)' : ''}`);
            } else {
                notify('B_26 tıklandı ama sayfada bir değişiklik algılanmadı; akışı elle kontrol edin.', 'warning');
            }
        } catch (error) {
            log('button3Action hatası: ' + (error.message || error));
            notify(`Onay işlemi: ${error.message || error}`, 'error');
        }
    };

    const button4Action = async () => {
        try {
            const url = 'ggbs.ithalat.ithalatOnay.html';
            let doc = findTargetIframe(url);
            if (!doc) throw new Error('Onay iframe\'i bulunamadı veya görünür değil');

            const date = requireCurrentDate();
            await openArea(doc);

            await waitForButtonClickable(doc, 'RADIO122');
            clickButtonWithId(doc, 'RADIO122');

            // RADIO122 postback yapabilir; seçim güncel doküman üzerinde doğrulanır.
            doc = await ensureDropdownSelection(url, doc, 'CDYN_126', 1);
            await fillField(doc, 'F_129', date);

            doc = findTargetIframe(url) || doc;
            await waitForButtonClickable(doc, 'RADIO147');
            clickButtonWithId(doc, 'RADIO147');

            doc = findTargetIframe(url) || doc;
            await waitForButtonClickable(doc, 'RADIO174');
            clickButtonWithId(doc, 'RADIO174');

            doc = findTargetIframe(url) || doc;
            await waitForDomSettled(doc);
            await fillField(doc, 'F_150', date);
        } catch (error) {
            log('button4Action hatası: ' + (error.message || error));
            notify(`Analiz işlemi: ${error.message || error}`, 'error');
        }
    };

    const buttondokumanonayla = async () => {
        try {
            const url = 'ggbs.ithalat.ithalatOnay.html';
            let doc = findTargetIframe(url);
            if (!doc) throw new Error('Onay iframe\'i bulunamadı veya görünür değil');

            const date = requireCurrentDate();
            await openArea(doc);

            await waitForButtonClickable(doc, 'RADIO122');
            clickButtonWithId(doc, 'RADIO122');

            doc = await ensureDropdownSelection(url, doc, 'CDYN_126', 2);
            await fillField(doc, 'F_129', date);

            doc = findTargetIframe(url) || doc;
            await waitForElement(doc, 'B_32');

            if (!confirm('ID numarası verilecek; emin misiniz?')) {
                log('İşlem kullanıcı tarafından iptal edildi.');
                return;
            }
            // Onay sırasında iframe yenilenmiş olabilir; tıklamayı güncel dokümanda yap.
            clickButtonWithId(findTargetIframe(url) || doc, 'B_32');
        } catch (error) {
            log('buttondokumanonayla hatası: ' + (error.message || error));
            notify(`Doküman onaylanamadı: ${error.message || error}`, 'error');
        }
    };

    const denAcButtonAction = () => clickButtonInIframe('ggbs.ithalat.ithalatOnay.html', 'B_189', 'Denetim sayfası aç');

    /* =====================================================================
     * 8. Denetim işlemleri
     * =================================================================== */

    const button5Action = async () => {
        try {
            const doc = findTargetIframe('ggbs.denetim.denetleme.html');
            if (!doc) throw new Error('Denetim iframe\'i bulunamadı veya görünür değil');

            const inputValue = await showCustomPrompt('Lütfen Önbildirim Numarasını Girin:');
            if (inputValue === null) return;
            if (inputValue.trim() === '') {
                notify('Geçerli bir değer girilmedi. İşlem iptal edildi.', 'warning');
                return;
            }

            const date = requireCurrentDate();
            const startDate = `${date} 09:00`;
            const endDate = `${date} 18:00`;

            await selectDropdown(doc, 'CDYN_274', 2);
            await fillField(doc, 'F_57', '');
            await fillField(doc, 'F_57', inputValue);
            await fillField(doc, 'F_253', startDate);
            await fillField(doc, 'F_256', endDate);

            await waitForButtonClickable(doc, 'B_335');
            clickButtonWithId(doc, 'B_335');
        } catch (error) {
            log('button5Action hatası: ' + (error.message || error));
            notify(`Denetim işlemi: ${error.message || error}`, 'error');
        }
    };

    const denetimekleButtonAction = () => clickButtonInIframe('ggbs.denetim.denetleme.html', 'B_23', 'Denetim ekle');

    const numuneeklebuttonaction = async () => {
        try {
            const doc = findTargetIframe('ggbs.denetim.denetleme.html');
            if (!doc) throw new Error('Denetim iframe\'i bulunamadı veya görünür değil');

            const numunelerTab = doc.getElementById('TPTD3308');
            if (numunelerTab) {
                clickElement(numunelerTab);

                // C ve C_308 eski uygulamada iframe penceresinde tanımlı olabilir.
                const win = doc.defaultView || window;
                const C = win.C || window.C;
                const C308 = typeof win.C_308 !== 'undefined' ? win.C_308 : window.C_308;
                if (C && typeof C.showPageTABAREA === 'function' && typeof C308 !== 'undefined') {
                    C.showPageTABAREA(C308, 2);
                }
            }

            await waitForButtonClickable(doc, 'B_380');
            clickButtonWithId(doc, 'B_380');
        } catch (error) {
            log('numuneeklebuttonaction hatası: ' + (error.message || error));
            notify(`Numune ekle: ${error.message || error}`, 'error');
        }
    };

    /* =====================================================================
     * 9. Numune işlemleri
     * =================================================================== */

    const numuneGenelBilgiler = async (doc) => {
        if (!doc) throw new Error('Numune iframe\'i bulunamadı');

        const combinedInput = await showCustomPrompt('Lütfen mühür numarasını, firma adının ilk üç harfini ve numunenin alındığı bölümü aralarında virgül olacak şekilde girin (örn. 33-25-00001, ABC, A Antrepo):');
        if (combinedInput === null) throw cancelError();

        const [muhurNo, firmaIlkUcHarf, numuneBolum] = combinedInput.split(',').map(item => item.trim());
        if (!muhurNo || !firmaIlkUcHarf || !numuneBolum) {
            notify('Mühür numarası, firma adı ve bölüm virgülle ayrılmış şekilde girilmeli.', 'warning');
            throw cancelError('Geçersiz girdi');
        }

        await fillField(doc, 'F_58', muhurNo);
        // Yıl artık gömülü değil; kenar çubuğundaki tarihten türetilir.
        await fillField(doc, 'F_55', `33-${getCurrentYear()}-iee-${firmaIlkUcHarf}-${muhurNo.slice(-6)}`);
        await fillField(doc, 'F_161', numuneBolum);

        try {
            await waitForOptions(doc, 'CDYN_117', 2);
            await selectDropdown(doc, 'CDYN_117', 1);
        } catch (error) {
            const dropdown = doc.getElementById('CDYN_117');
            if (dropdown && dropdown.options.length > 0) {
                log('CDYN_117 seçenekleri yüklenemedi, mevcut seçim korunuyor.');
            } else {
                throw error;
            }
        }
    };

    const triggerAdditionalButton = async (doc, searchText) => {
        if (!searchText || !doc) {
            log('Laboratuvar araması için metin veya doküman yok');
            return;
        }
        try {
            await selectLabByText(doc, 'CDYN_150', searchText);
            log(`Laboratuvar '${searchText}' başarıyla seçildi`);
        } catch (error) {
            log(`Laboratuvar seçiminde hata: ${error.message || error}`);
            notify(`Laboratuvar '${searchText}' bulunamadı. Geçerli bir metin girin.`, 'warning');
        }
    };

    const numuneAction = async ({ cdyn135, cdyn137, cdyn144 }) => {
        try {
            const doc = findTargetIframe('ggbs.numune.numune.html');
            if (!doc) throw new Error('Numune iframe\'i bulunamadı veya görünür değil');

            const date = requireCurrentDate();
            await numuneGenelBilgiler(doc);

            await selectDropdown(doc, 'CDYN_135', cdyn135, { byValue: true });
            await selectDropdown(doc, 'CDYN_137', cdyn137, { byValue: true });
            await selectDropdown(doc, 'CDYN_144', cdyn144, { byValue: true });

            await fillField(doc, 'F_172', `${date} 09:00`, { required: false });
            await fillField(doc, 'F_133', '', { required: false });
            await fillField(doc, 'F_140', '', { required: false });

            const additionalButtonLabel = await showCustomPrompt('Lütfen laboratuvar adını veya başlangıç harflerini girin (örn. ANKARA, İSTANBUL, İNTERNEK):');
            if (additionalButtonLabel && additionalButtonLabel.trim()) {
                await triggerAdditionalButton(doc, additionalButtonLabel.trim());
            }
        } catch (error) {
            if (isCancelled(error)) {
                log('Numune işlemi kullanıcı tarafından iptal edildi.');
                return;
            }
            log('Numune işlemi hatası: ' + (error.message || error));
            notify(`Numune işlemi: ${error.message || error}`, 'error');
        }
    };

    const numuneKgAction = () => numuneAction({ cdyn135: '1', cdyn137: '3', cdyn144: '3' });
    const numuneAdetAction = () => numuneAction({ cdyn135: '25', cdyn137: '49', cdyn144: '49' });
    const numuneLitreAction = () => numuneAction({ cdyn135: '2', cdyn137: '13', cdyn144: '13' });

    const numuneLabGonderAction = async () => {
        try {
            const doc = findTargetIframe('ggbs.numune.numune.html');
            if (!doc) {
                notify('Numune sayfası bulunamadı!', 'error');
                return;
            }

            const date = requireCurrentDate();

            const radio245 = doc.getElementById('RADIO245');
            if (radio245) {
                clickElement(radio245);
                log('RADIO245 tıklandı');
                // Radio sonrası form yeniden çizilebilir; alanı erken doldurma.
                await waitForDomSettled(doc, { quietMs: 250, timeout: 5000 });
            } else {
                log('RADIO245 bulunamadı');
            }

            await fillField(doc, 'F_261', date, { persistMs: 1500 });

            // Eski davranış: tarih alanından sonra odak başka alana geçsin.
            const field264 = doc.getElementById('F_264');
            if (field264) field264.focus();

            const evrakSayisi = await showCustomPrompt('Evrak sayısını giriniz:');
            let evrakValue = '';
            if (evrakSayisi !== null && evrakSayisi.trim() !== '') {
                evrakValue = evrakSayisi.trim();
                await fillField(doc, 'F_264', evrakValue, { persistMs: 800 });
                log('F_264 alanına evrak sayısı yazıldı: ' + evrakValue);
            } else {
                log('Evrak sayısı girilmedi');
            }

            const dropdown150 = doc.getElementById('CDYN_150');
            let labValue = 'Bilinmeyen Laboratuvar';
            if (dropdown150 && dropdown150.selectedIndex >= 0 && dropdown150.options[dropdown150.selectedIndex]) {
                labValue = dropdown150.options[dropdown150.selectedIndex].text;
            }

            if (!confirm(`Numunenin ${labValue}'ye gönderilecek, laboratuvarı kontrol ettiğinizden emin misiniz?`)) {
                log('Kullanıcı B_273 tıklamasını iptal etti');
                return;
            }

            // Onay süresince sayfa alanları sıfırlamış olabilir; gönderme öncesi doğrula.
            await ensureFieldValue(doc, 'F_261', date);
            if (evrakValue) await ensureFieldValue(doc, 'F_264', evrakValue);
            logFieldDiagnostics(doc, ['F_261', 'F_264']);

            await waitForButtonClickable(doc, 'B_273');
            const button273 = doc.getElementById('B_273');
            clickElement(button273);
            log('B_273 butonu tıklandı');

            // Eski betikteki davranış korunuyor: üst elemente de tıklama.
            const parentElement = button273.parentElement;
            if (parentElement) {
                parentElement.click();
                log('B_273 üst elementine manuel tıklama simüle edildi');
            }
        } catch (error) {
            log('numuneLabGonderAction hatası: ' + (error.message || error));
            notify(`Numune gönderilemedi: ${error.message || error}`, 'error');
        }
    };

    /* =====================================================================
     * 10. Ortak buton tıklama
     * =================================================================== */

    async function clickButtonInIframe(urlPart, buttonId, label) {
        try {
            const doc = findTargetIframe(urlPart);
            if (!doc) throw new Error(`${label} iframe'i bulunamadı veya görünür değil`);
            await waitForButtonClickable(doc, buttonId);
            clickButtonWithId(doc, buttonId);
        } catch (error) {
            log(`${label} hatası: ` + (error.message || error));
            notify(`${label}: ${error.message || error}`, 'error');
        }
    }

    /* =====================================================================
     * 11. Kenar çubuğu
     * =================================================================== */

    /**
     * Yan yana iki satır buton: ana butonlar solda aynı genişlikte alt alta,
     * ek butonlar sağda iki satırı dikeyde ortalayan yatay sıra.
     */
    const renderPairedActions = (parentElement, mainButtons, extraButtons) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'paired-actions';

        const mainColumn = document.createElement('div');
        mainColumn.className = 'paired-main';
        mainButtons.forEach(buttonInfo => {
            const button = document.createElement('button');
            button.className = 'normal-button';
            button.innerText = buttonInfo.text;
            button.addEventListener('click', buttonInfo.action);
            mainColumn.appendChild(button);
        });

        const extrasColumn = document.createElement('div');
        extrasColumn.className = 'paired-extras';
        extraButtons.forEach(buttonInfo => {
            const button = document.createElement('button');
            button.innerText = buttonInfo.text;
            button.addEventListener('click', buttonInfo.action);
            if (buttonInfo.class) button.classList.add(buttonInfo.class);
            extrasColumn.appendChild(button);
        });

        wrapper.appendChild(mainColumn);
        if (extraButtons.length) wrapper.appendChild(extrasColumn);
        parentElement.appendChild(wrapper);
    };

    const addFloatingSidebar = () => {
        if (document.getElementById('floatingSidebar')) return;

        const sidebar = document.createElement('div');
        sidebar.id = 'floatingSidebar';

        const dateContainer = document.createElement('div');
        dateContainer.style.marginBottom = '5px';
        const dateInput = document.createElement('input');
        dateInput.type = 'text';
        dateInput.id = 'sidebarDate';
        dateInput.value = currentDate;
        dateInput.title = 'İşlemlerde kullanılacak tarih (gg.aa.yyyy)';
        dateInput.style.width = '100%';
        dateInput.style.padding = '2px';
        dateInput.style.fontSize = '12px';
        dateInput.style.borderRadius = '3px';
        dateInput.style.border = '1px solid #ccc';

        dateInput.addEventListener('input', (e) => {
            currentDate = e.target.value;
            log('Tarih güncellendi: ' + currentDate);
        });

        dateContainer.appendChild(dateInput);
        sidebar.appendChild(dateContainer);

        const toggleButton = document.createElement('button');
        toggleButton.id = 'toggleSidebar';
        toggleButton.textContent = '☰';
        toggleButton.title = 'Kenar çubuğunu göster/gizle';
        toggleButton.onclick = function () {
            const sidebarElement = document.getElementById('floatingSidebar');
            sidebarElement.style.display = sidebarElement.style.display === 'none' ? 'block' : 'none';
        };

        const groupedIframeActions = [
            {
                groupName: 'İthalat İşlemleri',
                // Ek2 satırlarının sağında, iki satırı ortalayan yatay Ony/Ekle sırası.
                sharedExtras: [
                    { text: 'Ony', action: onyButtonAction },
                    { text: 'Ekle', action: ekleButtonAction }
                ],
                buttons: [
                    { text: 'İthalat Aç', action: findAndClickIthalat },
                    { text: 'Ek2 ve Gıda San.', action: button1Action, paired: true },
                    { text: 'Ek2 ve Piy. Arz.', action: button2Action, paired: true }
                ]
            },
            {
                groupName: 'Onay İşlemleri',
                buttons: [
                    {
                        text: 'Miktar ve Gümrük seç',
                        action: button3Action,
                        additionalButtons: [
                            { text: 'Onayla', action: buttondokumanonayla, class: 'onayla-button' }
                        ]
                    },
                    {
                        text: 'Analize',
                        action: button4Action,
                        additionalButton: { text: 'Den.Say.Aç', action: denAcButtonAction }
                    }
                ]
            },
            {
                groupName: 'Denetim İşlemleri',
                buttons: [
                    {
                        text: 'Dntm. İşlemleri',
                        action: button5Action,
                        additionalButtons: [
                            { text: 'DenEkle', action: denetimekleButtonAction }
                        ]
                    },
                    { text: 'Numune Ekle', action: numuneeklebuttonaction }
                ]
            },
            {
                groupName: 'Numune İşlemleri',
                buttons: [
                    { text: 'Numune-KG', action: numuneKgAction },
                    { text: 'Numune-Adet', action: numuneAdetAction },
                    { text: 'Numune-Litre', action: numuneLitreAction },
                    { text: 'Numune Lab Gönder', action: numuneLabGonderAction }
                ]
            }
        ];

        groupedIframeActions.forEach(group => {
            const groupDiv = document.createElement('div');
            groupDiv.className = 'group-div';
            groupDiv.style.marginBottom = '1px';
            groupDiv.style.border = '1px solid #ccc';
            groupDiv.style.padding = '2px';
            groupDiv.style.borderRadius = '5px';
            groupDiv.style.backgroundColor = 'rgba(233, 233, 233, 0.7)';

            const groupTitle = document.createElement('h3');
            groupTitle.innerText = group.groupName;
            groupDiv.appendChild(groupTitle);

            // paired: true olan butonlar tek bir yan yana blokta toplanır.
            let pairedRendered = false;

            group.buttons.forEach(buttonInfo => {
                if (buttonInfo.paired) {
                    if (pairedRendered) return;
                    pairedRendered = true;
                    renderPairedActions(
                        groupDiv,
                        group.buttons.filter(info => info.paired),
                        group.sharedExtras || []
                    );
                    return;
                }

                const buttonContainer = document.createElement('div');
                buttonContainer.className = 'button-container';
                buttonContainer.style.display = 'flex';
                buttonContainer.style.marginBottom = '1px';

                const button = document.createElement('button');
                button.className = 'normal-button';
                button.innerText = buttonInfo.text;
                button.addEventListener('click', buttonInfo.action);
                button.style.flex = '1';
                buttonContainer.appendChild(button);

                if (buttonInfo.additionalButtons) {
                    buttonInfo.additionalButtons.forEach(additionalButton => {
                        const addButton = document.createElement('button');
                        addButton.innerText = additionalButton.text;
                        addButton.addEventListener('click', additionalButton.action);
                        if (additionalButton.class) addButton.classList.add(additionalButton.class);
                        addButton.style.width = 'auto';
                        addButton.style.marginLeft = '2px';
                        buttonContainer.appendChild(addButton);
                    });
                } else if (buttonInfo.additionalButton) {
                    const additionalButton = document.createElement('button');
                    additionalButton.innerText = buttonInfo.additionalButton.text;
                    additionalButton.addEventListener('click', buttonInfo.additionalButton.action);
                    additionalButton.style.width = 'auto';
                    additionalButton.style.marginLeft = '2px';
                    buttonContainer.appendChild(additionalButton);
                }

                groupDiv.appendChild(buttonContainer);
            });

            sidebar.appendChild(groupDiv);
        });

        document.body.appendChild(toggleButton);
        document.body.appendChild(sidebar);
    };

    /* =====================================================================
     * 12. Stiller
     * =================================================================== */

    addStyle(`
        #floatingSidebar {
            position: fixed;
            top: 40px;
            right: 20px;
            width: 150px;
            background-color: rgba(242, 242, 242, 0.9);
            border: 1px solid #ccc;
            border-radius: 1px;
            padding: 1px;
            z-index: 10000;
            max-height: 95vh;
            overflow-y: auto;
            box-shadow: 0 0 5px rgba(0,0,0,0.1);
            font-family: sans-serif;
        }
        #floatingSidebar button {
            display: inline-block;
            margin-bottom: 2px;
            padding: 3px 5px;
            border: none;
            border-radius: 3px;
            background-color: #4CAF50;
            color: white;
            font-size: 10px;
            cursor: pointer;
            transition: background-color 0.2s;
            white-space: normal;
            overflow: hidden;
            text-overflow: ellipsis;
            height: auto;
            min-height: 30px;
            line-height: 1.2;
        }
        #floatingSidebar button:hover {
            background-color: #45a049;
        }
        #floatingSidebar h3 {
            font-size: 14px;
            color: #333;
            margin: 2px 0;
            padding: 0;
        }
        #toggleSidebar {
            position: fixed;
            top: 25px;
            right: 5px;
            z-index: 10001;
            background-color: #4CAF50;
            color: white;
            border: none;
            border-radius: 3px;
            padding: 3px 6px;
            cursor: pointer;
            font-size: 11px;
        }
        #floatingSidebar .group-div {
            margin-bottom: 3px;
            border: 1px solid #ccc;
            padding: 2px;
            border-radius: 3px;
            background-color: rgba(233, 233, 233, 0.7);
        }
        #floatingSidebar .button-container {
            display: flex;
            margin-bottom: 2px;
            justify-content: space-between;
            flex-wrap: wrap;
        }
        #floatingSidebar .button-container button:first-child {
            flex: 0 1 auto;
            font-size: 12px;
            margin-bottom: 2px;
        }
        #floatingSidebar .button-container button:not(:first-child) {
            flex: 0 1 auto;
            margin-left: 2px;
            padding: 1px 3px;
            font-size: 12px;
            min-width: 28px;
            min-height: 20px;
        }
        #floatingSidebar .paired-actions {
            display: flex;
            align-items: stretch;
            gap: 2px;
            margin-bottom: 1px;
        }
        #floatingSidebar .paired-main {
            flex: 1 1 0;
            display: flex;
            flex-direction: column;
            gap: 1px;
            min-width: 0;
        }
        #floatingSidebar .paired-main button {
            width: 100%;
            margin-bottom: 0;
        }
        #floatingSidebar .paired-extras {
            flex: 0 0 auto;
            display: flex;
            flex-direction: row;
            align-items: center;
            justify-content: center;
            gap: 1px;
        }
        #floatingSidebar .paired-extras button {
            min-width: 30px;
            padding: 1px 2px;
            font-size: 11px;
            min-height: 20px;
            margin-bottom: 0;
        }
        #floatingSidebar .onayla-button {
            background-color: #ff4444 !important;
        }
        #ggbsToastContainer {
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: 10002;
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-width: 320px;
            pointer-events: none;
        }
        .ggbs-toast {
            padding: 10px 14px;
            border-radius: 8px;
            color: #fff;
            font-family: system-ui, -apple-system, sans-serif;
            font-size: 12px;
            font-weight: 500;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
            pointer-events: auto;
            word-break: break-word;
            animation: ggbsToastIn 0.25s ease;
        }
        .ggbs-toast--info { background-color: #17a2b8; }
        .ggbs-toast--success { background-color: #28a745; }
        .ggbs-toast--warning { background-color: #ffc107; color: #333; }
        .ggbs-toast--error { background-color: #dc3545; }
        @keyframes ggbsToastIn {
            from { opacity: 0; transform: translateY(8px); }
            to { opacity: 1; transform: translateY(0); }
        }
    `);

    /* =====================================================================
     * 13. Başlatma
     * =================================================================== */

    if (document.readyState === 'loading') {
        window.addEventListener('load', addFloatingSidebar, { once: true });
    } else {
        addFloatingSidebar();
    }
})();
