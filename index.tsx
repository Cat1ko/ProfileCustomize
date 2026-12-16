/*
 * Vencord userplugin: локальная кастомизация своего профиля
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import definePlugin, { OptionType } from "@utils/types";
import type { RenderModalProps } from "@vencord/discord-types";
import { Constants, FluxDispatcher, IconUtils, LocaleStore, Modal, openModal, RestAPI, showToast, TextInput, useEffect, useMemo, UserProfileSettingsStore, UserProfileStore, UserStore, useState, useStateFromStores } from "@webpack/common";
import type { ComponentType, CSSProperties, PropsWithChildren, ReactNode } from "react";

// Перевод по языку Discord: русский, украинский, для остальных английский
function tr(ru: string, en: string, uk: string) {
    const locale = LocaleStore?.locale;
    return locale === "ru" ? ru : locale === "uk" ? uk : en;
}

// Метка, по которой плагин узнаёт свою обводку
const SKU = "vc-my-profile";

const FONTS: [number, string][] = [
    [0, "Не менять"], [11, "gg sans"], [12, "Tempo"], [3, "Sakura"], [4, "Jellybean"],
    [6, "Modern"], [7, "Medieval"], [8, "8Bit"], [10, "Vampyre"]
];
const EFFECTS = ["Solid", "Gradient", "Neon", "Toon", "Pop", "Glow"];

const isColor = (value: string) => parseColor(value) !== null || tr("Нужен цвет вида #RRGGBB", "Use a color like #RRGGBB", "Потрібен колір виду #RRGGBB");
const isOptionalColor = (value: string) => !value.trim() || isColor(value);
const onStyleChange = () => applyStyles();

const settings = definePluginSettings({
    // Код, который последним отправлен в «О себе»
    published: {
        type: OptionType.CUSTOM,
        default: "" as string
    },
    history: {
        type: OptionType.CUSTOM,
        default: {} as Record<string, string[]>
    },
    avatarUrl: {
        type: OptionType.STRING,
        get description() { return tr("Ссылка на анимированный аватар (GIF)", "Animated avatar link (GIF)", "Посилання на анімований аватар (GIF)"); },
        default: ""
    },
    nameFont: {
        type: OptionType.NUMBER,
        get description() { return tr("Номер шрифта имени (0 = не менять)", "Name font number (0 = default)", "Номер шрифту імені (0 = не змінювати)"); },
        default: 0,
        isValid: (value: number) => FONTS.some(([id]) => id === value) || tr("Такого шрифта нет", "No such font", "Такого шрифту немає"),
        onChange: onStyleChange
    },
    nameEffect: {
        type: OptionType.NUMBER,
        get description() { return tr("Номер эффекта имени (от 1 до 6)", "Name effect number (1 to 6)", "Номер ефекту імені (від 1 до 6)"); },
        default: 1,
        isValid: (value: number) => !!EFFECTS[value - 1] || tr("Номер должен быть от 1 до 6", "The number must be 1 to 6", "Номер має бути від 1 до 6"),
        onChange: onStyleChange
    },
    nameColor1: {
        type: OptionType.STRING,
        get description() { return tr("Первый цвет имени", "First name color", "Перший колір імені"); },
        default: "#e0282e",
        isValid: isColor,
        onChange: onStyleChange
    },
    nameColor2: {
        type: OptionType.STRING,
        get description() { return tr("Второй цвет имени", "Second name color", "Другий колір імені"); },
        default: "#ff9a9a",
        isValid: isColor,
        onChange: onStyleChange
    },
    bannerUrl: {
        type: OptionType.STRING,
        get description() { return tr("Ссылка на баннер (PNG, JPG, GIF)", "Banner link (PNG, JPG, GIF)", "Посилання на банер (PNG, JPG, GIF)"); },
        default: ""
    },
    decorationUrl: {
        type: OptionType.CUSTOM,
        default: "" as string
    },
    primaryColor: {
        type: OptionType.STRING,
        get description() { return tr("Основной цвет профиля, например #5865F2", "Primary profile color, e.g. #5865F2", "Основний колір профілю, наприклад #5865F2"); },
        default: "",
        isValid: isOptionalColor
    },
    accentColor: {
        type: OptionType.STRING,
        get description() { return tr("Второй цвет профиля, например #EB459E", "Second profile color, e.g. #EB459E", "Другий колір профілю, наприклад #EB459E"); },
        default: "",
        isValid: isOptionalColor
    }
});

// Каталог рамок: свои анимированные SVG, без внешних ссылок. Аватар занимает круг радиусом 50
const svg = (body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${body}</svg>`)}`;
const spin = (body: string, sec: number, from = 0, to = 360) =>
    `<g>${body}<animateTransform attributeName="transform" type="rotate" from="${from} 60 60" to="${to} 60 60" dur="${sec}s" repeatCount="indefinite"/></g>`;
const ring = (color: string, width: number, extra = "") =>
    `<circle cx="60" cy="60" r="54" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
const around = (count: number, shape: (i: number) => string) => Array.from({ length: count }, (_, i) =>
    `<g transform="rotate(${i * 360 / count} 60 60) translate(60 6)">${shape(i)}</g>`).join("");
const pulse = (sec: number, delay: number) =>
    `<animate attributeName="opacity" values="1;.25;1" dur="${sec}s" begin="-${delay}s" repeatCount="indefinite"/>`;
const path = (d: string, color: string, extra = "") => `<path d="${d}" fill="${color}">${extra}</path>`;

// Ушки подёргиваются, правое повторяет левое зеркально
const anim = (type: string, values: string, sec: number, delay = 0) =>
    `<animateTransform attributeName="transform" type="${type}" values="${values}" dur="${sec}s" begin="-${delay}s" repeatCount="indefinite"/>`;
const mirror = (body: string) => `<g transform="translate(120 0) scale(-1 1)">${body}</g>`;
const catEar = (fill: string, inner: string, line: string, delay: number) =>
    `<g><path d="M12 46Q4 16 12 5Q16 0 23 3Q40 7 51 13Q24 22 12 46Z" fill="${fill}" stroke="${line}" stroke-width="2.5" stroke-linejoin="round"/><path d="M16 33Q11 17 16 8Q29 9 41 14Q25 20 16 33Z" fill="${inner}"/>${anim("rotate", "0 30 25;0 30 25;0 30 25;0 30 25;-10 30 25;6 30 25;0 30 25", 2.8, delay)}</g>`;
const cat = (fill: string, inner: string, line: string) =>
    svg(catEar(fill, inner, line, 0) + mirror(catEar(fill, inner, line, .12)));
const bunnyEar = `<g><g transform="rotate(-24 36 24)"><ellipse cx="36" cy="23" rx="10" ry="21" fill="#fff" stroke="#c9ccd1" stroke-width="2"/><ellipse cx="36" cy="23" rx="4.5" ry="14" fill="#ffb3c8"/></g>${anim("rotate", "0 40 38;-7 40 38;0 40 38", 1.8)}</g>`;
const horn = `<path d="M25 25Q8 16 14 2Q22 14 42 13Z" fill="#ed4245" stroke="#8f1d20" stroke-width="2.5" stroke-linejoin="round"/>`;

// Мягкое свечение и градиент для рамок
const glow = `<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter>`;
const grad = (id: string, a: string, b: string) => `<linearGradient id="${id}"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

const FRAMES = new Map<string, { name(): string; src: string; }>([
    ["cat-black", {
        name: () => tr("Чёрные ушки", "Black cat ears", "Чорні вушка"),
        src: cat("#2b2d31", "#ff8fb1", "#111214")
    }],
    ["cat-white", {
        name: () => tr("Белые ушки", "White cat ears", "Білі вушка"),
        src: cat("#ffffff", "#ffb3c8", "#a9adb3")
    }],
    ["cat-pink", {
        name: () => tr("Розовые ушки", "Pink cat ears", "Рожеві вушка"),
        src: cat("#ff8fc7", "#fff0f6", "#c2417a")
    }],
    ["cat-ginger", {
        name: () => tr("Рыжие ушки", "Ginger cat ears", "Руді вушка"),
        src: cat("#f5a03c", "#ffe3c2", "#9c5210")
    }],
    ["bunny", {
        name: () => tr("Зайка", "Bunny", "Зайчик"),
        src: svg(bunnyEar + mirror(bunnyEar))
    }],
    ["devil", {
        name: () => tr("Дьяволёнок", "Little devil", "Чортик"),
        src: svg(ring("#ed4245", 3, 'opacity=".7"') + `<g>${horn}${mirror(horn)}${anim("translate", "0 0;0 -2;0 0", 1.4)}</g>`)
    }],
    ["halo", {
        name: () => tr("Нимб", "Halo", "Німб"),
        src: svg(`<g fill="none"><ellipse cx="60" cy="10" rx="32" ry="8" stroke="#ffe27a" stroke-width="9" opacity=".35"/><ellipse cx="60" cy="10" rx="32" ry="8" stroke="#ffc933" stroke-width="4"/>${anim("translate", "0 0;0 3;0 0", 2.4)}</g>`)
    }],
    ["crown", {
        name: () => tr("Корона", "Crown", "Корона"),
        src: svg(`<g><path d="M36 19 33 3 48 11 60 1 72 11 87 3 84 19Q60 11 36 19Z" fill="#ffcc33" stroke="#a86f00" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="10" r="3" fill="#ed4245"/><circle cx="46" cy="13" r="2" fill="#5865f2"/><circle cx="74" cy="13" r="2" fill="#57f287"/>${anim("rotate", "-4 60 18;4 60 18;-4 60 18", 3)}</g>`)
    }],
    ["santa", {
        name: () => tr("Шапка Санты", "Santa hat", "Шапка Санти"),
        src: svg(`<path d="M26 24Q48-4 82 5Q104 14 106 40L94 36Q90 20 76 18Z" fill="#d83c3e"/><path d="M26 27Q48 7 84 17" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/><g><circle cx="103" cy="43" r="8" fill="#fff"/>${anim("rotate", "-8 98 30;10 98 30;-8 98 30", 1.8)}</g>`)
    }],
    ["headphones", {
        name: () => tr("Наушники", "Headphones", "Навушники"),
        src: svg(`<path d="M9 60a51 51 0 0 1 102 0" fill="none" stroke="#2b2d31" stroke-width="7"/><g fill="#5865f2" stroke="#2b2d31" stroke-width="3"><rect x="2" y="47" width="17" height="32" rx="8">${pulse(1, 0)}</rect><rect x="101" y="47" width="17" height="32" rx="8">${pulse(1, .5)}</rect></g>`)
    }],
    ["lightning", {
        name: () => tr("Молнии", "Lightning", "Блискавки"),
        src: svg(ring("#4de1ff", 2) + spin(around(7, i => path("M1-7-5 1H0L-2 7 5-2H0Z", "#ffe14d", pulse(.6, i * .17))), 6))
    }],
    ["bubbles", {
        name: () => tr("Пузыри", "Bubbles", "Бульбашки"),
        src: svg([[10, 7], [22, 4], [6, 3], [110, 6], [98, 4], [114, 3]].map(([x, r], i) => `<circle cx="${x}" r="${r}" fill="#8fd3ff" fill-opacity=".35" stroke="#4da6ff" stroke-width="1.5"><animate attributeName="cy" values="112;14" dur="${2.5 + i % 3}s" begin="-${i * .7}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="${2.5 + i % 3}s" begin="-${i * .7}s" repeatCount="indefinite"/></circle>`).join(""))
    }],
    ["galaxy", {
        name: () => tr("Галактика", "Galaxy", "Галактика"),
        src: svg(ring("#7b5cff", 4, 'opacity=".8"') + `<g transform="rotate(-25 60 60)">${[0, 2, 4].map(t => `<circle r="${6 - t / 2}" fill="${["#ffd54a", "#4de1ff", "#ff6ad5"][t / 2]}"><animateMotion path="M3 60a57 19 0 1 0 114 0a57 19 0 1 0-114 0" dur="6s" begin="-${t}s" repeatCount="indefinite"/></circle>`).join("")}</g>`)
    }],
    ["neon", {
        name: () => tr("Неон", "Neon", "Неон"),
        src: svg(`<linearGradient id="g"><stop stop-color="#00f0ff"/><stop offset="1" stop-color="#ff00d4"/></linearGradient>${ring("url(#g)", 2, 'opacity=".4"')}${spin(ring("url(#g)", 7, 'stroke-dasharray="110 59.6" stroke-linecap="round"'), 3)}`)
    }],
    ["rainbow", {
        name: () => tr("Радуга", "Rainbow", "Веселка"),
        src: svg(spin(["#ff4d4d", "#ffa63d", "#ffe14d", "#4dd66b", "#4da6ff", "#a64dff"].map((c, i) =>
            ring(c, 6, `stroke-dasharray="57 282.3" stroke-dashoffset="${-i * 56.55}"`)).join(""), 4))
    }],
    ["stars", {
        name: () => tr("Звёзды", "Stars", "Зірки"),
        src: svg(ring("#ffd54a", 1.5) + spin(around(8, i => path("M0-6 1.8-1.8 6 0 1.8 1.8 0 6-1.8 1.8-6 0-1.8-1.8Z", "#ffd54a", pulse(1.6, i * .2))), 12))
    }],
    ["fire", {
        name: () => tr("Пламя", "Flame", "Полум’я"),
        src: svg(ring("#ff6a00", 4) + around(20, i => path("M0-6C6 0 4 5 0 5S-6 0 0-6Z", i % 2 ? "#ffc53d" : "#ff6a00", pulse(.7, i * .13))))
    }],
    ["sakura", {
        name: () => tr("Сакура", "Sakura", "Сакура"),
        src: svg(ring("#ff9ec4", 2) + spin(around(10, i => `<g transform="rotate(${i * 47})">${path("M0-6C7-3 4 5 0 6-4 5-7-3 0-6Z", i % 2 ? "#ffc1d9" : "#ff86b5")}</g>`), 14))
    }],
    ["snow", {
        name: () => tr("Снег", "Snow", "Сніг"),
        src: svg(ring("#8fd3ff", 2) + spin(around(18, i => `<circle r="${i % 3 ? 2.5 : 4.5}" fill="#8fd3ff">${pulse(2, i * .3)}</circle>`), 20))
    }],
    ["hearts", {
        name: () => tr("Сердца", "Hearts", "Серця"),
        src: svg(spin(around(9, i => path("M0 5C-9-1-4-9 0-3 4-9 9-1 0 5Z", "#ff4d6d", pulse(1.2, i * .13))), 10, 360, 0))
    }],
    ["aurora", {
        name: () => tr("Аврора", "Aurora", "Аврора"),
        src: svg(glow + grad("a", "#3dffb0", "#7b5cff") + grad("c", "#00d5ff", "#ff6ad5")
            + spin(ring("url(#a)", 9, 'stroke-dasharray="150 189.3" stroke-linecap="round" filter="url(#b)"'), 5)
            + spin(ring("url(#c)", 6, 'stroke-dasharray="100 239.3" stroke-linecap="round" filter="url(#b)"'), 3.5, 360, 0)
            + spin(ring("url(#a)", 2, 'stroke-dasharray="80 89.65" stroke-linecap="round"'), 4))
    }],
    ["comet", {
        name: () => tr("Комета", "Comet", "Комета"),
        src: svg(glow + ring("#4da6ff", 1, 'opacity=".25"') + spin([150, 110, 75, 45, 20].map((len, i) =>
            ring("#8fd3ff", 1.5 + i, `stroke-dasharray="${len} ${339.3 - len}" stroke-dashoffset="${len}" stroke-linecap="round" opacity="${.2 + i * .15}"`)).join("")
            + `<circle cx="114" cy="60" r="6" fill="#4de1ff" filter="url(#b)"/><circle cx="114" cy="60" r="3.5" fill="#fff"/>`, 2.4))
    }],
    ["fireflies", {
        name: () => tr("Светлячки", "Fireflies", "Світлячки"),
        src: svg(glow + around(11, i => `<g><g opacity="1"><circle r="5" fill="#d7ff4d" filter="url(#b)"/><circle r="1.8" fill="#fffbd1"/>${pulse(1.5 + i % 3 * .5, i * .37)}</g>${anim("translate", "0 0;4 3;-2 5;-4 1;0 0", 3 + i % 4, i * .6)}</g>`))
    }],
    ["leaves", {
        name: () => tr("Венок", "Wreath", "Вінок"),
        src: svg(ring("#5b8c3e", 2.5) + around(18, i => `<g>${path("M0 0Q6-8 14-2Q8 6 0 0Z", i % 2 ? "#7cc457" : "#4f9a45")}${anim("rotate", "-18;14;-18", 2.4, i * .14)}</g>`)
            + around(3, () => `<circle r="4" fill="#ff86b5"/><circle r="1.5" fill="#ffe14d"/>`))
    }],
    ["kitsune", {
        name: () => tr("Лисий огонь", "Fox fire", "Лисячий вогонь"),
        src: svg(glow + grad("f", "#7df9ff", "#6a5cff")
            + spin(ring("url(#f)", 5, 'stroke-dasharray="120 49.65" stroke-linecap="round" filter="url(#b)"'), 6)
            + catEar("#fff", "#7df9ff", "#6a5cff", 0) + mirror(catEar("#fff", "#7df9ff", "#6a5cff", .2))
            + [[9, 82], [111, 82], [28, 108], [92, 108]].map(([x, y], i) => `<g transform="translate(${x} ${y})"><g>${path("M0-13C3-6 8-3 7 3A7 7 0 0 1-7 3C-8-3-2-5 0-13Z", "url(#f)", 'filter="url(#b)"')}${path("M0-5C2-1 4 1 3 3A3 3 0 0 1-3 3C-4 0 0-1 0-5Z", "#fff")}${anim("translate", "0 0;0 -6;0 0", 1.8, i * .45)}</g></g>`).join(""))
    }],
    ["butterflies", {
        name: () => tr("Бабочки", "Butterflies", "Метелики"),
        src: svg(glow + grad("p", "#ffb3ec", "#8a6bff") + ring("url(#p)", 2.5)
            + spin([0, 130, 235].map((deg, i) => `<g transform="rotate(${deg} 60 60) translate(60 7) scale(${1 - i * .18})"><g>${path("M0 0C-4-12-16-9-11-1C-15 6-5 10 0 2C5 10 15 6 11-1C16-9 4-12 0 0Z", "url(#p)", 'stroke="#fff" stroke-width="1"')}${anim("scale", "1 1;.25 1;1 1", .5, i * .17)}</g></g>`).join(""), 9)
            + around(12, i => `<circle r="1.5" fill="#fff">${pulse(1.4, i * .29)}</circle>`))
    }],
    ["crystals", {
        name: () => tr("Кристаллы", "Crystals", "Кристали"),
        src: svg(glow + grad("i", "#e8fbff", "#4da6ff") + ring("#8fd3ff", 4, 'filter="url(#b)"') + ring("#e8fbff", 1.5)
            + [200, 225, 250, 20, 45, 70].map((deg, i) => `<g transform="rotate(${deg} 60 60) translate(60 8)">${path(i % 3 === 1 ? "M0-8 6 4 0 10-6 4Z" : "M0-5 4 3 0 7-4 3Z", "url(#i)", 'stroke="#fff" stroke-width=".8"')}</g>`).join("")
            + spin(around(6, i => `<g>${path("M0-5 1-1 5 0 1 1 0 5-1 1-5 0-1-1Z", "#fff")}${pulse(1.2, i * .4)}</g>`), 16))
    }]
]);

// Украшение бывает только из каталога
const frameSrc = (value: string) => value.startsWith("frame:") ? FRAMES.get(value.slice(6))?.src ?? "" : "";

// Загруженные файлы лежат в локальной базе Vencord, в настройках только метка "file:..."
const FILES_KEY = "MyProfile_files";
let files: Record<string, string> = {};
const resolve = (value: string) => value.startsWith("file:") ? files[value] ?? ""
    : value.startsWith("frame:") ? FRAMES.get(value.slice(6))?.src ?? ""
        : value.trim();

function pickFile(onDone: (id: string) => void) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/gif,image/jpeg,image/webp";
    input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) {
            showToast({ text: tr("Файл больше 8 МБ", "The file is larger than 8 MB", "Файл більший за 8 МБ"), variant: "critical" });
            return;
        }
        const reader = new FileReader();
        reader.onerror = () => showToast({ text: tr("Не удалось прочитать файл", "Could not read the file", "Не вдалося прочитати файл"), variant: "critical" });
        reader.onload = async () => {
            const id = `file:${Date.now()}`;
            const data = reader.result as string;
            try {
                // update не затирает ранее сохранённые файлы, даже если они ещё не прочитаны
                await DataStore.update<Record<string, string>>(FILES_KEY, old => ({ ...old, [id]: data }));
                files[id] = data;
                onDone(id);
            } catch {
                showToast({ text: tr("Не удалось сохранить файл", "Could not save the file", "Не вдалося зберегти файл"), variant: "critical" });
            }
        };
        reader.readAsDataURL(file);
    };
    input.click();
}

// Только предупреждение: список Vencord не учитывает поддомены и собственные разрешения Discord
async function warnIfBlocked(link: string) {
    if (IS_WEB) return;
    try {
        if (!await VencordNative.csp.isDomainAllowed(link, ["img-src"]))
            showToast({ text: tr("Если картинка не появилась, сайт заблокирован. Используйте catbox, imgur или файл", "If the image is missing, the site is blocked. Use catbox, imgur or a file", "Якщо картинка не з’явилася, сайт заблоковано. Використайте catbox, imgur або файл"), variant: "critical" });
    } catch (e) {
        console.error("[ProfileCustomize]", e);
    }
}

// Удаляет файлы, которых больше нет ни в настройках, ни в истории
async function cleanFiles() {
    const { avatarUrl, decorationUrl, bannerUrl, history } = settings.store;
    const used = new Set([avatarUrl, decorationUrl, bannerUrl, ...Object.values(history).flatMap(list => [...list])]);
    const keep = (all: Record<string, string> = {}) =>
        Object.fromEntries(Object.entries(all).filter(([id]) => used.has(id)));

    files = keep(files);
    try {
        await DataStore.update<Record<string, string>>(FILES_KEY, keep);
    } catch {
        showToast({ text: tr("Не удалось удалить старые файлы", "Could not delete old files", "Не вдалося видалити старі файли"), variant: "critical" });
    }
}

const isMe = (id?: string) => !!id && id === UserStore.getCurrentUser()?.id;

// Код в «О себе»: невидимые символы, внутри MP|баннер|аватар|обводка|стиль|цвета
const HOSTS: Record<string, string> = { c: "https://files.catbox.moe/", i: "https://i.imgur.com/" };
const REMOTE_KEY = "MyProfile_remote";

interface Shared { b: string; a: string; d: string; n: string; t: string; }
let remote: Record<string, Shared> = {};

// Ссылки от других людей разрешены только на catbox и imgur
function shorten(value: string) {
    const url = value.trim();
    // Рамка из каталога передаётся как *название
    if (url.startsWith("frame:")) return FRAMES.has(url.slice(6)) ? "*" + url.slice(6) : "";
    for (const [key, host] of Object.entries(HOSTS))
        if (url.startsWith(host) && /^[\w-]+\.(png|apng|gif|jpe?g|webp)$/i.test(url.slice(host.length)))
            return key + url.slice(host.length);
    return "";
}

function expand(code = "") {
    const url = (HOSTS[code[0]] ?? "") + code.slice(1);
    return !url.startsWith("frame:") && shorten(url) ? url : "";
}

function decode(bio?: string): Shared | null {
    const hidden = Array.from(bio ?? "")
        .map(ch => ch.codePointAt(0)! - 0xE0000)
        .filter(n => n >= 0x20 && n <= 0x7E);
    const match = String.fromCharCode(...hidden).match(/MP\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (!match) return null;
    const [, b, a, d, n, t] = match;
    return { b: expand(b), a: expand(a), d: d.startsWith("*") ? FRAMES.get(d.slice(1))?.src ?? "" : "", n, t };
}

// Наш прежний код в «О себе»: «MP|» и пять частей, всё невидимыми символами. Чужие коды не трогаем
const OLD_CODE = /\u{E004D}\u{E0050}\u{E007C}(?:[\u{E0020}-\u{E007B}\u{E007D}\u{E007E}]*\u{E007C}){5}/gu;

// Всё, что могут увидеть другие. Пустая строка, если показывать нечего
function buildCode() {
    const st = settings.store;
    const links = [st.bannerUrl, st.avatarUrl, st.decorationUrl.startsWith("frame:") ? st.decorationUrl : ""].map(shorten);
    const style = makeStyle(st.nameFont, st.nameEffect, st.nameColor1, st.nameColor2);
    const color = (c: string) => (parseColor(c) ?? 0xffffff).toString(16).padStart(6, "0");
    const name = style ? [style.fontId, style.effectId, color(st.nameColor1), color(st.nameColor2)].join(".") : "";
    const colors = parseColor(st.primaryColor) !== null && parseColor(st.accentColor) !== null
        ? `${color(st.primaryColor)}.${color(st.accentColor)}` : "";
    if (![...links, name, colors].some(Boolean)) return "";
    const text = `MP|${links.join("|")}|${name}|${colors}|`;
    return Array.from(text, ch => String.fromCodePoint(ch.charCodeAt(0) + 0xE0000)).join("");
}

async function sendCode() {
    const me = UserStore.getCurrentUser().id;
    // Берём свежее «О себе» с сервера, чтобы не затереть ваш текст
    const { body } = await RestAPI.get({
        url: Constants.Endpoints.USER_PROFILE(me),
        query: { with_mutual_guilds: false }
    });
    const bio: unknown = body?.user_profile?.bio ?? body?.user?.bio;
    if (typeof bio !== "string") throw new Error("Discord не вернул «О себе»");

    const code = buildCode();
    const next = bio.replace(OLD_CODE, "") + code;
    if (next !== bio) {
        const extra = [...next].length - 190;
        if (extra > 0) {
            showToast({ text: tr("Сократите «О себе», символов лишних", "Shorten About Me, extra characters", "Скоротіть «Про себе», зайвих символів") + `: ${extra}`, variant: "critical" });
            return;
        }
        await RestAPI.patch({ url: Constants.Endpoints.USER_PROFILE("@me"), body: { bio: next } });
        // Обновляем «О себе» и в открытом клиенте
        if (body.user_profile) body.user_profile.bio = next;
        if (body.user) body.user.bio = next;
        FluxDispatcher.dispatch({ type: "USER_PROFILE_FETCH_SUCCESS", userProfile: body });
        showToast({ text: tr("Изменения отправлены друзьям", "Changes sent to friends", "Зміни надіслано друзям"), variant: "success" });
    }
    settings.store.published = code;
}

// Запросы идут по очереди, чтобы быстрые изменения не обогнали друг друга
let queue: Promise<void> = Promise.resolve();
function publish() {
    queue = queue.then(sendCode).catch(e => {
        console.error("[ProfileCustomize]", e);
        showToast({ text: tr("Не удалось обновить «О себе», попробуйте позже", "Could not update About Me, try later", "Не вдалося оновити «Про себе», спробуйте пізніше"), variant: "critical" });
    });
}

function parseColor(value: string) {
    const hex = value.trim().replace("#", "");
    return /^[0-9a-f]{6}$/i.test(hex) ? parseInt(hex, 16) : null;
}

// Возвращает null, если шрифт не выбран или его нет в списке (код мог прийти от кого угодно)
function makeStyle(font: number, effect: number, color1 = "", color2 = ""): NameStyle | null {
    if (!font || !FONTS.some(([id]) => id === font)) return null;
    const effectId = EFFECTS[effect - 1] ? effect : 1;
    const colors = (effectId === 2 ? [color1, color2] : [color1]).map(c => parseColor(c) ?? 0xffffff);
    return { fontId: font, effectId, colors };
}

// Меняет стиль имени только в памяти вашего клиента. style = null возвращает настоящий стиль.
// true, если что-то изменилось
function setNameStyle(userId: string, style: NameStyle | null) {
    const user = UserStore.getUser(userId) as any;
    if (!user) return false;

    const saved = overrides.get(userId);
    // Если Discord успел прислать новые данные, в user лежит уже не наш объект
    const ours = !!saved && user.displayNameStyles === saved.applied;

    if (!style) {
        if (!saved) return false;
        if (ours) user.displayNameStyles = saved.original;
        overrides.delete(userId);
        return ours;
    }

    if (ours && JSON.stringify(saved.applied) === JSON.stringify(style)) return false;
    overrides.set(userId, { original: ours ? saved.original : user.displayNameStyles, applied: style });
    user.displayNameStyles = style;
    return true;
}

// Применяет ваш стиль и стили из чужих кодов, убирает те, что больше не нужны
function applyStyles() {
    if (!started) return;
    const me = UserStore.getCurrentUser()?.id;
    const ids = new Set([...Object.keys(remote), ...overrides.keys()]);
    if (me) ids.add(me);

    let changed = false;
    for (const id of ids) {
        const { nameFont, nameEffect, nameColor1, nameColor2 } = settings.store;
        const [font, effect, c1, c2] = remote[id]?.n.split(".") ?? [];
        const style = id === me
            ? makeStyle(nameFont, nameEffect, nameColor1, nameColor2)
            : makeStyle(Number(font), Number(effect), c1, c2);
        if (setNameStyle(id, style)) changed = true;
    }

    if (changed) UserStore.emitChange();
}

// Запоминаем код человека, когда Discord загружает его профиль
function onProfile(event: any) {
    const id = event.userProfile?.user?.id ?? event.user?.id;
    if (!id || isMe(id)) return;
    setTimeout(() => {
        const profile = UserProfileStore.getUserProfile(id);
        if (!started || !profile) return;

        const data = decode(profile.bio);
        if (JSON.stringify(data) === JSON.stringify(remote[id] ?? null)) {
            // Пользователя могло не быть в кэше, когда стили применялись при запуске
            applyStyles();
            return;
        }
        if (data) remote[id] = data;
        else delete remote[id];

        DataStore.set(REMOTE_KEY, remote);
        applyStyles();
        UserStore.emitChange();
    });
}

// Обёртка раздела из самого Discord, подставляется патчем
let Section: ComponentType<PropsWithChildren<{ heading: string; }>> | null = null;

// Похожие шрифты для предпросмотра (пакеты @fontsource)
const PREVIEW_FONTS: Record<number, [pkg: string, family: string]> = {
    12: ["zilla-slab", "Zilla Slab"], 3: ["cherry-bomb-one", "Cherry Bomb One"],
    4: ["chicle", "Chicle"], 6: ["museomoderno", "MuseoModerno"],
    7: ["medievalsharp", "MedievalSharp"], 8: ["pixelify-sans", "Pixelify Sans"],
    10: ["grenze-gotisch", "Grenze Gotisch"]
};

function loadFonts() {
    for (const [pkg] of Object.values(PREVIEW_FONTS)) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = `https://cdn.jsdelivr.net/npm/@fontsource/${pkg}@5.2.5/index.css`;
        link.dataset.vcMyProfile = "";
        document.head.append(link);
    }
}

interface NameStyle { fontId: number; effectId: number; colors: number[]; }
const overrides = new Map<string, { original: unknown; applied: NameStyle; }>();
let started = false;
// Нужен, чтобы предпросмотр мог получить настоящий аватар в обход патча
let useOriginalAvatar = false;

const STYLE = `
.vc-pc-card { width: 100%; min-width: 214px; box-sizing: border-box; border-radius: 12px; overflow: hidden; background: var(--background-mod-subtle); border: 1px solid var(--border-subtle); color: var(--text-default); animation: vc-pc-in .35s ease both; }
.vc-pc-banner { height: 72px; transition: background .3s; }
.vc-pc-banner img { width: 100%; height: 100%; object-fit: cover; display: block; animation: vc-pc-fade .3s ease; }
.vc-pc-head { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 0 12px 12px; }
.vc-pc-avatar { margin-top: -32px; padding: 4px; border-radius: 50%; background: var(--background-base-lowest); transition: transform .2s cubic-bezier(.3,1.6,.6,1); }
.vc-pc-avatar:hover { transform: scale(1.07) rotate(-3deg); }
.vc-pc-rows { display: flex; flex-direction: column; gap: 2px; padding: 6px; border-top: 1px solid var(--border-subtle); }
.vc-pc-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: 0; border-radius: 8px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; animation: vc-pc-in .35s ease backwards; transition: background .15s, transform .1s; }
.vc-pc-row:hover, .vc-pc-row:focus-visible { background: var(--background-mod-subtle); }
.vc-pc-row:active { transform: scale(.97); }
.vc-pc-icon { display: flex; flex: none; justify-content: center; align-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--background-mod-subtle); font-size: 15px; font-weight: 700; transition: background .2s, color .2s, transform .25s cubic-bezier(.3,1.6,.6,1); }
.vc-pc-row:hover .vc-pc-icon { background: var(--brand-500, #5865f2); color: #fff; transform: scale(1.1) rotate(-8deg); }
.vc-pc-text { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; }
.vc-pc-text small { display: block; font-size: 12px; font-weight: 400; color: var(--text-muted); }
.vc-pc-arrow { color: var(--text-muted); font-size: 20px; transition: transform .2s; }
.vc-pc-row:hover .vc-pc-arrow { transform: translateX(4px); }
.vc-pc-share { width: 100%; padding: 10px 8px; border: 0; border-top: 1px solid var(--border-subtle); background: transparent; color: var(--text-muted); font: inherit; font-size: 12px; cursor: pointer; transition: background .2s, color .2s; }
.vc-pc-share:hover { background: var(--background-mod-subtle); }
.vc-pc-share[data-outdated="true"] { background: var(--brand-500, #5865f2); color: #fff; font-weight: 600; }
.vc-pc-choice { display: flex; justify-content: center; align-items: center; overflow: hidden; border-radius: 8px; border: 2px solid var(--border-subtle); background: var(--background-mod-subtle); color: var(--text-default); cursor: pointer; transition: transform .15s, border-color .15s, box-shadow .15s; }
.vc-pc-choice:hover { transform: translateY(-3px); box-shadow: 0 6px 14px rgb(0 0 0 / 18%); }
.vc-pc-choice:active { transform: scale(.95); }
.vc-pc-choice[aria-pressed="true"] { border-color: var(--brand-500, #5865f2); box-shadow: 0 0 0 2px var(--brand-500, #5865f2); }
.vc-pc-catalog { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; max-height: 420px; overflow-y: auto; padding: 4px; }
.vc-pc-frame { flex-direction: column; gap: 10px; min-height: 120px; padding: 12px 4px 8px; font-size: 12px; }
.vc-pc-stage { display: flex; justify-content: center; align-items: center; flex: 1 1 240px; min-height: 220px; padding: 16px; border-radius: 12px; border: 1px solid var(--border-subtle); background: var(--background-mod-subtle); }
.vc-pc-pop { display: flex; justify-content: center; width: 100%; animation: vc-pc-pop .3s cubic-bezier(.3,1.6,.6,1); }
@keyframes vc-pc-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes vc-pc-fade { from { opacity: 0; } }
@keyframes vc-pc-pop { from { opacity: 0; transform: scale(.85); } }
@media (prefers-reduced-motion: reduce) { [class^="vc-pc-"], [class^="vc-pc-"] * { animation: none !important; transition: none !important; } }
`;

function loadStyle() {
    const style = document.createElement("style");
    style.dataset.vcMyProfile = "";
    style.textContent = STYLE;
    document.head.append(style);
}

function removeAssets() {
    document.querySelectorAll("[data-vc-my-profile]").forEach(el => el.remove());
}

function getDiscordAvatar() {
    useOriginalAvatar = true;
    try {
        return IconUtils.getUserAvatarURL(UserStore.getCurrentUser(), true);
    } finally {
        useOriginalAvatar = false;
    }
}

type Draft = typeof DEFAULTS;
const DEFAULTS = {
    avatarUrl: "", decorationUrl: "", bannerUrl: "",
    nameFont: 0, nameEffect: 1, nameColor1: "#e0282e", nameColor2: "#ff9a9a"
};
const KEYS = Object.keys(DEFAULTS) as (keyof Draft)[];
type Kind = "name" | "avatar" | "decoration" | "banner";

function NamePreview({ draft, size }: { draft: Draft; size: number; }) {
    const user = UserStore.getCurrentUser() as any;
    const { nameEffect: effect, nameColor1: a, nameColor2: b } = draft;
    const shadows: Record<number, string> = {
        3: `0 0 4px ${a}, 0 0 12px ${a}`, 5: `3px 3px 0 ${b}`, 6: `0 0 8px ${b}`
    };
    const style: CSSProperties = !draft.nameFont ? { color: "var(--text-default)" }
        : effect === 2 ? { color: "transparent", backgroundClip: "text", backgroundImage: `linear-gradient(90deg, ${a}, ${b})` }
            : { color: a, textShadow: shadows[effect], WebkitTextStroke: effect === 4 ? `1px ${b}` : undefined };

    return <span style={{ fontSize: size, fontWeight: 400, fontFamily: PREVIEW_FONTS[draft.nameFont] ? `"${PREVIEW_FONTS[draft.nameFont][1]}"` : undefined, ...style }}>{user.globalName ?? user.username}</span>;
}

function Avatar({ draft, size }: { draft: Draft; size: number; }) {
    return (
        <div style={{ position: "relative", width: size, height: size }}>
            <img
                src={resolve(draft.avatarUrl) || getDiscordAvatar()}
                style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }}
            />
            {frameSrc(draft.decorationUrl) && <img
                src={frameSrc(draft.decorationUrl)}
                style={{ position: "absolute", width: size * 1.2, height: size * 1.2, top: -size * 0.1, left: -size * 0.1 }}
            />}
        </div>
    );
}

function Preview({ kind, draft, big }: { kind: Kind; draft: Draft; big?: boolean; }) {
    if (kind === "name") return <NamePreview draft={draft} size={big ? 32 : 20} />;
    if (kind !== "banner") return <Avatar draft={draft} size={big ? 120 : 56} />;
    return resolve(draft.bannerUrl)
        ? <img src={resolve(draft.bannerUrl)} style={{ width: "100%", height: big ? 160 : "100%", objectFit: "cover", borderRadius: 8 }} />
        : <span style={{ color: "var(--text-muted)" }}>{tr("Нет баннера", "No banner", "Немає банера")}</span>;
}

function Choice({ label, selected, onClick }: { label: ReactNode; selected: boolean; onClick(): void; }) {
    return (
        <button className="vc-pc-choice" aria-pressed={selected} onClick={onClick} style={{ height: typeof label === "string" ? 44 : 72 }}>
            {label}
        </button>
    );
}

const title = (kind: Kind) => ({
    name: tr("Сменить стиль имени", "Change name style", "Змінити стиль імені"),
    avatar: tr("Сменить анимированный аватар", "Change animated avatar", "Змінити анімований аватар"),
    decoration: tr("Сменить украшение аватара", "Change avatar decoration", "Змінити прикрасу аватара"),
    banner: tr("Сменить баннер", "Change banner", "Змінити банер")
}[kind]);

function EditModal({ kind, modalProps }: { kind: Kind; modalProps: RenderModalProps; }) {
    const [draft, setDraft] = useState<Draft>(() =>
        Object.fromEntries(KEYS.map(k => [k, settings.store[k]])) as Draft);
    const set = (patch: Partial<Draft>) => setDraft(old => ({ ...old, ...patch }));
    const linkKey = kind === "avatar" ? "avatarUrl" : kind === "banner" ? "bannerUrl" : "decorationUrl";
    const grid = { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 16 } as const;

    // Сохранённые ссылки, включая ту, что стоит сейчас
    const [saved] = useState<string[]>(() =>
        [...new Set([settings.store[linkKey], ...(settings.store.history[linkKey] ?? [])])].filter(v => v && !v.startsWith("frame:")));
    const dirty = KEYS.some(k => draft[k] !== settings.store[k]);

    function save() {
        if (kind === "name") {
            const { nameFont, nameEffect, nameColor1, nameColor2 } = draft;
            Object.assign(settings.store, { nameFont, nameEffect, nameColor1, nameColor2 });
            return;
        }

        const link = draft[linkKey].trim();
        const list = [...new Set([link, ...saved])].filter(v => v && !v.startsWith("frame:")).slice(0, 9);
        // Копируем массивы: прокси из settings.store нельзя записывать обратно, настройки не сохранятся
        const history = Object.fromEntries(
            Object.entries(settings.store.history).map(([key, value]) => [key, [...value]]));
        settings.store.history = { ...history, [linkKey]: list };
        settings.store[linkKey] = link;
    }

    function apply() {
        const link = kind === "name" ? "" : draft[linkKey].trim();
        const isUrl = !!link && !/^(file|frame):/.test(link);
        if (isUrl && !link.startsWith("https://")) {
            showToast({ text: tr("Ссылка должна начинаться с https://", "The link must start with https://", "Посилання має починатися з https://"), variant: "critical" });
            return;
        }

        try {
            save();
            applyStyles();
            cleanFiles();
            UserStore.emitChange();
            publish();
        } catch (e) {
            console.error("[ProfileCustomize]", e);
            showToast({ text: tr("Не удалось применить", "Could not apply", "Не вдалося застосувати") + `: ${e}`, variant: "critical" });
            return;
        }
        modalProps.onClose();
        if (isUrl) warnIfBlocked(link);
    }

    return (
        <Modal
            {...modalProps}
            size="lg"
            title={title(kind)}
        >
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", color: "var(--text-default)" }}>
                <div style={{ flex: "1 1 260px" }}>
                    {kind === "name" ? <>
                        <p>{tr("Шрифт", "Font", "Шрифт")}</p>
                        <div style={grid}>
                            {FONTS.map(([id, font]) =>
                                <Choice key={id} label={id ? font : tr("Не менять", "Default", "Не змінювати")} selected={draft.nameFont === id} onClick={() => set({ nameFont: id })} />)}
                        </div>
                        <p>{tr("Эффект", "Effect", "Ефект")}</p>
                        <div style={grid}>
                            {EFFECTS.map((label, i) =>
                                <Choice key={label} label={label} selected={draft.nameEffect === i + 1} onClick={() => set({ nameEffect: i + 1 })} />)}
                        </div>
                        <p>{tr("Цвета", "Colors", "Кольори")}</p>
                        <input type="color" value={draft.nameColor1} onChange={e => set({ nameColor1: e.target.value })} />
                        <input type="color" value={draft.nameColor2} onChange={e => set({ nameColor2: e.target.value })} />
                    </> : <>
                        {kind === "decoration" ? <div className="vc-pc-catalog">
                            {[["", null] as const, ...FRAMES].map(([id, frame]) => {
                                const value = id && `frame:${id}`;
                                const name = frame ? frame.name() : tr("Пусто", "None", "Порожньо");
                                return (
                                    <button key={id} className="vc-pc-choice vc-pc-frame" aria-pressed={draft.decorationUrl === value} onClick={() => set({ decorationUrl: value })}>
                                        <Avatar draft={{ ...draft, decorationUrl: value }} size={64} />
                                        <span>{name}</span>
                                    </button>
                                );
                            })}
                        </div> : <>
                        <p>{tr("Друзья увидят только прямую ссылку catbox или imgur. Файл с компьютера виден только вам.", "Friends only see direct catbox or imgur links. Uploaded files are visible only to you.", "Друзі побачать лише пряме посилання catbox або imgur. Файл з комп’ютера видно лише вам.")}</p>
                        <TextInput placeholder="https://files.catbox.moe/..." value={/^(file|frame):/.test(draft[linkKey]) ? "" : draft[linkKey]} onChange={v => set({ [linkKey]: v })} />
                        <div style={{ marginTop: 8 }}>
                            <Button variant="secondary" onClick={() => pickFile(id => set({ [linkKey]: id }))}>
                                {tr("Загрузить файл", "Upload file", "Завантажити файл")}
                            </Button>
                        </div>
                        <div style={{ ...grid, marginTop: 12 }}>
                            <Choice label={"⊘ " + tr("Пусто", "None", "Порожньо")} selected={!draft[linkKey]} onClick={() => set({ [linkKey]: "" })} />
                            {saved.map(url =>
                                <Choice
                                    key={url}
                                    selected={draft[linkKey] === url}
                                    onClick={() => set({ [linkKey]: url })}
                                    label={<img src={resolve(url)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />}
                                />)}
                        </div>
                        </>}
                    </>}
                </div>
                <div className="vc-pc-stage">
                    {/* key перезапускает анимацию при каждом изменении */}
                    <div className="vc-pc-pop" key={KEYS.map(k => draft[k]).join()}>
                        <Preview kind={kind} draft={draft} big />
                    </div>
                </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "16px 0" }}>
                <Button variant="secondary" onClick={modalProps.onClose}>{tr("Отмена", "Cancel", "Скасувати")}</Button>
                <Button onClick={apply} disabled={!dirty}>{tr("Применить", "Apply", "Застосувати")}</Button>
            </div>
        </Modal>
    );
}

