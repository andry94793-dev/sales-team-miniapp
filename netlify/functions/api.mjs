// Функция Netlify: обрабатывает все запросы /api/*
import core from '../../lib/core.js';

export default (request) => core.handleApi(request);

export const config = { path: ['/api/submit', '/api/health', '/api/my-outlets', '/api/check', '/api/remove-outlet', '/api/telegram', '/api/event-availability', '/api/event-overview', '/api/event-cancel', '/api/event-get', '/api/event-update', '/api/unlock', '/api/sales', '/api/sales-upload', '/api/sales-compare', '/api/sampling', '/api/track'] };
