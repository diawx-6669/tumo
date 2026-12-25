// Без зависимостей и без нового синтаксиса: запускается и на старом Node.js.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\nНужен Node.js 22.13 или новее, а установлен ${process.version}.\nСкачайте версию LTS: https://nodejs.org\n`);
  process.exit(1);
}
