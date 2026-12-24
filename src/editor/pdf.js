/* CC0-1.0 — https://creativecommons.org/publicdomain/zero/1.0/ */
/* File name, lazy PDF libraries, download, and import. */

function filePrefix() {
    return doc.kind === "letter" ? t("prefix.letter") : "CV";
}

function pdfFilename() {
    const safe = function (value) {
        return Array.from(String(value || "").replace(/\.pdf$/i, "")).filter(function (char) {
            return char.charCodeAt(0) >= 32 && "<>:\"/\\|?*".indexOf(char) === -1;
        }).join("")
            .trim()
            .replace(/\s+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_|_$/g, "");
    };
    const parts = [safe(filePrefix())];
    const name = safe(document.getElementById("pdf-name").value);
    if (name) parts.push(name);
    if (document.getElementById("pdf-timestamp").checked) {
        const now = new Date();
        const pad = function (value) { return String(value).padStart(2, "0"); };
        parts.push(now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "-" + pad(now.getHours()) + pad(now.getMinutes()));
    }
    if (document.getElementById("pdf-final").checked) parts.push("final");
    return parts.filter(Boolean).join("_") + ".pdf";
}

function updateFilenamePreview() {
    const preview = document.getElementById("pdf-preview");
    if (preview && document.getElementById("pdf-name")) preview.textContent = pdfFilename();
}

function downloadBlob(bytes, filename) {
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
}

function showError(message) {
    const box = document.getElementById("error");
    if (box) {
        box.hidden = !message;
        box.textContent = message || "";
    }
    if (message) showToast(message, "error");
    else showToast("");
}

function decodeFont(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function fontChoice() {
    const key = doc && doc.theme && doc.theme.font;
    if (key === "merriweather") return { key: "merriweather", family: "Merriweather" };
    if (key === "lora") return { key: "lora", family: "Lora" };
    return { key: "roboto", family: "Roboto" };
}

function getFontConfig() {
    const choice = fontChoice();
    if (!fontConfigPromise || fontConfigKey !== choice.family) {
        fontConfigKey = choice.family;
        const pack = typeof FONT_DATA !== "undefined" ? FONT_DATA[choice.key] : null;
        if (!pack) {
            fontConfigPromise = Promise.reject(new Error(t("ui.fontError")));
        } else {
            const regular = decodeFont(pack.regular);
            const bold = decodeFont(pack.bold);
            const italic = decodeFont(pack.italic);
            const boldItalic = decodeFont(pack.boldItalic);
            const faces = [
                [regular, 400, "normal"],
                [regular, 500, "normal"],
                [bold, 600, "normal"],
                [bold, 700, "normal"],
                [bold, 800, "normal"],
                [italic, 400, "italic"],
                [italic, 500, "italic"],
                [boldItalic, 600, "italic"],
                [boldItalic, 700, "italic"],
                [boldItalic, 800, "italic"]
            ];
            fontConfigPromise = Promise.resolve(faces.map(function (face) {
                return { fontFamily: choice.family, fontBytes: face[0], fontWeight: face[1], fontStyle: face[2] };
            }));
        }
    }
    return fontConfigPromise;
}

/* A copy of the page at its real A4 size, outside the screen. The editor can
   be zoomed, reflowed for a phone, or on another pane while this is measured
   or printed. */
function detachedSheet(className) {
    const copy = document.getElementById("sheet").cloneNode(true);
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach(function (node) { node.removeAttribute("id"); });
    copy.querySelectorAll(".drag-handle, .line-x, .photo-edit, .column-hint").forEach(function (node) { node.remove(); });
    copy.querySelectorAll(".is-selected").forEach(function (node) { node.classList.remove("is-selected"); });
    copy.querySelectorAll("[contenteditable]").forEach(function (node) { node.removeAttribute("contenteditable"); });
    copy.classList.add(className);
    const host = document.createElement("div");
    host.className = "sheet-host";
    host.setAttribute("aria-hidden", "true");
    host.appendChild(copy);
    document.body.appendChild(host);
    return copy;
}

/* Keeps a block whole when a page ends inside it: it moves to the next page,
   below a small margin, and takes the heading above it along. Returns the
   number of pages and makes the columns fill the last one. */
function layPages(copy) {
    const page = copy.offsetWidth * (297 / 210);
    const top = copy.getBoundingClientRect().top;
    const isHeading = function (node) { return node.matches(".heading") || !!node.querySelector(".heading"); };
    copy.querySelectorAll(".col").forEach(function (column) {
        const blocks = Array.from(column.querySelectorAll(":scope > .block"));
        const pushed = new Set();
        for (let i = 0; i < blocks.length; i++) {
            const box = blocks[i].getBoundingClientRect();
            const end = (Math.floor((box.top - top) / page) + 1) * page;
            const flush = box.top - top - (end - page);
            const crosses = box.bottom - top > end - 12 && box.height < page / 2;
            if (!crosses && !(end > page * 1.5 && flush < 24)) continue;
            const above = crosses && i > 0 && isHeading(blocks[i - 1]) ? i - 1 : i;
            if (pushed.has(above)) continue;
            pushed.add(above);
            const node = blocks[above];
            const target = (crosses ? end : end - page) + 28;
            /* Twice: the first round can disappear in a collapsed margin. */
            for (let round = 0; round < 2; round++) {
                const short = target - (node.getBoundingClientRect().top - top);
                const margin = parseFloat(getComputedStyle(node).marginTop) || 0;
                node.style.marginTop = Math.ceil(margin + short) + "px";
            }
            i = above;
        }
    });
    const pages = Math.max(1, Math.ceil((copy.scrollHeight - 1) / page));
    if (pages > 1) copy.style.minHeight = Math.floor(pages * page) + "px";
    return pages;
}

/* The PDF library ignores text-transform and puts list markers too far out,
   so capitals and bullets are written into the copy. */
function writeStyledText(copy) {
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
        if (getComputedStyle(node.parentElement).textTransform === "uppercase") {
            node.data = node.data.toLocaleUpperCase(doc.lang);
        }
    });
    copy.querySelectorAll(".bullets li").forEach(function (item) {
        const dot = document.createElement("span");
        dot.className = "bullet-dot";
        dot.textContent = "\u2022";
        item.insertBefore(dot, item.firstChild);
    });
}

