'use strict';
(function() {

/**
 * ManualSearch - the search field above the manual's contents. It finds every
 * place in the text of the manual that is open, in whichever language it is,
 * and lists them in place of the contents, under the heading each stands in.
 *
 * A PLACE is one paragraph, list entry, table row, caption or heading. It is
 * found when each typed word is in it or in the headings above it, and it holds
 * at least one of them itself: "brush size" finds the Size row of the Brush.
 * Only when no place does, a section that holds every word somewhere is found.
 */
const PLACES = 'h2, h3, p, li, tr, figcaption, pre';

/** How much of a long place its row shows, in characters: about four lines of the 15rem column. [A: a look] */
const SNIPPET = Object.freeze({ before: 30, length: 110 });

class ManualSearchClass {
    /** @param {HTMLElement} manual - the rendered manual: contents and text */
    constructor(manual) {
        this._body = manual.querySelector('.mn-body');
        this._contents = manual.querySelector('.mn-toc');
        /** Built by the first search. @type {?Array<Object>} */
        this._sections = null;
        /** What is listed now: each place and where in it the words stand. @type {Array<{place: Object, ranges: Array}>} */
        this._found = [];
        /** Marked text, to put back: [the original node, what stands for it] */
        this._marked = [];
        /** The section whose finds are marked. */
        this._shown = null;
        this._here = null;

        const label = Helpers.tr('manual.search', 'Search the manual');
        this._search = new SearchList({
            id: 'manual-search', label, placeholder: label,
            onInput: (typed) => this._run(typed),
            onPoint: (i) => this._go(i),
            onChoose: (i, e) => {
                // Enter goes on to the next place, Shift+Enter back; a click goes to the one clicked
                const n = this._found.length;
                this._search.point(e ? (i + (e.shiftKey ? n - 1 : 1)) % n : i);
            }
        });
        this.input = this._search.input;
        this.input.addEventListener('keydown', (e) => {
            // Escape empties the field first; on an empty field it closes the manual
            if (e.key !== 'Escape' || !this.input.value) return;
            e.preventDefault();
            e.stopPropagation();
            this.find('');
        });

        this._count = document.createElement('p');
        this._count.className = 'manual-search-count';
        this._count.setAttribute('aria-live', 'polite');

        const side = document.createElement('div');
        side.className = 'manual-side';
        this._contents.replaceWith(side);
        side.append(this._search.field, this._count, this._search.none, this._search.list, this._contents);
        this._run('');
    }

    /** Search for words as if they had been typed. @param {string} typed */
    find(typed) {
        this.input.value = typed;
        this._run(typed);
    }

    /**
     * Read the manual into sections of places. Each place keeps its text and
     * the text nodes it is made of, so what is found can be marked in it.
     * @private
     */
    _read() {
        const sections = [];
        const places = new Map();
        let chapter = '';
        let section = null;
        const walker = document.createTreeWalker(this._body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const element = node.parentElement.closest(PLACES);
            // The column titles repeat over every table and say nothing by themselves
            if (!element || !this._body.contains(element) || element.closest('thead')) continue;
            let place = places.get(element);
            if (!place) {
                const heading = /^H[23]$/.test(element.tagName);
                if (heading || !section) {
                    section = { top: element.tagName === 'H2', places: [] };
                    sections.push(section);
                }
                place = { element, section, heading, text: '', parts: [], cell: null, name: 0 };
                places.set(element, place);
                section.places.push(place);
            }
            const cell = node.parentElement.closest('td');
            if (cell !== place.cell && place.text) {
                // The first cell names the row
                if (!place.name) place.name = place.text.length;
                place.text += ' - ';
            }
            place.cell = cell;
            place.parts.push({ node, start: place.text.length });
            place.text += node.data.replace(/\s/g, ' ');
        }
        for (const s of sections) {
            // A tool's heading ends in its key, which is no part of its name
            const own = !s.places[0].heading ? '' : s.places[0].parts
                .filter(({ node }) => !node.parentElement.closest('kbd'))
                .map(({ node }) => node.data).join('').replace(/\s+/g, ' ').trim();
            if (s.top) chapter = own;
            s.title = s.top || !own ? chapter : chapter + ' > ' + own;
            s.plainTitle = TextSearch.plain(s.title);
            for (const place of s.places) place.folded = TextSearch.fold(place.text);
            s.plain = s.plainTitle + ' ' + s.places.map((p) => p.folded.plain).join(' ');
        }
        return sections;
    }

    /**
     * The places that answer the words, by section: first the sections whose
     * heading holds what was typed, then those whose text holds it as typed,
     * then the rest, each in the manual's order.
     * @private
     */
    _match(typed, words) {
        const phrase = TextSearch.plain(typed).trim().replace(/\s+/g, ' ');
        const holdsOne = (place) => words.some((w) => place.folded.plain.includes(w));
        const search = (answers) => {
            const out = [];
            for (const section of this._sections) {
                const places = section.places.filter((p) => holdsOne(p) && answers(section, p));
                if (!places.length) continue;
                const rank = section.plainTitle.includes(phrase) ? 0
                    : places.some((p) => p.folded.plain.includes(phrase)) ? 1 : 2;
                out.push({ section, places, rank });
            }
            return out.sort((a, b) => a.rank - b.rank);
        };
        const near = search((s, p) => words.every((w) => p.folded.plain.includes(w) || s.plainTitle.includes(w)));
        return near.length ? near : search((s) => words.every((w) => s.plain.includes(w)));
    }

    /** @private */
    _run(typed) {
        this._unmark();
        const words = TextSearch.words(typed);
        const searching = words.length > 0;
        this._contents.hidden = searching;
        this._search.list.hidden = !searching;
        this._count.hidden = !searching;
        this._found = [];
        if (!searching) {
            this._search.show([], -1);
            this._search.none.hidden = true;
            return;
        }
        if (!this._sections) this._sections = this._read();

        const rows = [];
        const groups = [];
        for (const { section, places } of this._match(typed, words)) {
            const group = document.createElement('div');
            group.setAttribute('role', 'group');
            group.setAttribute('aria-label', section.title);
            const head = document.createElement('div');
            head.className = 'manual-search-head';
            TextSearch.mark(head, section.title, TextSearch.ranges(TextSearch.fold(section.title), words));
            group.appendChild(head);
            for (const place of places) {
                const ranges = TextSearch.ranges(place.folded, words);
                // A heading that was found is chosen by its own line
                let row = head;
                if (!place.heading) {
                    row = document.createElement('div');
                    row.className = 'manual-search-row';
                    this._snippet(row, place, ranges);
                    group.appendChild(row);
                }
                rows.push(row);
                this._found.push({ place, ranges });
            }
            groups.push(group);
        }
        this._count.hidden = !rows.length;
        this._search.show(rows, rows.length ? 0 : -1, groups);
    }

    /** The part of a place's text round its first find, with the finds marked; a table row's name comes first. @private */
    _snippet(row, { text, name }, ranges) {
        let from = 0;
        if (text.length > SNIPPET.length && ranges[0].start > SNIPPET.before) {
            from = text.indexOf(' ', ranges[0].start - SNIPPET.before) + 1;
            if (from <= 0 || from > ranges[0].start) from = ranges[0].start;
        }
        let to = Math.max(from + SNIPPET.length, ranges[0].end);
        if (to >= text.length) to = text.length;
        else to = Math.max(text.lastIndexOf(' ', to), ranges[0].end);
        if (from > 0) row.append((name && name < from ? text.slice(0, name) + ' - ' : '') + '... ');
        TextSearch.mark(row, text.slice(from, to), ranges
            .filter((r) => r.start >= from && r.start < to)
            .map((r) => ({ start: r.start - from, end: Math.min(r.end, to) - from })));
        if (to < text.length) row.append(' ...');
    }

    /** Mark the finds in the manual's own text. @private */
    _mark(place, ranges) {
        for (const { node, start } of place.parts) {
            const inside = ranges
                .map((r) => ({ start: Helpers.clamp(r.start - start, 0, node.length), end: Helpers.clamp(r.end - start, 0, node.length) }))
                .filter((r) => r.start < r.end);
            if (!inside.length) continue;
            const shown = document.createElement('span');
            TextSearch.mark(shown, node.data, inside);
            node.replaceWith(shown);
            this._marked.push([node, shown]);
        }
    }

    /** @private */
    _unmark() {
        for (const [node, shown] of this._marked) shown.replaceWith(node);
        this._marked = [];
        this._shown = null;
        this._point(null);
    }

    /** @private */
    _point(element) {
        if (this._here) this._here.classList.remove('manual-search-here');
        this._here = element;
        if (element) element.classList.add('manual-search-here');
    }

    /**
     * Show a found place in the text, with every find in its section marked.
     * Only that section: with a screen reader or another program reading the
     * window, Windows is told of every piece of text that changes, and marking
     * the whole manual for "at" took 25 seconds (2026-12-30).
     * @private
     */
    _go(i) {
        const found = this._found[i];
        if (!found) {
            this._point(null);
            return;
        }
        const { place } = found;
        if (place.section !== this._shown) {
            this._unmark();
            this._shown = place.section;
            for (const f of this._found) if (f.place.section === place.section) this._mark(f.place, f.ranges);
        }
        this._point(place.element);
        this._count.textContent = Helpers.localizedMessage('manual.search.count', '{at} of {count}',
            { at: i + 1, count: this._found.length });
        (place.element.querySelector('.search-mark') || place.element).scrollIntoView({ block: 'center' });
    }
}

window.ManualSearch = ManualSearchClass;

})();
