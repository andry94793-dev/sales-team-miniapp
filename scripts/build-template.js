// Пересобирает lib/template.js из templates/visibility.xlsx (после правки бланка).
const fs = require('fs'); const path = require('path');
const b64 = fs.readFileSync(path.join(__dirname, '..', 'templates', 'visibility.xlsx')).toString('base64');
fs.writeFileSync(path.join(__dirname, '..', 'lib', 'template.js'),
  "// Шаблон «Запрос на получение POS оборудования» (templates/visibility.xlsx) в base64.\n// Пересоздать: npm run build-template\nmodule.exports = '" + b64 + "';\n");
console.log('lib/template.js обновлён');
