"use strict";

/* ==========================================================
   КЛЕВЕР BROWSER
   CHROME.JS — ENHANCED UI
   ========================================================== */


/* ==========================================================
   01. SVG ICONS
   ========================================================== */

Object.assign(paths, {
    min:
        "M5 15H19",

    max:
        "M6 4H18Q20 4 20 6V18Q20 20 18 20H6Q4 20 4 18V6Q4 4 6 4Z",

    restore:
        "M8 7V5Q8 3 10 3H19Q21 3 21 5V14Q21 16 19 16H17 " +
        "M5 8H14Q16 8 16 10V19Q16 21 14 21H5Q3 21 3 19V10Q3 8 5 8Z",

    back:
        "M15 5 8 12 15 19",

    forward:
        "M9 5 16 12 9 19",

    refresh:
        "M19.8 9A8 8 0 1 0 20 15M20 3.8V9H14.6",

    sidebar:
        "M6 3.5H18Q21 3.5 21 6.5V17.5Q21 20.5 18 20.5H6" +
        "Q3 20.5 3 17.5V6.5Q3 3.5 6 3.5Z" +
        "M10 4V20M6.5 8V12",

    star:
        "M12 17.4 7 20.3Q5.5 21.1 5.9 19L7 13.9 3 10.1" +
        "Q1.8 8.8 3.7 8.6L9 8 11.1 3.1Q12 1.5 12.9 3.1" +
        "L15 8 20.3 8.6Q22.2 8.8 21 10.1L17 13.9 18.1 19" +
        "Q18.5 21.1 17 20.3Z",

    menu:
        "M5 4H9Q10 4 10 5V9Q10 10 9 10H5Q4 10 4 9V5Q4 4 5 4Z" +
        "M15 4H19Q20 4 20 5V9Q20 10 19 10H15Q14 10 14 9V5Q14 4 15 4Z" +
        "M5 14H9Q10 14 10 15V19Q10 20 9 20H5Q4 20 4 19V15Q4 14 5 14Z" +
        "M17 14V20M14 17H20",

    folder:
        "M3 9V6Q3 4 5 4H10L13 7H19Q21 7 21 9V18" +
        "Q21 20 19 20H5Q3 20 3 18ZM3 10H21",

    file:
        "M14 2H6Q4 2 4 4V20Q4 22 6 22H18Q20 22 20 20V8Z" +
        "M14 2V8H20M8 13H16M8 17H13",

    pause:
        "M8 5V19M16 5V19",

    play:
        "M7 4 20 12 7 20Z",

    clock:
        "M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12M12 7V12L16 14",

    arrow:
        "M6 18 18 6M6 6H18V18",

    archive:
        "M4 4H20Q21 4 21 5V8Q21 9 20 9H4Q3 9 3 8V5Q3 4 4 4Z" +
        "M5 9V19Q5 21 7 21H17Q19 21 19 19V9M9 13H15",

    image:
        "M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z" +
        "M3 17L9 11L13 15L16 12L21 17" +
        "M17 7A1.5 1.5 0 1 1 14 7A1.5 1.5 0 1 1 17 7",

    zap:
        "M13 2 4 14H11L10 22 20 10H13Z",

    document:
        "M14 2H6Q4 2 4 4V20Q4 22 6 22H18Q20 22 20 20V8Z" +
        "M14 2V8H20M8 12H16M8 16H16M8 19H13",

    codeFile:
        "M14 2H6Q4 2 4 4V20Q4 22 6 22H18Q20 22 20 20V8Z" +
        "M14 2V8H20M10 12L7 15L10 18M14 12L17 15L14 18",

    speed:
        "M3 17A10 10 0 1 1 21 17M12 14L17 9" +
        "M14 14A2 2 0 1 1 10 14A2 2 0 1 1 14 14",

    globe:
        "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12" +
        "M3 12H21M12 3Q5 12 12 21Q19 12 12 3",

    sun:
        "M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12" +
        "M12 2V4M12 20V22M2 12H4M20 12H22" +
        "M5 5L6.5 6.5M17.5 17.5L19 19" +
        "M5 19L6.5 17.5M17.5 6.5L19 5"
});


/* ==========================================================
   02. UI UTILITIES
   ========================================================== */

const chromeMotionPreference = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
);

const chromeUI = {
    pageSize: 40,
    searchDelay: 110,
    panelOpenDuration: 245,
    panelCloseDuration: 195,
    panelSwitchDuration: 165,
    toastDuration: 4200,
    toastLimit: 3,
    confirmDuration: 4000
};

const animateUI = () =>
    Boolean(
        p.motion &&
        !p.eco &&
        !chromeMotionPreference.matches
    );

function chromeEscape(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function chromeNumber(value, fallback = 0) {
    const number = Number(value);

    return Number.isFinite(number)
        ? number
        : fallback;
}

function chromePositiveNumber(value) {
    return Math.max(0, chromeNumber(value));
}

function chromeValidDate(value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return null;
    }

    const result = value instanceof Date
        ? value
        : new Date(value);

    return Number.isNaN(result.getTime())
        ? null
        : result;
}

function chromeNormalizeText(value) {
    return String(value ?? "")
        .toLocaleLowerCase("ru")
        .replace(/ё/g, "е")
        .replace(/\s+/g, " ")
        .trim();
}

function chromeSearchMatches(text, words) {
    if (!words.length) {
        return true;
    }

    const normalized = chromeNormalizeText(text);

    return words.every(word => normalized.includes(word));
}

function chromeSafeHost(url) {
    try {
        return String(host(url) || url || "");
    } catch {
        return String(url || "");
    }
}


/* ==========================================================
   03. INITIAL ICON RENDERING
   ========================================================== */

$$("[data-icon]").forEach(button => {
    const name = button.dataset.icon;

    if (!name) {
        return;
    }

    button.innerHTML = icon(name);

    if (
        button.title &&
        !button.hasAttribute("aria-label")
    ) {
        button.setAttribute("aria-label", button.title);
    }
});


/* ==========================================================
   04. WINDOW STATE
   ========================================================== */

function windowState(max) {
    const button = $('[data-go=max]');

    if (!button) {
        return;
    }

    const maximized = Boolean(max);

    const label = maximized
        ? "Восстановить"
        : "Развернуть";

    button.innerHTML = icon(
        maximized ? "restore" : "max"
    );

    button.title = label;

    button.setAttribute("aria-label", label);

    button.dataset.maximized = String(maximized);
}


/* ==========================================================
   05. SIDE PANEL ANIMATIONS
   ========================================================== */

let closing;
let openingSlide;
let chromePageSlide = null;

function chromeCancelAnimation(animation) {
    if (!animation) {
        return;
    }

    animation.onfinish = null;
    animation.oncancel = null;

    animation.cancel();
}

