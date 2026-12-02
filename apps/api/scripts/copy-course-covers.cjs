/** Copia as capas padrão para o build: o serviço da escola precisa dos bytes no runtime. */
const fs = require("fs");
const path = require("path");

const source = path.join(__dirname, "..", "src", "modules", "school", "course-cover-assets");
const target = path.join(__dirname, "..", "dist", "modules", "school", "course-cover-assets");
fs.mkdirSync(target, { recursive: true });
for (const file of fs.readdirSync(source)) {
  if (file.endsWith(".jpg")) fs.copyFileSync(path.join(source, file), path.join(target, file));
}
