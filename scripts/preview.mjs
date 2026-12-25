import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import './build.mjs';

const express = createRequire(new URL('../server/package.json', import.meta.url))('express');
const app = express();
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
app.listen(5173, 'localhost', error => {
  if (error) throw error;
  console.log('Tally preview at http://localhost:5173');
});