function movePanel(name) {
    const drawer = $("#panel");

    if (!drawer) {
        return;
    }

    const wasHidden = drawer.hidden;
    const wasClosing = Boolean(closing);
    const wasOpening = Boolean(openingSlide);

    const opening =
        wasHidden ||
        wasClosing ||
        wasOpening;

    const motion =
        animateUI() &&
        typeof drawer.animate === "function";

    let start = "translateX(100%)";

    if (!wasHidden && motion) {
        const transform =
            getComputedStyle(drawer).transform;

        start = transform === "none"
            ? "translateX(0)"
            : transform;
    }

    chromeCancelAnimation(closing);
    chromeCancelAnimation(openingSlide);
    chromeCancelAnimation(chromePageSlide);

    closing = null;
    openingSlide = null;
    chromePageSlide = null;

    if (name) {
        drawer.dataset.page = name;

        drawer.hidden = false;

        drawer.setAttribute("aria-hidden", "false");

        if (!motion) {
            layout();
            return;
        }

        if (opening) {
            openingSlide = drawer.animate(
                [
                    {
                        transform: start
                    },
                    {
                        transform: "translateX(0)"
                    }
                ],
                {
                    duration: chromeUI.panelOpenDuration,
                    easing: "cubic-bezier(.22,1,.36,1)"
                }
            );

            const current = openingSlide;

            openingSlide.onfinish = () => {
                if (openingSlide !== current) {
                    return;
                }

                openingSlide = null;

                layout();
            };

            slideLayout();

            return;
        }

        if (
            content &&
            typeof content.animate === "function"
        ) {
            chromePageSlide = content.animate(
                [
                    {
                        opacity: .3,
                        transform: "translateX(14px)"
                    },
                    {
                        opacity: 1,
                        transform: "translateX(0)"
                    }
                ],
                {
                    duration: chromeUI.panelSwitchDuration,
                    easing: "cubic-bezier(.22,1,.36,1)"
                }
            );

            const current = chromePageSlide;

            chromePageSlide.onfinish = () => {
                if (chromePageSlide === current) {
                    chromePageSlide = null;
                }
            };
        }

        return;
    }

    if (wasHidden || !motion) {
        drawer.hidden = true;

        drawer.setAttribute("aria-hidden", "true");

        layout();

        return;
    }

    closing = drawer.animate(
        [
            {
                transform: start
            },
            {
                transform: "translateX(100%)"
            }
        ],
        {
            duration: chromeUI.panelCloseDuration,
            easing: "cubic-bezier(.45,0,.75,.6)"
        }
    );

    const current = closing;

    slideLayout();

    closing.onfinish = () => {
        if (closing !== current) {
            return;
        }

        closing = null;

        if (!panel) {
            drawer.hidden = true;

            drawer.setAttribute(
                "aria-hidden",
                "true"
            );
        }

        layout();
    };
}


/* ==========================================================
   06. CLOCK SYSTEM
   ========================================================== */

let clockJob;
let clockSignature = "";

const two = number =>
    String(number).padStart(2, "0");

const monthFmt = new Intl.DateTimeFormat("ru", {
    day: "numeric",
    month: "long"
});

const dayFmt = new Intl.DateTimeFormat("ru", {
    weekday: "long"
});

const timeFmt = new Intl.DateTimeFormat("ru", {
    hour: "2-digit",
    minute: "2-digit"
});

const dateFmt = new Intl.DateTimeFormat("ru", {
    day: "numeric",
    month: "long",
    year: "numeric"
});

const clockNames = {
    glass: "Стекло",
    flip: "Табло",
    dial: "Орбита",
    line: "Контур",
    sun: "Горизонт",
    world: "Мир"
};

const chromeZoneCache = new Map();

function chromeZoneFormatter(zone) {
    const requested = String(zone || "UTC");

    if (chromeZoneCache.has(requested)) {
        return chromeZoneCache.get(requested);
    }

    let formatter;
    let actualZone = requested;

    try {
        formatter = new Intl.DateTimeFormat("ru", {
            timeZone: requested,
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23"
        });
    } catch {
        actualZone = "UTC";

        formatter = new Intl.DateTimeFormat("ru", {
            timeZone: "UTC",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23"
        });
    }

    const result = {
        formatter,
        zone: actualZone
    };

    if (chromeZoneCache.size >= 32) {
        chromeZoneCache.clear();
    }

    chromeZoneCache.set(requested, result);

    return result;
}

function clockMarkup(type, d, preview = false) {
    const current = chromeValidDate(d) || new Date();

    if (!Object.prototype.hasOwnProperty.call(
        clockNames,
        type
    )) {
        type = "glass";
    }

    const hr = current.getHours();
    const min = current.getMinutes();
    const sec = current.getSeconds();

    const hourValue =
        p.hour12
            ? hr % 12 || 12
            : hr;

    const h = two(hourValue);
    const m = two(min);
    const s = two(sec);

    const showSeconds =
        p.seconds &&
        !preview;

    const period = p.hour12
        ? `<sup>${hr < 12 ? "AM" : "PM"}</sup>`
        : "";

    const extra = showSeconds
        ? `<em>:${s}</em>`
        : "";

    const date = monthFmt.format(current);
    const day = dayFmt.format(current);

    const stamp =
        p.clockDate && !preview
            ? `
                <span class="stamp">
                    <strong>${chromeEscape(day)}</strong>
                    <small>${chromeEscape(date)}</small>
                </span>
            `
            : "";

    const datetime =
        `${two(hr)}:${m}` +
        (showSeconds ? `:${s}` : "");

    let face =
        `<time datetime="${datetime}">` +
        `${h}:${m}${extra}${period}` +
        `</time>`;

    if (type === "flip") {
        face = `
            <time datetime="${datetime}">
                <b>${h}</b>
                <i>:</i>
                <b>${m}</b>
                ${extra}
                ${period}
            </time>
        `;
    }

    if (type === "dial") {
        const preciseSeconds = showSeconds ? sec : 0;

        const shortAngle =
            (hr % 12) * 30 +
            min / 2 +
            preciseSeconds / 120;

        const longAngle =
            min * 6 +
            preciseSeconds / 10;

        face = `
            <i
                class="analog"
                aria-hidden="true"
                style="
                    --short:${shortAngle.toFixed(3)}deg;
                    --long:${longAngle.toFixed(3)}deg
                "
            ></i>
            ${face}
        `;
    }

    if (type === "line") {
        const percentage =
            ((min + (showSeconds ? sec / 60 : 0)) / 60) * 100;

        face = `
            <time datetime="${datetime}">
                ${h}<i>:</i>${m}${extra}${period}
            </time>

            <i
                class="timeline"
                aria-hidden="true"
                style="--minute:${percentage.toFixed(3)}%"
            ></i>
        `;
    }

    if (type === "sun") {
        const minutes =
            hr * 60 +
            min +
            (showSeconds ? sec / 60 : 0);

        const angle =
            minutes / 1440 * Math.PI;

        const cx =
            (32 - 29 * Math.cos(angle)).toFixed(2);

        const cy =
            (32 - 29 * Math.sin(angle)).toFixed(2);

        face = `
            <svg
                class="dayArc"
                viewBox="0 0 64 36"
                width="64"
                height="36"
                aria-hidden="true"
            >
                <path
                    d="M3 32a29 29 0 0 1 58 0"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-dasharray="2 3"
                />

                <circle
                    cx="${cx}"
                    cy="${cy}"
                    r="4"
                    fill="currentColor"
                    stroke="none"
                />

                <path
                    d="M1 34H63"
                    fill="none"
                    stroke="currentColor"
                />
            </svg>

            ${face}
        `;
    }

    if (type === "world") {
        const world = chromeZoneFormatter(p.zone);

        const other = world.formatter.format(current);

        const zoneName =
            typeof zones !== "undefined"
                ? zones?.[world.zone] || world.zone
                : world.zone;

        const localHm24 = `${two(current.getHours())}:${two(current.getMinutes())}`;
        const localHm12 = `${h}:${m}`;
        const normOther = other.replace(/^0(?=\d:)/, "");
        const sameAsLocal = !preview && (
            other === localHm24 ||
            normOther === localHm12 ||
            other.slice(0, 5) === localHm24
        );
        if (!sameAsLocal) {
            face += `
                <div class="away">
                    <small>${chromeEscape(zoneName)}</small>
                    <b>${chromeEscape(other)}</b>
                </div>
            `;
        }
    }

    return `
        <div class="watch ${type}">
            ${face}
            ${stamp}
        </div>
    `;
}


