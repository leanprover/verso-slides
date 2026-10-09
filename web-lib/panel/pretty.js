// @ts-check
// pretty.js — Browser adapter around Lean's Std.Format.prettyM.
//
// Lean owns layout, executed by VIR. This is the shared browser measurement,
// annotation and presentation layer for panels and lightboxes.

"use strict";

/* exported contentWidth, formatCompactSegments, formatterIsReady, isFormatData, isGoalData, renderFormat, renderGoals, showFormattingFailure, showFormattingStatus */

class PrettyFormatError extends Error {
    /** @param {string} code */
    constructor(code) {
        super(`PrettyM input error: ${code}`);
        this.name = "PrettyFormatError";
        this.code = code;
    }
}

/** Typed array boundary for the compact format emitted by Verso.
 * @param {VersoVirProgram} program
 * @param {unknown} format
 * @param {number} width
 * @param {number} indent
 * @returns {PrettySegment[]}
 */
function formatCompactSegments(program, format, width, indent) {
    const admitted = compactFormatToStdFormat(format);
    return /** @type {PrettySegment[]} */ (
        program.call("VersoSlides.VirPrettyM.formatSegments", admitted, width, indent)
    );
}

/**
 * @typedef {{
 *   spaceWidth: number,
 *   measureElWidth: (el: Element) => number,
 *   cleanup: () => void
 * }} DOMMeasurer
 *
 * @typedef {{ cssClass: string, binding?: string }} TokenAnnotation
 *
 * @typedef {{ fmt: *, annotations: Record<string, TokenAnnotation> }} FormatData
 *
 * @typedef {{ names: string[], ppType: string | null }} Hypothesis
 *
 * @typedef {{ name: string | null, hypotheses: Hypothesis[], goalPrefix: string, ppConclusion: string | null }} GoalData
 *
 * @typedef {{ html: string, formats: FormatData[] }} GoalsResult
 */

/** Convert Verso's compact format to VIR's Std.Format representation.
 * Preserve numeric fields for VIR to validate/marshal as Nat or Int.
 * Slides checks its compact constructor shape; resource budgets are deferred.
 * @param {unknown} json
 * @returns {*}
 */
function compactFormatToStdFormat(json) {
    if (json === null) return { kind: "nil" };
    if (typeof json === "string") return { kind: "text", value: json };
    if (json === 1) return { kind: "line" };
    if (!Array.isArray(json) || json.length === 0) {
        throw new PrettyFormatError("invalidInput");
    }
    switch (json[0]) {
        case 2:
            if (json.length !== 2 || typeof json[1] !== "boolean")
                throw new PrettyFormatError("invalidInput");
            return { kind: "align", value: !!json[1] };
        case 3:
            if (json.length !== 3) throw new PrettyFormatError("invalidInput");
            return {
                kind: "nest",
                fields: { indent: json[1], f: compactFormatToStdFormat(json[2]) },
            };
        case 4:
            if (json.length !== 3) throw new PrettyFormatError("invalidInput");
            return {
                kind: "append",
                fields: {
                    arg1: compactFormatToStdFormat(json[1]),
                    arg2: compactFormatToStdFormat(json[2]),
                },
            };
        case 5:
            if (json.length !== 2) throw new PrettyFormatError("invalidInput");
            return {
                kind: "group",
                fields: { arg1: compactFormatToStdFormat(json[1]), behavior: "allOrNone" },
            };
        case 6:
            if (json.length !== 2) throw new PrettyFormatError("invalidInput");
            return {
                kind: "group",
                fields: { arg1: compactFormatToStdFormat(json[1]), behavior: "fill" },
            };
        case 7:
            if (json.length !== 3) throw new PrettyFormatError("invalidInput");
            return {
                kind: "tag",
                fields: {
                    arg1: json[1],
                    arg2: compactFormatToStdFormat(json[2]),
                },
            };
        default:
            throw new PrettyFormatError("invalidInput");
    }
}

/**
 * Create a DOM-based measurer for panel widths. The text itself is monospace,
 * so one measured space converts the CSS-pixel boundary to `prettyM` columns.
 * @param {HTMLElement} panel
 * @returns {DOMMeasurer}
 */
function createDOMMeasurer(panel) {
    const container = document.createElement("span");
    container.className = "hl lean reflowed";
    container.style.cssText =
        "position:absolute;visibility:hidden;white-space:pre;pointer-events:none";
    const probe = document.createElement("span");
    container.appendChild(probe);
    panel.appendChild(container);

    // Compute CSS transform scale factor.
    // reveal.js applies transform:scale() to slides, which makes
    // getBoundingClientRect() return viewport-scaled values while
    // clientWidth returns CSS layout pixels. We need CSS pixels.
    const clientW = panel.clientWidth;
    let scale = 1;
    if (clientW > 0) {
        scale = panel.getBoundingClientRect().width / clientW;
    }

    probe.textContent = " ";
    const spaceWidth = probe.getBoundingClientRect().width / scale;
    return {
        spaceWidth: spaceWidth,
        measureElWidth: function (el) {
            return el.getBoundingClientRect().width / scale;
        },
        cleanup: function () {
            container.remove();
        },
    };
}

