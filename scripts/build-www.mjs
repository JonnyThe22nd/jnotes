// Kopiert die Web-App nach www/, das Capacitor in die Android-App packt.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const files = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'css', 'js', 'fonts', 'vendor'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of files) cpSync(f, `www/${f}`, { recursive: true });
console.log('www/ gebaut:', files.join(', '));
