'use strict';
/**
 * The finished pictures in docs/artwork/, shown in the README and the manual:
 * each opens through the call File > Load makes, and saving it again as .scr
 * gives back the same bytes.
 */
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

const DIR = path.join(__dirname, '..', '..', 'docs', 'artwork');

for (const name of ['doom.scr', 'the-thing.scr', 'd0k-ra.scr']) {
    test(name + ' opens and saves back unchanged', async ({ page }) => {
        const bytes = Array.from(fs.readFileSync(path.join(DIR, name)));
        await boot(page);
        const saved = await page.evaluate(async ({ bytes, name }) => {
            const ok = await FileManager.loadFile(new File([new Uint8Array(bytes)], name));
            return ok ? Array.from(new Uint8Array(await SCRFormat.export())) : null;
        }, { bytes, name });
        expect(saved).toEqual(bytes);
    });
}