/**
 * Render a compact format through Lean's `Std.Format.prettyM`, then feed the
 * result back into the existing JavaScript annotation/HTML stage.
 * @param {*} fmtJson
 * @param {Record<string, TokenAnnotation>} annotations
 * @param {number} pixelWidth
 * @param {DOMMeasurer} measurer
 * @returns {string}
 */
function formatToHtml(fmtJson, annotations, pixelWidth, measurer) {
    const spaceWidth = measurer.spaceWidth;
    if (
        !Number.isFinite(spaceWidth) ||
        spaceWidth <= 0 ||
        !Number.isFinite(pixelWidth) ||
        pixelWidth < 0
    )
        throw new PrettyFormatError("measurement");
    const formatter = window.versoVirFormatSegments;
    if (!formatter) throw new Error("Lean formatting is not ready");
    const columns = Math.max(1, Math.floor(pixelWidth / spaceWidth));
    const segments = formatter(fmtJson, columns, 0);
    return segmentsToHtml(segments, annotations || {});
}

/**
 * @param {PrettySegment[]} segments
 * @param {Record<string, TokenAnnotation>} annotations
 * @returns {string}
 */
function segmentsToHtml(segments, annotations) {
    const parts = [];
    for (const seg of segments) {
        const text = escapeHtml(seg.text);

        // Find the innermost tag with annotation
        let annotation = null;
        for (const tag of seg.tags.toReversed()) {
            const candidate = annotations[String(tag)];
            if (candidate) {
                annotation = candidate;
                break;
            }
        }

        if (annotation) {
            const cls = `${annotation.cssClass} token`;
            const bindAttr = annotation.binding
                ? ` data-binding="${escapeHtml(annotation.binding)}"`
                : "";
            parts.push(`<span class="${cls}"${bindAttr}>${text}</span>`);
        } else {
            parts.push(text);
        }
    }
    return parts.join("");
}

/**
 * @param {string} s
 * @returns {string}
 */
