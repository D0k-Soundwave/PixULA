'use strict';
(function() {

/**
 * TextSearch - finding typed words in text, for every search box in the app
 * (the Find box and the manual's search). Capitals, accents and typographic
 * signs do not matter: "vetro" finds "Vetrová", "8x8" finds "8×8". Pure, so
 * Node can test it.
 */
const COMBINING = /[\u0300-\u036f]/g;

/** Letters and signs that Unicode does not take apart, as they are typed. */
const TYPED = Object.freeze({
    '\u0131': 'i', '\u0142': 'l', '\u00d7': 'x', '\u00a0': ' ',
    '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u201e': '"',
    '\u2013': '-', '\u2014': '-', '\u2212': '-'
});

class TextSearchClass {
    /**
     * Text as it is compared, and where each of its characters came from.
     * @param {string} text
     * @returns {{plain: string, from: number[]}} from[i] is the place in
     *   `text` of plain[i]; one more entry holds the end of the text
     */
    fold(text) {
        let plain = '';
        const from = [];
        let at = 0;
        for (const char of text) {
            const typed = char.normalize('NFD').replace(COMBINING, '').toLowerCase().replace(COMBINING, '');
            for (const c of typed) {
                const out = TYPED[c] || c;
                plain += out;
                for (let i = 0; i < out.length; i++) from.push(at);
            }
            at += char.length;
        }
        from.push(at);
        return { plain, from };
    }

    /** @param {string} text */
    plain(text) {
        return this.fold(text).plain;
    }

    /** The words typed, ready to compare. @param {string} typed @returns {string[]} */
    words(typed) {
        return [...new Set(this.plain(typed).split(/\s+/).filter(Boolean))];
    }

    /**
     * Every place in a folded text where one of the words stands, as ranges of
     * the original text, in order, with overlapping ones joined.
     * @param {{plain: string, from: number[]}} folded
     * @param {string[]} words
     * @returns {Array<{start: number, end: number}>}
     */
    ranges(folded, words) {
        const found = [];
        for (const word of words) {
            for (let i = folded.plain.indexOf(word); i >= 0; i = folded.plain.indexOf(word, i + word.length)) {
                const last = folded.from[i + word.length - 1];
                // The end is where the next original character starts, past any accents that follow
                let next = i + word.length;
                while (next < folded.from.length - 1 && folded.from[next] === last) next++;
                found.push({ start: folded.from[i], end: folded.from[next] });
            }
        }
        found.sort((a, b) => a.start - b.start || a.end - b.end);
        const joined = [];
        for (const range of found) {
            const before = joined[joined.length - 1];
            if (before && range.start <= before.end) before.end = Math.max(before.end, range.end);
            else joined.push(range);
        }
        return joined;
    }

    /**
     * Put text into an element with the ranges marked.
     * @param {Node} into
     * @param {string} text
     * @param {Array<{start: number, end: number}>} ranges
     */
    mark(into, text, ranges) {
        let at = 0;
        for (const { start, end } of ranges) {
            if (start > at) into.appendChild(document.createTextNode(text.slice(at, start)));
            const mark = document.createElement('mark');
            mark.className = 'search-mark';
            mark.textContent = text.slice(start, end);
            into.appendChild(mark);
            at = end;
        }
        if (at < text.length) into.appendChild(document.createTextNode(text.slice(at)));
    }
}

window.TextSearch = new TextSearchClass();

})();
