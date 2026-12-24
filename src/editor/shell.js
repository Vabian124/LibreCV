/* CC0-1.0 — https://creativecommons.org/publicdomain/zero/1.0/ */
/* The homepage, the editor, and which pane is open on a narrow screen. */

function placeSiteFoot(phase) {
    const foot = document.getElementById("site-foot");
    const setup = document.getElementById("view-setup");
    if (!foot || !setup) return;
    if (phase === "studio") document.body.appendChild(foot);
    else setup.appendChild(foot);
}

function setPhase(phase) {
    document.body.dataset.phase = phase;
    const setup = document.getElementById("view-setup");
    const studio = document.getElementById("studio");
    if (setup) setup.hidden = phase !== "setup";
    placeSiteFoot(phase);
    if (studio) {
        studio.hidden = phase !== "studio";
        if (phase === "studio") studio.setAttribute("role", "main");
        else studio.removeAttribute("role");
    }
    const stage = document.getElementById("stage");
    const home = document.getElementById("studio-stage");
    if (stage && home && stage.parentElement !== home) home.appendChild(stage);
    if (phase !== "studio") {
        document.body.classList.remove("has-selection");
        const bar = document.getElementById("floatbar");
        if (bar) bar.hidden = true;
    }
    if (phase === "setup") showSetupStep(setupState.step || 1);
    refreshIdentity();
    requestAnimationFrame(function () {
        if (phase === "studio" && !zoomTouched) fitStage();
        else updatePageGuides();
        positionFloatbar();
    });
}

function narrowStudio() {
    return window.matchMedia("(max-width: 980px)").matches;
}

/* A phone. The page does not fit there, so the Edit pane reflows it. */
function compactStudio() {
    return window.matchMedia("(max-width: 720px)").matches;
}

function homePane() {
    return compactStudio() ? "edit" : "page";
}

function reflowed() {
    return compactStudio() && document.body.dataset.pane === "edit";
}

let editScroll = 0;

function setStudioPane(name) {
    let next = name === "library" || name === "settings" || name === "edit" ? name : "page";
    if (next === "edit" && !compactStudio()) next = "page";
    const preview = document.getElementById("preview");
    const before = document.body.dataset.pane;
    if (before === "edit" && next !== "edit" && preview) editScroll = preview.scrollTop;
    if (next === "page" && compactStudio()) clearFocus();
    document.body.dataset.pane = next;
    if (preview && before !== next && compactStudio()) preview.scrollTop = next === "edit" ? editScroll : 0;
    document.querySelectorAll("#pane-switch [data-pane]").forEach(function (button) {
        const on = button.dataset.pane === next;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const drawer = document.getElementById("drawer");
    if (drawer && "inert" in drawer && narrowStudio()) drawer.inert = next !== "settings";
    requestAnimationFrame(function () {
        if (document.body.dataset.phase !== "studio") return;
        if (!zoomTouched) fitStage();
        else updatePageGuides();
        positionFloatbar();
    });
}

function toggleDrawer(forceOpen) {
    const drawer = document.getElementById("drawer");
    if (!drawer) return;
    if (narrowStudio()) {
        const open = typeof forceOpen === "boolean" ? forceOpen : document.body.dataset.pane !== "settings";
        setStudioPane(open ? "settings" : homePane());
        return;
    }
    const open = typeof forceOpen === "boolean" ? forceOpen : !drawer.classList.contains("is-open");
    drawer.classList.toggle("is-open", open);
    if ("inert" in drawer) drawer.inert = !open;
    requestAnimationFrame(function () {
        if (!zoomTouched) fitStage();
        else updatePageGuides();
        positionFloatbar();
    });
}

function editFromPreview(id) {
    setStudioPane("edit");
    select(id);
    const node = document.querySelector('.block[data-id="' + id + '"]');
    if (node) node.scrollIntoView({ block: "center" });
}

/* On a narrow screen the header keeps undo, redo and the download. The rest
   moves into More, and moves back when the window grows. */
let chromeOrder = null;

function placeChrome() {
    const topbar = document.getElementById("topbar");
    const extra = document.getElementById("more-extra");
    if (!topbar || !extra) return;
    if (!chromeOrder) chromeOrder = Array.from(topbar.children);
    const narrow = narrowStudio();
    if (narrow === (topbar.dataset.narrow === "1")) return;
    topbar.dataset.narrow = narrow ? "1" : "";
    if (narrow) topbar.querySelectorAll("[data-more]").forEach(function (node) { extra.appendChild(node); });
    else chromeOrder.forEach(function (node) { topbar.appendChild(node); });
}

let wasCompact = false;

function syncLayout() {
    placeChrome();
    const compact = compactStudio();
    if (compact !== wasCompact) {
        wasCompact = compact;
        const pane = document.body.dataset.pane;
        if (pane === "page" || pane === "edit") setStudioPane(homePane());
    }
}

/* Keep the format bar above the keyboard. Some browsers shrink the page for
   the keyboard, others lay it over the page. */
function syncKeyboard() {
    const view = window.visualViewport;
    const covered = view && view.scale < 1.01 ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
    document.documentElement.style.setProperty("--keyboard", Math.round(covered) + "px");
    revealField();
}

function revealField() {
    const field = document.activeElement;
    const bar = document.getElementById("floatbar");
    const preview = document.getElementById("preview");
    if (!compactStudio() || !field || !field.isContentEditable || !bar || bar.hidden || !preview) return;
    const gap = field.getBoundingClientRect().bottom + 12 - bar.getBoundingClientRect().top;
    if (gap > 0 && field.offsetHeight < 200) preview.scrollTop += gap;
}

function syncTyping() {
    const field = document.activeElement;
    const typing = !!(field && (field.isContentEditable || field.tagName === "TEXTAREA" || (field.tagName === "INPUT" && /^(text|email|search|tel|url)$/.test(field.type))));
    document.body.classList.toggle("is-typing", typing);
    if (typing) window.setTimeout(revealField, 250);
}