/* ==========================================================
   07. DOWNLOAD MANAGER
   ========================================================== */

let transfers = [];
let listFilter = "all";
let visibleRows = chromeUI.pageSize;

const statusText = {
    active: "Загрузка",
    paused: "На паузе",
    done: "Готово",
    stopped: "Прервано",
    canceled: "Отменено"
};

const ongoing = download =>
    download.status === "active" ||
    download.status === "paused";

const chromeDownloadStats = new Map();

let chromeDownloadFrame = 0;


/* ==========================================================
   08. DOWNLOAD SPEED AND ETA
   ========================================================== */

function chromeUpdateDownloadStats(list) {
    const now = performance.now();

    const activeIds = new Set();

    for (const download of list) {
        const id = String(download.id);

        if (download.status !== "active") {
            chromeDownloadStats.delete(id);
            continue;
        }

        activeIds.add(id);

        const bytes =
            chromePositiveNumber(download.bytes);

        const previous =
            chromeDownloadStats.get(id);

        if (!previous || bytes < previous.bytes) {
            chromeDownloadStats.set(id, {
                bytes,
                time: now,
                speed: 0,
                changedAt: now
            });

            continue;
        }

        const elapsed =
            (now - previous.time) / 1000;

        if (elapsed < .35) {
            continue;
        }

        const difference =
            bytes - previous.bytes;

        const currentSpeed =
            Math.max(0, difference / elapsed);

        if (difference > 0) {
            previous.changedAt = now;

            previous.speed =
                previous.speed > 0
                    ? previous.speed * .65 +
                      currentSpeed * .35
                    : currentSpeed;
        } else if (now - previous.changedAt > 3000) {
            previous.speed = 0;
        }

        previous.bytes = bytes;
        previous.time = now;
    }

    for (const id of chromeDownloadStats.keys()) {
        if (!activeIds.has(id)) {
            chromeDownloadStats.delete(id);
        }
    }
}

function chromeDownloadSpeed(download) {
    if (download.status !== "active") {
        return 0;
    }

    const stat = chromeDownloadStats.get(
        String(download.id)
    );

    if (!stat) {
        return 0;
    }

    if (performance.now() - stat.changedAt > 5000) {
        return 0;
    }

    return stat.speed;
}

function chromeFormatDuration(seconds) {
    if (
        !Number.isFinite(seconds) ||
        seconds < 0
    ) {
        return "";
    }

    const total = Math.ceil(seconds);

    if (total < 1) {
        return "менее секунды";
    }

    if (total < 60) {
        return `${total} сек`;
    }

    if (total < 3600) {
        const minutes = Math.floor(total / 60);
        const remainder = total % 60;

        return remainder
            ? `${minutes} мин ${remainder} сек`
            : `${minutes} мин`;
    }

    if (total < 86400) {
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor(total % 3600 / 60);

        return minutes
            ? `${hours} ч ${minutes} мин`
            : `${hours} ч`;
    }

    const days = Math.floor(total / 86400);
    const hours = Math.floor(total % 86400 / 3600);

    return `${days} д ${hours} ч`;
}


/* ==========================================================
   09. FILE SIZE FORMATTER
   ========================================================== */

const fileSize = value => {
    const bytes = chromePositiveNumber(value);

    const units = [
        "Б",
        "КБ",
        "МБ",
        "ГБ",
        "ТБ",
        "ПБ"
    ];

    if (bytes < 1024) {
        return `${Math.floor(bytes)} Б`;
    }

    const index = Math.min(
        Math.floor(Math.log(bytes) / Math.log(1024)),
        units.length - 1
    );

    const size =
        bytes / Math.pow(1024, index);

    const precision = index >= 3 ? 2 : 1;

    return (
        size
            .toFixed(precision)
            .replace(".", ",") +
        " " +
        units[index]
    );
};


/* ==========================================================
   10. DOWNLOAD PROGRESS
   ========================================================== */

function downloadProgress(download) {
    const bytes =
        chromePositiveNumber(download.bytes);

    const total =
        chromePositiveNumber(download.total);

    const pct =
        total > 0
            ? Math.min(
                100,
                Math.floor(100 * bytes / total)
            )
            : download.status === "done"
                ? 100
                : 0;

    const status =
        statusText[download.status] || "Неизвестно";

    const speed =
        chromeDownloadSpeed(download);

    let meta =
        `${status} · ${fileSize(bytes)}`;

    if (ongoing(download) && total > 0) {
        meta +=
            ` / ${fileSize(total)} · ${pct}%`;
    }

    let details = "";

    if (
        download.status === "active" &&
        speed > 0
    ) {
        details = `${fileSize(speed)}/с`;

        if (total > bytes) {
            const remaining =
                (total - bytes) / speed;

            const duration =
                chromeFormatDuration(remaining);

            if (duration) {
                details +=
                    ` · Осталось ${duration}`;
            }
        }
    }

    return {
        pct,
        meta,
        details,
        speed
    };
}


/* ==========================================================
   11. DOWNLOAD ROW UPDATES
   ========================================================== */

function chromeRefreshDownloadRows() {
    chromeDownloadFrame = 0;

    if (panel !== "downloads") {
        return;
    }

    for (const download of transfers) {
        const row = document.getElementById(
            "file-" + download.id
        );

        if (!row) {
            continue;
        }

        const {
            pct,
            meta,
            details
        } = downloadProgress(download);

        const amount =
            row.querySelector(".amount");

        const speed =
            row.querySelector(".downloadSpeed");

        const progress =
            row.querySelector("progress");

        if (amount && amount.textContent !== meta) {
            amount.textContent = meta;
        }

        if (speed) {
            if (speed.textContent !== details) {
                speed.textContent = details;
            }

            speed.hidden = !details;
        }

        if (progress) {
            if (chromePositiveNumber(download.total) > 0) {
                progress.value = pct;
            } else {
                progress.removeAttribute("value");
            }

            progress.setAttribute(
                "aria-label",
                meta
            );
        }
    }
}