function paintedDrawing(img) {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 240;
    canvas.height = img.naturalHeight || 320;
    try {
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
    } catch (error) {
        return img.getAttribute("src");
    }
}

async function buildPdfBytes() {
    if (!window.dompdf || typeof dompdf.renderToBytes !== "function" || !window.PDFLib) {
        throw new Error(t("ui.libError"));
    }
    const sheet = detachedSheet("sheet-export");
    const host = sheet.parentElement;
    sheet.querySelectorAll(".skill, .intro, .heading").forEach(function (node) {
        const computed = getComputedStyle(node);
        if (node.classList.contains("skill") || node.classList.contains("intro")) {
            node.style.backgroundColor = computed.backgroundColor;
            node.style.borderLeftWidth = computed.borderLeftWidth;
            node.style.borderLeftStyle = "solid";
            node.style.borderLeftColor = computed.borderLeftColor;
        }
        if (node.classList.contains("heading") && !node.classList.contains("is-label")) {
            node.style.borderBottomWidth = "1px";
            node.style.borderBottomStyle = "solid";
            node.style.borderBottomColor = computed.borderBottomColor;
        }
    });
    try {
        const images = Array.from(sheet.querySelectorAll(".photo-frame img"));
        await Promise.all(images.map(function (img) {
            return img.decode ? img.decode().catch(function () { /* a broken picture stays out */ }) : null;
        }));
        images.forEach(function (img) {
            const src = img.getAttribute("src") || "";
            if (src.indexOf("data:image/svg") === 0) img.setAttribute("src", paintedDrawing(img));
        });
        const family = fontChoice().family;
        await document.fonts.load("16px " + family);
        await document.fonts.load("700 16px " + family);
        await document.fonts.ready;
        await new Promise(function (resolve) {
            requestAnimationFrame(function () { requestAnimationFrame(resolve); });
        });
        writeStyledText(sheet);
        layPages(sheet);
        const rendered = await dompdf.renderToBytes(sheet, {
            format: "a4",
            pagination: true,
            pageConfig: {
                header: { content: "", height: 0 },
                footer: { content: "", height: 0 }
            },
            backgroundColor: doc.theme.page || "#ffffff",
            marginPt: 0,
            compress: true,
            useCORS: true,
            fontConfig: await getFontConfig(),
            metadata: {
                title: pdfFilename().replace(/\.pdf$/i, ""),
                author: document.getElementById("pdf-name").value || "",
                creator: t("ui.toolName")
            }
        });
        const pdf = await PDFLib.PDFDocument.load(rendered);
        await pdf.attach(new TextEncoder().encode(JSON.stringify(doc)), "document.json", {
            mimeType: "application/json",
            description: "LibreCV document",
            creationDate: new Date(),
            modificationDate: new Date()
        });
        return await pdf.save();
    } finally {
        host.remove();
    }
}