function escapeHtml(s) {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/**
 * Build structural goal HTML with empty .reflowed placeholders.
 * @param {GoalData[]} goalsJson
 * @returns {GoalsResult}
 */
function goalsToHtml(goalsJson) {
    /** @type {FormatData[]} */
    const formats = [];
    const parts = [];
    for (const goal of goalsJson) {
        const goalParts = [];

        if (goal.name) {
            goalParts.push(`<span class="goal-name">${escapeHtml(goal.name)}</span>`);
        }

        if (goal.hypotheses.length > 0) {
            const hypParts = [];
            for (const hyp of goal.hypotheses) {
                let typeHtml;
                if (hyp.ppType) {
                    const idx = formats.length;
                    formats.push(goalFormatData(hyp.ppType));
                    typeHtml = `<span class="reflowed" data-fmt-idx="${idx}"></span>`;
                } else {
                    typeHtml = '<span class="no-format">(no format data)</span>';
                }
                hypParts.push(
                    `<span class="hypothesis"><span class="name">${hyp.names
                        .map(escapeHtml)
                        .join(" ")}</span><span class="colon">:</span><span class="type">${
                        typeHtml
                    }</span></span>`,
                );
            }
            goalParts.push(`<span class="hypotheses">${hypParts.join("")}</span>`);
        }

        const vdash = escapeHtml(goal.goalPrefix);
        let conclHtml;
        if (goal.ppConclusion) {
            const idx = formats.length;
            formats.push(goalFormatData(goal.ppConclusion));
            conclHtml = `<span class="reflowed" data-fmt-idx="${idx}"></span>`;
        } else {
            conclHtml = '<span class="no-format">(no format data)</span>';
        }
        goalParts.push(
            `<span class="conclusion"><span class="goal-vdash">${vdash}</span><span class="type">${
                conclHtml
            }</span></span>`,
        );

        parts.push(`<div class="goal">${goalParts.join("")}</div>`);
    }
    return { html: parts.join(""), formats: formats };
}

/**
 * Format expressions into .reflowed spans using measured .type cell widths.
 * @param {Element} container
 * @param {FormatData[]} formats
 * @param {DOMMeasurer} measurer
 */
function fillReflowedSpans(container, formats, measurer) {
    for (const span of container.querySelectorAll(".reflowed[data-fmt-idx]")) {
        const idx = parseInt(span.getAttribute("data-fmt-idx") || "0");
        const entry = formats[idx];
        if (!entry) continue;
        const cell = span.closest(".type");
        if (!cell) continue;
        const width = measurer.measureElWidth(cell);
        // eslint-disable-next-line no-unsanitized/property -- formatToHtml escapes all text
        span.innerHTML = formatToHtml(entry.fmt, entry.annotations, width, measurer);
    }
}

function formatterIsReady() {
    return window.versoVirState === "ready";
}

/** @param {HTMLElement} container */
function showFormattingStatus(container) {
    const message = document.createElement("p");
    message.className = "vir-panel-status";
    message.setAttribute("role", "status");
    message.textContent =
        window.versoVirState === "loading"
            ? "Loading Lean formatting…"
            : "Lean formatting is unavailable.";
    container.appendChild(message);
}

/**
 * @param {HTMLElement} container
 * @param {unknown} error
 */
function showFormattingFailure(container, error) {
    try {
        console.error("Lean expression formatting failed", error);
    } catch (_) {
        /* Best-effort sink. */
    }
    container.textContent = "";
    const message = document.createElement("p");
    message.className = "vir-panel-status";
    message.setAttribute("role", "alert");
    message.textContent = "This Lean expression could not be formatted.";
    container.appendChild(message);
}

/**
 * Checks whether `v` is a `FormatData`.
 * @param {*} v
 * @returns {v is FormatData}
 */
function isFormatData(v) {
    if (typeof v !== "object" || v === null || !("fmt" in v)) return false;
    const annotations = v.annotations;
    if (typeof annotations !== "object" || annotations === null) return false;
    return Object.values(annotations).every(
        (a) =>
            typeof a === "object" &&
            a !== null &&
            typeof a.cssClass === "string" &&
            (a.binding === undefined || typeof a.binding === "string"),
    );
}

/**
 * Whether `v` is a `Hypothesis`.
 * @param {*} v
 * @returns {v is Hypothesis}
 */
function isHypothesis(v) {
    return (
        typeof v === "object" &&
        v !== null &&
        Array.isArray(v.names) &&
        v.names.every((/** @type {*} */ n) => typeof n === "string") &&
        (v.ppType === null || typeof v.ppType === "string")
    );
}

/**
 * Whether `v` is a `GoalData`.
 * @param {*} v
 * @returns {v is GoalData}
 */
function isGoalData(v) {
    return (
        typeof v === "object" &&
        v !== null &&
        typeof v.goalPrefix === "string" &&
        (v.name === null || typeof v.name === "string") &&
        Array.isArray(v.hypotheses) &&
        v.hypotheses.every(isHypothesis) &&
        (v.ppConclusion === null || typeof v.ppConclusion === "string")
    );
}

/**
 * The `FormatData` encoded by a goal's `ppType` or `ppConclusion` string.
 * @param {string} json
 * @returns {FormatData}
 */
function goalFormatData(json) {
    /** @type {unknown} */
    const parsed = JSON.parse(json);
    if (!isFormatData(parsed)) throw new Error("goal ppType/ppConclusion: expected FormatData");
    return parsed;
}

/**
 * Run `layout` with a text measurer attached to `container`. The measurer is
 * removed from the DOM once `layout` returns or throws.
 * @template T
 * @param {HTMLElement} container
 * @param {(measurer: DOMMeasurer) => T} layout
 * @returns {T}
 */
function withMeasurer(container, layout) {
    const measurer = createDOMMeasurer(container);
    try {
        return layout(measurer);
    } finally {
        measurer.cleanup();
    }
}

/**
 * Width of `el`'s content box in CSS pixels.
 * @param {HTMLElement} el
 * @returns {number}
 */
function contentWidth(el) {
    const style = getComputedStyle(el);
    return (
        el.clientWidth -
        parseFloat(style.paddingLeft || "0") -
        parseFloat(style.paddingRight || "0")
    );
}

/**
 * Replace the contents of `panel` with `goals`, each hypothesis type and
 * conclusion laid out to fit its table cell.
 * @param {HTMLElement} panel
 * @param {GoalData[]} goals
 */
function renderGoals(panel, goals) {
    const result = goalsToHtml(goals);
    // eslint-disable-next-line no-unsanitized/property -- goalsToHtml escapes all text
    panel.innerHTML = `<span class="hl lean">${result.html}</span>`;
    withMeasurer(panel, (measurer) => fillReflowedSpans(panel, result.formats, measurer));
}

/**
 * Replace the contents of `codeEl` with `format` laid out to `width` pixels.
 * Text is measured inside `container`, which must share `codeEl`'s font.
 * @param {HTMLElement} container
 * @param {Element} codeEl
 * @param {FormatData} format
 * @param {number} width
 */
function renderFormat(container, codeEl, format, width) {
    // eslint-disable-next-line no-unsanitized/property -- formatToHtml escapes all text
    codeEl.innerHTML = withMeasurer(
        container,
        (measurer) =>
            `<span class="reflowed">${formatToHtml(
                format.fmt,
                format.annotations,
                width,
                measurer,
            )}</span>`,
    );
}
