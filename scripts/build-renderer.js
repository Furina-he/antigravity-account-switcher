#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const styleCss = fs.readFileSync(path.join(root, 'src', 'renderer', 'style.css'), 'utf8').trim();
const templateHtml = fs.readFileSync(path.join(root, 'src', 'renderer', 'template.html'), 'utf8').trim();
const mainJs = fs.readFileSync(path.join(root, 'src', 'renderer', 'main.js'), 'utf8');

const escapeTpl = str => str.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

const output = mainJs
  .replace('__VERSION__', String(pkg.version || '1.0.0'))
  .replace('__STYLE__', escapeTpl(styleCss))
  .replace('__TEMPLATE__', escapeTpl(templateHtml));

new vm.Script(output, { filename: 'meter-renderer.js' });

const outPath = path.join(root, 'meter-renderer.js');
fs.writeFileSync(outPath, output, 'utf8');
console.log(`Built meter-renderer.js (${(Buffer.byteLength(output, 'utf8') / 1024).toFixed(1)} KB, v${pkg.version})`);