function receiveDownloads(list) {
    if (!Array.isArray(list)) {
        return;
    }

    const incoming = list.filter(
        item =>
            item &&
            typeof item === "object" &&
            item.id !== undefined &&
            item.id !== null
    );

    const progressOnly =
        incoming.length === transfers.length &&
        incoming.every((download, index) => {
            const old = transfers[index];

            return (
                old &&
                download.id === old.id &&
                download.status === old.status &&
                download.name === old.name &&
                download.site === old.site &&
                download.date === old.date &&
                download.category === old.category
            );
        });

    chromeUpdateDownloadStats(incoming);

    transfers = incoming;

    const count =
        transfers.filter(ongoing).length;

    const button =
        $('#rail [data-go=downloads]');

    if (button) {
        button.classList.toggle(
            "running",
            count > 0
        );

        button.title = count
            ? `Загрузки · ${count} в работе`
            : "Загрузки · Ctrl+J";

        button.setAttribute(
            "aria-label",
            button.title
        );

        button.dataset.count = String(count);
    }

    if (panel !== "downloads") {
        return;
    }

    if (!progressOnly) {
        if (chromeDownloadFrame) {
            cancelAnimationFrame(chromeDownloadFrame);
            chromeDownloadFrame = 0;
        }

        entries();

        return;
    }

    if (!chromeDownloadFrame) {
        chromeDownloadFrame =
            requestAnimationFrame(
                chromeRefreshDownloadRows
            );
    }
}


/* ==========================================================
   12. MAIN MENU
   ========================================================== */

function renderMenu() {
    const jump = (id, glyph, label) => `
        <button
            type="button"
            data-go="${id}"
            aria-label="${chromeEscape(label)}"
        >
            ${icon(glyph)}
            <span>${chromeEscape(label)}</span>
        </button>
    `;

    const selectedTheme = themes[p.theme];

    const themeName =
        p.customColors
            ? "Свои цвета"
            : selectedTheme?.[0] || "Оформление";

    const zoomValue =
        Math.round(
            chromeNumber(state.zoom, 1) * 100
        );

    const zoomControls = tab.url
        ? `
            <div class="row menuitem">
                ${icon("search")}

                Масштаб

                <div class="space"></div>

                <button
                    type="button"
                    data-zoom="-1"
                    title="Уменьшить"
                    aria-label="Уменьшить масштаб"
                >
                    −
                </button>

                <button
                    type="button"
                    data-zoom="0"
                    title="Сбросить масштаб"
                    aria-label="Сбросить масштаб"
                >
                    ${zoomValue}%
                </button>

                <button
                    type="button"
                    data-zoom="1"
                    title="Увеличить"
                    aria-label="Увеличить масштаб"
                >
                    +
                </button>
            </div>
        `
        : "";

    content.innerHTML = `
        <button
            type="button"
            data-go="theme"
            class="themeHero"
        >
            <span>
                <small>Оформление</small>
                <strong>${chromeEscape(themeName)}</strong>
            </span>

            ${icon("palette")}
        </button>

        <div class="jumps">
            ${jump("bookmarks", "bookmark", "Закладки")}
            ${jump("history", "history", "История")}
            ${jump("downloads", "download", "Загрузки")}
        </div>

        <div class="group">
            ${menu(
                "new",
                "plus",
                "Новая вкладка",
                "Ctrl+T"
            )}

            ${
                state.reopen
                    ? menu(
                        "restore",
                        "history",
                        "Вернуть вкладку",
                        "Ctrl+Shift+T"
                    )
                    : ""
            }

            <button
                type="button"
                class="row menuitem"
                data-feat="newWindow"
            >
                ${icon("win")}

                Новое окно

                <kbd>Ctrl+N</kbd>
            </button>

            <button
                type="button"
                class="row menuitem"
                data-feat="incognito"
            >
                ${icon("incognito")}

                Окно Инкогнито

                <kbd>Ctrl+Shift+N</kbd>
            </button>

            ${zoomControls}

            ${menu(
                "full",
                "full",
                "На весь экран",
                "F11"
            )}
        </div>

        <div class="group">
            ${menu(
                "game",
                "game",
                "Режим Game",
                p.game ? "Включён" : "Выключен"
            )}

            <button
                type="button"
                class="row menuitem"
                data-feat="splitToggle"
            >
                ${icon("split")}
                Разделённый экран
            </button>

            ${menu(
                "audioEq",
                "audio",
                "Звук и эквалайзер (200%)"
            )}

            ${menu(
                "clockStyle",
                "clock",
                "Виджеты"
            )}
        </div>

        <div class="group">
            ${menu(
                "vpn",
                "vpn",
                "VPN"
            )}

            ${menu(
                "vault",
                "key",
                "Пароли и автозаполнение"
            )}

            ${menu(
                "extensions",
                "puzzle",
                "Расширения"
            )}

            ${menu(
                "tasks",
                "tasks",
                "Диспетчер задач",
                "Shift+Esc"
            )}

            ${menu(
                "settings",
                "settings",
                "Настройки",
                "Ctrl+,"
            )}
        </div>
    `;

    const hero =
        content.querySelector(".themeHero");

    if (hero && selectedTheme?.[1]) {
        const thumbnail =
            String(selectedTheme[1]) + "-sm.jpg";

        hero.style.setProperty(
            "--thumb",
            `url("${CSS.escape(thumbnail)}")`
        );
    }
}


/* ==========================================================
   13. HISTORY IMPORT
   ========================================================== */

let historyImportSources = [];
let historyImportResult = null;
let historyImportBusy = false;

function renderHistoryImport() {
    const box = $("#histImport");

    if (!box) {
        return;
    }

    const sources =
        Array.isArray(historyImportSources)
            ? historyImportSources
            : [];

    const disabled =
        historyImportBusy ? "disabled" : "";

    const srcBtns = sources
        .filter(source => source && source.id != null)
        .map(source => `
            <button
                type="button"
                class="histImportBtn"
                data-hist-import="${chromeEscape(source.id)}"
                title="${chromeEscape(source.modified)}"
                ${disabled}
            >
                ${chromeEscape(source.name)}
            </button>
        `)
        .join("");

    let message = "";

    if (historyImportResult) {
        const result = historyImportResult;

        if (result.ok) {
            const imported =
                chromePositiveNumber(result.imported);

            const duplicates =
                chromePositiveNumber(result.duplicates);

            const skipped =
                chromePositiveNumber(result.skipped);

            message = `
                <div
                    class="histImportMsg ok"
                    role="status"
                >
                    ${chromeEscape(result.label || "История")}:
                    импортировано ${imported}
                    · дубликатов ${duplicates}
                    · пропущено ${skipped}
                </div>
            `;
        } else {
            message = `
                <div
                    class="histImportMsg err"
                    role="alert"
                >
                    ${chromeEscape(
                        result.error ||
                        "Не удалось импортировать историю"
                    )}
                </div>
            `;
        }
    }

    box.setAttribute(
        "aria-busy",
        String(historyImportBusy)
    );

    box.innerHTML = `
        <div class="histImportHead">
            <strong>Импорт истории</strong>
            <span>Только URL, заголовки и даты</span>
        </div>

        <div class="histImportBtns">
            ${srcBtns}

            <button
                type="button"
                class="histImportBtn file"
                data-hist-file="1"
                ${disabled}
            >
                ${icon("folder")}
                Из файла…
            </button>
        </div>

        ${
            historyImportBusy
                ? `
                    <div
                        class="histImportMsg"
                        role="status"
                    >
                        Импортируем…
                    </div>
                `
                : message
        }
    `;
}


/* ==========================================================
   14. LIBRARY
   ========================================================== */

let chromeFilterTimer = 0;
let chromeClearTimer = 0;

