import { createHash } from 'node:crypto';
import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// La PWA anterior interceptaba la raíz y /index.html, incluso con parámetros.
// Esta segunda ruta sirve el mismo documento sin pasar por aquella copia.
await copyFile("dist/index.html", "dist/ingreso.html");
const paths = ["index.html", "ingreso.html", "manifest.json"];
for (const folder of ["assets", "images"]) {
  for (const file of await readdir(join("dist", folder), { withFileTypes: true })) {
    if (file.isFile() && /\.(?:css|js|woff2?|png|svg|webp|jpe?g|avif)$/i.test(file.name)) paths.push(folder + "/" + file.name);
  }
}
const hash = createHash("sha256");
const template = await readFile("public/service-worker.js", "utf8");
hash.update(template);
for (const path of paths.sort()) hash.update(path).update(await readFile(join("dist", path)));
const build = hash.digest("hex").slice(0, 16);
await writeFile("dist/service-worker.js", template
  .replace('const BUILD = "local";', 'const BUILD = "' + build + '";')
  .replace(/^const ASSETS = .*;$/m, 'const ASSETS = ' + JSON.stringify(paths) + ';'));
console.log("PWA", build, paths.length, "archivos públicos");
