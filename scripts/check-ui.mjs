import {Script} from 'node:vm';
import assert from 'node:assert/strict';
import {page} from '../worker/ui.js';
for(const match of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new Script(match[1]);
assert.ok(page.includes('lang="tr"'));assert.ok(page.includes('name="viewport"'));
console.log('Client script parses; Turkish language and mobile viewport verified.');