function renderLibrary() {
    clearTimeout(chromeFilterTimer);
    clearTimeout(chromeClearTimer);

    visibleRows = chromeUI.pageSize;
    listFilter = "all";

    const files = panel === "downloads";
    const hist = panel === "history";

    const placeholder = files
        ? "Поиск по файлам или сайтам"
        : "Поиск по названию или адресу";

    content.innerHTML = `
        <label class="find">
            ${icon("search")}

            <input
                id="filter"
                type="search"
                placeholder="${placeholder}"
                aria-label="${placeholder}"
                autocomplete="off"
                spellcheck="false"
            >
        </label>

        ${
            hist
                ? `
                    <section
                        class="histImport"
                        id="histImport"
                    ></section>
                `
                : ""
        }

        ${
            files
                ? `
                    <div class="fileTabs">
                        ${pick(
                            "filter",
                            "all",
                            "Все",
                            true
                        )}

                        ${pick(
                            "filter",
                            "active",
                            "Активные",
                            false
                        )}

                        ${pick(
                            "filter",
                            "done",
                            "Готовые",
                            false
                        )}
                    </div>
                `
                : ""
        }

        <div id="entries"></div>

        <div class="listFoot">
            ${
                files
                    ? `
                        <button
                            type="button"
                            data-go="archive"
                        >
                            Архив WebView2
                        </button>

                        <button
                            type="button"
                            data-clean="files"
                        >
                            Очистить список
                        </button>
                    `
                    : hist
                        ? `
                            <button
                                type="button"
                                data-go="clearHistory"
                                class="warn"
                            >
                                Очистить историю Клевера
                            </button>
                        `
                        : ""
            }
        </div>
    `;

    const input = $("#filter");

    if (input) {
        input.oninput = () => {
            clearTimeout(chromeFilterTimer);

            chromeFilterTimer = setTimeout(() => {
                if (
                    !input.isConnected ||
                    $("#filter") !== input
                ) {
                    return;
                }

                visibleRows = chromeUI.pageSize;

                entries();
            }, chromeUI.searchDelay);
        };

        input.addEventListener("keydown", event => {
            if (
                event.key === "Escape" &&
                input.value
            ) {
                event.preventDefault();
                event.stopPropagation();

                clearTimeout(chromeFilterTimer);

                input.value = "";

                visibleRows = chromeUI.pageSize;

                entries();
            }
        });
    }

    if (hist) {
        renderHistoryImport();

        send("historyImport", {
            action: "list"
        });
    }

    entries();
}


/* ==========================================================
   15. DOWNLOAD FILE TYPES
   ========================================================== */

function dlToastIcon(name, cat) {
    const filename =
        String(name || "").toLowerCase();

    if (
        /\.(zip|rar|7z|tar|gz|bz2|xz|zst|tgz|cab|iso)$/.test(filename) ||
        cat === "Архивы"
    ) {
        return "archive";
    }

    if (
        /\.(jpg|jpeg|png|gif|webp|svg|bmp|ico|avif|heic|tiff|tif|jfif)$/.test(filename) ||
        cat === "Изображения"
    ) {
        return "image";
    }

    if (
        /\.(mp4|mkv|webm|avi|mov|flv|wmv|m4v|mpeg|mpg|3gp)$/.test(filename) ||
        cat === "Видео"
    ) {
        return "play";
    }

    if (
        /\.(mp3|wav|flac|ogg|m4a|aac|opus|wma|alac|aiff)$/.test(filename) ||
        cat === "Аудио"
    ) {
        return "audio";
    }

    if (
        /\.(exe|msi|msix|dmg|apk|appx|deb|rpm|pkg)$/.test(filename) ||
        cat === "Установщики"
    ) {
        return "zap";
    }

    if (
        /\.(pdf|doc|docx|txt|rtf|odt|xls|xlsx|ppt|pptx|csv|epub)$/.test(filename) ||
        cat === "Документы"
    ) {
        return "document";
    }

    if (
        /\.(js|ts|html|css|json|xml|py|cs|cpp|java|php|rs|go|jsx|tsx)$/.test(filename)
    ) {
        return "codeFile";
    }

    return "file";
}


/* ==========================================================
   16. DOWNLOAD CARD
   ========================================================== */

function fileRow(download) {
    const id =
        chromeEscape(download.id);

    const name =
        chromeEscape(
            download.name || "Без названия"
        );

    const site =
        chromeEscape(
            download.site || "Локальный файл"
        );

    const date =
        chromeValidDate(download.date);

    const time =
        date ? timeFmt.format(date) : "";

    const active =
        ongoing(download);

    const completed =
        download.status === "done";

    const glyph =
        completed
            ? "check"
            : dlToastIcon(
                download.name,
                download.category
            );

    const action = (actionName, glyphName, label) => `
        <button
            type="button"
            data-file="${actionName}"
            data-id="${id}"
            title="${chromeEscape(label)}"
            aria-label="${chromeEscape(label)}"
        >
            ${icon(glyphName)}
        </button>
    `;

    const {
        pct,
        meta,
        details
    } = downloadProgress(download);

    const progress = active
        ? `
            <progress
                max="100"
                ${
                    chromePositiveNumber(download.total) > 0
                        ? `value="${pct}"`
                        : ""
                }
                aria-label="${chromeEscape(meta)}"
            ></progress>
        `
        : "";

    let controls = "";

    if (active) {
        controls =
            (
                download.status === "paused"
                    ? action(
                        "resume",
                        "play",
                        "Продолжить"
                    )
                    : action(
                        "pause",
                        "pause",
                        "Приостановить"
                    )
            ) +
            action(
                "cancel",
                "x",
                "Отменить"
            );
    } else {
        if (completed) {
            controls += action(
                "open",
                "arrow",
                "Открыть"
            );

            controls += action(
                "folder",
                "folder",
                "Показать в папке"
            );

            controls += `
                <div class="dlMoreWrap">
                    <button
                        type="button"
                        data-dl-more="1"
                        title="Ещё"
                        aria-label="Дополнительные действия"
                    >
                        ⋯
                    </button>

                    <div class="dlMoreMenu" hidden>
                        <button
                            type="button"
                            data-file="sha256"
                            data-id="${id}"
                        >
                            ${icon("check")}
                            Копировать SHA-256
                        </button>
                    </div>
                </div>
            `;
        }

        controls += action(
            "remove",
            "x",
            "Удалить из списка"
        );
    }

    return `
        <div
            class="record transfer"
            id="file-${id}"
            data-status="${chromeEscape(download.status)}"
        >
            <i>${icon(glyph)}</i>

            <div class="trim">
                <b title="${name}">
                    ${name}
                </b>

                <small>
                    ${site}${time ? ` · ${time}` : ""}
                </small>

                <small class="amount">
                    ${chromeEscape(meta)}
                </small>

                <small
                    class="downloadSpeed"
                    ${details ? "" : "hidden"}
                    style="
                        color:var(--accent);
                        ${details ? "" : "display:none"}
                    "
                >
                    ${chromeEscape(details)}
                </small>

                ${progress}
            </div>

            ${controls}
        </div>
    `.replace(
        /style="\s*color:var\(--accent\);\s*display:none\s*"/g,
        'style="color:var(--accent)"'
    );
}


/* ==========================================================
   17. HISTORY DATE GROUPS
   ========================================================== */

