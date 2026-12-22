// Пересобирает lib/template*.js из бланков в templates/ (после правки бланка).
const fs = require('fs'); const path = require('path');
const build = (xlsx, js, title) => {
  const b64 = fs.readFileSync(path.join(__dirname, '..', 'templates', xlsx)).toString('base64');
  fs.writeFileSync(path.join(__dirname, '..', 'lib', js),
    `// Шаблон «${title}» (templates/${xlsx}) в base64.\n// Пересоздать: npm run build-template\nmodule.exports = '` + b64 + "';\n");
  console.log(`lib/${js} обновлён`);
};
build('visibility.xlsx', 'template.js', 'Запрос на получение POS оборудования');
build('removal.xlsx', 'template-removal.js', 'Запрос на снятие POS оборудования');
build('repair.xlsx', 'template-repair.js', 'Заявка на ремонт оборудования');