// Самый частый цвет аватара: так Discord красит баннер, пока цвет не выбран
function useAvatarColor() {
    const url = getDiscordAvatar();
    const [color, setColor] = useState("var(--background-mod-strong)");

    useEffect(() => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            const ctx = document.createElement("canvas").getContext("2d");
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, 16, 16);
            const { data } = ctx.getImageData(0, 0, 16, 16);
            const groups: Record<string, number[][]> = {};
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] < 200) continue;
                const rgb = [data[i], data[i + 1], data[i + 2]];
                (groups[rgb.map(v => v >> 6).join()] ??= []).push(rgb);
            }
            const top = Object.values(groups).sort((a, b) => b.length - a.length)[0];
            if (top) setColor(`rgb(${[0, 1, 2].map(i => Math.round(top.reduce((sum, c) => sum + c[i], 0) / top.length))})`);
        };
        img.src = url + (url.includes("?") ? "&" : "?") + "vc=1";
    }, [url]);

    return color;
}

// Цвет баннера из настроек Discord, включая ещё не сохранённый
function useBannerColor() {
    const fallback = useAvatarColor();
    const color = useStateFromStores([UserProfileStore, UserProfileSettingsStore], () => {
        const pending = UserProfileSettingsStore.getPendingChanges()?.pendingAccentColor;
        return pending !== undefined ? pending : UserProfileStore.getUserProfile(UserStore.getCurrentUser().id)?.accentColor;
    });
    if (typeof color === "string") return color;
    return typeof color === "number" ? `#${color.toString(16).padStart(6, "0")}` : fallback;
}