function chromeDateGroup(date, today, yesterday) {
    if (!date) {
        return {
            key: "unknown",
            label: "Дата неизвестна"
        };
    }

    const key = date.toDateString();

    if (key === today) {
        return {
            key,
            label: "Сегодня"
        };
    }

    if (key === yesterday) {
        return {
            key,
            label: "Вчера"
        };
    }

    return {
        key,
        label: dateFmt.format(date)
    };
}


/* ==========================================================
   18. HISTORY ROW
   ========================================================== */

function chromeHistoryRow(item, index, when) {
    const url = String(item.url || "");

    const domain =
        chromeSafeHost(url);

    const title =
        item.title ||
        domain ||
        "Без названия";

    const letter =
        Array.from(
            domain.replace(/^www\./i, "")
        )[0]?.toUpperCase() || "•";

    const time =
        when ? timeFmt.format(when) : "";

    return `
        <div class="record">
            <button
                type="button"
                data-entry="${index}"
                title="${chromeEscape(url)}"
            >
                <i>${chromeEscape(letter)}</i>

                <span class="trim">
                    <b>${chromeEscape(title)}</b>
                    <small>${chromeEscape(domain)}</small>
                </span>

                ${
                    time
                        ? `<small>${chromeEscape(time)}</small>`
                        : ""
                }
            </button>

            <button
                type="button"
                title="Открыть в новой вкладке"
                aria-label="Открыть в новой вкладке"
                data-open="${index}"
            >
                ${icon("arrow")}
            </button>

            <button
                type="button"
                title="Убрать из списка"
                aria-label="Убрать из списка"
                data-forget="${index}"
            >
                ${icon("x")}
            </button>
        </div>
    `;
}


/* ==========================================================
   19. EMPTY LIBRARY STATE
   ========================================================== */

function chromeEmptyState(needle, hist, files) {
    let title;
    let note;
    let glyph;

    if (needle) {
        title = "Ничего не найдено";
        note = "Попробуйте изменить поисковый запрос.";
        glyph = "search";
    } else if (hist) {
        title = "Пока нет посещений";
        note = "Здесь появятся сайты, которые вы посетите.";
        glyph = "history";
    } else if (files) {
        glyph = "download";

        if (listFilter === "active") {
            title = "Нет активных загрузок";
            note = "Все текущие загрузки завершены или остановлены.";
        } else if (listFilter === "done") {
            title = "Нет завершённых загрузок";
            note = "Скачанные файлы появятся здесь.";
        } else {
            title = "Пока нет загрузок";
            note = "Новые загрузки появятся здесь.";
        }
    } else {
        title = "Пока нет закладок";
        note = "Добавьте сайт звёздочкой в адресной строке.";
        glyph = "bookmark";
    }

    return `
        <div class="empty">
            ${icon(glyph)}

            <strong>${chromeEscape(title)}</strong>

            <p>${chromeEscape(note)}</p>
        </div>
    `;
}


/* ==========================================================
   20. LIBRARY RENDERING
   ========================================================== */

function entries() {
    const input = $("#filter");
    const container = $("#entries");

    if (!input || !container) {
        return;
    }

    const needle =
        chromeNormalizeText(input.value);

    const words =
        needle ? needle.split(" ") : [];

    const hist = panel === "history";
    const files = panel === "downloads";

    if (!hist && !files) {
        bookmarkGrid(
            input.value.trim().toLowerCase()
        );

        return;
    }

    const list = hist
        ? Array.isArray(visits)
            ? visits
            : []
        : transfers;

    const now = new Date();

    const previousDay = new Date(now);

    previousDay.setDate(
        previousDay.getDate() - 1
    );

    const todayKey =
        now.toDateString();

    const yesterdayKey =
        previousDay.toDateString();

    const fragments = [];

    let lastGroup = "";
    let count = 0;

    for (let index = 0; index < list.length; index++) {
        const item = list[index];

        if (!item || typeof item !== "object") {
            continue;
        }

        if (files) {
            if (
                listFilter === "active" &&
                !ongoing(item)
            ) {
                continue;
            }

            if (
                listFilter === "done" &&
                item.status !== "done"
            ) {
                continue;
            }
        }

        if (words.length) {
            const searchable = files
                ? [
                    item.name,
                    item.site,
                    item.category,
                    statusText[item.status]
                ].join(" ")
                : [
                    item.title,
                    item.url
                ].join(" ");

            if (!chromeSearchMatches(searchable, words)) {
                continue;
            }
        }

        if (count >= visibleRows) {
            fragments.push(`
                <button
                    type="button"
                    class="secondary"
                    data-more="1"
                >
                    Показать ещё
                </button>
            `);

            break;
        }

        count++;

        const when =
            chromeValidDate(item.date);

        const group = chromeDateGroup(
            when,
            todayKey,
            yesterdayKey
        );

        if (lastGroup !== group.key) {
            fragments.push(
                `<h3>${chromeEscape(group.label)}</h3>`
            );

            lastGroup = group.key;
        }

        if (files) {
            fragments.push(
                fileRow(item)
            );

            continue;
        }

        fragments.push(
            chromeHistoryRow(
                item,
                index,
                when
            )
        );
    }

    container.innerHTML =
        fragments.length
            ? fragments.join("")
            : chromeEmptyState(
                needle,
                hist,
                files
            );

    const clearHistory =
        content.querySelector(".listFoot .warn");

    if (clearHistory && hist) {
        clearHistory.hidden = !list.length;
    }

    if (files) {
        const clearFiles =
            content.querySelector("[data-clean]");

        if (clearFiles) {
            clearFiles.hidden =
                !transfers.some(
                    download => !ongoing(download)
                );
        }
    }
}


/* ==========================================================
   21. LIBRARY INTERACTIONS
   ========================================================== */

function libraryClick(button) {
    if (!button || !button.dataset) {
        return false;
    }

    const data = button.dataset;

    if (data.open != null) {
        const list = panel === "history"
            ? visits
            : p.bookmarks;

        const item = list?.[data.open];

        if (item?.url) {
            send("newUrl", item.url);
        }

        return true;
    }

    if (data.forget != null) {
        const item = visits?.[data.forget];

        if (item?.url) {
            send("forget", item.url);
        }

        return true;
    }

    if (data.histImport) {
        if (historyImportBusy) {
            return true;
        }

        historyImportBusy = true;
        historyImportResult = null;

        renderHistoryImport();

        send("historyImport", {
            action: "fromBrowser",
            id: data.histImport
        });

        return true;
    }

    if (data.histFile) {
        if (historyImportBusy) {
            return true;
        }

        historyImportResult = null;

        renderHistoryImport();

        send("historyImport", {
            action: "fromFile"
        });

        return true;
    }

    if (data.more) {
        visibleRows += chromeUI.pageSize;

        entries();

        return true;
    }

    if (data.file) {
        send("transfer", {
            action: data.file,
            id: data.id
        });

        return true;
    }

    if (data.clean) {
        clearTimeout(chromeClearTimer);

        if (!data.confirm) {
            data.confirm = "1";

            button.textContent =
                "Очистить без удаления файлов?";

            button.classList.add("warn");

            chromeClearTimer = setTimeout(() => {
                if (!button.isConnected) {
                    return;
                }

                delete button.dataset.confirm;

                button.textContent =
                    "Очистить список";

                button.classList.remove("warn");
            }, chromeUI.confirmDuration);

            return true;
        }

        send("transfer", {
            action: "clear"
        });

        button.textContent =
            "Очистить список";

        button.classList.remove("warn");

        delete data.confirm;

        return true;
    }

    if (data.filter) {
        if (
            !["all", "active", "done"].includes(
                data.filter
            )
        ) {
            return false;
        }

        listFilter = data.filter;

        visibleRows = chromeUI.pageSize;

        content
            .querySelectorAll("[data-filter]")
            .forEach(element => {
                element.setAttribute(
                    "aria-pressed",
                    String(element === button)
                );
            });

        entries();

        return true;
    }

    return false;
}


