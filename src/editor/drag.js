/* CC0-1.0 — https://creativecommons.org/publicdomain/zero/1.0/ */
/* Reorder blocks with the pointer. Escape puts a drag back. */

function dropTarget(x, y, ignore) {
    const stack = document.elementsFromPoint(x, y);
    let column = null;
    let block = null;
    for (let index = 0; index < stack.length; index += 1) {
        const node = stack[index];
        if (!node || node.nodeType !== 1) continue;
        if (ignore && (node === ignore || node.closest && ignore.contains(node))) continue;
        if (node.closest("#drag-ghost, #drop-line, #floatbar")) continue;
        if (node.closest("#toast, .crop-dialog, .topbar, .library, .drawer")) return null;
        const col = node.id === "col-sidebar" || node.id === "col-main" ? node : node.closest("#col-sidebar, #col-main");
        if (!col) continue;
        column = col;
        const hit = node.closest(".block");
        if (hit && hit !== ignore && hit.parentElement === col) block = hit;
        break;
    }
    if (!column) return null;
    if (!block) {
        const blocks = Array.from(column.children).filter(function (node) {
            return node !== ignore && node.classList.contains("block");
        });
        let before = null;
        blocks.forEach(function (node) {
            if (before) return;
            const rect = node.getBoundingClientRect();
            if (y < rect.top + rect.height / 2) before = node;
        });
        return { column: column, before: before };
    }
    const rect = block.getBoundingClientRect();
    const after = y > rect.top + rect.height / 2;
    let before = after ? block.nextElementSibling : block;
    if (before && !before.classList.contains("block")) before = null;
    return { column: column, before: before };
}

function paintDrop(spot) {
    document.querySelectorAll(".col.is-drop").forEach(function (node) { node.classList.remove("is-drop"); });
    const line = document.getElementById("drop-line");
    if (!spot) {
        if (line) line.hidden = true;
        return;
    }
    spot.column.classList.add("is-drop");
    if (!line) return;
    const columnRect = spot.column.getBoundingClientRect();
    let top = columnRect.top + 10;
    if (spot.before) top = spot.before.getBoundingClientRect().top;
    else {
        const blocks = spot.column.querySelectorAll(":scope > .block");
        const last = blocks[blocks.length - 1];
        if (last) top = last.getBoundingClientRect().bottom + 3;
    }
    line.hidden = false;
    line.style.left = (columnRect.left + 10) + "px";
    line.style.width = Math.max(24, columnRect.width - 20) + "px";
    line.style.top = top + "px";
}

function clearDrop() {
    document.querySelectorAll(".col.is-drop").forEach(function (node) { node.classList.remove("is-drop"); });
    const line = document.getElementById("drop-line");
    if (line) line.hidden = true;
    const ghost = document.getElementById("drag-ghost");
    if (ghost) ghost.hidden = true;
    document.body.classList.remove("is-dragging");
}

function ensureDragChrome() {
    if (!document.getElementById("drop-line")) {
        const line = document.createElement("div");
        line.id = "drop-line";
        line.hidden = true;
        document.body.appendChild(line);
    }
    if (!document.getElementById("drag-ghost")) {
        const ghost = document.createElement("div");
        ghost.id = "drag-ghost";
        ghost.hidden = true;
        document.body.appendChild(ghost);
    }
}

function showGhost(text, x, y) {
    ensureDragChrome();
    const ghost = document.getElementById("drag-ghost");
    ghost.hidden = false;
    ghost.textContent = text;
    ghost.style.left = (x + 14) + "px";
    ghost.style.top = (y + 16) + "px";
}

/* The block stays where it is until the pointer is released. Moving it earlier
   ends the pointer capture, and then the release never arrives. */
function bindDrag(handle, blockEl) {
    handle.addEventListener("pointerdown", function (event) {
        if (event.button !== 0 || activeDragCancel) return;
        event.preventDefault();
        event.stopPropagation();
        const pointerId = event.pointerId;
        const item = findBlock(blockEl.dataset.id);
        let spot = null;
        blockEl.classList.add("is-dragging");
        document.body.classList.add("is-dragging");
        const bar = document.getElementById("floatbar");
        if (bar) bar.hidden = true;
        ensureDragChrome();
        function finish(commit) {
            activeDragCancel = null;
            window.removeEventListener("pointermove", move, true);
            window.removeEventListener("pointerup", up, true);
            window.removeEventListener("pointercancel", stop, true);
            blockEl.classList.remove("is-dragging");
            clearDrop();
            const before = spot && spot.before;
            const stays = !spot || before === blockEl || (blockEl.parentElement === spot.column && blockEl.nextElementSibling === before);
            if (!commit || stays) {
                select(blockEl.dataset.id);
                return;
            }
            const previous = JSON.stringify(doc);
            spot.column.insertBefore(blockEl, before);
            syncColumnsFromDom();
            pushHistory(previous);
            selectedId = blockEl.dataset.id;
            render();
            save();
        }
        function move(moveEvent) {
            if (moveEvent.pointerId !== pointerId) return;
            nudgeScroll(moveEvent.clientX, moveEvent.clientY);
            spot = dropTarget(moveEvent.clientX, moveEvent.clientY, blockEl);
            paintDrop(spot);
            if (item) showGhost(t("type." + item.type), moveEvent.clientX, moveEvent.clientY);
        }
        function up(upEvent) { if (upEvent.pointerId === pointerId) finish(true); }
        function stop(stopEvent) { if (stopEvent.pointerId === pointerId) finish(false); }
        activeDragCancel = function () { finish(false); };
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", up, true);
        window.addEventListener("pointercancel", stop, true);
        try { handle.setPointerCapture(pointerId); } catch (error) { /* synthetic events */ }
    });
}

