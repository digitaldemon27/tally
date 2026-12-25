import {copyFile, mkdir, readdir} from 'node:fs/promises';

// The client uses plain HTML, CSS, and ordered classic scripts.
const source = new URL('../client/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
for (const [dir, ext] of [['', '.html'], ['css/', '.css'], ['js/', '.js']]) {
  await mkdir(new URL(dir, output), {recursive:true});
  for (const file of await readdir(new URL(dir, source), {withFileTypes:true})) {
    if (!file.isFile() || file.name.startsWith('.') || !file.name.endsWith(ext)) continue;
    const path = dir + file.name;
    await copyFile(new URL(path, source), new URL(path, output));
  }
}
console.log('Built static Tally client in dist/');