/* ==========================================================
   22. DOWNLOAD NOTIFICATION POSITION
   ========================================================== */

let chromeDownloadPulseTimer = 0;
let chromeToastPositionFrame = 0;

function chromePositionDownloadToasts() {
    const stack = $("#dlToastStack");

    if (!stack || !stack.children.length) {
        return;
    }

    const button =
        $('#rail [data-go="downloads"]');

    let left = 16;
    let top = 68;

    if (
        button &&
        !document.body.classList.contains("norail")
    ) {
        const bounds =
            button.getBoundingClientRect();

        if (
            bounds.width > 0 &&
            bounds.height > 0 &&
            bounds.right > 0
        ) {
            left = Math.round(bounds.right + 12);
            top = Math.round(bounds.top - 5);
        }
    }

    const stackWidth =
        stack.offsetWidth || 310;

    const stackHeight =
        stack.offsetHeight || 100;

    const maxLeft = Math.max(
        8,
        window.innerWidth - stackWidth - 12
    );

    const maxTop = Math.max(
        8,
        window.innerHeight - stackHeight - 12
    );

    stack.style.left =
        Math.max(8, Math.min(left, maxLeft)) + "px";

    stack.style.top =
        Math.max(8, Math.min(top, maxTop)) + "px";
}

function chromeQueueToastPosition() {
    if (chromeToastPositionFrame) {
        return;
    }

    chromeToastPositionFrame =
        requestAnimationFrame(() => {
            chromeToastPositionFrame = 0;

            chromePositionDownloadToasts();
        });
}

window.addEventListener(
    "resize",
    chromeQueueToastPosition,
    { passive: true }
);


/* ==========================================================
   23. DOWNLOAD TOAST
   ========================================================== */

function showDownloadToast(download) {
    if (!download || !download.name) {
        return;
    }

    const button =
        $('#rail [data-go="downloads"]');

    if (button && animateUI()) {
        clearTimeout(chromeDownloadPulseTimer);

        button.classList.remove("dlPulse");

        void button.offsetWidth;

        button.classList.add("dlPulse");

        chromeDownloadPulseTimer =
            setTimeout(() => {
                button.classList.remove("dlPulse");
            }, 700);
    }

    let stack = $("#dlToastStack");

    if (!stack) {
        stack = document.createElement("div");

        stack.id = "dlToastStack";

        stack.setAttribute(
            "aria-live",
            "polite"
        );

        stack.setAttribute(
            "aria-relevant",
            "additions"
        );

        document.body.append(stack);
    }

    if (
        download.id !== undefined &&
        download.id !== null
    ) {
        const id = String(download.id);

        for (const old of Array.from(stack.children)) {
            if (old.dataset.downloadId === id) {
                old._dlCancelTimer?.();
                old.remove();
            }
        }
    }

    while (
        stack.children.length >= chromeUI.toastLimit
    ) {
        const old = stack.lastElementChild;

        if (!old) {
            break;
        }

        old._dlCancelTimer?.();

        old.remove();
    }

    const element =
        document.createElement("button");

    element.type = "button";
    element.className = "dlToast";

    if (
        download.id !== undefined &&
        download.id !== null
    ) {
        element.dataset.downloadId =
            String(download.id);
    }

    const glyph = dlToastIcon(
        download.name,
        download.category
    );

    const status =
        download.status === "done"
            ? "Загрузка завершена"
            : download.status === "paused"
                ? "Загрузка приостановлена"
                : download.status === "stopped"
                    ? "Загрузка прервана"
                    : download.status === "canceled"
                        ? "Загрузка отменена"
                        : "Загрузка началась";

    const size =
        chromePositiveNumber(download.total);

    const description = size > 0
        ? `${status} · ${fileSize(size)}`
        : status;

    element.title =
        `${download.name}\n${description}`;

    element.setAttribute(
        "aria-label",
        `${download.name}. ${description}. Открыть загрузки`
    );

    element.innerHTML = `
        <i class="dlToastIco">
            ${icon(
                download.status === "done"
                    ? "check"
                    : glyph
            )}
        </i>

        <div class="dlToastTxt">
            <b class="dlToastName">
                ${chromeEscape(download.name)}
            </b>

            <small>
                ${chromeEscape(description)}
            </small>
        </div>
    `;

    let timer = 0;
    let removalTimer = 0;
    let dismissed = false;

    const cancelTimers = () => {
        clearTimeout(timer);
        clearTimeout(removalTimer);
    };

    const remove = () => {
        cancelTimers();

        element.remove();

        chromeQueueToastPosition();
    };

    const dismiss = () => {
        if (dismissed) {
            return;
        }

        dismissed = true;

        clearTimeout(timer);

        element.classList.add("out");

        if (!animateUI()) {
            remove();
            return;
        }

        removalTimer = setTimeout(
            remove,
            240
        );
    };

    const schedule = (
        milliseconds = chromeUI.toastDuration
    ) => {
        if (dismissed) {
            return;
        }

        clearTimeout(timer);

        timer = setTimeout(
            dismiss,
            milliseconds
        );
    };

    element._dlCancelTimer = cancelTimers;

    element.onclick = () => {
        show("downloads");

        dismiss();
    };

    element.onmouseenter = () => {
        clearTimeout(timer);
    };

    element.onmouseleave = () => {
        if (!element.matches(":focus")) {
            schedule(2000);
        }
    };

    element.onfocus = () => {
        clearTimeout(timer);
    };

    element.onblur = () => {
        schedule(2000);
    };

    element.onkeydown = event => {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();

            dismiss();
        }
    };

    stack.prepend(element);

    chromePositionDownloadToasts();

    if (animateUI()) {
        requestAnimationFrame(() => {
            if (
                element.isConnected &&
                !dismissed
            ) {
                element.classList.add("in");
            }
        });
    } else {
        element.style.transition = "none";
        element.style.animation = "none";

        element.classList.add("in");
    }

    schedule();
}


/* ==========================================================
   24. ADDITIONAL COMPONENT STYLES
   ========================================================== */

