'use strict';
/**
 * TextSearch - finding typed words in text, shared by the Find box and the manual's search.
 */
const { installStubs, loadModule, check, summary } = require('./helpers/zx-stubs');

installStubs();
loadModule('js/utils/text-search.js');
const T = window.TextSearch;
const found = (text, typed) => T.ranges(T.fold(text), T.words(typed)).map((r) => text.slice(r.start, r.end));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check('capitals do not matter', eq(found('Brush, brush, BRUSH', 'bRush'), ['Brush', 'brush', 'BRUSH']));
check('accents do not matter, typed or not', eq(found('Vetrová růžice', 'vetrova RŮŽ'), ['Vetrová', 'růž']));
check('letters Unicode does not take apart: Polish l, Turkish dotless i', eq(found('Długość Kılavuz', 'dlugosc kilavuz'), ['Długość', 'Kılavuz']));
check('a Turkish capital dotted I', eq(found('İçe aktar', 'içe'), ['İçe']));
check('Cyrillic', eq(found('Найти команду', 'НАЙТИ'), ['Найти']));
check('typographic signs are found as typed on a keyboard',
  eq(found('Multicolor 8×4, don\u2019t, 1\u20132', "8x4 don't 1-2"), ['8×4', 'don\u2019t', '1\u20132']));
check('an accent written as a separate sign stays with its letter', eq(found('cafe\u0301 bar', 'cafe'), ['cafe\u0301']));
check('characters outside the basic plane keep the places right', eq(found('\u{1F600}\u{1F600} brush', 'brush'), ['brush']));
check('overlapping and touching finds are joined', eq(found('brushes', 'brush rushes'), ['brushes']) && eq(found('abab', 'ab'), ['abab']));
check('nothing typed finds nothing', eq(T.words('  '), []) && eq(found('brush', ' '), []));
check('a word typed twice counts once', eq(T.words('a  A b'), ['a', 'b']));
check('signs with a meaning in patterns are plain text', eq(found('Ctrl+K (x.y)', '+k (x.'), ['+K', '(x.']));

summary();