function bindLibraryCard(button, type) {
    let start = null;
    let dragging = false;
    let pointerId = null;
    let fromGrip = false;
    /* The click that follows a drag comes right after it, or not at all. */
    function suppressNextClick() {
        button.dataset.suppressClick = "1";
        window.setTimeout(function () { button.dataset.suppressClick = ""; }, 60);
    }
    button.addEventListener("pointerdown", function (event) {
        if (event.button !== 0) return;
        fromGrip = !!(event.target.closest && event.target.closest(".library-grip"));
        if (event.pointerType === "touch" && !fromGrip) return;
        start = { x: event.clientX, y: event.clientY };
        pointerId = event.pointerId;
        dragging = false;
        if (fromGrip) event.preventDefault();
    });
    button.addEventListener("pointermove", function (event) {
        if (!start || event.pointerId !== pointerId) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!dragging) {
            if (dx * dx + dy * dy < 36) return;
            dragging = true;
            try { button.setPointerCapture(pointerId); } catch (error) { /* already gone */ }
            if (narrowStudio()) setStudioPane(homePane());
            document.body.classList.add("is-dragging");
            const bar = document.getElementById("floatbar");
            if (bar) bar.hidden = true;
            ensureDragChrome();
            activeDragCancel = function () {
                dragging = false;
                start = null;
                fromGrip = false;
                suppressNextClick();
                try { button.releasePointerCapture(pointerId); } catch (error) { /* not captured */ }
                clearDrop();
                updateInspector();
                activeDragCancel = null;
            };
        }
        nudgeScroll(event.clientX, event.clientY);
        showGhost(t("type." + type), event.clientX, event.clientY);
        paintDrop(dropTarget(event.clientX, event.clientY, null));
    });
    function end(event) {
        if (!start || event.pointerId !== pointerId) return;
        const dropped = dragging;
        const spot = dropped ? dropTarget(event.clientX, event.clientY, null) : null;
        start = null;
        dragging = false;
        fromGrip = false;
        activeDragCancel = null;
        clearDrop();
        if (dropped) suppressNextClick();
        if (!dropped || !spot) {
            updateInspector();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        insertBlockAt(type, spot);
    }
    button.addEventListener("pointerup", end);
    button.addEventListener("pointercancel", function () {
        start = null;
        dragging = false;
        fromGrip = false;
        activeDragCancel = null;
        clearDrop();
    });
    button.addEventListener("click", function (event) {
        if (button.dataset.suppressClick) {
            button.dataset.suppressClick = "";
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        /* First, because a field on a hidden pane cannot take the cursor. */
        if (narrowStudio()) setStudioPane(homePane());
        addBlock(type);
    });
}

function insertBlockAt(type, spot) {
    const columnName = spot.column.id === "col-sidebar" ? "sidebar" : "main";
    snapshot();
    const item = createBlock(type);
    const list = doc[columnName];
    let index = list.length;
    if (spot.before && spot.before.dataset && spot.before.dataset.id) {
        const found = list.findIndex(function (entry) { return entry.id === spot.before.dataset.id; });
        if (found >= 0) index = found;
    }
    list.splice(index, 0, item);
    selectedId = item.id;
    setAddTarget(columnName);
    render();
    save();
    const node = document.querySelector('.block[data-id="' + item.id + '"]');
    const field = node && node.querySelector(".editable");
    if (field) focusEditable(field);
    else if (node) node.scrollIntoView({ block: "nearest" });
}

function syncColumnsFromDom() {
    const all = doc.sidebar.concat(doc.main);
    ["sidebar", "main"].forEach(function (name) {
        const column = document.getElementById(name === "sidebar" ? "col-sidebar" : "col-main");
        const ids = Array.from(column.children)
            .filter(function (node) { return node.classList.contains("block"); })
            .map(function (node) { return node.dataset.id; });
        doc[name] = ids.map(function (id) {
            return all.find(function (item) { return item.id === id; });
        }).filter(Boolean);
    });
}