function downloadWarnings() {
    const known = {};
    ["name", "role", "text"].forEach(function (key) {
        known[t("ph." + key)] = true;
    });
    let placeholders = 0;
    doc.sidebar.concat(doc.main).forEach(function (item) {
        Object.keys(item.fields || {}).forEach(function (key) {
            const value = item.fields[key];
            const list = Array.isArray(value) ? value : [value];
            list.forEach(function (entry) {
                if (typeof entry === "string" && known[plainFieldText(entry)]) placeholders += 1;
            });
        });
    });
    const notes = [];
    if (!plainName()) notes.push(t("ui.nameWarn"));
    if (placeholders) notes.push(t("ui.placeholderWarn"));
    const pages = pageCount();
    if (doc.kind === "letter" && pages > 1) notes.push(t("ui.letterPages").replace("{n}", String(pages)));
    if (contrastNotes(doc.theme).length) notes.push(t("ui.contrastWarn"));
    return notes;
}

async function downloadPdf(force) {
    if (force !== true) {
        const notes = downloadWarnings();
        if (notes.length) {
            showToast(notes.join(" "), "warn", [
                { label: t("ui.downloadAnyway"), primary: true, run: function () { showToast(""); downloadPdf(true); } },
                { label: t("ui.cancel"), run: function () { showToast(""); } }
            ]);
            return;
        }
    }
    const button = document.getElementById("download");
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = t("ui.working");
    showError("");
    try {
        await ensurePdfLibs();
        const filename = pdfFilename();
        downloadBlob(await buildPdfBytes(), filename);
        showStatus(t("ui.downloaded").replace("{name}", filename));
    } catch (error) {
        console.error(error);
        showError(t("ui.pdfError") + " " + (error && error.message ? error.message : ""));
    } finally {
        button.disabled = false;
        button.textContent = t("ui.download");
    }
}

async function readAttachment(bytes) {
    const pdf = await PDFLib.PDFDocument.load(bytes);
    const names = pdf.catalog.lookup(PDFLib.PDFName.of("Names"), PDFLib.PDFDict);
    if (!names) throw new Error("missing");
    const embedded = names.lookup(PDFLib.PDFName.of("EmbeddedFiles"), PDFLib.PDFDict);
    if (!embedded) throw new Error("missing");
    const list = embedded.lookup(PDFLib.PDFName.of("Names"), PDFLib.PDFArray);
    if (!list) throw new Error("missing");
    let fallback = "";
    for (let i = 0; i < list.size(); i += 2) {
        const nameObj = list.lookup(i);
        const name = nameObj && typeof nameObj.decodeText === "function" ? nameObj.decodeText() : "";
        const spec = list.lookup(i + 1, PDFLib.PDFDict);
        const ef = spec.lookup(PDFLib.PDFName.of("EF"), PDFLib.PDFDict);
        const stream = ef.lookup(PDFLib.PDFName.of("F"));
        const text = new TextDecoder().decode(PDFLib.decodePDFRawStream(stream).decode());
        if (name === "document.json") return text;
        if (!fallback && text.indexOf('"version"') !== -1) fallback = text;
    }
    if (fallback) return fallback;
    throw new Error("missing");
}

async function importPdfBytes(bytes) {
    try {
        await ensurePdfLibs();
    } catch (error) {
        showError(t("ui.libError"));
        return;
    }
    let text = "";
    try {
        text = await readAttachment(bytes);
    } catch (error) {
        showError(t("ui.importFail"));
        return;
    }
    let data = null;
    try {
        data = JSON.parse(text);
    } catch (error) {
        showError(t("ui.importBad"));
        return;
    }
    if (!data || data.version !== 1 || !Array.isArray(data.sidebar) || !Array.isArray(data.main)) {
        showError(t("ui.importBad"));
        return;
    }
    snapshot();
    currentSaveId = "";
    doc = data;
    normalize(doc);
    lang = doc.lang;
    try { localStorage.setItem(STORAGE_LANG, lang); } catch (error) { /* ignore */ }
    selectedId = null;
    filenameCustom = false;
    showError("");
    applyLanguage();
    render();
    syncFilenameFromPerson();
    setupReturn = false;
    documentLive = true;
    setPhase("studio");
    save();
    showStatus(t("ui.imported"));
    syncRoute("push");
}