const ROWS: [Kind, string, () => string][] = [
    ["name", "Aa", () => tr("Стиль имени", "Name style", "Стиль імені")],
    ["avatar", "☺", () => tr("Аватар", "Avatar", "Аватар")],
    ["decoration", "◎", () => tr("Украшение", "Decoration", "Прикраса")],
    ["banner", "▭", () => tr("Баннер", "Banner", "Банер")]
];

function openEditor(kind: Kind) {
    // "stack" открывает окно поверх настроек профиля, не закрывая их
    openModal(props => <EditModal kind={kind} modalProps={props} />, { stackingBehavior: "stack" } as any);
}

function EditorSection() {
    const all = settings.use([...KEYS, "primaryColor", "accentColor", "published"]);
    const draft = all as unknown as Draft;
    const bannerColor = useBannerColor();
    // Перерисовка при смене языка
    useStateFromStores([LocaleStore], () => LocaleStore.locale);
    if (!Section) return null;

    const banner = resolve(draft.bannerUrl);
    const code = buildCode();
    const outdated = code !== all.published;
    const status = (kind: Kind) => {
        if (kind === "name") return FONTS.find(([id]) => id && id === draft.nameFont)?.[1] ?? tr("Как в Discord", "Discord default", "Як у Discord");
        const key = kind === "avatar" ? "avatarUrl" : kind === "banner" ? "bannerUrl" : "decorationUrl";
        if (!draft[key]) return tr("Как в Discord", "Discord default", "Як у Discord");
        const frame = draft[key].startsWith("frame:") && FRAMES.get(draft[key].slice(6));
        if (frame) return frame.name();
        return shorten(draft[key]) ? tr("Своя картинка", "Custom image", "Своя картинка") : tr("Видно только вам", "Only you can see it", "Видно лише вам");
    };

    return (
        <Section heading="ProfileCustomize">
            <div className="vc-pc-card">
                <div className="vc-pc-banner" style={{ background: bannerColor }}>{banner && <img key={banner} src={banner} />}</div>
                <div className="vc-pc-head">
                    <div className="vc-pc-avatar"><Avatar draft={draft} size={64} /></div>
                    <NamePreview draft={draft} size={20} />
                </div>
                <div className="vc-pc-rows">
                    {ROWS.map(([kind, icon, label], i) =>
                        <button key={kind} className="vc-pc-row" title={title(kind)} style={{ animationDelay: `${i * 60}ms` }} onClick={() => openEditor(kind)}>
                            <span className="vc-pc-icon">{icon}</span>
                            <span className="vc-pc-text">{label()}<small>{status(kind)}</small></span>
                            <span className="vc-pc-arrow">›</span>
                        </button>)}
                </div>
                <button className="vc-pc-share" data-outdated={outdated} onClick={publish}>
                    {outdated ? tr("↑ Отправить друзьям", "↑ Send to friends", "↑ Надіслати друзям") : code ? tr("✓ Отправлено друзьям", "✓ Sent to friends", "✓ Надіслано друзям") : tr("Друзьям пока нечего показать", "Nothing to share yet", "Друзям поки нічого показати")}
                </button>
            </div>
        </Section>
    );
}

