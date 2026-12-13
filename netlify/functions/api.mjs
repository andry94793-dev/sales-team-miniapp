// Функция Netlify: обрабатывает /api/submit и /api/health
import core from '../../lib/core.js';

export default (request) => core.handleApi(request);

export const config = { path: ['/api/submit', '/api/health'] };