function chromeInstallComponentStyles() {
    if (
        document.getElementById(
            "chrome-component-styles"
        )
    ) {
        return;
    }

    const style = document.createElement("style");

    style.id = "chrome-component-styles";

    style.textContent = `
        /* Download speed */

        .transfer .downloadSpeed {
            display: block;

            color: var(--accent, #8ebcff);

            font-size: 11px;
            font-weight: 600;

            margin-top: 4px;

            font-variant-numeric: tabular-nums;
        }

        .transfer .downloadSpeed[hidden] {
            display: none !important;
        }

        .transfer .trim {
            flex: 1;
            min-width: 0;
        }

        .transfer[data-status="done"] > i {
            color: #77dfaf;
            background: #77dfaf13;
        }

        .transfer[data-status="paused"] > i {
            color: #ffd384;
            background: #ffd38413;
        }

        .transfer[data-status="stopped"] > i,
        .transfer[data-status="canceled"] > i {
            color: #ff879b;
            background: #ff879b13;
        }

        .transfer[data-status="paused"] progress {
            opacity: .6;
        }

        /* World clock */

        .watch.world,
        .watch.sun {
            padding: 13px 17px;

            border-radius: 19px;

            border: 1px solid #ffffff24;

            background: var(--face, #081321b8);

            box-shadow:
                inset 0 1px 0 #ffffff0d,
                0 7px 22px #00000017;
        }

        .watch .away {
            display: flex;
            flex-direction: column;
            align-items: flex-start;

            gap: 5px;

            padding-left: 13px;

            border-left: 1px solid #ffffff29;
        }

        .watch .away small {
            font-size: 11px;
            color: var(--dim, #b9c5d8);

            white-space: nowrap;
        }

        .watch .away b {
            font-size: 17px;
            font-weight: 700;

            white-space: nowrap;

            color: var(--accent, #8ebcff);

            font-variant-numeric: tabular-nums;
        }

        .watch .dayArc {
            flex-shrink: 0;

            width: 54px;
            height: 33px;

            color: #ffd48b;

            overflow: visible;
        }

        .clocks .watch.world,
        .clocks .watch.sun {
            padding: 9px 10px;
            gap: 7px;
        }

        .clocks .watch .away {
            padding-left: 6px;
            gap: 3px;
        }

        .clocks .watch .away small {
            max-width: 58px;

            overflow: hidden;
            text-overflow: ellipsis;

            font-size: 9px;
        }

        .clocks .watch .away b {
            font-size: 12px;
        }

        .clocks .watch .dayArc {
            width: 32px;
            height: 22px;
        }

        .game .watch.world,
        .game .watch.sun {
            border-radius: 12px 4px;
        }

        /* History import */

        .histImport {
            padding: 13px;

            margin-bottom: 14px;

            border-radius: 15px;

            background: #ffffff06;

            border: 1px solid var(--line, #ffffff12);
        }

        .histImportHead {
            display: flex;
            flex-direction: column;

            gap: 4px;

            margin-bottom: 10px;
        }

        .histImportHead strong {
            font-size: 14px;
            font-weight: 700;
        }

        .histImportHead span {
            color: var(--dim, #a3b0c6);

            font-size: 11px;
            line-height: 1.5;
        }

        .histImportBtns {
            display: flex;
            flex-wrap: wrap;

            gap: 6px;
        }

        .histImportBtn {
            min-height: 31px;

            padding: 6px 10px;

            border-radius: 9px;

            background: #ffffff08;

            border: 1px solid #ffffff10;

            font-size: 12px;
        }

        .histImportBtn:hover:not(:disabled) {
            background: var(--sel, #ffffff12);

            color: var(--accent, #8ebcff);
        }

        .histImportBtn.file {
            color: var(--accent, #8ebcff);
        }

        .histImportBtn svg {
            width: 15px;
            height: 15px;
        }

        .histImportMsg {
            margin-top: 10px;
            padding: 8px 10px;

            border-radius: 9px;

            color: var(--dim, #a3b0c6);

            font-size: 12px;
            line-height: 1.5;

            overflow-wrap: anywhere;

            background: #ffffff05;
        }

        .histImportMsg.ok {
            background: #66db9f10;
            color: #86e6b3;
        }

        .histImportMsg.err {
            background: #ff718812;
            color: #ff97a8;
        }

        /* Download notifications */

        #dlToastStack {
            position: fixed;

            z-index: 9999;

            display: flex;
            flex-direction: column;

            gap: 9px;

            width: min(320px, calc(100vw - 24px));

            pointer-events: none;
        }

        #dlToastStack .dlToast {
            display: flex;
            align-items: center;

            gap: 12px;

            width: 100%;
            min-height: 68px;

            padding: 12px;

            text-align: left;

            color: #f2f6ff;

            background:
                linear-gradient(
                    125deg,
                    #1a2d46f7,
                    #101827f7
                );

            border: 1px solid #ffffff1c;

            border-radius: 17px;

            box-shadow:
                0 12px 35px #00000032,
                inset 0 1px 0 #ffffff0a;

            pointer-events: auto;

            opacity: 0;

            transform:
                translateX(-15px)
                scale(.97);

            transition:
                opacity .22s ease,
                transform .28s cubic-bezier(.22,1,.36,1),
                border-color .2s ease;
        }

        #dlToastStack .dlToast.in {
            opacity: 1;

            transform:
                translateX(0)
                scale(1);
        }

        #dlToastStack .dlToast.in:hover {
            border-color:
                color-mix(
                    in srgb,
                    var(--accent, #8ebcff) 45%,
                    transparent
                );

            transform:
                translateY(-2px)
                scale(1);
        }

        #dlToastStack .dlToast.out {
            opacity: 0;

            transform:
                translateX(-10px)
                scale(.95);

            pointer-events: none;
        }

        .dlToastIco {
            display: grid;
            place-items: center;

            width: 41px;
            height: 41px;

            flex-shrink: 0;

            border-radius: 13px;

            background: var(--sel, #8ebcff18);

            color: var(--accent, #8ebcff);
        }

        .dlToastIco svg {
            width: 22px;
            height: 22px;
        }

        .dlToastTxt {
            flex: 1;
            min-width: 0;

            display: flex;
            flex-direction: column;

            gap: 5px;
        }

        .dlToastName {
            display: block;

            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;

            font-size: 13px;
            font-weight: 680;
        }

        .dlToastTxt small {
            color: #aec0d7;

            font-size: 11px;
            line-height: 1.4;
        }

        .game #dlToastStack .dlToast {
            border-radius: 15px 4px;
        }

        .game .dlToastIco {
            border-radius: 11px 3px;
        }

        /* Download button pulse */

        #rail .dlPulse svg {
            animation:
                chromeDownloadPulse
                .6s
                cubic-bezier(.22,1,.36,1);
        }

        @keyframes chromeDownloadPulse {
            0% {
                transform: translateY(0) scale(1);
            }

            30% {
                transform: translateY(-4px) scale(1.14);
            }

            60% {
                transform: translateY(3px) scale(.94);
            }

            100% {
                transform: translateY(0) scale(1);
            }
        }

        /* Secondary actions */

        #entries [data-more] {
            width: 100%;

            min-height: 40px;

            margin-top: 10px;

            border-radius: 12px;

            color: var(--accent, #8ebcff);

            background: var(--sel, #ffffff08);

            border: 1px solid var(--line, #ffffff12);
        }

        #entries [data-more]:hover {
            background-color: #ffffff10;
        }

        .listFoot [data-confirm] {
            color: #ff97a8;
            background: #ff718812;
        }

        @media (prefers-reduced-motion: reduce) {
            #dlToastStack .dlToast,
            #rail .dlPulse svg {
                animation: none !important;
                transition: none !important;
            }
        }
    `;

    document.head.append(style);
}

chromeInstallComponentStyles();


/* ==========================================================
   END OF CHROME.JS
   ========================================================== */