export default definePlugin({
    name: "ProfileCustomize",
    description: "Свой аватар, баннер, обводка, стиль имени и цвета профиля (друзья с этим плагином тоже видят: код сам дописывается в «О себе»)",
    authors: [{ name: "Cat1ko", id: 0n }],
    settings,


    async start() {
        started = true;
        removeAssets();
        loadFonts();
        loadStyle();

        const [storedFiles, storedRemote] = await Promise.all([
            DataStore.get<Record<string, string>>(FILES_KEY),
            DataStore.get<Record<string, Shared>>(REMOTE_KEY)
        ]);
        // Плагин могли выключить, пока читалась база
        if (!started) return;

        files = { ...storedFiles, ...files };
        remote = { ...storedRemote, ...remote };
        // Свои рамки по ссылке и из файла больше не поддерживаются
        if (settings.store.decorationUrl && !frameSrc(settings.store.decorationUrl)) {
            settings.store.decorationUrl = "";
            delete settings.store.history.decorationUrl;
            cleanFiles();
        }
        applyStyles();
        UserStore.emitChange();
    },

    stop() {
        started = false;
        removeAssets();
        for (const id of [...overrides.keys()]) setNameStyle(id, null);
        overrides.clear();
        UserStore.emitChange();
    },

    flux: {
        CONNECTION_OPEN: applyStyles,
        CURRENT_USER_UPDATE: applyStyles,
        USER_UPDATE: applyStyles,
        USER_PROFILE_FETCH_SUCCESS: onProfile
    },

    patches: [
        // Анимированный аватар
        {
            find: "getUserAvatarURL:",
            replacement: {
                match: /\i\((\i)(?:,\i)+\)(?=\?\?\i\(\1\.id,\1\.discriminator)/,
                replace: "$self.getAvatar($1,$&)"
            }
        },
        // Блок в панели редактирования профиля
        {
            find: "UserProfileModalV2EditingPanel",
            replacement: [
                {
                    match: /function (\i)\(\i\){let{heading:\i,description:\i,children:\i,/,
                    replace: "$self.Section=$1;$&"
                },
                {
                    match: /(?<=avatarDecorationErrorMessage:\i\}\),)/,
                    replace: "$self.EditorSection(),"
                }
            ]
        },
        // Баннер
        {
            find: ':"SHOULD_LOAD");',
            replacement: {
                match: /\i(?:\?)?.getPreviewBanner\(\i,\i,\i\)(?=.{0,100}"COMPLETE")/,
                replace: "$self.getBanner(arguments[0])||$&"
            }
        },
        // Ссылка на картинку обводки
        {
            find: "getAvatarDecorationURL:",
            replacement: {
                match: /(?<=function \i\(\i\){)(?=let{avatarDecoration)/,
                replace: "if(arguments[0]?.avatarDecoration?.skuId===$self.SKU)return arguments[0].avatarDecoration.asset;"
            }
        },
        // Подстановка обводки пользователю
        {
            find: "isAvatarDecorationAnimating:",
            group: true,
            replacement: [
                {
                    match: /(?<=\.avatarDecoration,guildId:\i\}\)\),)(?<=user:(\i).+?)/,
                    replace: "vcMyDecoration=$self.useDecoration($1),"
                },
                {
                    match: /(?<={avatarDecoration:).{1,20}?(?=,)(?<=avatarDecorationOverride:(\i).+?)/,
                    replace: "$1===void 0?vcMyDecoration??($&):$1"
                },
                {
                    match: /(?<=size:\i}\),\[)/,
                    replace: "vcMyDecoration,"
                }
            ]
        },
        // Цвета профиля
        {
            find: "}getPreviewThemeColors(",
            replacement: [
                {
                    match: /(}getPreviewThemeColors\(.+?)this\.themeColors/,
                    replace: "$1$self.getColors(this)"
                },
                {
                    match: /(?<=canEditThemes\(\){return )/,
                    replace: "$self.hasColors(this)||"
                }
            ]
        }
    ],

    SKU,

    set Section(component: typeof Section) {
        Section = component;
    },

    EditorSection: ErrorBoundary.wrap(EditorSection, { noop: true }),

    getAvatar(user: any, fallback?: string) {
        if (useOriginalAvatar) return fallback;
        return (isMe(user?.id) ? resolve(settings.store.avatarUrl) : remote[user?.id]?.a) || fallback;
    },

    getBanner({ displayProfile }: any) {
        if (isMe(displayProfile?.userId)) return resolve(settings.store.bannerUrl);
        return decode(displayProfile?.bio)?.b;
    },

    useDecoration(user: any) {
        const { decorationUrl } = settings.use(["decorationUrl"]);
        const url = isMe(user?.id) ? frameSrc(decorationUrl) : remote[user?.id]?.d ?? "";
        return useMemo(() => url ? { asset: url, skuId: SKU } : undefined, [url]);
    },

    colorsFor(profile: any) {
        const [a, b] = isMe(profile?.userId)
            ? [settings.store.primaryColor, settings.store.accentColor]
            : decode(profile?.bio)?.t.split(".") ?? [];
        const colors = [parseColor(a ?? ""), parseColor(b ?? "")];
        return colors.includes(null) ? null : colors;
    },

    hasColors(profile: any) {
        return this.colorsFor(profile) !== null;
    },

    getColors(profile: any) {
        return this.colorsFor(profile) ?? profile.themeColors;
    }
});
